import SwiftUI
import Testing

@testable import SvelteNative

@MainActor
struct ScrollingTests {
    @Test func readsWhichEventsAnElementListensFor() {
        let node = Node(id: 0, kind: .element, name: "div", text: "")
        #expect(!node.listens(to: "scroll"))
        node.setOwnAttribute("listens", .array([.string("scroll")]))
        #expect(node.listens(to: "scroll"))
        #expect(!node.listens(to: "resize"))
        node.setOwnAttribute("listens", .string("scroll"))
        #expect(!node.listens(to: "scroll"))
    }

    private func style(_ values: Array<Double>) -> JSONValue {
        .array(values.map(JSONValue.number))
    }

    @Test func scrollsADivAlongTheAxesItsOverflowScrolls() {
        let node = Node(id: 0, kind: .element, name: "div", text: "")
        #expect(BoxScroll.axes(of: node).isEmpty)
        node.setOwnAttribute("boxstyle", style([4, 3, 5, 2]))
        #expect(BoxScroll.axes(of: node) == .horizontal)
        node.setOwnAttribute("boxstyle", style([4, 3, 5, 3]))
        #expect(BoxScroll.axes(of: node) == [.horizontal, .vertical])
        let stack = Node(id: 1, kind: .element, name: "sn:column", text: "")
        stack.setOwnAttribute("boxstyle", style([1, 1, 5, 3]))
        #expect(BoxScroll.axes(of: stack).isEmpty)
    }

    @Test func splitsTheBoxStyleBetweenTheScrollContainerAndItsContent() {
        let node = Node(id: 0, kind: .element, name: "div", text: "")
        node.setOwnAttributes([
            "boxstyle": style([1, 1, 5, 3, 6, 1, 16, 1, 50, 20, 1, 200, 25, 1, 8, 29, 1, 16, 33, 1, 2, 41, 1, 4, 44, 1, 0, 5, 1, 5, 1]),
            "width": .number(100),
        ])
        let sources = BoxScroll.sources(of: node)
        #expect(sources.frame.base == [5, 3, 16, 1, 50, 20, 1, 200, 25, 1, 8, 19, 1, 100])
        #expect(sources.content.base == [1, 1, 6, 1, 29, 1, 16, 41, 1, 4, 44, 1, 0, 5, 1, 5, 1])
        #expect(BoxScroll.border(of: node) == EdgeInsets(top: 2, leading: 0, bottom: 0, trailing: 0))
        #expect(BoxScroll.fills(.vertical, sources.frame.base).isEmpty)
        #expect(BoxScroll.fills(.vertical, [5, 3, 25, 1, 8]) == .vertical)
        #expect(BoxScroll.fills(.horizontal, [4, 3]).isEmpty)
    }

    #if canImport(AppKit)
        private func element(_ id: Int, _ style: Array<Double>, _ children: Array<Node> = [], name: String = "div") -> Node {
            let node = Node(id: id, kind: .element, name: name, text: "")
            node.setOwnAttribute("boxstyle", self.style(style))
            node.isMeasured = true
            node.children = children
            return node
        }

        private func frames(of root: Node, ids: Array<Int>) async throws -> [Int: CGRect] {
            let script = FileManager.default.temporaryDirectory.appending(path: "\(UUID().uuidString).js")
            try "".write(to: script, atomically: true, encoding: .utf8)
            var nodes: [Int: Node] = [:]
            var pending = [root]
            while let node = pending.popLast() {
                nodes[node.id] = node
                pending += node.children
            }
            let content = NodeView(node: root).environment(SvelteRuntime(source: .bundle(script)))
                .frame(width: 300, height: 400, alignment: .topLeading)
            let host = NSHostingView(rootView: content)
            host.sizingOptions = []
            host.frame = CGRect(x: 0, y: 0, width: 300, height: 400)
            let window = NSWindow.offscreen(showing: host, size: host.frame.size)
            defer { window.close() }
            host.layoutSubtreeIfNeeded()
            try await eventually { ids.allSatisfy { nodes[$0]?.frame != nil } }
            let origin = root.frame?.origin ?? .zero
            return nodes.compactMapValues { $0.frame?.offsetBy(dx: -origin.x, dy: -origin.y) }
        }

        @Test func fillsTheSpaceItIsOfferedAlongTheAxisItScrolls() async throws {
            let root = element(1, [5, 3, 29, 1, 10, 30, 1, 10, 31, 1, 10, 32, 1, 10], [element(2, [20, 1, 1000])])
            let frames = try await frames(of: root, ids: [1, 2])
            #expect(frames[1]?.size == CGSize(width: 300, height: 400))
            #expect(frames[2] == CGRect(x: 10, y: 10, width: 280, height: 1000))
        }

