import XCTest

final class ScrollIntoViewUITests: UITestCase {
    func testScrollsAListToARowAddedInTheSameUpdate() {
        addRows(in: "List", with: "Add 20 rows and scroll")
    }

    func testScrollsAListToARowAddedAFrameEarlier() {
        addRows(in: "List", with: "Add 20 rows and scroll a frame later")
    }

    func testScrollsALazyDivToARowAddedInTheSameUpdate() {
        addRows(in: "Scrolling div", with: "Add 20 rows and scroll")
    }

    func testScrollsALazyDivToARowAddedAFrameEarlier() {
        addRows(in: "Scrolling div", with: "Add 20 rows and scroll a frame later")
    }

    private func addRows(in kind: String, with title: String) {
        tab("Playground")
        let section = host.buttons["Navigation"]
        scroll(to: section)
        section.tap()
        let open = host.buttons["Open a list that scrolls to new rows"]
        scroll(to: open)
        open.tap()
        waitFor(host.staticTexts["Row 1"])
        host.buttons[kind].tap()
        waitFor(host.staticTexts["Row 1"])
        let target = host.staticTexts["scroll-target"]
        for round in 1...10 {
            let last = 30 + 20 * round
            host.buttons[title].tap()
            XCTAssertTrue(target.waitForLabel("Scrolled to row \(last)"), "The page reported \(target.label).")
            guard host.staticTexts["Row \(last)"].xcui.waitForHittable() else {
                XCTFail("\(kind): scrollIntoView didn't reach Row \(last), which the same tap added, in round \(round).")
                return
            }
        }
    }
}
