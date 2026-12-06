import XCTest

class UITestCase: XCTestCase {
    private let application = XCUIApplication()
    private var isLaunchPending = false
    private(set) var launchedWarm = false

    var app: XCUIApplication {
        if isLaunchPending { launch() }
        return application
    }

    override func setUp() {
        continueAfterFailure = false
        isLaunchPending = true
    }

    func launch(_ arguments: Array<String> = ["-resetStorage"]) {
        isLaunchPending = false
        application.launchArguments = arguments
        application.launchEnvironment[HostLink.environmentKey] = HostLink.shared.port
        if arguments.first == "-resetStorage", application.state == .runningForeground {
            let base = Self.base(of: arguments)
            let catalog = arguments.firstIndex(of: "-catalog").map { arguments[$0 + 1] }
            let refusal = HostLink.shared.reset(catalog: catalog) { Self.base(of: $0) == base }
            launchedWarm = refusal == nil
            guard refusal != nil else { return }
            print("The app relaunches because \(refusal ?? "")")
        }
        launchedWarm = false
        HostLink.shared.forget()
        application.launch()
    }

    private static func base(of arguments: Array<String>) -> Array<String> {
        var base = arguments.filter { $0 != "-resetStorage" }
        if let index = base.firstIndex(of: "-catalog"), base.indices.contains(index + 1) { base.removeSubrange(index...index + 1) }
        return base
    }

    func tab(_ title: String) {
        guard UIDevice.current.userInterfaceIdiom == .pad else {
            let bar = host.tabBars.buttons[title]
            (bar.exists ? bar : host.buttons[title].firstMatch).tap()
            return
        }
        let cell = app.cells.containing(.staticText, identifier: title).firstMatch
        if !cell.exists || !cell.isHittable { app.buttons["ToggleSideBar"].firstMatch.tap() }
        cell.tap()
    }

    var host: Host { Host(app: app) }

    func waitFor(_ element: HostElement, file: StaticString = #filePath, line: UInt = #line) {
        guard !element.appears(timeout: 5) else { return }
        waitFor(element.xcui, file: file, line: line)
    }

    func waitFor(_ element: XCUIElement, file: StaticString = #filePath, line: UInt = #line) {
        guard !element.appears(timeout: 5) else { return }
        let screenshot = XCTAttachment(screenshot: app.screenshot())
        screenshot.name = "screen"
        screenshot.lifetime = .keepAlways
        add(screenshot)
        let tree = XCTAttachment(string: app.debugDescription)
        tree.name = "accessibility tree"
        tree.lifetime = .keepAlways
        add(tree)
        XCTFail("\(element) never appeared", file: file, line: line)
    }

    func attachScreenshot(_ name: String) {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    func dismissSheet(from element: HostElement) {
        dismissSheet(from: element.xcui)
    }

    func dismissSheet(from element: XCUIElement? = nil) {
        let start =
            element?.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0))
            ?? app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.12))
        start.press(
            forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.98)),
            withVelocity: .fast, thenHoldForDuration: 0)
    }

    func scroll(to element: HostElement, attempts: Int = 8) {
        scroll(to: element.xcui, attempts: attempts)
    }

    func scroll(to element: XCUIElement, attempts: Int = 8) {
        for _ in 0..<attempts where !element.isHittable { app.swipeUp() }
        settle(element)
    }

    func scrollToMiddle(_ element: HostElement, attempts: Int = 8) {
        scrollToMiddle(element.xcui, attempts: attempts)
    }

    func scrollToMiddle(_ element: XCUIElement, attempts: Int = 8) {
        let screen = app.frame
        let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.03, dy: 0.5))
        for _ in 0..<attempts {
            let offset = element.exists ? screen.midY - element.frame.midY : -screen.height
            guard abs(offset) > screen.height / 8 else { break }
            let distance = min(max(offset, -screen.height / 3), screen.height / 3)
            start.press(
                forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx: 0, dy: distance)),
                withVelocity: .slow, thenHoldForDuration: 0.3)
        }
        settle(element)
    }

    func flip(_ toggle: HostElement) {
        toggle.tap()
    }

    func flip(_ toggle: XCUIElement) {
        settle(toggle)
        toggle.switches.firstMatch.tap()
    }

    func settle(_ element: HostElement, timeout: TimeInterval = 3) {
        settle(element.xcui, timeout: timeout)
    }

    func settle(_ element: XCUIElement, timeout: TimeInterval = 3) {
        guard element.exists else { return }
        var previous = element.frame
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            RunLoop.current.run(until: Date().addingTimeInterval(0.2))
            let current = element.frame
            if current == previous { return }
            previous = current
        }
    }

    func soon(timeout: TimeInterval = 10, _ condition: () -> Bool) -> Bool {
        let deadline = Date().addingTimeInterval(timeout)
        while !condition() {
            guard Date() < deadline else { return false }
            RunLoop.current.run(until: Date().addingTimeInterval(0.1))
        }
        return true
    }

    func cancelSearch() {
        host.buttons.matching(NSPredicate(format: "label IN %@", ["Cancel", "Close"])).firstMatch.tap()
    }
}
