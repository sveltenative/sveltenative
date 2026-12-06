import XCTest

final class OutlineUITests: UITestCase {
    func testExpandsAnOutlineAndSelectsANestedRow() {
        launch(["-resetStorage", "-catalog", "details"])
        let status = host.staticTexts["outline-status"]
        waitFor(status)
        XCTAssertEqual(status.label, "Selected: nothing, recents shown")
        XCTAssertFalse(host.staticTexts["Taxes"].exists)
        host.buttons["Documents"].firstMatch.tap()
        waitFor(host.staticTexts["Taxes"])
        host.buttons["Taxes"].firstMatch.tap()
        waitFor(host.staticTexts["2026.pdf"])
        host.staticTexts["2026.pdf"].tap()
        XCTAssertTrue(status.waitForLabel("Selected: 2026.pdf, recents shown"))

        let recent = host.staticTexts["Notes.txt"]
        XCTAssertTrue(recent.exists)
        host.buttons["Recents"].firstMatch.tap()
        XCTAssertTrue(recent.disappears())
        XCTAssertTrue(status.waitForLabel("Selected: 2026.pdf, recents hidden"))
    }
}
