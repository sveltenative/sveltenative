import UIKit

@MainActor
enum HostAccessibility {
    struct Element: Encodable {
        let type: Int
        let label: String
        let identifier: String
        let value: String?
        let frame: Array<Double>
        let traits: UInt64
        let parent: Int
        let reachable: Bool
    }

    struct Snapshot: Encodable {
        let id: Int
        let elements: Array<Element>
    }

    private static var objects: Array<WeakObject> = []
    private static var current = 0
    private static let automationType = NSSelectorFromString("_accessibilityAutomationType")
    private static let container = NSSelectorFromString("accessibilityContainer")
    private static let identifierSelector = NSSelectorFromString("accessibilityIdentifier")
    private static let identificationSelector = NSSelectorFromString("accessibilityIdentification")

    private struct WeakObject {
        weak var object: NSObject?
    }

    @MainActor
    private struct Walk {
        var elements: Array<Element> = []
        var objects: Array<WeakObject> = []

        mutating func visit(_ object: NSObject, parent: Int, isBlocked: Bool, isInside: Bool, window: UIWindow) {
            if let view = object as? UIView, view.isHidden || view.alpha < 0.01 { return }
            guard !object.accessibilityElementsHidden else { return }
            let type = HostAccessibility.automationType(of: object)
            let identifier = HostAccessibility.identifier(of: object)
            var index = parent
            if object.isAccessibilityElement || (!isInside && (type != 0 || !identifier.isEmpty)) {
                let frame = window.convert(object.accessibilityFrame, from: window.screen.coordinateSpace)
                let center = CGPoint(x: frame.midX, y: frame.midY)
                index = elements.count
                elements.append(
                    Element(
                        type: type,
                        label: object.accessibilityLabel ?? "",
                        identifier: identifier,
                        value: object.accessibilityValue,
                        frame: [frame.minX, frame.minY, frame.width, frame.height].map { $0.isFinite ? Double($0) : 0 },
                        traits: object.accessibilityTraits.rawValue,
                        parent: parent,
                        reachable: !isBlocked && window.bounds.contains(center)
                            && HostAccessibility.isReachable(object, from: window.hitTest(center, with: nil))
                    ))
                objects.append(WeakObject(object: object))
            }
            let children =
                object.isAccessibilityElement
                ? HostAccessibility.accessibilityChildren(of: object) : HostAccessibility.children(of: object)
            let modal = children.last { ($0 as? UIView).map { !$0.isHidden && $0.accessibilityViewIsModal } == true }
            for child in children {
                visit(
                    child, parent: index, isBlocked: isBlocked || (modal != nil && child !== modal),
                    isInside: isInside || object.isAccessibilityElement, window: window)
            }
        }
    }

    static func snapshot() -> Snapshot {
        current += 1
        var walk = Walk()
        for window in windows {
            walk.visit(window, parent: -1, isBlocked: false, isInside: false, window: window)
        }
        objects = walk.objects
        return Snapshot(id: current, elements: walk.elements)
    }

    static func activate(_ index: Int, in snapshot: Int) -> String? {
        guard snapshot == current else { return "The snapshot is stale." }
        guard objects.indices.contains(index), let object = objects[index].object else { return "The element is gone." }
        if object.accessibilityTraits.contains(.notEnabled) { return "The element is disabled." }
        guard let window = view(of: object)?.window else { return "The element has no window." }
        let frame = window.convert(object.accessibilityFrame, from: window.screen.coordinateSpace)
        let center = CGPoint(x: frame.midX, y: frame.midY)
        guard window.bounds.contains(center) else { return "The element is off screen." }
        let hit = window.hitTest(center, with: nil)
        guard isReachable(object, from: hit) else {
            return "The element is covered by \(hit.map { String(describing: type(of: $0)) } ?? "nothing")."
        }
        if object.accessibilityActivate() { return nil }
        var view = hit
        while let current = view, !(current is UIControl) { view = current.superview }
        guard let control = view as? UIControl, control.isEnabled,
            frame.insetBy(dx: -1, dy: -1).contains(control.convert(control.bounds, to: window))
        else { return "The element doesn't respond to activation." }
        control.sendActions(for: .touchUpInside)
        return nil
    }

    static var signature: Int {
        var hasher = Hasher()
        for window in windows { fingerprint(window, into: &hasher) }
        return hasher.finalize()
    }

    static var isTransitioning: Bool {
        windows.contains { window in
            var controller = window.rootViewController
            while let current = controller {
                if current.transitionCoordinator != nil || current.isBeingPresented || current.isBeingDismissed { return true }
                controller = current.presentedViewController
            }
            return false
        }
    }

    private static var windows: Array<UIWindow> {
        UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap(\.windows).filter { !$0.isHidden }
    }

    private static func fingerprint(_ object: NSObject, into hasher: inout Hasher) {
        if let view = object as? UIView, view.isHidden || view.alpha < 0.01 { return }
        guard !object.accessibilityElementsHidden else { return }
        if object.isAccessibilityElement {
            hasher.combine(object.accessibilityLabel)
            hasher.combine(object.accessibilityValue)
            hasher.combine(object.accessibilityTraits.rawValue)
            let frame = object.accessibilityFrame
            for edge in [frame.minX, frame.minY, frame.width, frame.height] { hasher.combine(edge.rounded()) }
            return
        }
        for child in children(of: object) { fingerprint(child, into: &hasher) }
    }

    private static func automationType(of object: NSObject) -> Int {
        guard object.responds(to: automationType) else { return 0 }
        typealias Getter = @convention(c) (NSObject, Selector) -> Int
        let getter = unsafeBitCast(object.method(for: automationType), to: Getter.self)
        return getter(object, automationType)
    }

    private static func identifier(of object: NSObject) -> String {
        if object.responds(to: identificationSelector),
            let value = object.perform(identificationSelector)?.takeUnretainedValue() as? String,
            !value.isEmpty
        {
            return value
        }
        guard object.responds(to: identifierSelector) else { return "" }
        return object.perform(identifierSelector)?.takeUnretainedValue() as? String ?? ""
    }

    private static func accessibilityChildren(of object: NSObject) -> Array<NSObject> {
        if let elements = object.accessibilityElements { return elements.compactMap { $0 as? NSObject } }
        let count = object.accessibilityElementCount()
        guard count != NSNotFound, count > 0 else { return [] }
        return (0..<count).compactMap { object.accessibilityElement(at: $0) as? NSObject }
    }

    private static func children(of object: NSObject) -> Array<NSObject> {
        let explicit = accessibilityChildren(of: object)
        guard explicit.isEmpty, object.accessibilityElements == nil else { return explicit }
        return (object as? UIView)?.subviews ?? []
    }

    private static func view(of object: NSObject) -> UIView? {
        var current: Any? = object
        while let candidate = current as? NSObject {
            if let view = candidate as? UIView { return view }
            current = candidate.responds(to: container) ? candidate.value(forKey: "accessibilityContainer") : nil
        }
        return nil
    }

    private static func isReachable(_ object: NSObject, from hit: UIView?) -> Bool {
        guard let hit, let view = view(of: object) else { return false }
        return hit.isDescendant(of: view) || (hit is UIControl && view.isDescendant(of: hit))
    }
}
