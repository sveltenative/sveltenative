import SwiftUI
import Testing

@testable import SvelteNative

@MainActor
struct ObjectPositionTests {
    private func pixels(fit: String) throws -> Pixels {
        let image = Node(id: 1, kind: .element, name: "img", text: "")
        image.setOwnAttributes(["fit": .string(fit), "width": .number(40), "height": .number(10)])
        let item = VStack(spacing: 0) {
            Color.red
            Color.blue
        }
        .aspectRatio(1, contentMode: .fill)
        .modifier(BoxItem(node: image))
        let renderer = ImageRenderer(content: item.frame(width: 40, height: 10).clipped())
        renderer.scale = 1
        return try Pixels(renderer)
    }

    @Test func centersAnImageThatOverflowsItsBoxLikeObjectPositionDoes() throws {
        let cover = try pixels(fit: "fill")
        #expect(cover.pixel(20, 1)[0] > 200)
        #expect(cover.pixel(20, 8)[2] > 200)
        let tiled = try pixels(fit: "tile")
        #expect(tiled.pixel(20, 8)[0] > 200)
    }
}
