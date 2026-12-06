import XCTest

final class PlaygroundUITests: UITestCase {
    func testCountsGreetsAndPresentsASheet() {
        tab("Playground")
        waitFor(host.staticTexts["0"])
        host.buttons["Increase"].tap()
        host.buttons["Increase"].tap()
        host.buttons["Decrease"].tap()
        waitFor(host.staticTexts["1"])
        XCTAssertEqual(host.progressIndicators.firstMatch.value as? String, "10%")
        attachScreenshot("playground")

        let name = app.textFields["Your name"]
        name.tap()
        name.typeText("Ada")
        waitFor(host.staticTexts["Hello, Ada!"])
        waitFor(host.staticTexts.matching(NSPredicate(format: "label MATCHES 'Keyboard: [1-9][0-9]* pt'")).firstMatch)
        name.typeText(" Lovelace, Countess")
        waitFor(host.staticTexts["Hello, Ada Lovelace!"])
        XCTAssertEqual(name.value as? String, "Ada Lovelace")
        host.buttons["Done editing"].tap()
        XCTAssertTrue(host.buttons["Done editing"].disappears(timeout: 5))
        XCTAssertTrue(app.keyboards.firstMatch.disappears(timeout: 5))

        XCTAssertTrue(host.images["Verified"].exists)
        host.buttons["Show a sheet"].tap()
        waitFor(host.staticTexts["Hello from a sheet"])
        XCTAssertTrue(host.staticTexts["The counter is at 1."].exists)
        XCTAssertTrue(host.staticTexts["Rendered by Svelte as native SwiftUI."].exists)
        host.buttons["Celebrate"].tap()
        waitFor(host.images["Party popper"])
        host.buttons["Calm down"].tap()
        XCTAssertTrue(host.images["Party popper"].disappears(timeout: 5))
        host.buttons["Done"].tap()
        XCTAssertTrue(host.staticTexts["Hello from a sheet"].disappears(timeout: 5))
    }

    func testExpandsLayouts() {
        tab("Playground")
        app.swipeUp()
        let layouts = host.buttons["Layouts"]
        waitFor(layouts)
        XCTAssertFalse(host.staticTexts["div lazy"].exists)
        layouts.tap()
        waitFor(host.staticTexts["div lazy"])
        for number in 1...10 { XCTAssertTrue(host.staticTexts["\(number)"].exists, "swatch \(number)") }
        let eager = host.staticTexts["column"].xcui.frame
        let lazy = host.staticTexts["div lazy"].xcui.frame
        XCTAssertEqual(eager.midY, lazy.midY, accuracy: 1)
        XCTAssertLessThan(eager.maxX, lazy.minX)

        let ratio = host.staticTexts["ratio"]
        scroll(to: ratio)
        let scaled = host.staticTexts["Scaled"].xcui.frame
        XCTAssertLessThan(host.staticTexts["Raised"].xcui.frame.midY, scaled.midY - 3)
        let size = ratio.label.split(separator: " ").compactMap { Double($0) }
        XCTAssertEqual(size.count, 2, ratio.label)
        if size.count == 2 {
            XCTAssertEqual(size[0] / size[1], 4, accuracy: 0.1)
            XCTAssertGreaterThan(size[0], scaled.width * 3)
        }

        let caption = host.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Scrolled'")).firstMatch
        scroll(to: caption)
        XCTAssertTrue(caption.label.hasPrefix("Scrolled 0 pt across a "))
        XCTAssertFalse(caption.label.hasSuffix(" 0 pt carousel"))
        host.staticTexts["Card 2"].xcui.swipeLeft()
        let scrolled = NSPredicate(format: "NOT (label BEGINSWITH 'Scrolled 0 pt')")
        expectation(for: scrolled, evaluatedWith: caption.xcui)
        waitForExpectations(timeout: 5)

        let groupBox = host.staticTexts["Content inside a GroupBox."]
        scroll(to: groupBox)
        let long = host.staticTexts["This whole sentence shows when it fits on one line."]
        let short = host.staticTexts["A shorter fallback"]
        XCTAssertNotEqual(long.exists, short.exists)
        attachScreenshot("layouts")
    }

