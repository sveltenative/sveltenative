import XCTest

final class DiagnosticsUITests: UITestCase {
    func testListsDevelopmentWarningsInATrayUntilDismissed() {
        launch(["-resetStorage", "-catalog", "button"])
        let tray = host.buttons["svelte-diagnostics"]
        waitFor(tray)
        XCTAssertTrue(tray.label.hasSuffix("warning") || tray.label.hasSuffix("warnings"), tray.label)
        tray.tap()
        let message = host.staticTexts.matching(
            NSPredicate(format: "label BEGINSWITH %@", "A <p> has pressed styles that never apply")
        ).firstMatch
        waitFor(message)
        host.buttons["Hide"].firstMatch.tap()
        XCTAssertTrue(message.disappears())
        tray.tap()
        waitFor(message)
        host.buttons["Dismiss"].firstMatch.tap()
        XCTAssertTrue(tray.disappears())
    }
}
