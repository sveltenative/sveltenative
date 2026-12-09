import XCTest

final class CounterUITests: XCTestCase {
  @MainActor
  func testCountsAndResets() {
    let app = XCUIApplication()
    app.launch()

    let plus = app.buttons["+"]
    XCTAssertTrue(plus.waitForExistence(timeout: 10))
    XCTAssertTrue(app.staticTexts["0"].exists)

    plus.tap()
    plus.tap()
    XCTAssertTrue(app.staticTexts["2"].waitForExistence(timeout: 2))

    app.buttons["Reset"].tap()
    XCTAssertTrue(app.staticTexts["0"].waitForExistence(timeout: 2))
    XCTAssertFalse(app.buttons["Reset"].isEnabled)
  }
}