    func testShowsImagesSymbolsAndLinks() {
        tab("Playground")
        app.swipeUp()
        let content = host.buttons["Content"]
        waitFor(content)
        content.tap()
        waitFor(host.images["Svelte Native logo"])
        app.swipeUp()
        XCTAssertTrue(host.images["Wi-Fi at half strength"].exists)
        XCTAssertTrue(host.images["Bell"].exists)
        host.buttons["Ring the bell"].tap()
        XCTAssertTrue(host.staticTexts["Inbox"].exists)
        XCTAssertTrue(host.links["Svelte docs"].exists)
        XCTAssertTrue(host.buttons["Share this project"].exists)
        app.swipeUp()
        attachScreenshot("content")
        let caption = host.staticTexts["The image didn't load, so its failure view is showing."]
        XCTAssertTrue(caption.appears(timeout: 15), "the failure caption never appeared")
        XCTAssertTrue(host.images["Missing avatar"].exists)
    }

    func testEditsInputs() {
        tab("Playground")
        let inputs = host.buttons["Inputs"]
        for _ in 0..<6 where !inputs.xcui.isHittable { app.swipeUp() }
        inputs.tap()
        let repeatButton = host.buttons["Hold to repeat"]
        for _ in 0..<6 where !repeatButton.xcui.isHittable { app.swipeUp() }
        XCTAssertTrue(host.buttons["Glass"].exists)
        XCTAssertTrue(host.buttons["Prominent glass"].exists)
        repeatButton.xcui.press(forDuration: 2)
        attachScreenshot("buttons")
        let repeats = host.staticTexts["repeats"].label
        let count = Int(repeats.split(separator: " ")[1]) ?? 0
        XCTAssertGreaterThan(count, 2, repeats)
        let favorite = host.switches["favorite"]
        XCTAssertEqual(favorite.value as? String, "0")
        favorite.xcui.staticTexts["Favorite"].tap()
        XCTAssertEqual(favorite.value as? String, "1")
        XCTAssertTrue(app.images["star.fill"].exists)
        let email = app.textFields["email"]
        email.tap()
        email.typeText("ada@example.com\n")
        XCTAssertEqual(email.value as? String, "ada@example.com")
        let password = app.secureTextFields["password"]
        password.tap()
        password.typeText("hunter2\n")
        XCTAssertNotEqual(password.value as? String, "hunter2")
        XCTAssertEqual((password.value as? String)?.count, 7)
        let price = app.textFields["price"]
        price.tap()
        price.typeText("12.5\n")
        XCTAssertTrue(host.staticTexts["Price: 12.5"].appears(timeout: 3))
        for _ in 0..<3 where !app.textViews["journal"].isHittable { app.swipeUp() }
        let journal = app.textViews["journal"]
        journal.tap()
        journal.typeText("Hello")
        XCTAssertTrue(host.staticTexts["5 characters"].appears(timeout: 3))
        attachScreenshot("inputs")
    }

