import SwiftUI
import Testing

@testable import SvelteNative

@MainActor
struct MeshGradientTests {
    private func colors(_ names: Array<String>) -> JSONValue {
        .array(names.map { .string($0) })
    }

    private func pixels(_ fill: JSONValue, at points: Array<(Int, Int)>) throws -> Array<Array<Int>> {
        let node = Node(id: 1, kind: .element, name: "sn:shape", text: "")
        node.setOwnAttributes(["background": fill, "width": .number(40), "height": .number(40)])
        let renderer = ImageRenderer(content: AnyView(NodeShape.view(of: node)).background(.black))
        renderer.scale = 1
        let pixels = try Pixels(renderer)
        return points.map { x, y in
            pixels.pixel(x, pixels.height - 1 - y)
        }
    }

    @Test func spreadsThePointsEvenlyByDefault() {
        #expect(Palette.meshPoints(nil, width: 3, height: 2) == [[0, 0], [0.5, 0], [1, 0], [0, 1], [0.5, 1], [1, 1]])
        let custom: JSONValue = .array([[0, 0], [1, 0], [0.2, 1], [1, 1]].map { .array($0.map { .number($0) }) })
        #expect(Palette.meshPoints(custom, width: 2, height: 2) == [[0, 0], [1, 0], [0.2, 1], [1, 1]])
        #expect(Palette.meshPoints(.array([.array([.number(0), .number(0)])]), width: 2, height: 2) == nil)
        #expect(Palette.meshPoints(.array([.string("x"), .string("y"), .string("z"), .string("w")]), width: 2, height: 2) == nil)
    }

    @Test func readsAMeshFromItsColorsAndWidth() {
        #expect(Palette.style(.object(["mesh": colors(Array(repeating: "red", count: 9)), "width": .number(3)])) != nil)
        #expect(
            Palette.style(.object(["mesh": colors(Array(repeating: "red", count: 6)), "width": .number(3), "height": .number(2)])) != nil)
        #expect(Palette.style(.object(["mesh": colors(Array(repeating: "red", count: 8)), "width": .number(3)])) == nil)
        #expect(
            Palette.style(.object(["mesh": colors(Array(repeating: "red", count: 9)), "width": .number(3), "height": .number(2)])) == nil)
        #expect(Palette.style(.object(["mesh": colors(["red", "blue"]), "width": .number(1)])) == nil)
        #expect(Palette.style(.object(["mesh": colors(["red", "blue", "nope", "red"]), "width": .number(2)])) == nil)
        #expect(Palette.style(.object(["mesh": colors(["red", "blue", "red", "blue"])])) == nil)
    }

    @Test func blendsTheColorsOfAMeshAcrossTheShape() throws {
        var names = Array(repeating: "#ffffff", count: 9)
        names[4] = "#ff0000"
        let samples = try pixels(.object(["mesh": colors(names), "width": .number(3)]), at: [(20, 20), (1, 1), (38, 38)])
        #expect(samples[0][0] > 200 && samples[0][1] < 80 && samples[0][2] < 80, "\(samples[0])")
        for corner in samples.dropFirst() { #expect(corner[0] > 200 && corner[1] > 200 && corner[2] > 200, "\(corner)") }
        let split = try pixels(
            .object(["mesh": colors(["#ff0000", "#0000ff", "#ff0000", "#0000ff"]), "width": .number(2), "smooth": .bool(false)]),
            at: [(2, 20), (37, 20)])
        #expect(split[0][0] > 200 && split[0][2] < 60, "\(split[0])")
        #expect(split[1][2] > 200 && split[1][0] < 60, "\(split[1])")
    }
}
