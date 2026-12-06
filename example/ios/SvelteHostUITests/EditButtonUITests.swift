import XCTest

final class EditButtonUITests: UITestCase {
    func testTurnsEditModeOnAndOffFromTheToolbar() {
        launch(["-resetStorage", "-catalog", "sn-edit-button"])
        let status = host.staticTexts["edit-status"]
        waitFor(host.staticTexts["The Iliad"])
        XCTAssertEqual(status.label, "Not editing")
        let edit = host.navigationBars.buttons["Edit"]
        waitFor(edit)
        edit.tap()
        XCTAssertTrue(status.waitForLabel("Editing"), "The list didn't report edit mode: \(status.label).")
        let minus = host.images.matching(identifier: "minus.circle.fill").firstMatch
        XCTAssertTrue(minus.appears(), "The rows don't show their delete controls.")
        minus.tap()
        host.buttons["Delete"].firstMatch.tap()
        XCTAssertTrue(host.staticTexts["The Iliad"].disappears())
        let done = host.navigationBars.buttons["Done"]
        waitFor(done)
        done.tap()
        XCTAssertTrue(status.waitForLabel("Not editing"), "The list didn't leave edit mode: \(status.label).")
        XCTAssertTrue(host.navigationBars.buttons["Edit"].appears())
    }

    func testTurnsEditModeOnFromAToolbarBesideTheList() {
        launch(["-resetStorage", "-catalog", "sn-list"])
        waitFor(host.staticTexts["Write"])
        let edit = host.navigationBars.buttons["Edit"]
        waitFor(edit)
        edit.tap()
        XCTAssertTrue(
            host.images.matching(identifier: "minus.circle.fill").firstMatch.appears(), "The rows don't show their delete controls.")
        XCTAssertTrue(host.navigationBars.buttons["Done"].appears())
    }
}
