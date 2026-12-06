import CoreText
import ImageIO
import SwiftUI
import Testing
import UniformTypeIdentifiers

@testable import SvelteNative

#if !canImport(UIKit)
    @MainActor
    @Suite(.serialized)
    final class LayoutEngineTests {
        nonisolated struct Fixture: Decodable, Sendable {
            let name: String
            let width: CGFloat
            let height: CGFloat?
            let isRightToLeft: Bool?
            let root: FixtureNode
            let frames: [String: Array<CGFloat>]
            let inks: [String: Array<CGFloat>]?
        }

        nonisolated struct FixtureNode: Decodable, Sendable {
            let id: Int
            let tag: String
            let text: String?
            let attributes: [String: JSONValue]
            let children: Array<Self>
        }

        nonisolated static let loaded: Result<Array<Fixture>, any Error> = Result {
            nonisolated struct File: Decodable { let fixtures: Array<Fixture> }
            nonisolated struct Missing: Error {}
            guard let url = Bundle.module.url(forResource: "layout-differential", withExtension: "json", subdirectory: "Fixtures") else {
                throw Missing()
            }
            return try JSONDecoder().decode(File.self, from: Data(contentsOf: url)).fixtures
        }

        nonisolated static let names: Array<String> = (try? loaded.get())?.map(\.name) ?? []

        @Test func fixturesDecode() throws {
            #expect(try Self.loaded.get().count > 90)
        }

        static let font: Void = {
            guard let url = Bundle.module.url(forResource: "Ahem", withExtension: "ttf", subdirectory: "Fixtures") else { return }
            CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
        }()

        private var ids = 0

        private func node(_ fixture: FixtureNode, into nodes: inout [Int: Node]) -> Node {
            if fixture.tag == "#text" { return Node(id: fixture.id, kind: .text, name: "", text: fixture.text ?? "") }
            let node = Node(id: fixture.id, kind: .element, name: fixture.tag, text: "")
            var attributes = fixture.attributes
            if fixture.tag == "img", let src = attributes["src"]?.string {
                let url = Bundle.module.url(forResource: src, withExtension: nil, subdirectory: "Fixtures")
                attributes["src"] = url.map { .string($0.absoluteString) }
            }
            node.setOwnAttributes(attributes)
            if !Markup.inline.contains(fixture.tag) {
                node.isMeasured = true
                nodes[fixture.id] = node
            }
            if let text = fixture.text {
                ids += 1
                node.children = [Node(id: 10_000 + ids, kind: .text, name: "", text: text)]
            } else {
                node.children = fixture.children.map { self.node($0, into: &nodes) }
            }
            return node
        }

        private func render(_ fixture: Fixture) async throws -> (frames: [Int: CGRect], inks: [Int: CGRect]) {
            _ = Self.font
            var nodes: [Int: Node] = [:]
            let root = node(fixture.root, into: &nodes)
            let script = FileManager.default.temporaryDirectory.appending(path: "\(UUID().uuidString).js")
            try "".write(to: script, atomically: true, encoding: .utf8)
            let runtime = SvelteRuntime(source: .bundle(script))
            let height = fixture.height ?? 400
            let content = NodeView(node: root)
                .environment(runtime)
                .font(.custom("Ahem", size: 10))
                .environment(\.layoutDirection, fixture.isRightToLeft == true ? .rightToLeft : .leftToRight)
                .frame(width: fixture.width, height: height, alignment: .topLeading)
            let host = NSHostingView(rootView: content)
            host.sizingOptions = []
            host.frame = CGRect(x: 0, y: 0, width: fixture.width, height: height)
            let window = NSWindow.offscreen(showing: host, size: host.frame.size)
            defer { window.close() }
            host.layoutSubtreeIfNeeded()
            try await eventually { nodes.values.allSatisfy { $0.frame != nil } }
            let origin = root.frame?.origin ?? .zero
            let frames = nodes.mapValues { node in
                let frame = node.frame ?? .zero
                return frame.offsetBy(dx: -origin.x, dy: -origin.y)
            }
            let expected = fixture.inks ?? [:]
            var inks: [Int: CGRect] = [:]
            let deadline = ContinuousClock.now + .seconds(3)
            while !Self.mismatches(expected, inks).isEmpty, ContinuousClock.now < deadline {
                pumpRunLoop()
                try await Task.sleep(for: .milliseconds(20))
                inks = Self.inks(in: host, of: expected.keys.compactMap { Int($0) }, nodes).mapValues {
                    $0.offsetBy(dx: -origin.x, dy: -origin.y)
                }
            }
            return (frames, inks)
        }

        private static func inks(in host: NSView, of ids: Array<Int>, _ nodes: [Int: Node]) -> [Int: CGRect] {
            let scale = 2
            guard
                let bitmap = NSBitmapImageRep(
                    bitmapDataPlanes: nil, pixelsWide: Int(host.bounds.width) * scale, pixelsHigh: Int(host.bounds.height) * scale,
                    bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
                    bytesPerRow: 0, bitsPerPixel: 0)
            else { return [:] }
            bitmap.size = host.bounds.size
            host.cacheDisplay(in: host.bounds, to: bitmap)
            guard let data = bitmap.bitmapData else { return [:] }
            var inks: [Int: CGRect] = [:]
            for id in ids {
                guard let frame = nodes[id]?.frame else { continue }
                var ink = CGRect.null
                let rows = max(Int(frame.minY) * scale, 0)..<min(Int(frame.maxY.rounded(.up)) * scale, bitmap.pixelsHigh)
                let columns = max(Int(frame.minX) * scale, 0)..<min(Int(frame.maxX.rounded(.up)) * scale, bitmap.pixelsWide)
                for y in rows {
                    for x in columns {
                        guard data[y * bitmap.bytesPerRow + x * 4 + 3] >= 128 else { continue }
                        ink = ink.union(CGRect(x: x, y: y, width: 1, height: 1))
                    }
                }
                guard !ink.isNull else { continue }
                let factor = 1 / CGFloat(scale)
                inks[id] = ink.applying(CGAffineTransform(scaleX: factor, y: factor))
            }
            return inks
        }

        private static func mismatches(_ expected: [String: Array<CGFloat>], _ actual: [Int: CGRect]) -> Array<String> {
            var mismatches: Array<String> = []
            for (id, rect) in expected.sorted(by: { $0.key < $1.key }) {
                guard let key = Int(id), let frame = actual[key], rect.count == 4 else {
                    mismatches.append("#\(id) has no frame")
                    continue
                }
                let measured = [frame.minX, frame.minY, frame.width, frame.height]
                if zip(measured, rect).contains(where: { abs($0 - $1) > 0.5 }) {
                    mismatches.append("#\(id) \(measured) != \(rect)")
                }
            }
            return mismatches
        }

        @Test(arguments: names)
        func matchesChromium(_ name: String) async throws {
            let fixture = try #require(Self.loaded.get().first { $0.name == name })
            let (frames, inks) = try await render(fixture)
            let mismatches = Self.mismatches(fixture.frames, frames) + Self.mismatches(fixture.inks ?? [:], inks).map { "ink \($0)" }
            #expect(mismatches.isEmpty, "\(name): \(mismatches.joined(separator: ", "))")
        }

        @Observable final class Viewport {
            var width: CGFloat = 300
        }

        private struct Resizable: View {
            let root: Node
            let runtime: SvelteRuntime
            let viewport: Viewport

            var body: some View {
                NodeView(node: root)
                    .environment(runtime)
                    .frame(width: viewport.width, height: 400, alignment: .topLeading)
            }
        }

        @Test func flipsContainerVariantsWhenTheContainerResizes() async throws {
            let leaf: [String: JSONValue] = ["boxstyle": [19, 1, 40, 20, 1, 20]]
            let row = FixtureNode(
                id: 2, tag: "div", text: nil,
                attributes: [
                    "boxstyle": [1, 1, 6, 1, 19, 1, 160],
                    "boxqueries": [["when": ["container::>=384"], "style": [6, 0]]],
                ],
                children: [
                    FixtureNode(id: 3, tag: "div", text: nil, attributes: leaf, children: []),
                    FixtureNode(id: 4, tag: "div", text: nil, attributes: leaf, children: []),
                ])
            let tree = FixtureNode(id: 1, tag: "div", text: nil, attributes: ["container": ""], children: [row])
            var nodes: [Int: Node] = [:]
            let root = node(tree, into: &nodes)
            let script = FileManager.default.temporaryDirectory.appending(path: "\(UUID().uuidString).js")
            try "".write(to: script, atomically: true, encoding: .utf8)
            let viewport = Viewport()
            let host = NSHostingView(
                rootView: Resizable(root: root, runtime: SvelteRuntime(source: .bundle(script)), viewport: viewport))
            host.sizingOptions = []
            host.frame = CGRect(x: 0, y: 0, width: 500, height: 400)
            let window = NSWindow.offscreen(showing: host, size: host.frame.size)
            defer { window.close() }
            func second() -> CGPoint? {
                guard let origin = nodes[3]?.frame?.origin, let frame = nodes[4]?.frame else { return nil }
                return CGPoint(x: frame.minX - origin.x, y: frame.minY - origin.y)
            }
            host.layoutSubtreeIfNeeded()
            try await eventually { second() == CGPoint(x: 0, y: 20) }
            viewport.width = 420
            host.layoutSubtreeIfNeeded()
            try await eventually { second() == CGPoint(x: 40, y: 0) }
            viewport.width = 300
            host.layoutSubtreeIfNeeded()
            try await eventually { second() == CGPoint(x: 0, y: 20) }
        }

        @Observable final class Typeface {
            var size: CGFloat = 10
        }

        private struct Column: View {
            let root: Node
            let runtime: SvelteRuntime
            let typeface: Typeface

            var body: some View {
                NodeView(node: root)
                    .environment(runtime)
                    .font(.custom("Ahem", size: typeface.size))
                    .frame(width: 50, height: 400, alignment: .topLeading)
            }
        }

        private final class HostedColumn {
            let store = NodeStore()
            let typeface = Typeface()
            private let root: Node
            private let host: NSHostingView<Column>
            private let window: NSWindow

            init(_ tokens: Array<Any>) throws {
                _ = LayoutEngineTests.font
                store.apply(Self.batch([0, 1, NodeStore.protocolVersion, 0] + tokens))
                root = try #require(store.node(2))
                let script = FileManager.default.temporaryDirectory.appending(path: "\(UUID().uuidString).js")
                try "".write(to: script, atomically: true, encoding: .utf8)
                host = NSHostingView(rootView: Column(root: root, runtime: SvelteRuntime(source: .bundle(script)), typeface: typeface))
                host.sizingOptions = []
                host.frame = CGRect(x: 0, y: 0, width: 50, height: 400)
                window = NSWindow.offscreen(showing: host, size: host.frame.size)
            }

            func close() {
                window.close()
            }

            func apply(_ tokens: Array<Any>) {
                store.apply(Self.batch(tokens))
            }

            func settle(_ expected: [Int: CGRect]) async throws -> Set<Int> {
                for id in expected.keys { store.node(id)?.isMeasured = true }
                host.layoutSubtreeIfNeeded()
                try await eventually { frames(of: expected.keys) == expected }
                var measured: Set<Int> = []
                for id in expected.keys {
                    guard let node = store.node(id) else { continue }
                    if node.measurements > 0 { measured.insert(id) }
                    node.measurements = 0
                }
                return measured
            }

            private func frames(of ids: Dictionary<Int, CGRect>.Keys) -> [Int: CGRect] {
                let origin = root.frame?.origin ?? .zero
                var frames: [Int: CGRect] = [:]
                for id in ids {
                    frames[id] = store.node(id)?.frame.map { $0.offsetBy(dx: -origin.x, dy: -origin.y) }
                }
                return frames
            }

            private static func batch(_ tokens: Array<Any>) -> String {
                let data = (try? JSONSerialization.data(withJSONObject: tokens)) ?? Data()
                return String(bytes: data, encoding: .utf8) ?? ""
            }
        }

        private func stacked(_ heights: KeyValuePairs<Int, CGFloat>) -> [Int: CGRect] {
            var frames: [Int: CGRect] = [:]
            var y: CGFloat = 0
            for (id, height) in heights {
                frames[id] = CGRect(x: 0, y: y, width: 50, height: height)
                y += height
            }
            return frames
        }

        @Test func measuresAgainOnlyTheChildrenThatChange() async throws {
            let column = try HostedColumn([
                7, "div", 7, "p",
                1, 1, 0, 2, 0, 0, 3, 3, 1, 0, 1, -4, "aaaa aaaa", 5, 1, 0, 1, -6, "a", 7, 1, 0, 1, -8, "aaa aaa",
            ])
            defer { column.close() }
            #expect(try await column.settle(stacked([3: 20, 5: 10, 7: 20])) == [3, 5, 7])

            column.apply([6, 6, "aaa aaa aaa"])
            #expect(try await column.settle(stacked([3: 20, 5: 30, 7: 20])) == [5])

            column.apply([1, 2, 3, 9, 1, 0, 1, -10, "aaaa aaaa aaaa"])
            #expect(try await column.settle(stacked([9: 30, 3: 20, 5: 30, 7: 20])) == [9])

            column.apply([3, 3])
            #expect(try await column.settle(stacked([9: 30, 5: 30, 7: 20])).isEmpty)

            column.apply([2, 2, 9, 7])
            #expect(try await column.settle(stacked([7: 20, 9: 30, 5: 30])).isEmpty)

            column.typeface.size = 5
            #expect(try await column.settle(stacked([7: 5, 9: 10, 5: 10])) == [5, 7, 9])
        }

        @Test func measuresLoweredStacksAgainWhenTheirTextChanges() async throws {
            func tree(_ first: String, _ second: String) -> FixtureNode {
                let column: [String: JSONValue] = ["spacing": 4, "alignment": "leading", "boxitems": "fit"]
                let row: [String: JSONValue] = ["spacing": 6, "alignment": "top", "boxitems": "fit"]
                let text = { (id: Int, value: String) in FixtureNode(id: id, tag: "p", text: value, attributes: [:], children: []) }
                return FixtureNode(
                    id: 1, tag: "div", text: nil, attributes: [:],
                    children: [
                        FixtureNode(
                            id: 2, tag: "sn:column", text: nil, attributes: column,
                            children: [
                                text(3, first),
                                FixtureNode(id: 4, tag: "sn:row", text: nil, attributes: row, children: [text(5, second), text(6, "cc")]),
                            ]),
                        text(7, "dd"),
                    ])
            }
            let fresh = try hosted(tree("aaaa aaaa aaaa", "bbbb bbbb"))
            defer { fresh.window.close() }
            try await eventually { fresh.nodes.values.allSatisfy { $0.frame != nil } }
            let expected = frames(of: fresh.root, fresh.nodes)
            let changing = try hosted(tree("aa", "bb"))
            defer { changing.window.close() }
            try await eventually { changing.nodes.values.allSatisfy { $0.frame != nil } }
            #expect(frames(of: changing.root, changing.nodes) != expected)
            changing.nodes[3]?.children.first?.text = "aaaa aaaa aaaa"
            changing.nodes[5]?.children.first?.text = "bbbb bbbb"
            try await eventually { frames(of: changing.root, changing.nodes) == expected }
        }

        private struct Hosted {
            let root: Node
            let nodes: [Int: Node]
            let window: NSWindow
        }

        private func hosted(_ tree: FixtureNode) throws -> Hosted {
            _ = Self.font
            var nodes: [Int: Node] = [:]
            let root = node(tree, into: &nodes)
            let script = FileManager.default.temporaryDirectory.appending(path: "\(UUID().uuidString).js")
            try "".write(to: script, atomically: true, encoding: .utf8)
            let content = NodeView(node: root)
                .environment(SvelteRuntime(source: .bundle(script)))
                .font(.custom("Ahem", size: 10))
                .frame(width: 100, height: 400, alignment: .topLeading)
            let host = NSHostingView(rootView: content)
            host.sizingOptions = []
            host.frame = CGRect(x: 0, y: 0, width: 100, height: 400)
            let window = NSWindow.offscreen(showing: host, size: host.frame.size)
            host.layoutSubtreeIfNeeded()
            return Hosted(root: root, nodes: nodes, window: window)
        }

        private func frames(of root: Node, _ nodes: [Int: Node]) -> [Int: CGRect] {
            let origin = root.frame?.origin ?? .zero
            return nodes.mapValues { ($0.frame ?? .zero).offsetBy(dx: -origin.x, dy: -origin.y) }
        }

        @Test func measuresAChildAgainWhenItsOwnContentResizesIt() async throws {
            let space = try #require(CGColorSpace(name: CGColorSpace.sRGB))
            let context = try #require(
                CGContext(
                    data: nil, width: 40, height: 40, bitsPerComponent: 8, bytesPerRow: 0, space: space,
                    bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue))
            let image = try #require(context.makeImage())
            let url = FileManager.default.temporaryDirectory.appending(path: "\(UUID().uuidString).png")
            let destination = try #require(CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil))
            CGImageDestinationAddImage(destination, image, nil)
            #expect(CGImageDestinationFinalize(destination))
            let column = try HostedColumn([
                7, "div", 7, "img", 7, "src", 7, "p",
                1, 1, 0, 2, 0, 0, 2, 3, 1, 1, 2, url.absoluteString, 0, 5, 3, 0, 1, -6, "aaaa",
            ])
            defer { column.close() }
            _ = try await column.settle([3: CGRect(x: 0, y: 0, width: 40, height: 40), 5: CGRect(x: 0, y: 40, width: 50, height: 10)])
        }
    }
#endif
