import XCTest

final class SonnerUITests: UITestCase {
    override func setUp() {
        continueAfterFailure = false
        launch(["-resetStorage", "-catalog", "sonner"])
    }

    func testShowsToastsAndDismissesThem() {
        host.buttons["Message"].tap()
        let message = host.staticTexts["Link copied"]
        XCTAssertTrue(message.appears())
        XCTAssertGreaterThan(message.xcui.frame.midY, host.buttons["Promise"].xcui.frame.maxY)
        host.buttons["Success"].tap()
        let saved = host.staticTexts["Saved"]
        XCTAssertTrue(saved.appears())

        host.buttons["Dismiss all"].tap()
        XCTAssertTrue(message.disappears())
        XCTAssertTrue(saved.disappears())
    }

    func testDragsAToastAwaySideways() {
        host.buttons["Message"].tap()
        let message = host.staticTexts["Link copied"]
        XCTAssertTrue(message.appears())
        let start = message.xcui.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        start.press(forDuration: 0.1, thenDragTo: start.withOffset(CGVector(dx: -160, dy: 0)))
        XCTAssertTrue(message.disappears(timeout: 1.5))
    }

    func testDragsAToastAwayTowardTheEdge() {
        host.buttons["Message"].tap()
        let message = host.staticTexts["Link copied"]
        XCTAssertTrue(message.appears())
        let start = message.xcui.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        start.press(forDuration: 0.1, thenDragTo: start.withOffset(CGVector(dx: 0, dy: 90)))
        XCTAssertTrue(message.disappears(timeout: 1.5))
    }

    func testClosesAnUndraggedToastAfterItsDuration() {
        host.buttons["Message"].tap()
        let message = host.staticTexts["Link copied"]
        XCTAssertTrue(message.appears())
        XCTAssertFalse(message.disappears(timeout: 2.5))
        XCTAssertTrue(message.disappears(timeout: 4))
    }
}
