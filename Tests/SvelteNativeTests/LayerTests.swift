import SwiftUI
import Testing

@testable import SvelteNative

@MainActor
final class LayerTests {
    private var ids = 0
    private let insetZero: Array<JSONValue> = [2, 2, 37, 1, 0, 38, 1, 0, 39, 1, 0, 40, 1, 0]

    private func element(_ name: String, _ attributes: [String: JSONValue] = [:], _ children: Array<Node> = []) -> Node {
        ids += 1
        let node = Node(id: ids, kind: .element, name: name, text: "")
        node.setOwnAttributes(attributes)
        node.children = children
        return node
    }

    private func pixels(of node: Node, width: CGFloat = 40, height: CGFloat = 40) throws -> Pixels {
        let script = FileManager.default.temporaryDirectory.appending(path: "\(UUID().uuidString).js")
        try "".write(to: script, atomically: true, encoding: .utf8)
        let content = AnyView(NodeShape.view(of: node))
            .environment(SvelteRuntime(source: .bundle(script)))
            .frame(width: width, height: height, alignment: .topLeading)
            .background(.white)
        let renderer = ImageRenderer(content: content)
        renderer.scale = 1
        return try Pixels(renderer)
    }

    private func color(_ pixel: Array<Int>) -> String {
        switch (pixel[0] > 200, pixel[1] > 200, pixel[2] > 200) {
        case (true, false, false): "red"
        case (false, true, false): "green"
        case (false, false, true): "blue"
        case (true, true, true): "white"
        default: "\(pixel)"
        }
    }

    private func box(_ color: String, _ style: Array<JSONValue>, z: Double? = nil) -> Node {
        var attributes: [String: JSONValue] = ["background": .string(color), "boxstyle": .array(style)]
        if let z { attributes["zindex"] = .number(z) }
        return element("div", attributes)
    }

    @Test func drawsAnAbsoluteChildAboveALaterInFlowSibling() throws {
        let parent = element(
            "div", ["boxstyle": [2, 1, 19, 1, 40, 20, 1, 40]],
            [box("#ff0000", insetZero), box("#00ff00", [19, 1, 40, 20, 1, 40])])
        #expect(color(try pixels(of: parent).pixel(20, 20)) == "red")
    }

    @Test func ordersPositionedChildrenByZIndexAroundTheFlow() throws {
        let parent = element(
            "div", ["boxstyle": [2, 1, 19, 1, 40, 20, 1, 40]],
            [
                box("#0000ff", insetZero, z: 2), box("#ff0000", insetZero, z: 1), box("#00ff00", [19, 1, 40, 20, 1, 20]),
                box("#ff0000", [2, 2, 37, 1, 20, 38, 1, 0, 39, 1, 0, 40, 1, 0], z: -1),
            ])
        let pixels = try pixels(of: parent, height: 60)
        #expect(color(pixels.pixel(20, 10)) == "blue")
        let below = element(
            "div", ["boxstyle": [2, 1, 19, 1, 40, 20, 1, 40]],
            [box("#00ff00", [19, 1, 40, 20, 1, 40]), box("#ff0000", insetZero, z: -1)])
        #expect(color(try self.pixels(of: below).pixel(20, 20)) == "green")
    }

    @Test func layersAStackBehindAndInFrontOfItsContent() throws {
        let content = element("sn:shape", ["background": .string("#00ff00"), "width": .number(20), "height": .number(20)])
        let behind = box("#ff0000", insetZero, z: -10)
        let badge = box("#0000ff", [2, 2, 19, 1, 8, 20, 1, 8, 37, 1, 0, 40, 1, 0])
        let stack = element("sn:column", ["width": .number(40), "height": .number(40)], [behind, content, badge])
        #expect(stack.renderedChildren.map(\.name) == ["sn:shape"])
        #expect(stack.modifiers.contains(.layers))
        let pixels = try pixels(of: stack)
        #expect(color(pixels.pixel(20, 20)) == "green")
        #expect(color(pixels.pixel(5, 20)) == "red")
        #expect(color(pixels.pixel(36, 3)) == "blue")
        #expect(color(pixels.pixel(28, 3)) == "red")
    }

    @Test func laysOutAgainstAnAnchorThatAnotherElementNames() throws {
        let anchor = element(
            "sn:shape", ["background": .string("#00ff00"), "width": .number(10), "height": .number(10), "anchorname": .string("a")])
        let badge = box("#ff0000", [2, 2, 37, 1, 0, 38, 1, 0, 39, 1, 0, 40, 1, 0, 19, 1, 6, 20, 1, 6])
        badge.setOwnAttribute("positionanchor", .string("a"))
        let parent = element("div", ["boxstyle": [2, 1, 19, 1, 40, 20, 1, 40, 29, 1, 20, 30, 1, 20]], [anchor, badge])
        #expect(parent.renderedChildren.map(\.name) == ["sn:shape"])
        let pixels = try pixels(of: parent)
        #expect(color(pixels.pixel(22, 22)) == "red")
        #expect(color(pixels.pixel(28, 28)) == "green")
        #expect(color(pixels.pixel(5, 5)) == "white")
    }

    @Test func becomesALayerWhenItsClassesPositionIt() throws {
        let store = NodeStore()
        let tokens: Array<Any> = [
            0, 1, NodeStore.protocolVersion, 0, 7, "sn:column", 7, "div", 7, "boxstyle",
            1, 1, 0, 2, 0, 0, 1, 3, 1, 0, 0,
            4, 3, 2, [2, 2],
        ]
        let data = try JSONSerialization.data(withJSONObject: tokens)
        store.apply(try #require(String(bytes: data, encoding: .utf8)))
        let stack = try #require(store.node(2))
        #expect(store.error == nil)
        #expect(stack.renderedChildren.isEmpty)
        #expect(stack.modifiers.contains(.layers))
    }

    @Test func masksWithACSSGradient() throws {
        let mask: JSONValue = [
            ["linear": [["color": "#000000", "location": 0.5], ["color": "#00000000", "location": 1]], "angle": 180]
        ]
        let rect = element(
            "sn:shape", ["background": .string("#ff0000"), "width": .number(40), "height": .number(40), "mask": mask])
        let pixels = try pixels(of: rect)
        #expect(color(pixels.pixel(20, 10)) == "red")
        #expect(color(pixels.pixel(20, 39)) == "white")
        let middle = pixels.pixel(20, 30)
        #expect(middle[1] > 60 && middle[1] < 200)
    }
}