        @Test func shrinksToTheSpaceAFlexColumnLeavesIt() async throws {
            let scroller = element(3, [5, 3, 14, 1, 20, 1, 0], [element(4, [20, 1, 1000])])
            let root = element(1, [1, 1, 6, 1, 20, 1, 400], [element(2, [20, 1, 50]), scroller])
            let frames = try await frames(of: root, ids: [1, 2, 3, 4])
            #expect(frames[3] == CGRect(x: 0, y: 50, width: 300, height: 350))
            #expect(frames[4]?.height == 1000)
        }

        @Test func growsToItsContentUpToItsMaximumHeight() async throws {
            let short = element(2, [5, 3, 24, 1, 200], [element(3, [20, 1, 80])])
            let tall = element(4, [5, 3, 24, 1, 200], [element(5, [20, 1, 900])])
            let root = element(1, [], [short, tall])
            let frames = try await frames(of: root, ids: [2, 4])
            #expect(frames[2]?.height == 80)
            #expect(frames[4] == CGRect(x: 0, y: 80, width: 300, height: 200))
        }

        @Test func sizesTheItemsOfARowAgainstTheBoxScrollAroundThem() async throws {
            let shape = element(3, [20, 1, 80], name: "sn:shape")
            let box = element(4, [20, 1, 80])
            for item in [shape, box] { item.setOwnAttribute("containerrelativeframe", .object(["fraction": .number(0.8)])) }
            let row = element(2, [1, 1, 10, 5, 42, 1, 12], [shape, box])
            let root = element(1, [4, 3, 19, 1, 200], [row])
            let frames = try await frames(of: root, ids: [1, 2, 3, 4])
            #expect(frames[1]?.width == 200)
            #expect(frames[3] == CGRect(x: 0, y: 0, width: 160, height: 80))
            #expect(frames[2] == CGRect(x: 0, y: 0, width: 332, height: 80))
            #expect(frames[4] == CGRect(x: 172, y: 0, width: 160, height: 80))
        }

        private func rows() -> Array<Node> {
            (1...10).map { index in
                let row = element(10 + index, [20, 1, 100])
                row.setOwnAttribute("tag", .number(Double(index)))
                return row
            }
        }

        @Test func scrollsATaggedChildToTheTop() async throws {
            let root = element(1, [5, 3], rows())
            root.setOwnAttribute("scrollid", .number(6))
            let frames = try await frames(of: root, ids: [16])
            try await eventually { abs((root.children[5].frame?.minY ?? 0) - (root.frame?.minY ?? 0)) < 1 }
            #expect(frames[16] != nil)
        }

        @Test func scrollsATaggedRowOfTheStackInsideToTheTop() async throws {
            let stack = Node(id: 2, kind: .element, name: "sn:column", text: "")
            stack.setOwnAttribute("spacing", .number(0))
            stack.children = rows()
            let root = element(1, [5, 3], [stack])
            root.setOwnAttribute("scrollid", .number(6))
            let frames = try await frames(of: root, ids: [16])
            try await eventually { abs((stack.children[5].frame?.minY ?? 0) - (root.frame?.minY ?? 0)) < 1 }
            #expect(frames[16] != nil)
        }
    #endif

    @Test func readsScrollIndicatorsAndBounce() {
        #expect(ScrollOptions.indicators(.bool(false)) == .hidden)
        #expect(ScrollOptions.indicators(.string("hidden")) == .hidden)
        #expect(ScrollOptions.indicators(.string("never")) == .never)
        #expect(ScrollOptions.indicators(.string("visible")) == .visible)
        #expect(ScrollOptions.indicators(.bool(true)) == .automatic)
        #expect(ScrollOptions.indicators(nil) == .automatic)
        #expect(ScrollOptions.bounce("basedOnSize") != nil)
        #expect(ScrollOptions.bounce(nil) == nil)
        #expect(ScrollOptions.phase(.decelerating) == "decelerating")
        #expect(ScrollOptions.phase(.idle) == "idle")
    }

    @Test func namesTheLayoutALazyBoxIgnores() {
        let plain = BoxSource(base: [1, 1, 6, 1, 41, 1, 8])
        #expect(BoxScroll.ignored(by: .vertical, source: plain, rows: []).isEmpty)
        let row = BoxSource(base: [1, 1, 8, 5, 7, 1])
        #expect(BoxScroll.ignored(by: .vertical, source: row, rows: []) == ["its flex-direction", "flex-wrap", "justify-content"])
        #expect(BoxScroll.ignored(by: .horizontal, source: BoxSource(), rows: []) == ["its block layout"])
        let child = Node(id: 1, kind: .element, name: "p", text: "")
        child.setOwnAttribute("boxstyle", style([25, 1, 8]))
        #expect(BoxScroll.ignored(by: .vertical, source: BoxSource(), rows: [child]) == ["its children's margins"])
    }
}
