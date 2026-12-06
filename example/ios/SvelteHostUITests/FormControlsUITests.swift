import XCTest

final class FormControlsUITests: UITestCase {
    private func openPage(_ page: String) {
        launch(["-resetStorage", "-catalog", page])
    }

    func testFocusesTheRequiredFieldThenSubmitsAndResetsTheForm() {
        openPage("form")
        let name = app.textFields["Name"]
        waitFor(name)
        host.buttons["Submit"].tap()
        XCTAssertTrue(name.waitForFocus(), "Submit didn't focus the empty required field.")
        XCTAssertTrue(host.staticTexts["Submitted:"].exists)
        name.typeText("Ada")
        flip(host.switches["Notify me"])
        name.tap()
        name.typeText("\n")
        let submitted = host.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Submitted: {'")).firstMatch
        waitFor(submitted)
        XCTAssertTrue(submitted.label.contains(#""name":"Ada""#), submitted.label)
        XCTAssertTrue(submitted.label.contains(#""notify":"on""#), submitted.label)
        host.buttons["Reset"].tap()
        waitFor(host.staticTexts["Resets: 1"])
        XCTAssertTrue(name.waitForValue("Name"), "\(name.value ?? "nil")")
    }

    func testTapsAFormRowButtonAwayFromItsLabel() {
        openPage("form")
        let tap = host.buttons["Tap"]
        waitFor(tap)
        scrollToMiddle(tap)
        tap.xcui.coordinate(withNormalizedOffset: CGVector(dx: 0.95, dy: 0.5)).tap()
        waitFor(host.staticTexts["Taps: 1"])
        XCTAssertEqual(host.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Taps:'")).xcui.count, 1)
    }

    func testRunsOnlyTheTappedButtonWhenARowHoldsSeveral() {
        openPage("form")
        let right = host.buttons["Right"]
        waitFor(right)
        scrollToMiddle(right)
        right.tap()
        waitFor(host.staticTexts["Pair: B"])
    }

    func testKeepsFocusWhenASectionFooterAppearsWhileTyping() {
        openPage("sn-section")
        let note = app.textFields["Note"]
        waitFor(note)
        note.tap()
        XCTAssertTrue(note.waitForFocus(), "Tapping the field didn't focus it.")
        note.typeText("Hello")
        waitFor(host.staticTexts["5 characters"])
        XCTAssertTrue(note.waitForFocus(), "The field lost focus when the footer appeared.")
        XCTAssertTrue(note.waitForValue("Hello"), "\(note.value ?? "nil")")
    }

    func testDisablesTheControlsInADisabledFieldset() {
        openPage("fieldset")
        let city = app.textFields["City"]
        waitFor(city)
        XCTAssertTrue(city.isEnabled)
        flip(host.switches["Lock the address"])
        let deadline = Date.now.addingTimeInterval(5)
        while city.isEnabled, Date.now < deadline { RunLoop.current.run(until: .now.addingTimeInterval(0.1)) }
        XCTAssertFalse(city.isEnabled)
    }

    func testFocusesTheTextFieldThatALabelWraps() {
        openPage("label")
        let nickname = app.textFields["Your nickname"]
        waitFor(nickname)
        XCTAssertFalse(nickname.hasKeyboardFocus)
        let label = app.descendants(matching: .any).matching(
            NSPredicate(format: "label == 'Nickname' AND elementType != %d", XCUIElement.ElementType.textField.rawValue)
        ).firstMatch
        label.tap()
        XCTAssertTrue(nickname.waitForFocus(), "Tapping the label didn't focus its field.")
        XCTAssertTrue(host.staticTexts["1.2"].exists)
    }

    func testPicksOptionsAndSkipsDisabledOnes() {
        openPage("select")
        let summary = host.staticTexts["apple, m, name"]
        waitFor(summary)
        host.buttons["Date"].tap()
        waitFor(host.staticTexts["apple, m, date"])
        host.buttons.matching(NSPredicate(format: "label CONTAINS 'Apple'")).firstMatch.tap()
        let plum = host.buttons["Plum (out of season)"]
        waitFor(plum)
        plum.tap()
        RunLoop.current.run(until: .now.addingTimeInterval(1))
        XCTAssertTrue(host.staticTexts["apple, m, date"].exists, "Picking a disabled option changed the value.")
        host.buttons.matching(NSPredicate(format: "label CONTAINS 'Apple'")).firstMatch.tap()
        host.buttons["Pear"].tap()
        waitFor(host.staticTexts["pear, m, date"])
        host.buttons["Large"].tap()
        waitFor(host.staticTexts["pear, m, l, date"])
    }

    func testTitlesAMenuPickerWithItsLabel() {
        openPage("sn-menu")
        let options = app.buttons["Options"]
        waitFor(options)
        options.tap()
        let sort = host.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Sort by'")).firstMatch
        waitFor(sort)
        sort.tap()
        waitFor(host.buttons["Date"])
    }

    func testChecksOneRadioOfAGroup() {
        openPage("input-checkbox")
        let size = host.staticTexts["Size: m"]
        waitFor(size)
        let large = app.descendants(matching: .any).matching(NSPredicate(format: "label == 'Large'")).firstMatch
        large.tap()
        waitFor(host.staticTexts["Size: l"])
    }

    func testShowsEachDateInputType() {
        openPage("input-date")
        waitFor(host.staticTexts["Picked 2026-12-01, 2026-12-01T09:30, 07:00, 2026-12, 2026-W49"])
        XCTAssertGreaterThanOrEqual(host.datePickers.xcui.count, 4)
    }

    func testOpensAndClosesDetails() {
        openPage("details")
        let state = host.staticTexts["details-open"]
        waitFor(state)
        XCTAssertEqual(state.label, "Advanced: closed")
        XCTAssertFalse(host.switches["Debug logging"].exists)
        host.buttons["Advanced"].firstMatch.tap()
        XCTAssertTrue(state.waitForLabel("Advanced: open"))
        waitFor(host.switches["Debug logging"])
    }

    func testRunsALinksClickHandlerBeforeOpeningIt() {
        openPage("a")
        let link = host.links["Open the Svelte site"]
        waitFor(link)
        XCTAssertFalse(host.buttons["Open the Svelte site"].exists)
        waitFor(app.links["docs"])
        link.tap()
        let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
        XCTAssertTrue(safari.wait(for: .runningForeground, timeout: 15), "The link didn't open in Safari.")
        app.activate()
        waitFor(host.staticTexts["Taps: 1"])
    }

    func testPicksOneDayOrSeveral() throws {
        openPage("sn-date-picker")
        let pickup = host.staticTexts["pickup-day"]
        waitFor(pickup)
        XCTAssertEqual(pickup.label, "Pickup: none")
        let calendars = host.datePickers
        XCTAssertGreaterThanOrEqual(calendars.xcui.count, 1)
        calendars.xcui.firstMatch.buttons.matching(NSPredicate(format: "label CONTAINS ' 15'")).firstMatch.tap()
        XCTAssertTrue(pickup.waitForLabel { $0.hasPrefix("Pickup: 20") && $0.hasSuffix("-15") }, pickup.label)
        let delivery = host.staticTexts["delivery-days"]
        reveal(delivery)
        XCTAssertEqual(delivery.label, "0 days picked")
        let days = host.buttons.matching(NSPredicate(format: "label CONTAINS ' 10'")).xcui.allElementsBoundByIndex
        let day = try XCTUnwrap(
            days.first { $0.frame.minY > pickup.xcui.frame.maxY && $0.frame.maxY < delivery.xcui.frame.minY },
            "\(days.map(\.frame)) between \(pickup.xcui.frame) and \(delivery.xcui.frame)")
        day.tap()
        XCTAssertTrue(delivery.waitForLabel("1 day picked"), delivery.label)
    }
}
