import XCTest

final class NavigationUITests: UITestCase {
    func testOpensDeepLinksAndNoticesReturns() throws {
        tab("Playground")
        waitFor(host.staticTexts["Counter"])
        XCUIDevice.shared.press(.home)
        XCTAssertTrue(app.wait(for: .runningBackground, timeout: 5))
        app.activate()
        waitFor(host.staticTexts["Welcome back. You've come back once."])

        app.open(try XCTUnwrap(URL(string: "sveltehost://todos/2")))
        waitFor(host.navigationBars["Render Svelte with SwiftUI"])
        XCTAssertTrue(host.tabBars.buttons["To-dos"].isSelected)
        host.navigationBars.buttons.firstMatch.tap()
        waitFor(host.switches["Render Svelte with SwiftUI"])

        app.terminate()
        app.open(try XCTUnwrap(URL(string: "sveltehost://todos/2")))
        waitFor(host.navigationBars["Render Svelte with SwiftUI"])
    }

    func testNavigatesWithToolbarsAndPages() {
        XCTAssertEqual(host.tabBars.buttons["To-dos"].value as? String, "1 item")
        tab("Playground")
        let section = host.buttons["Navigation"]
        scroll(to: section)
        section.tap()
        let open = host.buttons["Open a screen with toolbars"]
        let carousel = host.collectionViews["carousel"]
        scroll(to: carousel, attempts: 3)
        waitFor(carousel.staticTexts["First"])
        carousel.xcui.swipeLeft()
        XCTAssertTrue(host.pageIndicators["carousel"].appears(timeout: 5))
        XCTAssertTrue(carousel.staticTexts["Second"].appears(timeout: 5))
        XCTAssertEqual(host.pageIndicators["carousel"].value as? String, "page 2 of 3")
        attachScreenshot("page carousel")
        carousel.xcui.swipeLeft()
        XCTAssertTrue(carousel.staticTexts["Third"].appears(timeout: 5))
        carousel.xcui.swipeRight()
        carousel.xcui.swipeRight()
        XCTAssertTrue(carousel.staticTexts["First"].appears(timeout: 5))

        open.tap()
        let page = host.staticTexts["page"]
        waitFor(page)
        XCTAssertTrue(host.navigationBars["Toolbars"].staticTexts["Items in every placement"].exists)
        XCTAssertFalse(host.tabBars.buttons["Playground"].xcui.isHittable, "the tab bar covers the bottom toolbar")
        host.buttons["Next page"].tap()
        host.buttons["Next page"].tap()
        host.buttons["Next page"].tap()
        XCTAssertEqual(page.label, "Page 3 of 3")
        host.buttons["Previous page"].tap()
        XCTAssertEqual(page.label, "Page 2 of 3")

        let action = host.staticTexts["bar-action"]
        app.buttons["toolbar-menu"].tap()
        host.buttons["Rename"].tap()
        XCTAssertEqual(action.label, "Last action: Rename")
        app.buttons.matching(NSPredicate(format: "identifier ENDSWITH %@", "OverflowBarButtonItem")).firstMatch.tap()
        host.buttons["Pin"].tap()
        XCTAssertEqual(action.label, "Last action: Pin")
        XCTAssertTrue(host.buttons["Pin"].disappears(timeout: 5))
        attachScreenshot("toolbars")

        flip(host.switches["Hide the navigation bar"])
        XCTAssertTrue(host.navigationBars["Toolbars"].disappears(timeout: 5))
        attachScreenshot("hidden navigation bar")
        flip(host.switches["Hide the navigation bar"])
        waitFor(host.navigationBars["Toolbars"])
        flip(host.switches["Hide the back button"])
        XCTAssertTrue(host.navigationBars["Toolbars"].buttons["BackButton"].disappears(timeout: 5))
        flip(host.switches["Color the navigation bar"])
        attachScreenshot("colored navigation bar without a back button")
        flip(host.switches["Hide the back button"])
        waitFor(host.navigationBars["Toolbars"].buttons["BackButton"])
        flip(host.switches["Hide the tab bar"])
        XCTAssertTrue(host.tabBars.buttons["Playground"].xcui.waitForHittable())

        host.navigationBars["Toolbars"].buttons["BackButton"].tap()
        waitFor(open)
        XCTAssertFalse(host.navigationBars["Toolbars"].exists)
    }

