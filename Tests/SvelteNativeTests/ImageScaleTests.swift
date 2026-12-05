import SwiftUI
import Testing

@testable import SvelteNative

@MainActor
struct ImageScaleTests {
    private func element(_ name: String, _ attributes: [String: JSONValue] = [:], _ children: Array<Node> = []) -> Node {
        let node = Node(id: 0, kind: .element, name: name, text: "")
        node.setOwnAttributes(attributes)
        node.children = children
        return node
    }

    private func height(_ node: Node) throws -> Int {
        try size(node).height
    }

    private func size(_ node: Node) throws -> (width: Int, height: Int) {
        let renderer = ImageRenderer(content: AnyView(NodeShape.view(of: node)).fixedSize())
        renderer.scale = 1
        let image = try #require(renderer.cgImage)
        return (image.width, image.height)
    }

    @Test func drawsALabelIconFromEachSource() throws {
        let iconOnly = ["variant": JSONValue.string("iconOnly")]
        let vector =
            #"{"viewBox":[0,0,24,24],"shapes":[{"d":"M0 0H24V24H0Z","fill":"black","stroke":"none","strokeWidth":0,"lineCap":"butt","lineJoin":"miter","fillRule":"nonzero","opacity":1,"transform":[1,0,0,1,0,0]}]}"#
        let empty = try size(element("sn-label", iconOnly))
        let symbol = try size(element("sn-label", iconOnly.merging(["name": .string("star.fill")]) { $1 }))
        let drawn = try size(element("sn-label", iconOnly.merging(["vector": .string(vector)]) { $1 }))
        let shape = element("sn:shape", ["width": .number(30), "height": .number(30)])
        let child = try size(element("sn-label", iconOnly, [element("sn-icon", [:], [shape])]))
        #expect(symbol.width > empty.width)
        #expect(drawn.width > empty.width)
        #expect(child.width >= 30)
        #expect(child.height >= 30)
    }

    @Test func drawsAVectorIconAsATemplateImageForBarsAndMenus() throws {
        let vector =
            #"{"viewBox":[0,0,24,24],"shapes":[{"d":"M0 0H24V24H0Z","fill":"black","stroke":"none","strokeWidth":0,"lineCap":"butt","lineJoin":"miter","fillRule":"nonzero","opacity":1,"transform":[1,0,0,1,0,0]}]}"#
        let image = try #require(IconImage.image(name: nil, vector: vector, size: 20))
        #expect(IconImage.image(name: "star", vector: vector, size: 20) == image)
        #expect(IconImage.image(key: "app:box", in: ["app:box": ["vector": .string(vector)]]) == image)
        #expect(IconImage.image(name: "star", vector: "{}", size: 20) == Image(systemName: "star"))
        #expect(IconImage.image(key: "app:none", in: ["app:box": ["vector": .string(vector)]]) == nil)
    }

    @Test func scalesSymbolsAndPassesTheScaleDown() throws {
        let star = ["name": JSONValue.string("star.fill")]
        let medium = try height(element("sn-icon", star))
        let small = try height(element("sn-icon", star.merging(["imagescale": .string("small")]) { $1 }))
        let large = try height(element("sn-icon", star.merging(["imagescale": .string("large")]) { $1 }))
        let inherited = try height(element("sn:row", ["imagescale": .string("large")], [element("sn-icon", star)]))
        #expect(small < medium)
        #expect(large > medium)
        #expect(inherited == large)
        let icon = ["name": JSONValue.string("star.fill"), "variant": .string("iconOnly")]
        let label = try height(element("sn-label", icon))
        let largeLabel = try height(element("sn-label", icon.merging(["imagescale": .string("large")]) { $1 }))
        #expect(largeLabel > label)
        #expect(Styles.imageScale("large") == .large)
        #expect(Styles.imageScale("huge") == nil)
    }
}
