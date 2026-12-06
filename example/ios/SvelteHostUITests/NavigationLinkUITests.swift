import XCTest

final class NavigationLinkUITests: UITestCase {
    func testPushesAndPopsScreensFromLinkRows() {
        launch(["-resetStorage", "-catalog", "sn-stack"])
        let pears = host.buttons["Pears"]
        waitFor(pears)
        pears.tap()
        let detail = host.staticTexts["Pears are in season."]
        waitFor(detail)
        XCTAssertTrue(host.navigationBars["Pears"].exists)
        host.navigationBars.buttons["Fruits"].tap()
        XCTAssertTrue(detail.disappears())
        waitFor(host.buttons["Plums"])
        host.buttons["Plums"].tap()
        waitFor(host.staticTexts["Plums are in season."])
        host.navigationBars.buttons["Fruits"].tap()
        waitFor(pears)
        pears.tap()
        waitFor(detail)
    }

    func testFollowsLinksTwoScreensDeep() {
        launch(["-resetStorage", "-catalog", "sn-link"])
        let documents = host.buttons["Documents"]
        waitFor(documents)
        documents.tap()
        let archive = host.buttons["Archive"]
        waitFor(archive)
        archive.tap()
        waitFor(host.navigationBars["Documents archive"])
        host.navigationBars.buttons["Documents"].tap()
        waitFor(archive)
        host.navigationBars.buttons["Files"].tap()
        waitFor(host.buttons["Photos"])
        host.buttons["Photos"].tap()
        waitFor(host.navigationBars["Photos"])
    }
}
