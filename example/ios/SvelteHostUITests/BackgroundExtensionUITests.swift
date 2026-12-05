import XCTest

final class BackgroundExtensionUITests: UITestCase {
    func testExtendsTheHeroImageUnderTheBars() throws {
        launch(["-resetStorage", "-catalog", "liquid-glass"])
        let logo = app.images["Svelte Native logo"]
        let bar = app.navigationBars.firstMatch
        waitFor(logo)
        waitFor(bar)
        sleep(1)
        let columns = (3...9).map { bar.frame.minX + bar.frame.width * CGFloat($0) / 10 }
        let pixels = try screenPixels(
            at: columns.flatMap { [CGPoint(x: $0, y: bar.frame.maxY + 8), CGPoint(x: $0, y: bar.frame.maxY - 8)] })
        let pairs = stride(from: 0, to: pixels.count, by: 2).map { (image: pixels[$0], under: pixels[$0 + 1]) }
        let isOrange = { (pixel: Array<Int>) in pixel[0] > 200 && pixel[2] < 180 }
        let colored = pairs.filter { isOrange($0.image) }
        XCTAssertFalse(colored.isEmpty, "The hero image has no orange pixel along its top edge: \(pairs.map(\.image)).")
        XCTAssertTrue(
            colored.contains { isOrange($0.under) },
            "The hero image isn't extended under the navigation bar: \(pairs.map(\.image)) below it, \(pairs.map(\.under)) under it.")
    }
}
