import XCTest

final class EnvironmentUITests: UITestCase {
    func testOverridesTheEnvironmentForASubtree() {
        tab("Playground")
        let section = host.buttons["Environment"]
        scroll(to: section, attempts: 12)
        section.tap()
        let large = host.staticTexts["large-text"]
        scroll(to: large)
        waitFor(large)
        XCTAssertGreaterThan(large.xcui.frame.height, host.staticTexts["regular-text"].xcui.frame.height * 1.5)
        XCTAssertTrue(host.staticTexts["This card always uses dark mode"].exists)
        let glass = host.images["glass-eraser"]
        scroll(to: glass)
        XCTAssertTrue(glass.exists)
        host.buttons["Tap for a success haptic"].tap()
        attachScreenshot("environment")
    }
}
