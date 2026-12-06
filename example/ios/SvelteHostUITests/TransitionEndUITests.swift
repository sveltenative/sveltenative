import XCTest

final class TransitionEndUITests: UITestCase {
    func testReportsWhenATransitionAndAnAnimationFinish() {
        launch(["-resetStorage", "-catalog", "animation"])
        let status = host.staticTexts["note-status"]
        waitFor(status)
        XCTAssertEqual(status.label, "The note is hidden.")
        host.buttons["Show the note"].tap()
        XCTAssertTrue(host.staticTexts["The note finished sliding in."].appears())
        host.buttons["Hide the note"].tap()
        XCTAssertTrue(host.staticTexts["The note finished fading out."].appears())
        XCTAssertFalse(host.staticTexts["This note slides in and fades out."].exists)

        let badge = host.staticTexts["badge-status"]
        XCTAssertEqual(badge.label, "The badge is hidden.")
        host.buttons["Show the badge"].tap()
        XCTAssertTrue(host.staticTexts["The badge started growing in."].appears())
        host.buttons["Hide the badge"].tap()
        XCTAssertTrue(host.staticTexts["The badge started shrinking away."].appears())

        let grow = host.buttons["Grow the cards"]
        if !grow.xcui.isHittable { app.swipeUp() }
        XCTAssertTrue(grow.xcui.waitForHittable())
        grow.tap()
        XCTAssertTrue(host.staticTexts["The cards finished growing."].appears())
    }
}
