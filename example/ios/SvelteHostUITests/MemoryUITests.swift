import XCTest

final class MemoryUITests: UITestCase {
    func testLongListsKeepMemoryFlatWhileScrolling() {
        tab("Playground")
        let section = host.buttons["Navigation"]
        scroll(to: section)
        section.tap()
        for title in ["Open 10,000 rows in a list", "Open 10,000 rows in a scrolling div"] {
            let open = host.buttons[title]
            scroll(to: open)
            open.tap()
            let label = host.staticTexts.matching(NSPredicate(format: "label == 'Not measured' OR label ENDSWITH ' MB'")).firstMatch
            if !label.appears(timeout: 60) {
                print(app.debugDescription)
                XCTFail("The memory label never appeared")
                return
            }
            host.buttons["Scroll through 3,000 rows"].tap()
            let measured = NSPredicate { _, _ in label.label.contains("→") }
            XCTAssertEqual(
                XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: measured, object: nil)], timeout: 120), .completed,
                "\(title) never finished measuring: \(label.label)")
            print("\(title): \(label.label)")
            attachScreenshot("\(title) after scrolling")
            XCTAssertTrue(host.staticTexts["Row 3000"].exists, "\(title) didn't scroll to Row 3000: \(label.label)")
            let values = label.label.dropLast(3).components(separatedBy: " → ").compactMap(Double.init)
            XCTAssertEqual(values.count, 4, "\(title) reported \(label.label)")
            if values.count == 4 {
                let report =
                    "\(title) opened at \(values[0]) MB, measured \(values[1]) MB after the first 300 rows, peaked at \(values[2]) MB, and ended at \(values[3]) MB after 3,000 rows"
                XCTAssertLessThan(values[0], 500, "\(report); opening is limited to 500 MB")
                XCTAssertLessThan(
                    values[3] - values[1], 80,
                    "\(report); it grew \((values[3] - values[1]).formatted(.number.precision(.fractionLength(1)))) MB, over the 80 MB limit"
                )
            }
            host.navigationBars.buttons["Playground"].tap()
            waitFor(section)
        }
    }

    func testPushingAndPoppingAScreenKeepsMemoryFlat() {
        tab("Playground")
        let section = host.buttons["Navigation"]
        scroll(to: section)
        section.tap()
        let start = host.buttons["Push and pop a screen 30 times"]
        scroll(to: start)
        start.tap()
        let label = host.staticTexts["soak"]
        let finished = NSPredicate(format: "label BEGINSWITH 'Soaked' OR label BEGINSWITH 'The soak stopped'")
        let result = XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: finished, object: label.xcui)], timeout: 600)
        XCTAssertEqual(result, .completed, label.label)
        print(label.label)
        let numbers = label.label.split(whereSeparator: { !"0123456789.".contains($0) }).compactMap { Double($0) }
        XCTAssertEqual(numbers.count, 8, label.label)
        guard numbers.count == 8 else { return }
        XCTAssertEqual(numbers[1], numbers[2], "Native nodes leaked: \(label.label)")
        XCTAssertLessThanOrEqual(numbers[4] - numbers[3], 20, "JS nodes leaked: \(label.label)")
        XCTAssertLessThan(min(numbers[6] - numbers[5], numbers[7] - numbers[6]), 10, "Memory grew in both rounds: \(label.label)")
    }
}
