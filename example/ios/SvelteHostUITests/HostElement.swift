import XCTest

struct HostSnapshot: Decodable {
    let id: Int
    let elements: Array<HostNode>
}

struct HostNode: Decodable {
    let type: Int
    let label: String
    let identifier: String
    let value: String?
    let frame: Array<Double>
    let traits: UInt64
    let parent: Int
    let reachable: Bool

    var elementType: XCUIElement.ElementType {
        guard type != 0, let known = XCUIElement.ElementType(rawValue: UInt(type)) else { return .other }
        return known
    }
    var rect: CGRect { CGRect(x: frame[0], y: frame[1], width: frame[2], height: frame[3]) }
    var isSelected: Bool { traits & UIAccessibilityTraits.selected.rawValue != 0 }
    var isEnabled: Bool { traits & UIAccessibilityTraits.notEnabled.rawValue == 0 }
}

@objc private final class HostValues: NSObject {
    @objc let label: String
    @objc let identifier: String
    @objc let value: String?
    @objc let elementType: UInt
    @objc let isSelected: Bool
    @objc let isEnabled: Bool

    init(_ node: HostNode) {
        label = node.label
        identifier = node.identifier
        value = node.value
        elementType = UInt(node.type)
        isSelected = node.isSelected
        isEnabled = node.isEnabled
    }
}

protocol HostScope {
    func descendants(matching type: XCUIElement.ElementType) -> HostQuery
}

extension HostScope {
    var buttons: HostQuery { descendants(matching: .button) }
    var staticTexts: HostQuery { descendants(matching: .staticText) }
    var switches: HostQuery { descendants(matching: .switch) }
    var navigationBars: HostQuery { descendants(matching: .navigationBar) }
    var images: HostQuery { descendants(matching: .image) }
    var textFields: HostQuery { descendants(matching: .textField) }
    var tabBars: HostQuery { descendants(matching: .tabBar) }
    var otherElements: HostQuery { descendants(matching: .other) }
    var cells: HostQuery { descendants(matching: .cell) }
    var links: HostQuery { descendants(matching: .link) }
    var alerts: HostQuery { descendants(matching: .alert) }
    var sliders: HostQuery { descendants(matching: .slider) }
    var steppers: HostQuery { descendants(matching: .stepper) }
    var scrollViews: HostQuery { descendants(matching: .scrollView) }
    var collectionViews: HostQuery { descendants(matching: .collectionView) }
    var segmentedControls: HostQuery { descendants(matching: .segmentedControl) }
    var progressIndicators: HostQuery { descendants(matching: .progressIndicator) }
    var pageIndicators: HostQuery { descendants(matching: .pageIndicator) }
    var datePickers: HostQuery { descendants(matching: .datePicker) }
    var toolbars: HostQuery { descendants(matching: .toolbar) }
}

struct Host: HostScope {
    let app: XCUIApplication

    func descendants(matching type: XCUIElement.ElementType) -> HostQuery {
        HostQuery(scope: nil, filters: [.type(type)], xcui: app.descendants(matching: type))
    }

    static func snapshot() -> HostSnapshot {
        for _ in 0..<3 {
            if let snapshot = HostLink.shared.snapshot() { return snapshot }
        }
        XCTFail("The app didn't answer a snapshot.")
        return HostSnapshot(id: 0, elements: [])
    }
}

struct HostQuery: HostScope {
    enum Filter {
        case type(XCUIElement.ElementType)
        case key(String)
        case predicate(NSPredicate)
        case containing(XCUIElement.ElementType, String?)
    }

    let scope: ((HostSnapshot) -> Array<Int>)?
    let filters: Array<Filter>
    let xcui: XCUIElementQuery

    func descendants(matching type: XCUIElement.ElementType) -> Self {
        Self(scope: matches, filters: [.type(type)], xcui: xcui.descendants(matching: type))
    }

    subscript(key: String) -> HostElement {
        HostElement(query: adding(.key(key), xcui.matching(identifier: key)), pick: .only, xcui: xcui[key])
    }

    var firstMatch: HostElement { HostElement(query: self, pick: .first, xcui: xcui.firstMatch) }
    var element: HostElement { HostElement(query: self, pick: .only, xcui: xcui.element) }
    func element(boundBy index: Int) -> HostElement { HostElement(query: self, pick: .index(index), xcui: xcui.element(boundBy: index)) }

    func matching(identifier: String) -> Self { adding(.key(identifier), xcui.matching(identifier: identifier)) }
    func matching(_ predicate: NSPredicate) -> Self { adding(.predicate(predicate), xcui.matching(predicate)) }

    func containing(_ type: XCUIElement.ElementType, identifier: String?) -> Self {
        adding(.containing(type, identifier), xcui.containing(type, identifier: identifier))
    }

    private func adding(_ filter: Filter, _ query: XCUIElementQuery) -> Self {
        Self(scope: scope, filters: filters + [filter], xcui: query)
    }

