import SwiftUI
import Testing

@testable import SvelteNative

@MainActor
struct ColorFilterTests {
    private func pixel(_ attributes: [String: JSONValue], fill: String = "#ff0000", backdrop: Color? = .white) throws -> Array<Int> {
        let node = Node(id: 1, kind: .element, name: "sn:shape", text: "")
        node.setOwnAttributes(attributes.merging(["background": .string(fill), "width": .number(20), "height": .number(20)]) { $1 })
        let content = AnyView(NodeShape.view(of: node))
        let renderer = ImageRenderer(content: content.background(backdrop ?? .clear))
        renderer.scale = 1
        let pixels = try Pixels(renderer)
        return pixels.pixel(pixels.width / 2, pixels.height / 2)
    }

    @Test func leavesColorsAloneByDefault() throws {
        let red = try pixel([:])
        #expect(red[0] > 220 && red[1] < 60 && red[2] < 60)
    }

    @Test func drainsColorWithGrayscaleAndSaturation() throws {
        for attributes: [String: JSONValue] in [
            ["grayscale": .number(1)], ["grayscale": .bool(true)], ["saturation": .number(0)],
        ] {
            let gray = try pixel(attributes)
            #expect(abs(gray[0] - gray[1]) < 12 && abs(gray[1] - gray[2]) < 12, "\(attributes)")
        }
        let half = try pixel(["grayscale": .number(0.5)])
        #expect(half[0] < 220 && half[0] > half[1] + 40 && half[1] > 10)
    }

    @Test func flattensContrastTowardGray() throws {
        let flat = try pixel(["contrast": .number(0)])
        #expect(abs(flat[0] - flat[1]) < 12 && flat[0] > 90 && flat[0] < 170)
    }

    @Test func rotatesTheHue() throws {
        let rotated = try pixel(["huerotation": .number(120)])
        #expect(rotated[1] > rotated[0] && rotated[1] > rotated[2])
    }

    @Test func invertsColors() throws {
        let cyan = try pixel(["colorinvert": .bool(true)])
        #expect(cyan[0] < 60 && cyan[1] > 200 && cyan[2] > 200)
        let red = try pixel(["colorinvert": .bool(false)])
        #expect(red[0] > 220 && red[1] < 60)
    }

    @Test func turnsLuminanceIntoAlpha() throws {
        let white = try pixel(["luminancetoalpha": .bool(true)], fill: "#ffffff", backdrop: nil)
        let gray = try pixel(["luminancetoalpha": .bool(true)], fill: "#808080", backdrop: nil)
        let black = try pixel(["luminancetoalpha": .bool(true)], fill: "#000000", backdrop: nil)
        #expect(white == [0, 0, 0, 255])
        #expect(gray[0] == 0 && gray[3] > 90 && gray[3] < 170)
        #expect(black[3] < 30)
    }
}
