import XCTest

final class ModeWatcherUITests: UITestCase {
    func testSystemModeFollowsTheDeviceWhileTheAppOverridesIt() {
        let device = ProcessInfo.processInfo.environment["DEVICE_APPEARANCE"] ?? "light"
        launch(["-resetStorage", "-catalog", "mode-watcher"])

        host.buttons["Dark"].tap()
        waitFor(host.staticTexts["The app is showing dark mode."])
        waitFor(host.staticTexts["The device is set to \(device) mode."])

        host.buttons["System"].tap()
        waitFor(host.staticTexts["The app is showing \(device) mode."])
        waitFor(host.staticTexts["The device is set to \(device) mode."])

        let opposite = device == "dark" ? "light" : "dark"
        host.buttons[opposite.capitalized].tap()
        waitFor(host.staticTexts["The app is showing \(opposite) mode."])
        waitFor(host.staticTexts["The device is set to \(device) mode."])
    }
}
