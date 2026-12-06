import XCTest

final class DismissalConfirmationUITests: UITestCase {
    func testAsksBeforeASwipeDiscardsAnEditedSheet() {
        launch(["-resetStorage", "-catalog", "dialog"])
        let outcome = host.staticTexts["draft-outcome"]
        let field = app.textFields["draft-field"]
        let title = host.navigationBars["New note"]
        let open = host.buttons["Write a note"]
        let discard = host.buttons["Discard"]
        waitFor(outcome)
        func dragDown() {
            title.xcui.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
                .press(
                    forDuration: 0.3, thenDragTo: app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.95)),
                    withVelocity: .slow, thenHoldForDuration: 0.3)
        }
        func reopen() {
            XCTAssertTrue(title.disappears(timeout: 5))
            sleep(1)
            open.tap()
            waitFor(field)
        }

        open.tap()
        waitFor(field)
        XCTAssertEqual(field.value as? String, "Buy milk")
        dragDown()
        if !discard.xcui.waitForExistence(timeout: 2) { dragDown() }
        waitFor(discard)
        XCTAssertTrue(host.staticTexts["Discard this note?"].exists)
        XCTAssertTrue(host.staticTexts["The note hasn't been saved."].exists)
        if host.buttons["Keep editing"].exists {
            host.buttons["Keep editing"].tap()
        } else {
            app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.1)).tap()
        }
        XCTAssertTrue(outcome.waitForLabel("kept"), outcome.label)
        XCTAssertTrue(discard.disappears(timeout: 5))
        XCTAssertTrue(title.exists)
        XCTAssertEqual(field.value as? String, "Buy milk")

        dragDown()
        waitFor(discard)
        discard.tap()
        XCTAssertTrue(outcome.waitForLabel("discarded"), outcome.label)
        reopen()
        XCTAssertNotEqual(field.value as? String, "Buy milk")

        dragDown()
        reopen()

        let top = title.xcui.frame.minY
        host.collectionViews.firstMatch.xcui.swipeUp()
        sleep(1)
        XCTAssertEqual(title.xcui.frame.minY, top, accuracy: 1, "the content scrolls instead of growing the sheet")
    }
}
