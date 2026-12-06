import XCTest

final class NotificationsUITests: UITestCase {
    func testOpensTheRouteOfATappedNotification() {
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let answered = app.staticTexts.matching(
            NSPredicate(format: "label BEGINSWITH %@ AND label != %@", "Permission: ", "Permission: unknown")
        )
        .firstMatch
        var attempts = 0
        repeat {
            if attempts > 0 { app.terminate() }
            attempts += 1
            launch(["-resetStorage", "-catalog", "notifications"])
        } while !answered.appears(timeout: 60) && attempts < 3
        XCTAssertTrue(answered.exists, "The notification center never answered the app's settings request.")
        app.buttons["Allow notifications"].tap()
        let allow = springboard.alerts.buttons["Allow"]
        if allow.waitForExistence(timeout: 10) { allow.tap() }
        waitFor(app.staticTexts["Permission: granted"])
        let error = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "Last error")).firstMatch
        let scheduled = app.staticTexts["Scheduled: 1"]
        for _ in 0..<12 where !scheduled.exists {
            app.buttons["Notify me in 2 seconds"].tap()
            _ = scheduled.waitForExistence(timeout: 5)
        }
        XCTAssertTrue(scheduled.exists, "The notification wasn't scheduled. \(error.label)")
        let banner = springboard.descendants(matching: .any)
            .matching(NSPredicate(format: "label CONTAINS %@", "A to-do is waiting")).firstMatch
        XCTAssertTrue(banner.waitForExistence(timeout: 15), "The notification didn't show a banner.")
        waitFor(app.staticTexts["Arrived while open: 1"])
        banner.tap()
        waitFor(app.navigationBars["Render Svelte with SwiftUI"])
        XCTAssertTrue(app.tabBars.buttons["To-dos"].isSelected)
    }
}
