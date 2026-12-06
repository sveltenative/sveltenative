import XCTest

final class NativeUITests: UITestCase {
    func testRendersNativeComponentsAndCallsNativeModules() {
        tab("Playground")
        let section = host.buttons["Native"]
        scroll(to: section, attempts: 14)
        section.tap()

        let map = app.maps.firstMatch
        scroll(to: map)
        waitFor(map)
        let center = host.staticTexts["map-center"]
        scroll(to: center)
        XCTAssertTrue(center.waitForLabel(timeout: 10) { $0.hasPrefix("Map center: 41.7") }, center.label)

        host.buttons["Go to Tokyo"].tap()
        XCTAssertTrue(center.waitForLabel(timeout: 10) { $0.hasPrefix("Map center: 35.6") }, center.label)

        let note = host.buttons["Save a note"]
        scroll(to: note)
        note.tap()
        let saved = host.staticTexts["saved-note"]
        waitFor(saved)
        XCTAssertEqual(saved.label, "Hello from Svelte (hello.txt)")

        let takePhoto = host.buttons["Take photo"]
        takePhoto.tap()
        let status = host.staticTexts["camera-status"]
        let dismiss = host.buttons["DismissButton"]
        XCTAssertTrue(soon { status.exists || dismiss.exists }, "Neither the camera nor its status appeared.")
        if dismiss.exists {
            dismiss.tap()
            XCTAssertTrue(soon { takePhoto.xcui.isHittable }, "The Playground didn't come back after the camera closed.")
            XCTAssertFalse(status.exists, "Closing the camera without a photo set a status.")
        } else {
            XCTAssertEqual(status.label, "This device doesn't have a camera.")
        }
        attachScreenshot("native")
    }
}