    func testSearchesWithTokensAndSuggestions() {
        tab("Playground")
        let section = host.buttons["Navigation"]
        scroll(to: section)
        section.tap()
        let open = host.buttons["Open a search screen"]
        scroll(to: open)
        open.tap()
        let state = host.staticTexts["search-state"]
        waitFor(state)
        XCTAssertEqual(state.label, "Not searching · No search yet")
        let search = app.searchFields["Fruits and vegetables"]
        search.tap()
        XCTAssertTrue(state.label.hasPrefix("Searching"), state.label)
        attachScreenshot("suggested tokens")
        app.buttons["Vegetable"].firstMatch.tap()
        waitFor(host.staticTexts["Carrot"])
        XCTAssertEqual(state.label, "Searching · Last search: Vegetable", "picking a suggestion submits the search")
        XCTAssertFalse(host.staticTexts["Apple"].exists)
        search.typeText("le")
        attachScreenshot("completions")
        app.buttons["Lettuce"].firstMatch.tap()
        XCTAssertTrue((search.value as? String)?.hasSuffix("Lettuce") == true, "\(search.value ?? "")")
        search.typeText("\n")
        XCTAssertEqual(state.label, "Searching · Last search: Vegetable Lettuce")
        attachScreenshot("submitted search")
        search.buttons["Clear text"].tap()
        waitFor(host.buttons["Vegetable"])
        XCTAssertTrue(host.buttons["Fruit"].exists, "clearing the field removes the token too")
        cancelSearch()
        waitFor(host.staticTexts["Apple"])
        XCTAssertTrue(state.waitForLabel("Not searching · Last search: Vegetable Lettuce"), state.label)
    }

    func testShowsTabSectionsInTheSidebar() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad, "the sidebar only shows on iPad")
        let tabBar = host.otherElements.containing(.button, identifier: "ToggleSideBar").firstMatch
        waitFor(tabBar.buttons["Examples"])
        attachScreenshot("tab bar with a section")
        host.buttons["ToggleSideBar"].firstMatch.tap()
        let playground = host.cells.containing(.staticText, identifier: "Playground").firstMatch
        waitFor(playground)
        XCTAssertTrue(host.staticTexts["Examples"].exists)
        attachScreenshot("sidebar")
        playground.tap()
        waitFor(host.navigationBars["Playground"])
        XCTAssertTrue(tabBar.buttons["Examples"].firstMatch.isSelected)
    }

    func testBrowsesASplitView() {
        let isPad = UIDevice.current.userInterfaceIdiom == .pad
        tab("Playground")
        let section = host.buttons["Navigation"]
        scroll(to: section)
        section.tap()
        let open = host.buttons["Open a split view"]
        scroll(to: open, attempts: 3)
        open.tap()

        let showSidebar = host.buttons["Show Sidebar"]
        if isPad {
            waitFor(host.staticTexts["No mailbox selected"])
            XCTAssertEqual(host.staticTexts["split-state"].label, "doubleColumn sidebar")
            attachScreenshot("split view")
            showSidebar.tap()
        }
        waitFor(host.navigationBars["Mailboxes"])
        attachScreenshot("split view sidebar")
        host.buttons["Inbox"].tap()
        waitFor(host.navigationBars["Inbox"])
        if isPad {
            host.staticTexts["No message selected"].tap()
            XCTAssertTrue(host.navigationBars["Mailboxes"].disappears(timeout: 5))
        }
        host.buttons["Lunch on Friday?"].tap()
        let body = host.staticTexts["message-body"]
        waitFor(body)
        XCTAssertEqual(body.label, "There's a new place by the park. Want to try it at noon?")
        attachScreenshot("split view message")

        if isPad {
            XCTAssertTrue(host.navigationBars["Inbox"].exists, "the message hid its mailbox")
            if !host.buttons["Archive"].xcui.isHittable { showSidebar.tap() }
        } else {
            host.navigationBars["Lunch on Friday?"].buttons["BackButton"].tap()
            waitFor(host.buttons["Your order has shipped"])
            host.navigationBars["Inbox"].buttons["BackButton"].tap()
            waitFor(host.buttons["Archive"])
        }
        host.buttons["Archive"].tap()
        waitFor(host.buttons["Trip photos"])
        if isPad {
            if !host.buttons["Done"].xcui.isHittable { showSidebar.tap() }
        } else {
            host.navigationBars["Archive"].buttons["BackButton"].tap()
            waitFor(host.navigationBars["Mailboxes"])
        }
        host.buttons["Done"].tap()
        XCTAssertTrue(host.navigationBars["Mailboxes"].disappears(timeout: 5))
        waitFor(open)
    }
}
