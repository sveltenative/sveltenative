import XCTest

final class ControlledUITests: UITestCase {
    func testSettlesRefusedAndClampedEditsOnTheJavaScriptValue() {
        tab("Playground")
        let inputs = host.buttons["Inputs"]
        for _ in 0..<6 where !inputs.xcui.isHittable { app.swipeUp() }
        inputs.tap()
        let stepper = host.steppers["capped-guests"]
        for _ in 0..<8 where !stepper.xcui.isHittable { app.swipeUp() }
        let locked = host.switches["locked"]
        XCTAssertEqual(locked.value as? String, "0")
        locked.xcui.coordinate(withNormalizedOffset: CGVector(dx: 0.95, dy: 0.5)).tap()
        RunLoop.current.run(until: .now + 1)
        XCTAssertEqual(locked.value as? String, "0")
        let slider = host.sliders["capped-volume"]
        slider.xcui.adjust(toNormalizedSliderPosition: 1)
        XCTAssertTrue(host.staticTexts["Volume 80%"].appears(timeout: 3))
        RunLoop.current.run(until: .now + 1)
        XCTAssertEqual(slider.xcui.normalizedSliderPosition, 0.8, accuracy: 0.05)
        let increment = stepper.buttons.element(boundBy: 1)
        for _ in 0..<4 { increment.tap() }
        XCTAssertTrue(host.staticTexts["4 guests, up to 4"].appears(timeout: 3))
        RunLoop.current.run(until: .now + 1)
        XCTAssertTrue(host.staticTexts["4 guests, up to 4"].exists)
        attachScreenshot("limits")
    }
}
