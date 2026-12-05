import SwiftUI
import Testing

@testable import SvelteNative

@MainActor
struct ClippedTests {
    private func pixel(_ attributes: [String: JSONValue], at point: (Int, Int)) throws -> Array<Int> {
        let child = Node(id: 2, kind: .element, name: "sn:shape", text: "")
        child.setOwnAttributes(["background": .string("#ff0000"), "width": .number(20), "height": .number(20), "scale": .number(2)])
        let parent = Node(id: 1, kind: .element, name: "sn:column", text: "")
        parent.setOwnAttributes(attributes.merging(["width": .number(20), "height": .number(20)]) { $1 })
        parent.children = [child]
        let renderer = ImageRenderer(content: AnyView(NodeShape.view(of: parent)).padding(20).background(Color.white))
        renderer.scale = 1
        return try Pixels(renderer).pixel(point.0, point.1)
    }

    @Test func cutsAScaledChildAtTheFrameOnlyWhenClipped() throws {
        let overflow = try pixel([:], at: (15, 15))
        let inside = try pixel(["clipped": .bool(true)], at: (30, 30))
        let cut = try pixel(["clipped": .bool(true)], at: (15, 15))
        let unset = try pixel(["clipped": .bool(false)], at: (15, 15))
        #expect(overflow[0] > 220 && overflow[1] < 40)
        #expect(inside[0] > 220 && inside[1] < 40)
        #expect(cut[0] > 220 && cut[1] > 220)
        #expect(unset[0] > 220 && unset[1] < 40)
    }

    @Test func keepsTheRadiusShapeForBoxShadowsWhenClipped() {
        let shape = Effects.BoxShape(["clipped": .bool(true), "radius": .number(8)])
        guard case let .rounded(corners, _) = shape else {
            Issue.record("Expected a rounded box shape, got \(shape).")
            return
        }
        #expect(corners.topLeading == 8)
    }
}
