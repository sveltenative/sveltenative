import SwiftUI
import Testing

@testable import SvelteNative

@MainActor
struct DeclaredFrameTests {
    nonisolated private final class Sizes: @unchecked Sendable {
        var values: Array<CGSize> = []
    }

    nonisolated private struct Rows: Layout {
        let sizes: Sizes

        func sizeThatFits(proposal _: ProposedViewSize, subviews: Subviews, cache _: inout Void) -> CGSize {
            sizes.values = subviews.map { $0.sizeThatFits(ProposedViewSize(width: 300, height: nil)) }
            return CGSize(width: 300, height: 200)
        }

        func placeSubviews(in bounds: CGRect, proposal _: ProposedViewSize, subviews: Subviews, cache _: inout Void) {
            for subview in subviews {
                subview.place(at: bounds.origin, anchor: .topLeading, proposal: ProposedViewSize(width: 300, height: nil))
            }
        }
    }

    private func element(_ name: String, _ attributes: [String: JSONValue]) -> Node {
        let node = Node(id: 2, kind: .element, name: name, text: "")
        node.setOwnAttributes(attributes)
        switch name {
        case "label": node.children = [Node(id: 3, kind: .text, name: "", text: "Name")]
        case "select":
            let option = Node(id: 4, kind: .element, name: "option", text: "")
            option.setOwnAttributes(["value": .string("a")])
            option.children = [Node(id: 5, kind: .text, name: "", text: "Apple")]
            node.children = [option]
        default: node.setOwnAttribute("value", .number(0.5))
        }
        return node
    }

    private func size(of child: Node) throws -> CGSize {
        let section = Node(id: 1, kind: .element, name: "sn-section", text: "")
        section.children = [child]
        let script = FileManager.default.temporaryDirectory.appending(path: "\(UUID().uuidString).js")
        try "".write(to: script, atomically: true, encoding: .utf8)
        let sizes = Sizes()
        let content = Rows(sizes: sizes) { AnyView(NodeShape.view(of: section)) }
            .environment(SvelteRuntime(source: .bundle(script))).frame(width: 300, height: 200, alignment: .topLeading)
        let renderer = ImageRenderer(content: content)
        renderer.scale = 1
        _ = try Pixels(renderer)
        return try #require(sizes.values.first)
    }

    @Test(arguments: ["label", "progress", "select"])
    func sizesARowOfASectionFromItsClassesAsFromItsAttributes(name: String) throws {
        let attribute = try size(of: element(name, ["width": .number(120), "height": .number(30)]))
        let derived = try size(of: element(name, ["boxstyle": [19, 1, 120, 20, 1, 30]]))
        #expect(attribute == CGSize(width: 120, height: 30))
        #expect(derived == attribute)
    }

    @Test(arguments: ["label", "progress", "select"])
    func resolvesPercentagesAndContentSizesAgainstTheRow(name: String) throws {
        #expect(try size(of: element(name, ["boxstyle": [19, 2, 0.5]])).width == 150)
        #expect(try size(of: element(name, ["boxstyle": [19, 1, 400, 23, 2, 1]])).width == 300)
        let natural = try size(of: element(name, [:])).width
        #expect(try size(of: element(name, ["boxstyle": [23, 1, 50]])).width == min(natural, 50))
        let largest = try size(of: element(name, ["boxstyle": [19, 4, 0]])).width
        #expect(try size(of: element(name, ["boxstyle": [19, 5, 0]])).width == largest)
        #expect(try size(of: element(name, ["width": .number(80), "boxstyle": [19, 2, 0.5]])).width == 80)
    }
}
