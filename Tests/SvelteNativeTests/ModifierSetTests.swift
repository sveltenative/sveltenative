import Foundation
import Testing

@testable import SvelteNative

struct ModifierSetTests {
    private static let groups: [String: ModifierSet] = [
        "Framing": .framing, "Typography": .typography, "Appearance": .appearance, "Compositing": .appearance, "Decorations": .decorations,
        "GlassSurface": .glass, "Transforms": .transforms, "Layers": .layers, "Accessible": .accessible,
        "AccessibleDescription": .accessible, "AccessibleActions": .accessible, "Intersection": .intersected,
        "GestureHandlers": .gestures, "KeyboardHandlers": .keyboard, "DragAndDrop": .dragDrop,
        "Resizing": .resizing, "Localized": .localized, "Preferences": .preferences, "Availability": .availability,
        "AnimatedChildren": .animated, "Attachments": .attachments, "rowTraits": .rowTraits,
        "SafeAreaInsets": .safeArea, "PointerEvents": .pointer, "SharedNamespace": .shared,
        "MatchedGeometry": .shared, "Sizing": .framing, "LayoutPriority": .framing,
        "Margins": .margins, "BorderBand": .decorations,
    ]
    nonisolated private static let modifiers = [
        "Framing", "Typography", "Appearance", "Compositing", "Decorations", "GlassSurface", "Transforms", "Layers", "Accessible",
        "AccessibleDescription", "AccessibleActions", "Intersection", "GestureHandlers", "KeyboardHandlers", "DragAndDrop",
        "Resizing", "Localized", "Preferences", "Availability", "AnimatedChildren", "Attachments", "rowTraits",
        "SafeAreaInsets", "PointerEvents", "SharedNamespace", "MatchedGeometry", "Sizing", "LayoutPriority",
        "Margins", "BorderBand",
    ]

    nonisolated private static let qualifiers: Set<String> = ["boxsizing"]

    private static func source() throws -> String {
        let sources = URL(filePath: #filePath).deletingLastPathComponent().appending(path: "../../Sources/SvelteNative")
        let files = try FileManager.default.contentsOfDirectory(at: sources, includingPropertiesForKeys: nil)
        return try files.filter { $0.pathExtension == "swift" }.map { try String(contentsOf: $0, encoding: .utf8) }.joined()
    }

    private static func body(of name: String, in source: String) -> String? {
        guard
            let start = ["struct \(name): ViewModifier {", "enum \(name) {", "func \(name)("].lazy.compactMap({ source.range(of: $0) })
                .first
        else { return nil }
        var depth = 0
        for index in source[start.lowerBound...].indices {
            switch source[index] {
            case "{": depth += 1
            case "}":
                depth -= 1
                if depth == 0 { return String(source[start.lowerBound...index]) }
            default: break
            }
        }
        return nil
    }

    private static func keys(_ pattern: String, in body: String) throws -> Set<String> {
        let regex = try Regex(pattern)
        return Set(body.matches(of: regex).compactMap { $0.output[1].substring.map(String.init) })
    }

    private static func attributes(in body: String) throws -> Set<String> {
        let regex = try Regex(#"(?:([\w?]+)\.)?attributes\["(\w+)"\]"#)
        return Set(
            body.matches(of: regex).compactMap { match in
                let receiver = match.output[1].substring
                return receiver == nil || receiver == "node" ? match.output[2].substring.map(String.init) : nil
            })
    }

    @Test(arguments: modifiers)
    func mapsEveryKeyAModifierReads(name: String) throws {
        let group = try #require(Self.groups[name])
        let body = try #require(Self.body(of: name, in: try Self.source()))
        for key in try Self.attributes(in: body).subtracting(Self.qualifiers) {
            #expect(ModifierSet.byAttribute[key]?.contains(group) == true, "\(name) reads \(key)")
        }
        for event in try Self.keys(#"listens\(to: "(\w+)"\)"#, in: body) {
            #expect(ModifierSet.byEvent[event]?.contains(group) == true, "\(name) listens to \(event)")
        }
        for attachment in try Self.keys(#"attachment\("(\w+)"\)"#, in: body) {
            #expect(ModifierSet.byAttachment[attachment]?.contains(group) == true, "\(name) reads the \(attachment) attachment")
        }
    }

    @Test func fadesAttachmentsWithTheElementByApplyingLayersBeforeCompositing() throws {
        let source = try Self.source()
        let shaping = try #require(source.range(of: "enum NodeShape {").map { source[$0.lowerBound...] })
        let layers = try #require(shaping.range(of: "Layers(node: node)"))
        let transforms = try #require(shaping.range(of: "Transforms(attributes: attributes)"))
        let compositing = try #require(shaping.range(of: "Compositing(attributes: attributes)"))
        #expect(layers.lowerBound < transforms.lowerBound)
        #expect(transforms.lowerBound < compositing.lowerBound)
    }

    @Test func coversEveryGatedModifier() {
        #expect(Set(Self.modifiers) == Set(Self.groups.keys))
    }

    @Test func mapsTheKeysThatHelpersRead() {
        for key in ["font", "size", "design"] { #expect(ModifierSet.byAttribute[key]?.contains(.typography) == true) }
        for key in ["transition", "in", "out"] { #expect(ModifierSet.byAttribute[key]?.contains(.rowTraits) == true) }
        #expect(ModifierSet.byAttribute["margin"] == .margins)
    }

    @Test func leavesPlainNodesWithoutModifiers() {
        let node = Node(id: 1, kind: .element, name: "sn:column", text: "")
        node.setOwnAttributes(["spacing": .number(4), "alignment": .string("leading")])
        node.children = [Node(id: 2, kind: .text, name: "", text: "a"), Node(id: 3, kind: .element, name: "span", text: "")]
        #expect(node.modifiers.isEmpty)
    }

    @Test func enablesGroupsFromAttributesListenersAndAttachments() {
        let node = Node(id: 1, kind: .element, name: "sn:column", text: "")
        node.setOwnAttributes(["padding": .null, "listens": .array([.string("tap"), .string("scroll")])])
        #expect(node.modifiers == [.framing, .gestures, .scrollObserved])
        let layer = Node(id: 2, kind: .element, name: "div", text: "")
        layer.setOwnAttributes(["boxstyle": [2, 2, 37, 1, 0]])
        node.children = [layer, Node(id: 3, kind: .element, name: "sn-bar", text: "")]
        #expect(node.modifiers == [.framing, .gestures, .scrollObserved, .layers, .safeArea])
        node.isMeasured = true
        #expect(node.modifiers.contains(.measured))
    }

    @Test func leavesBoxSizingOutOfTheGroupsTheKeysItQualifiesTurnOn() {
        let node = Node(id: 1, kind: .element, name: "div", text: "")
        node.setOwnAttributes(["boxsizing": .string("border-box")])
        #expect(node.modifiers.isEmpty)
        node.setOwnAttributes(["boxsizing": .string("border-box"), "border": .string("1 solid #000"), "padding": .number(4)])
        #expect(node.modifiers.isSuperset(of: [.framing, .decorations]))
    }

    @Test func keepsGroupsOnAfterTheirAttributesGo() {
        let node = Node(id: 1, kind: .element, name: "span", text: "")
        node.setOwnAttributes(["color": .string("red")])
        node.setOwnAttributes([:])
        node.children = []
        #expect(node.modifiers == [.typography, .colored])
    }
}
