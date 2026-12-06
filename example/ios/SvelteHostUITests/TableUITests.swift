import XCTest

final class TableUITests: UITestCase {
    func testSelectsAndSortsTheRowsOfATable() {
        launch(["-resetStorage", "-catalog", "sn-table"])
        let status = host.staticTexts["table-status"]
        waitFor(status)
        XCTAssertEqual(status.label, "Selected: nothing, first: Budget.numbers")
        host.staticTexts["Notes.txt"].firstMatch.tap()
        XCTAssertTrue(status.waitForLabel("Selected: Notes.txt, first: Budget.numbers"))
        guard UIDevice.current.userInterfaceIdiom == .pad else { return }
        XCTAssertTrue(host.staticTexts["1200 KB"].exists)
        host.buttons["Size"].firstMatch.tap()
        XCTAssertTrue(status.waitForLabel("Selected: Notes.txt, first: Notes.txt"))
        host.buttons["Size"].firstMatch.tap()
        XCTAssertTrue(status.waitForLabel("Selected: Notes.txt, first: Trip.key"))
    }
}
