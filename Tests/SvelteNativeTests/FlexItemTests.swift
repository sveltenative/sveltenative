import SwiftUI
import Testing

@testable import SvelteNative

@MainActor
final class FlexItemTests {
    private var ids = 0

    private func element(_ name: String, _ attributes: [String: JSONValue] = [:], _ children: Array<Node> = []) -> Node {
        ids += 1
        let node = Node(id: ids, kind: .element, name: name, text: "")
        node.setOwnAttributes(attributes)
        node.children = children
        return node
    }

    private func bar(_ color: String, _ width: Double, _ height: Double) -> Node {
        element("sn:shape", ["background": .string(color), "width": .number(width), "height": .number(height)])
    }

    private func blues(in stack: Node, width: CGFloat, height: CGFloat, along axis: Axis) throws -> Int {
        let content = AnyView(NodeShape.view(of: stack)).frame(width: width, height: height, alignment: .topLeading).background(.white)
        let renderer = ImageRenderer(content: content)
        renderer.scale = 1
        let pixels = try Pixels(renderer)
        let isBlue = { (x: Int, y: Int) in
            let pixel = pixels.pixel(x, y)
            return pixel[2] > 200 && pixel[0] < 100
        }
        return axis == .horizontal
            ? (0..<pixels.width).count { isBlue($0, 5) }
            : (0..<pixels.height).count { isBlue(5, $0) }
    }

    private func row(_ attributes: [String: JSONValue], grow: Bool) -> Node {
        var box: [String: JSONValue] = ["background": .string("blue")]
        if grow { box["grow"] = .bool(true) }
        return element(
            "sn:row", attributes.merging(["spacing": .number(0)]) { $1 },
            [element("sn:column", box, [bar("red", 20, 10)]), bar("green", 30, 10)])
    }

    @Test func growsAChildAlongARow() throws {
        #expect(try blues(in: row([:], grow: false), width: 200, height: 10, along: .horizontal) == 0)
        #expect(try blues(in: row([:], grow: true), width: 200, height: 10, along: .horizontal) == 150)
    }

    @Test func growsAChildAlongAColumn() throws {
        let column = element(
            "sn:column", ["spacing": .number(0)],
            [element("sn:row", ["background": .string("blue"), "grow": .bool(true)], [bar("red", 10, 20)]), bar("green", 10, 30)])
        #expect(try blues(in: column, width: 10, height: 200, along: .vertical) == 150)
    }

    @Test func readsTheMainAxisOfTheParent() {
        #expect(FlexItem.axis(of: element("sn:row")) == .horizontal)
        #expect(FlexItem.axis(of: element("sn:column")) == .vertical)
        #expect(FlexItem.axis(of: element("div")) == nil)
    }

    @Test func keepsAChildAtItsIdealSizeAlongTheParentAxis() {
        let kept: [String: JSONValue] = ["shrink": .bool(false)]
        #expect(FlexItem.resolved(kept, along: .horizontal)["fixedsize"] == .string("horizontal"))
        #expect(FlexItem.resolved(kept, along: .vertical)["fixedsize"] == .string("vertical"))
        #expect(FlexItem.resolved(kept, along: nil)["fixedsize"] == nil)
        #expect(FlexItem.resolved(["shrink": .bool(false), "fixedsize": .bool(true)], along: .vertical)["fixedsize"] == .bool(true))
        #expect(FlexItem.resolved(["grow": .bool(true)], along: nil)["maxwidth"] == nil)
        #expect(FlexItem.resolved(["grow": .bool(true), "maxwidth": .number(80)], along: .horizontal)["maxwidth"] == .number(80))
    }

