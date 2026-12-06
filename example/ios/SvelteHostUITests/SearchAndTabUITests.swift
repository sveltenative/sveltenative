import XCTest

final class SearchAndTabUITests: UITestCase {
    func testWaitsForTypingToStopBeforeSearching() {
        launch(["-resetStorage", "-catalog", "sn-search"])
        let count = host.staticTexts["search-count"]
        waitFor(count)
        XCTAssertEqual(count.label, "Searches: 0")
        let search = app.searchFields["Fruits"]
        if !search.waitForHittable(timeout: 2) { count.xcui.swipeDown() }
        XCTAssertTrue(search.waitForHittable())
        search.tap()
        search.typeText("ap")
        XCTAssertEqual(count.label, "Searches: 0")
        XCTAssertTrue(host.staticTexts["Searches: 1"].appears())
        XCTAssertTrue(host.staticTexts["Apple"].exists)
        XCTAssertFalse(host.staticTexts["Banana"].exists)
        XCTAssertFalse(host.staticTexts["Searches: 2"].appears(timeout: 2))
    }

    func testKeepsTheSelectedTabWhenATabIsInsertedBeforeIt() {
        launch(["-resetStorage", "-catalog", "sn-tab"])
        let archive = host.tabBars.buttons["Archive"].exists ? host.tabBars.buttons["Archive"] : host.buttons["Archive"].firstMatch
        waitFor(archive)
        archive.tap()
        let add = host.buttons["Add a Drafts tab"]
        waitFor(add)
        add.tap()
        XCTAssertTrue(add.disappears())
        XCTAssertTrue(host.staticTexts["Nothing archived"].exists)
        XCTAssertFalse(host.buttons["Mark all as read"].exists)
        XCTAssertTrue(host.buttons["Drafts"].firstMatch.exists)
    }
}
