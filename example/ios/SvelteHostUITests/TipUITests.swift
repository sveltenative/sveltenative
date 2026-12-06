import XCTest

final class TipUITests: UITestCase {
    func testShowsATipUntilTheUserClosesIt() {
        launch(["-resetStorage", "-catalog", "ios:tip"])
        let title = host.staticTexts["Save favorites"]
        waitFor(title)
        host.buttons["Learn more"].tap()
        XCTAssertTrue(host.staticTexts["tip-action"].waitForLabel("Action: learn"))
        host.buttons["Close"].firstMatch.tap()
        XCTAssertTrue(title.disappears())

        launch(["-catalog", "ios:tip"])
        waitFor(host.staticTexts["tip-action"])
        XCTAssertFalse(title.appears(timeout: 2))
    }

    func testRetiresATipOnceTheUserDoesWhatItSuggests() {
        launch(["-resetStorage", "-catalog", "ios:tip"])
        let title = host.staticTexts["Save favorites"]
        waitFor(title)
        host.buttons["Save to favorites"].tap()
        XCTAssertTrue(title.disappears())
    }

    func testPointsAPopoverTipAtAnElement() {
        launch(["-resetStorage", "-catalog", "tips"])
        waitFor(host.staticTexts["Share a page"])
        host.buttons["Maybe later"].tap()
        XCTAssertTrue(host.staticTexts["popover-tip-action"].waitForLabel("Action: later"))
    }
}
