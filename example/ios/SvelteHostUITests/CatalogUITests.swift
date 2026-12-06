import XCTest

final class CatalogFirstEighthUITests: AccessibilityAuditUITests {
    func testOpensAndAuditsTheFirstEighthOfTheCatalog() throws {
        try auditCatalog(part: 1)
    }
}

final class CatalogSecondEighthUITests: AccessibilityAuditUITests {
    func testOpensAndAuditsTheSecondEighthOfTheCatalog() throws {
        try auditCatalog(part: 2)
    }
}

final class CatalogThirdEighthUITests: AccessibilityAuditUITests {
    func testOpensAndAuditsTheThirdEighthOfTheCatalog() throws {
        try auditCatalog(part: 3)
    }
}

final class CatalogFourthEighthUITests: AccessibilityAuditUITests {
    func testOpensAndAuditsTheFourthEighthOfTheCatalog() throws {
        try auditCatalog(part: 4)
    }
}

final class CatalogFifthEighthUITests: AccessibilityAuditUITests {
    func testOpensAndAuditsTheFifthEighthOfTheCatalog() throws {
        try auditCatalog(part: 5)
    }
}

final class CatalogSixthEighthUITests: AccessibilityAuditUITests {
    func testOpensAndAuditsTheSixthEighthOfTheCatalog() throws {
        try auditCatalog(part: 6)
    }
}

final class CatalogSeventhEighthUITests: AccessibilityAuditUITests {
    func testOpensAndAuditsTheSeventhEighthOfTheCatalog() throws {
        try auditCatalog(part: 7)
    }
}

final class CatalogEighthEighthUITests: AccessibilityAuditUITests {
    func testOpensAndAuditsTheEighthEighthOfTheCatalog() throws {
        try auditCatalog(part: 8)
    }
}

struct CatalogScreen {
    let rows: Array<(identifier: String, frame: CGRect)>
    let top: CGFloat
    let bottom: CGFloat
    var covered: Set<String> = []
}

class CatalogUITestCase: UITestCase {
    static let rowCount = 98

    func openCatalog(from start: Int, to end: Int?, visit: (String) -> Void) {
        tab("Catalog")
        waitFor(host.navigationBars["Catalog"])
        XCTAssertTrue(soon { !catalogScreen().rows.isEmpty }, "The catalog shows no rows")
        var rows: Array<String> = []
        var opened: Set<String> = []
        var reveals: Dictionary<String, Int> = [:]
        var gaps: Dictionary<String, Int> = [:]
        for step in 0... {
            guard step < Self.rowCount * 8 else {
                XCTFail("The catalog walk stopped after \(step) steps, having opened \(opened.count) pages.")
                return
            }
            let screen = catalogScreen()
            let fresh = screen.rows.map(\.identifier).filter { !rows.contains($0) }
            let height = screen.bottom - screen.top
            if let first = fresh.first, let last = rows.last,
                screen.rows.firstIndex(where: { $0.identifier == first }).map({ $0 == 0 || screen.rows[$0 - 1].identifier != last }) ?? true
            {
                gaps[last, default: 0] += 1
                let shown = screen.rows.contains { $0.identifier == last }
                guard gaps[last, default: 0] <= Self.rowCount, !shown, scroll(screen, by: -height / 2) != 0 else {
                    XCTFail("The catalog skipped rows between \(last) and \(first)")
                    return
                }
                continue
            }
            rows.append(contentsOf: fresh)
            let pending = rows.indices.filter { $0 >= start && $0 < end ?? .max && !opened.contains(rows[$0]) }.map { rows[$0] }
            if let next = pending.first, let row = screen.rows.first(where: { $0.identifier == next }) {
                var offset = min(row.frame.minY - screen.top - 8, 0) + max(row.frame.maxY - screen.bottom + 8, 0)
                if offset == 0, screen.covered.contains(next) {
                    offset = row.frame.midY > (screen.top + screen.bottom) / 2 ? row.frame.height : -row.frame.height
                }
                reveals[next, default: 0] += 1
                if offset == 0 || reveals[next, default: 0] > 2 || scroll(screen, by: offset) == 0 {
                    host.buttons[next].tap()
                    open(next, visit: visit)
                    opened.insert(next)
                }
                continue
            }
            if let next = pending.first, let index = rows.firstIndex(of: next),
                let shown = screen.rows.first.flatMap({ rows.firstIndex(of: $0.identifier) }), index < shown
            {
                guard scroll(screen, by: -height * 0.8) != 0 else {
                    XCTFail("The catalog couldn't scroll back to \(next)")
                    return
                }
                continue
            }
            if let end, rows.count >= end, pending.isEmpty { break }
            let distance = screen.rows.last.map { $0.frame.minY - screen.top - height / 2 } ?? 0
            guard scroll(screen, by: max(distance, height / 3)) != 0 else { break }
        }
        if end == nil { XCTAssertEqual(rows.count, Self.rowCount, "Found \(rows)") }
        XCTAssertEqual(opened.count, min(end ?? rows.count, rows.count) - start, "Opened \(opened.sorted())")
    }

