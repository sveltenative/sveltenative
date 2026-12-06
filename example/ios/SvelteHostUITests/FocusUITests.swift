import XCTest

final class FocusUITests: UITestCase {
    func testMovesFocusBetweenFieldsByValue() {
        launch(["-resetStorage", "-catalog", "focus"])
        let result = host.staticTexts["focus-result"]
        let email = app.textFields["email-field"]
        let password = app.secureTextFields["password-field"]
        waitFor(email)
        XCTAssertEqual(result.label, "Focused: none")
        host.buttons["Edit email"].tap()
        XCTAssertTrue(result.waitForLabel("Focused: email"), "Setting focus didn't report email: \(result.label).")
        XCTAssertTrue(email.waitForFocus(), "Setting focus to email didn't focus the email field.")
        app.typeText("ada@example.com\n")
        XCTAssertTrue(result.waitForLabel("Focused: password"), "Return didn't move focus to the password: \(result.label).")
        XCTAssertTrue(password.waitForFocus(), "The password field didn't take focus.")
        XCTAssertEqual(email.value as? String, "ada@example.com")
        email.tap()
        XCTAssertTrue(result.waitForLabel("Focused: email"), "Tapping the email field didn't report it: \(result.label).")
        app.buttons["Done"].tap()
        XCTAssertTrue(result.waitForLabel("Focused: none"), "Clearing focus didn't report it: \(result.label).")
        XCTAssertFalse(app.keyboards.firstMatch.exists, "The keyboard stayed up after focus was cleared.")
    }

    func testReportsFocusChangesWithTheFieldsValue() {
        launch(["-resetStorage", "-catalog", "focus"])
        let result = host.staticTexts["follow-result"]
        let filter = app.textFields["filter-field"]
        waitFor(filter)
        filter.tap()
        XCTAssertTrue(result.waitForLabel("Focus changes: 1, last: 1"), "Focusing the filter didn't report its value: \(result.label).")
        app.textFields["email-field"].tap()
        XCTAssertTrue(result.waitForLabel("Focus changes: 2, last: none"), "Leaving the filter didn't report it: \(result.label).")
    }
}