    @Test func pushesSiblingsApartWithAnEmptyGrowingDiv() throws {
        let gap = element("div", ["grow": .bool(true), "boxstyle": [14, 1, 15, 1, 16, 2, 0]])
        let stack = element("sn:row", ["spacing": .number(0)], [bar("red", 20, 10), gap, bar("blue", 20, 10)])
        let content = AnyView(NodeShape.view(of: stack)).frame(width: 200, height: 10, alignment: .topLeading).background(.white)
        let renderer = ImageRenderer(content: content)
        renderer.scale = 1
        let pixels = try Pixels(renderer)
        let isBlue = { (x: Int) in pixels.pixel(x, 5)[2] > 200 && pixels.pixel(x, 5)[0] < 100 }
        #expect(isBlue(190) && !isBlue(30))
        #expect(NodeShape.isGrowingGap(gap))
        #expect(!NodeShape.isGrowingGap(element("div", ["boxstyle": [14, 1]], [bar("red", 1, 1)])))
        #expect(!NodeShape.isGrowingGap(element("div", ["boxstyle": [14, 0]])))
    }

    private func text(_ value: String) -> Node {
        ids += 1
        return element("p", [:], [Node(id: ids, kind: .text, name: "", text: value)])
    }

    private func spacer() -> Node {
        element("div", ["grow": .bool(true), "boxstyle": [14, 1, 15, 1, 16, 2, 0]])
    }

    private func checkbox(_ label: Array<Node> = []) -> Node {
        element("label", [:], label + [element("input", ["type": .string("checkbox")])])
    }

    private func iconButton(_ attributes: [String: JSONValue] = [:]) -> Node {
        element("button", attributes, [element("sn-icon", ["name": .string("sf:xmark")])])
    }

    private func native(_ name: String, _ children: Array<Node>) -> LoweredStack.NativeChildren? {
        LoweredStack.nativeChildren(
            of: element(name, ["spacing": .number(8), "alignment": .string("center"), "boxitems": .string("native")], children))
    }

    @Test func stacksRowsOfTextsIconsFixedControlsAndSpacersNatively() {
        #expect(native("sn:row", [text("a"), spacer(), checkbox()])?.flexible == 1)
        #expect(native("sn:row", [element("sn-icon"), text("a"), spacer(), checkbox(), checkbox()])?.fixed == 2)
        #expect(native("sn:row", [spacer(), text("a"), spacer()])?.spacers == 2)
        #expect(native("sn:row", [text("a"), spacer(), text("b"), text("c")])?.flexible == 3)
        #expect(native("sn:row", [element("sn-icon"), text("a"), spacer(), iconButton(["variant": .string("plain")])])?.fixed == 1)
        #expect(native("sn:row", [text("a"), spacer(), checkbox([text("b")])]) == nil)
        #expect(native("sn:row", [text("a"), spacer(), element("button", [:], [text("b")])]) == nil)
        #expect(native("sn:row", [text("a"), spacer(), iconButton(["padding": .number(4)])]) == nil)
        #expect(native("sn:row", [text("a"), element("div", ["grow": .bool(true), "boxstyle": [14, 1, 16, 1, 16]])]) == nil)
        #expect(native("sn:row", [text("a"), element("div", ["boxstyle": [14, 1, 19, 1, 10]])]) == nil)
        #expect(native("sn:row", [element("p", ["testid": .string("a")], [Node(id: 0, kind: .text, name: "", text: "a")])])?.flexible == 1)
        #expect(native("sn:column", [text("a"), spacer()]) == nil)
        #expect(native("sn:column", [text("a"), checkbox()]) == nil)
    }

    @Test func splitsTheFreeSpaceBetweenAnEmptyGrowingDivAndAGrowingSibling() throws {
        let gap = element("div", ["grow": .bool(true), "boxstyle": [14, 1, 15, 1, 16, 2, 0]])
        let grower = element("sn:column", ["background": .string("blue"), "grow": .bool(true)], [bar("red", 20, 10)])
        let stack = element("sn:row", ["spacing": .number(0)], [gap, grower])
        #expect(try blues(in: stack, width: 200, height: 10, along: .horizontal) == 80)
    }
}
