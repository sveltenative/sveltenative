import XCTest

final class PresentUITests: UITestCase {
    func testPresentsAndClosesStackedDialogs() {
        launch(["-resetStorage", "-catalog", "present"])
        let status = host.staticTexts["present-status"]
        waitFor(status)
        XCTAssertEqual(status.label, "No dialog has closed yet.")
        let outside = app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.2))

        host.buttons["Discard the draft"].tap()
        let title = host.staticTexts["Discard this draft?"]
        XCTAssertTrue(title.appears())
        outside.tap()
        XCTAssertTrue(host.staticTexts["The discard dialog closed."].appears())
        XCTAssertFalse(title.exists)

        host.buttons["Rename the list"].tap()
        let field = app.textFields["rename-field"]
        XCTAssertTrue(field.appears())
        outside.tap()
        XCTAssertTrue(field.exists)
        XCTAssertEqual(status.label, "The discard dialog closed.")

        field.tap()
        let done = app.toolbars.buttons["Done"]
        XCTAssertTrue(done.appears())
        done.tap()
        XCTAssertTrue(app.keyboards.firstMatch.disappears())

        host.buttons["Cancel"].tap()
        XCTAssertTrue(host.staticTexts["Discard the new name?"].appears())
        host.buttons["Keep the new name"].tap()
        XCTAssertTrue(host.staticTexts["Discard the new name?"].disappears())
        XCTAssertTrue(field.exists)

        host.buttons["Cancel"].tap()
        host.buttons["Discard it"].tap()
        XCTAssertTrue(host.staticTexts["The rename dialog closed."].appears())
        XCTAssertFalse(field.exists)
        XCTAssertFalse(host.staticTexts["Tapping outside doesn't close this dialog."].exists)
    }
}
