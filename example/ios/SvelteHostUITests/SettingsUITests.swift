import XCTest

final class SettingsUITests: UITestCase {
    func testDrivesEveryFormControl() {
        tab("Settings")
        waitFor(host.staticTexts["3 to-dos a day"])

        host.buttons["Orange"].tap()
        XCTAssertTrue(host.buttons["Orange"].isSelected)

        let stepper = host.steppers.firstMatch
        stepper.buttons["Increment"].tap()
        stepper.buttons["Increment"].tap()
        waitFor(host.staticTexts["5 to-dos a day"])
        stepper.buttons["Decrement"].tap()
        waitFor(host.staticTexts["4 to-dos a day"])
        waitFor(app.staticTexts["1 of 4 done"])

        let slider = host.sliders.firstMatch
        scrollToMiddle(slider)
        slider.xcui.adjust(toNormalizedSliderPosition: 0.2)
        XCTAssertNotEqual(slider.value as? String, "60%")

        let reminder = host.switches["Remind me"]
        scrollToMiddle(reminder)
        flip(reminder)
        XCTAssertTrue(host.staticTexts["Repeat"].disappears(timeout: 5))
        flip(reminder)
        waitFor(host.staticTexts["Repeat"])

        let repeatMenu = host.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Repeat'")).firstMatch
        XCTAssertEqual(repeatMenu.label, "Repeat, Every day")
        repeatMenu.tap()
        host.buttons["Weekdays"].tap()
        waitFor(host.buttons["Repeat, Weekdays"])

        scrollToMiddle(host.buttons["Tone"])
        host.buttons["Tone"].tap()
        host.buttons["Glass"].tap()
        waitFor(host.buttons["Tone"])
        XCTAssertEqual(host.buttons["Tone"].value as? String, "Glass")

        app.swipeUp()
        waitFor(host.staticTexts["This device"])
        XCTAssertTrue(host.staticTexts["large"].exists)
        XCTAssertTrue(host.staticTexts["light"].exists)
        XCTAssertTrue(host.staticTexts["leftToRight"].exists)
        XCTAssertTrue(host.staticTexts["compact"].exists)
        XCTAssertTrue(
            host.staticTexts.matching(NSPredicate(format: "label MATCHES '[1-9][0-9]* pt top, [1-9][0-9]* pt bottom'")).firstMatch.exists)
        XCTAssertTrue(
            host.staticTexts.matching(NSPredicate(format: "label MATCHES '[1-9][0-9]* × [1-9][0-9]* pt'")).firstMatch.exists)

        tab("To-dos")
        waitFor(host.switches["Render Svelte with SwiftUI"])
        XCTAssertTrue(host.tabBars.buttons["To-dos"].isSelected)
    }

    func testFollowsTheDeviceLanguageAndDirection() {
        launch(["-resetStorage", "-AppleLanguages", "(ar)", "-AppleLocale", "ar_EG"])
        tab("الإعدادات")
        waitFor(host.staticTexts["3 مهام في اليوم"])
        let label = host.staticTexts["3 مهام في اليوم"]
        let stepper = host.steppers.firstMatch
        XCTAssertGreaterThan(label.xcui.frame.minX, stepper.buttons.firstMatch.xcui.frame.minX)
        attachScreenshot("device-arabic")
        app.swipeUp()
        app.swipeUp()
        waitFor(host.staticTexts["rightToLeft"])
        XCTAssertTrue(host.staticTexts["ar-EG"].exists)
    }

    func testSwitchesLanguageInTheApp() {
        tab("Settings")
        let stepper = host.steppers.firstMatch
        waitFor(host.staticTexts["3 to-dos a day"])
        XCTAssertLessThan(host.staticTexts["3 to-dos a day"].xcui.frame.minX, stepper.buttons.firstMatch.xcui.frame.minX)

        host.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Language'")).firstMatch.tap()
        host.buttons["العربية"].tap()
        waitFor(host.tabBars.buttons["الإعدادات"])
        let label = host.staticTexts["3 مهام في اليوم"]
        waitFor(label)
        XCTAssertGreaterThan(label.xcui.frame.minX, stepper.buttons.firstMatch.xcui.frame.minX)
        attachScreenshot("in-app-arabic")

        host.buttons.matching(NSPredicate(format: "label BEGINSWITH 'اللغة'")).firstMatch.tap()
        host.buttons["لغة الجهاز"].tap()
        waitFor(host.tabBars.buttons["Settings"])
        waitFor(host.staticTexts["3 to-dos a day"])
    }
}