    private func scroll(_ screen: CatalogScreen, by distance: CGFloat) -> CGFloat {
        let middle = (screen.top + screen.bottom) / 2
        let row = screen.rows.min { abs($0.frame.midY - middle) < abs($1.frame.midY - middle) }
        let point = row.map { CGPoint(x: $0.frame.midX, y: $0.frame.midY) } ?? CGPoint(x: app.frame.midX, y: middle)
        guard let scrolled = HostLink.shared.scroll(at: point, by: distance) else {
            XCTFail("The app didn't scroll the catalog.")
            return 0
        }
        return scrolled
    }

    private func catalogScreen() -> CatalogScreen {
        let nodes = Host.snapshot().elements
        guard let root = nodes.first?.rect else { return CatalogScreen(rows: [], top: 0, bottom: 0) }
        var rows: Array<(identifier: String, frame: CGRect)> = []
        var top = root.minY
        var bottom = root.maxY
        var covered: Set<String> = []
        for node in nodes {
            switch node.elementType {
            case .navigationBar, .tabBar:
                if node.rect.midY < root.midY {
                    top = max(top, node.rect.maxY)
                } else {
                    bottom = min(bottom, node.rect.minY)
                }
            case .button where node.identifier.hasPrefix("catalog-") && node.identifier != "catalog-close":
                rows.append((node.identifier, node.rect))
                if !node.reachable { covered.insert(node.identifier) }
            default:
                break
            }
        }
        return CatalogScreen(
            rows: rows.filter { $0.frame.maxY > top && $0.frame.minY < bottom }.sorted { $0.frame.minY < $1.frame.minY }, top: top,
            bottom: bottom, covered: covered)
    }

    private func open(_ identifier: String, visit: (String) -> Void) {
        let close = host.buttons["catalog-close"]
        let titled = host.navigationBars.buttons["Catalog"]
        let vertical = host.buttons["BackButton"].firstMatch
        let page = { () -> HostElement? in
            let snapshot = Host.snapshot()
            return [close, titled, vertical].first { $0.exists(in: snapshot) }
        }
        if !soon({ page() != nil }) {
            attachScreenshot("\(identifier) didn't open")
            XCTFail("\(identifier) didn't open")
        }
        XCTAssertFalse(
            app.staticTexts.containing(NSPredicate(format: "label BEGINSWITH 'Unknown element'")).firstMatch.exists,
            "\(identifier) has an unknown element")
        visit(String(identifier.dropFirst("catalog-".count)))
        let leave = { (page() ?? vertical).tap() }
        leave()
        if !host.navigationBars["Catalog"].appears(timeout: 2), page() != nil { leave() }
        XCTAssertTrue(host.navigationBars["Catalog"].appears(), "\(identifier) didn't close")
    }
}
