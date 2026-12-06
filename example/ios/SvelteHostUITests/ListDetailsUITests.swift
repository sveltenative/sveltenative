import XCTest

final class ListDetailsUITests: UITestCase {
    func testSwipesFromBothEdgesAndRevealsWithoutAFullSwipe() {
        launch(["-resetStorage", "-catalog", "sn-swipe-actions"])
        let row = host.staticTexts["Lunch?"]
        waitFor(row)
        row.xcui.swipeRight()
        let flag = host.buttons["Flag"]
        XCTAssertTrue(flag.appears(), app.debugDescription)
        flag.tap()
        XCTAssertTrue(host.images["Flagged"].appears())
        row.xcui.swipeLeft(velocity: .fast)
        let delete = host.buttons["Delete"]
        XCTAssertTrue(delete.appears(), app.debugDescription)
        XCTAssertTrue(row.exists)
        delete.tap()
        XCTAssertTrue(row.disappears())
        XCTAssertTrue(host.staticTexts["Invoice"].exists)
    }

    func testSkipsARowThatCantBeSelected() {
        launch(["-resetStorage", "-catalog", "list-rows"])
        let selected = host.staticTexts["selected"]
        waitFor(selected)
        host.staticTexts["Second"].tap()
        XCTAssertTrue(selected.waitForLabel("Selected: Second"), selected.label)
        host.staticTexts["Pinned"].tap()
        RunLoop.current.run(until: .now.addingTimeInterval(1))
        XCTAssertEqual(selected.label, "Selected: Second")
    }

    func testAddsFromSectionActions() {
        launch(["-resetStorage", "-catalog", "sn-section-actions"])
        let add = host.buttons["Add a vegetable"]
        waitFor(add)
        add.tap()
        XCTAssertTrue(host.staticTexts["Vegetable 2"].appears())
    }

    func testRunsATabSectionActionFromTheSidebar() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad, "the sidebar only shows on iPad")
        launch(["-catalog", "sn-tab-group"])
        let added = host.staticTexts["collections-added"]
        waitFor(added)
        let action = host.cells["New collection"].firstMatch
        XCTAssertTrue(action.appears(), app.debugDescription)
        action.tap()
        XCTAssertTrue(added.waitForLabel("Added: 1"), added.label)
    }
}
