import XCTest

final class CanvasUITests: UITestCase {
    func testDrawsFiveHundredCirclesOnOneCanvas() throws {
        launch(["-resetStorage", "-catalog", "svg"])
        let canvas = app.images["A sunflower made of 500 dots"]
        waitFor(canvas)
        XCTAssertEqual(canvas.frame.height, 260, accuracy: 1)
        let image = try XCTUnwrap(canvas.screenshot().image.cgImage)
        var data = Array(repeating: UInt8(0), count: image.width * image.height * 4)
        let context = try XCTUnwrap(
            CGContext(
                data: &data, width: image.width, height: image.height, bitsPerComponent: 8, bytesPerRow: image.width * 4,
                space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
        context.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
        var hues = Set<Int>()
        for offset in stride(from: 0, to: data.count, by: 4) {
            let channels = data[offset..<offset + 3].map(Int.init)
            guard let high = channels.max(), let low = channels.min(), high - low > 80 else { continue }
            hues.insert(channels.firstIndex(of: high) ?? 0)
        }
        XCTAssertEqual(hues.count, 3, "The canvas didn't draw dots across the hue wheel.")
    }

    func testHidesUnnamedIconsFromVoiceOverAndLabelsNamedOnes() {
        launch(["-resetStorage", "-catalog", "icons"])
        waitFor(app.staticTexts["labeled"])
        XCTAssertTrue(app.images["Favorite"].exists, "The icon with aria-label isn't an image with that label")
        XCTAssertTrue(app.images["Notifications"].exists, "The icon with a title isn't an image with that label")
        let findings = audit("icons")
        XCTAssertTrue(findings.isEmpty, findings.joined(separator: "\n"))
    }
}
