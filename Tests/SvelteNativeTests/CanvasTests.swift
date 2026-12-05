import SwiftUI
import Testing

@testable import SvelteNative

@MainActor
struct CanvasTests {
    private func element(_ name: String, _ attributes: [String: JSONValue] = [:], _ children: Array<Node> = []) -> Node {
        let node = Node(id: 0, kind: .element, name: name, text: "")
        node.setOwnAttributes(attributes)
        node.children = children
        return node
    }

    private func bitmap(_ node: Node) throws -> Pixels {
        let renderer = ImageRenderer(content: VectorGraphic(node: node).background(.white))
        renderer.scale = 1
        return try Pixels(renderer)
    }

    private func isRed(_ pixel: Array<Int>) -> Bool {
        pixel[0] > 200 && pixel[1] < 100 && pixel[2] < 100
    }

    @Test func drawsRectsCirclesAndGroupedPaths() throws {
        let shapes = [
            element("rect", ["x": .number(10), "y": .number(10), "width": .number(30), "height": .number(20), "fill": .string("red")]),
            element(
                "circle",
                [
                    "cx": .number(70), "cy": .number(60), "r": .number(20), "fill": .string("none"), "stroke": .string("blue"),
                    "stroke-width": .number(4),
                ]),
            element("g", ["fill": .string("green")], [element("path", ["d": .string("M10 70 L40 70 L25 95 Z")])]),
        ]
        let image = try bitmap(element("svg", ["width": .number(100), "height": .number(100)], shapes))
        #expect(isRed(image.pixel(25, 20)))
        #expect(image.pixel(50, 60)[2] > 200)
        #expect(image.pixel(70, 60) == [255, 255, 255, 255])
        #expect(image.pixel(25, 78)[1] > image.pixel(25, 78)[0] + 50)
    }

    @Test func drawsFiveHundredCirclesInOneSVG() throws {
        var circles: Array<Node> = []
        for index in 0..<500 {
            let attributes: [String: JSONValue] = [
                "cx": .number(Double(index % 25) * 8 + 4), "cy": .number(Double(index / 25) * 8 + 4), "r": .number(3),
                "fill": .string(index.isMultiple(of: 2) ? "red" : "blue"),
            ]
            circles.append(element("circle", attributes))
        }
        let image = try bitmap(element("svg", ["width": .number(200), "height": .number(160)], circles))
        #expect(isRed(image.pixel(4, 4)))
        #expect(image.pixel(12, 4)[2] > 200)
        #expect(image.pixel(196, 156)[2] > 200)
        #expect(image.pixel(8, 8) == [255, 255, 255, 255])
    }

    @Test func scalesItsViewBoxToFitTheFrame() throws {
        let square = element("rect", ["width": .number(5), "height": .number(5), "fill": .string("red")])
        let image = try bitmap(element("svg", ["width": .number(100), "height": .number(100), "viewBox": .string("0 0 10 10")], [square]))
        #expect(isRed(image.pixel(45, 45)))
        #expect(image.pixel(55, 55) == [255, 255, 255, 255])
    }
}
