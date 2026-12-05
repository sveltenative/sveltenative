import SwiftUI
import Testing

@testable import SvelteNative

@MainActor
struct SafeAreaBarTests {
    private func element(_ name: String, _ attributes: [String: JSONValue] = [:], _ children: Array<Node> = []) -> Node {
        let node = Node(id: 0, kind: .element, name: name, text: "")
        node.setOwnAttributes(attributes)
        node.children = children
        return node
    }

    private func redLength(edge: String) throws -> Int {
        let across = edge == "top" || edge == "bottom"
        let content = element(
            "sn:shape", ["background": .string("#ff0000"), "maxwidth": .string("infinity"), "maxheight": .string("infinity")])
        let bar = element(
            "sn-bar", ["edge": .string(edge), "spacing": .number(0)],
            [element("sn:shape", ["background": .string("#0000ff"), across ? "height" : "width": .number(30)])])
        let parent = element(
            "sn:column", ["width": .number(across ? 40 : 100), "height": .number(across ? 100 : 40)], [content, bar])
        let renderer = ImageRenderer(content: AnyView(NodeShape.view(of: parent)).background(Color.white))
        renderer.scale = 1
        let pixels = try Pixels(renderer)
        var length = 0
        for step in 0..<(across ? pixels.height : pixels.width) {
            let pixel = across ? pixels.pixel(pixels.width / 2, step) : pixels.pixel(step, pixels.height / 2)
            if pixel[0] > 200, pixel[2] < 60 { length += 1 }
        }
        return length
    }

    @Test func keepsBarsOutOfTheContent() {
        let bar = element("sn-bar")
        let card = element("sn:column", [:], [element("span"), bar])
        #expect(card.renderedChildren.map(\.name) == ["span"])
        #expect(card.attachment("sn-bar") === bar)
        #expect(ModifierSet.byAttachment["sn-bar"] == .safeArea)
    }

    @Test func insetsTheContentForABarOnEachEdge() throws {
        for edge in ["top", "bottom", "leading", "trailing"] {
            #expect(try redLength(edge: edge) == 70, "\(edge)")
        }
    }

    private func padded(_ attributes: [String: JSONValue], row: Int = 18) throws -> Array<Int> {
        let red = element("rect", ["width": .number(40), "height": .number(40), "fill": .string("#ff0000")])
        let rect = element("svg", attributes.merging(["width": .number(40), "height": .number(40)]) { $1 }, [red])
        let content = VStack { AnyView(NodeShape.view(of: rect)) }.safeAreaPadding(.top, 20).background(Color.white)
        let renderer = ImageRenderer(content: content)
        renderer.scale = 1
        let pixels = try Pixels(renderer)
        return pixels.pixel(pixels.width / 2, row)
    }

    @Test func keepsTheContentInPlaceWithTheBackgroundExtension() throws {
        #expect(try padded([:]) == [255, 255, 255, 255])
        for attributes: [String: JSONValue] in [[:], ["backgroundextensioneffect": .bool(true)]] {
            let inside = try padded(attributes, row: 40)
            #expect(inside[0] > 220 && inside[1] < 90 && inside[2] < 90, "\(attributes): \(inside)")
        }
    }
}
