import XCTest

final class CatalogFirstQuarterUITests: CatalogUITestCase {
    func testOpensTheFirstQuarterOfTheCatalog() {
        openCatalog(from: 0, to: 25)
    }
}

final class CatalogSecondQuarterUITests: CatalogUITestCase {
    func testOpensTheSecondQuarterOfTheCatalog() {
        openCatalog(from: 25, to: 49)
    }
}

final class CatalogThirdQuarterUITests: CatalogUITestCase {
    func testOpensTheThirdQuarterOfTheCatalog() {
        openCatalog(from: 49, to: 74)
    }
}

final class CatalogFourthQuarterUITests: CatalogUITestCase {
    func testOpensTheFourthQuarterOfTheCatalog() {
        openCatalog(from: 74)
    }
}

struct CatalogScreen {
    let rows: Array<(identifier: String, frame: CGRect)>
    let top: CGFloat
    let bottom: CGFloat
}

class CatalogUITestCase: UITestCase {
    static let rowCount = 98

    func openCatalog(from start: Int = 0, to end: Int? = nil, visit: (String) -> Void = { _ in }) {
        tab("Catalog")
        waitFor(app.navigationBars["Catalog"])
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
                let offset = min(row.frame.minY - screen.top - 8, 0) + max(row.frame.maxY - screen.bottom + 8, 0)
                reveals[next, default: 0] += 1
                if offset == 0 || reveals[next, default: 0] > 2 || scroll(screen, by: offset) == 0 {
                    app.buttons[next].tap()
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
        guard let root = try? app.snapshot() else { return CatalogScreen(rows: [], top: 0, bottom: 0) }
        var rows: Array<(identifier: String, frame: CGRect)> = []
        var top = root.frame.minY
        var bottom = root.frame.maxY
        var pending = [root]
        while let node = pending.popLast() {
            switch node.elementType {
            case .navigationBar, .tabBar:
                if node.frame.midY < root.frame.midY {
                    top = max(top, node.frame.maxY)
                } else {
                    bottom = min(bottom, node.frame.minY)
                }
            case .button where node.identifier.hasPrefix("catalog-") && node.identifier != "catalog-close":
                rows.append((node.identifier, node.frame))
            default:
                break
            }
            pending.append(contentsOf: node.children)
        }
        return CatalogScreen(
            rows: rows.filter { $0.frame.maxY > top && $0.frame.minY < bottom }.sorted { $0.frame.minY < $1.frame.minY }, top: top,
            bottom: bottom)
    }

    private func open(_ identifier: String, visit: (String) -> Void) {
        let close = app.buttons["catalog-close"]
        let titled = app.navigationBars.buttons["Catalog"]
        let vertical = app.buttons["BackButton"].firstMatch
        if !soon({ close.exists || titled.exists || vertical.exists }) {
            attachScreenshot("\(identifier) didn't open")
            XCTFail("\(identifier) didn't open")
        }
        XCTAssertFalse(
            app.staticTexts.containing(NSPredicate(format: "label BEGINSWITH 'Unknown element'")).firstMatch.exists,
            "\(identifier) has an unknown element")
        visit(String(identifier.dropFirst("catalog-".count)))
        let leave = { close.exists ? close.tap() : (titled.exists ? titled : vertical).tap() }
        leave()
        if !app.navigationBars["Catalog"].appears(timeout: 2), close.exists || titled.exists || vertical.exists { leave() }
        XCTAssertTrue(app.navigationBars["Catalog"].appears(), "\(identifier) didn't close")
    }
}