    func matches(_ snapshot: HostSnapshot) -> Array<Int> {
        let nodes = snapshot.elements
        var candidates: Array<Int>
        if let scope {
            let roots = Set(scope(snapshot))
            candidates = nodes.indices.filter { Self.ancestors(of: $0, in: nodes).contains(where: roots.contains) }
        } else {
            candidates = Array(nodes.indices)
        }
        for filter in filters {
            switch filter {
            case let .type(type):
                candidates = candidates.filter { type == .any || nodes[$0].elementType == type }
            case let .key(key):
                candidates = candidates.filter { nodes[$0].identifier == key || nodes[$0].label == key }
            case let .predicate(predicate):
                candidates = candidates.filter { predicate.evaluate(with: HostValues(nodes[$0])) }
            case let .containing(type, identifier):
                let inner = Set(
                    nodes.indices.filter { index in
                        let node = nodes[index]
                        return (type == .any || node.elementType == type)
                            && (identifier == nil || node.identifier == identifier || node.label == identifier)
                    })
                candidates = candidates.filter { candidate in
                    inner.contains { Self.ancestors(of: $0, in: nodes).contains(candidate) }
                }
            }
        }
        return candidates
    }

    private static func ancestors(of index: Int, in nodes: Array<HostNode>) -> Array<Int> {
        var chain: Array<Int> = []
        var current = nodes[index].parent
        while current >= 0 {
            chain.append(current)
            current = nodes[current].parent
        }
        return chain
    }
}

struct HostElement: HostScope {
    enum Pick {
        case only, first
        case index(Int)
    }

    let query: HostQuery
    let pick: Pick
    let xcui: XCUIElement

    func descendants(matching type: XCUIElement.ElementType) -> HostQuery {
        HostQuery(scope: indices, filters: [.type(type)], xcui: xcui.descendants(matching: type))
    }

    var firstMatch: Self { Self(query: query, pick: .first, xcui: xcui.firstMatch) }

    func exists(in snapshot: HostSnapshot) -> Bool { !indices(snapshot).isEmpty }

    private func indices(_ snapshot: HostSnapshot) -> Array<Int> {
        let matches = query.matches(snapshot)
        switch pick {
        case .only: return matches
        case .first: return Array(matches.prefix(1))
        case let .index(index): return matches.indices.contains(index) ? [matches[index]] : []
        }
    }

    private func resolve() -> (snapshot: HostSnapshot, index: Int)? {
        let snapshot = Host.snapshot()
        let found = indices(snapshot)
        guard let index = found.first else { return nil }
        if found.count > 1 {
            XCTFail("\(found.count) elements match \(xcui), as XCUITest's query would also report.")
        }
        return (snapshot, index)
    }

    private var node: HostNode? { resolve().map { $0.snapshot.elements[$0.index] } }

    var exists: Bool { isPresent || isOnlyInXCUITest() }

    private var isPresent: Bool { !indices(Host.snapshot()).isEmpty }

    private func isOnlyInXCUITest() -> Bool {
        guard xcui.exists else { return false }
        XCTFail("XCUITest finds \(xcui), but the app's snapshot doesn't.")
        return true
    }
    var label: String { node?.label ?? xcui.label }
    var identifier: String { node?.identifier ?? xcui.identifier }
    var value: Any? { node.map { $0.value as Any? } ?? xcui.value }
    var isSelected: Bool { node?.isSelected ?? xcui.isSelected }
    var isEnabled: Bool { node?.isEnabled ?? xcui.isEnabled }

    func tap() {
        guard poll(1, { isPresent }), let target = resolve() else {
            print("HostElement taps \(xcui) with XCUITest because the app's snapshot doesn't have it.")
            xcui.tap()
            return
        }
        var refusal = HostLink.shared.activate(target.index, in: target.snapshot.id)
        let deadline = Date.now.addingTimeInterval(1)
        while refusal?.hasPrefix("The element is covered") == true, Date.now < deadline, let retry = resolve() {
            RunLoop.current.run(until: .now.addingTimeInterval(0.1))
            refusal = HostLink.shared.activate(retry.index, in: retry.snapshot.id)
        }
        if let refusal {
            print("HostElement taps \(xcui) with XCUITest because \(refusal)")
            xcui.tap()
        }
    }

    func appears(timeout: TimeInterval = 5) -> Bool {
        poll(timeout) { isPresent } || isOnlyInXCUITest()
    }

    func disappears(timeout: TimeInterval = 5) -> Bool {
        poll(timeout) { !isPresent } && !isOnlyInXCUITest()
    }

    func waitForLabel(_ label: String, timeout: TimeInterval = 5) -> Bool {
        poll(timeout) { node?.label == label }
    }

    func waitForLabel(containing text: String, timeout: TimeInterval = 5) -> Bool {
        poll(timeout) { node?.label.contains(text) == true }
    }

    func waitForLabel(timeout: TimeInterval = 5, where matches: (String) -> Bool) -> Bool {
        poll(timeout) { node.map { matches($0.label) } == true }
    }

    func waitForValue(_ value: String, timeout: TimeInterval = 5) -> Bool {
        poll(timeout) { node?.value == value }
    }

    private func poll(_ timeout: TimeInterval, _ condition: () -> Bool) -> Bool {
        let deadline = Date.now.addingTimeInterval(timeout)
        while !condition() {
            guard Date.now < deadline else { return false }
            RunLoop.current.run(until: .now.addingTimeInterval(0.1))
        }
        return true
    }
}
