import XCTest

final class TransitionEndUITests: UITestCase {
    func testReportsWhenATransitionAndAnAnimationFinish() {
        launch(["-resetStorage", "-catalog", "animation"])
        let status = app.staticTexts["note-status"]
        waitFor(status)
        XCTAssertEqual(status.label, "The note is hidden.")
        app.buttons["Show the note"].tap()
        XCTAssertTrue(app.staticTexts["The note finished sliding in."].appears())
        app.buttons["Hide the note"].tap()
        XCTAssertTrue(app.staticTexts["The note finished fading out."].appears())
        XCTAssertFalse(app.staticTexts["This note slides in and fades out."].exists)

        let badge = app.staticTexts["badge-status"]
        XCTAssertEqual(badge.label, "The badge is hidden.")
        app.buttons["Show the badge"].tap()
        XCTAssertTrue(app.staticTexts["The badge started growing in."].appears())
        app.buttons["Hide the badge"].tap()
        XCTAssertTrue(app.staticTexts["The badge started shrinking away."].appears())

        let grow = app.buttons["Grow the cards"]
        if !grow.isHittable { app.swipeUp() }
        XCTAssertTrue(grow.waitForHittable())
        grow.tap()
        XCTAssertTrue(app.staticTexts["The cards finished growing."].appears())
    }
}