    func testPicksAndOpensMenus() {
        tab("Playground")
        let section = host.buttons["Pickers and menus"]
        scroll(to: section)
        section.tap()
        let toppings = host.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Toppings'")).firstMatch
        scroll(to: toppings, attempts: 3)
        toppings.tap()
        let olives = host.buttons["Olives"]
        waitFor(olives)
        XCTAssertTrue(host.buttons["Cheese"].isSelected)
        XCTAssertFalse(olives.isSelected)
        olives.tap()
        XCTAssertTrue(olives.isSelected)
        attachScreenshot("multiple selection")
        host.navigationBars.buttons.firstMatch.tap()
        waitFor(app.staticTexts["Cheese and Olives"])

        host.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Sides'")).firstMatch.tap()
        waitFor(host.buttons["Salad"])
        host.buttons["Salad"].tap()
        host.buttons["Soup"].tap()
        attachScreenshot("menu selection")
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.15)).tap()
        waitFor(app.staticTexts["Salad and Soup"])

        let actions = app.buttons["actions-menu"]
        scroll(to: actions, attempts: 3)
        XCTAssertTrue(app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS '1.0.0'")).firstMatch.exists)
        actions.tap()
        waitFor(host.buttons["Copy"])
        attachScreenshot("menu")
        host.buttons["Copy"].tap()
        waitFor(host.staticTexts["Last action: Copy"])
        actions.tap()
        host.buttons["Share"].tap()
        waitFor(host.buttons["Mail"])
        host.buttons["Mail"].tap()
        waitFor(host.staticTexts["Last action: Mail"])

        let add = app.buttons["Add"]
        add.tap()
        waitFor(host.staticTexts["Last action: Add"])
        add.press(forDuration: 1)
        waitFor(host.buttons["Photo"])
        host.buttons["Photo"].tap()
        waitFor(host.staticTexts["Last action: Photo"])

        let day = app.buttons.matching(NSPredicate(format: "label CONTAINS ' 15'")).firstMatch
        scroll(to: day, attempts: 4)
        day.tap()
        XCTAssertTrue(day.isSelected)
        let browse = host.buttons["Browse items"]
        scroll(to: browse, attempts: 4)
        XCTAssertEqual(host.staticTexts["delivery-days"].label, "1 day picked")
        XCTAssertTrue(host.staticTexts["No favorites"].exists)
        attachScreenshot("pickers and menus")
    }

    func testShowsEveryPresentation() {
        tab("Playground")
        let section = host.buttons["Presentations"]
        scroll(to: section)
        section.tap()
        let coverButton = host.buttons["Show a full-screen cover"]
        scroll(to: host.buttons["Show a short sheet"], attempts: 3)

        coverButton.tap()
        let coverTitle = host.staticTexts["A full-screen cover"]
        waitFor(coverTitle)
        coverTitle.xcui.swipeDown()
        XCTAssertTrue(coverTitle.exists, "a swipe closed the full-screen cover")
        attachScreenshot("full-screen cover")
        host.buttons["Close"].tap()
        XCTAssertTrue(coverTitle.disappears(timeout: 5))

        host.buttons["Show a popover"].tap()
        let popoverText = host.staticTexts["Popovers point at the button that opened them."]
        waitFor(popoverText)
        attachScreenshot("popover")
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.12)).tap()
        XCTAssertTrue(popoverText.disappears(timeout: 5))
        host.buttons["Show a popover"].tap()
        waitFor(popoverText)
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.12)).tap()
        XCTAssertTrue(popoverText.disappears(timeout: 5))

        host.buttons["Show the inspector"].tap()
        let inspectorText = host.staticTexts["On iPad, this opens as a column beside the content."]
        waitFor(inspectorText)
        attachScreenshot("inspector")
        if UIDevice.current.userInterfaceIdiom == .pad {
            host.buttons["Hide the inspector"].tap()
        } else {
            dismissSheet()
        }
        XCTAssertTrue(inspectorText.disappears(timeout: 5))

        host.buttons["Delete all photos"].tap()
        let delete = app.buttons["Delete"]
        waitFor(delete)
        attachScreenshot("confirmation dialog")
        delete.tap()
        waitFor(host.staticTexts["Photos deleted"])

        host.buttons["Show a short sheet"].tap()
        let sheetText = host.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Drag the handle'")).firstMatch
        waitFor(sheetText)
        XCTAssertTrue(sheetText.label.hasSuffix("You can still use the list behind it."), sheetText.label)
        attachScreenshot("short sheet")
        XCTAssertTrue(host.buttons["Show a full-screen cover"].xcui.isHittable, "the list behind the short sheet isn't usable")
        dismissSheet(from: sheetText)
        XCTAssertTrue(sheetText.disappears(timeout: 5))
    }
}
