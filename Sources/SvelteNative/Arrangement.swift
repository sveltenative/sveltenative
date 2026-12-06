import SwiftUI

enum Arrangement {
    static let unsupportedAncestors: Set<String> = ["sn-list", "form"]
    static let unsupportedDescendants: Set<String> = ["sn-stack", "sn-split", "sn-tabs"]

    static func isOverlay(_ value: JSONValue?) -> Bool {
        value?.string == "overlay"
    }

    static func fixedSize(_ value: JSONValue?) -> (horizontal: Bool, vertical: Bool)? {
        switch value {
        case .bool(true): (true, true)
        case .string("horizontal"): (true, false)
        case .string("vertical"): (false, true)
        default: nil
        }
    }

    static func overlayEdge(_ value: JSONValue?) -> Edge? {
        switch value?.string {
        case "top": .top
        case "bottom": .bottom
        case "leading": .leading
        case "trailing": .trailing
        default: nil
        }
    }

    static func fallbackAxis(axes: Axis.Set, horizontalSizeClass: UserInterfaceSizeClass?) -> Axis {
        if axes == .horizontal { return .horizontal }
        if axes == .vertical { return .vertical }
        return horizontalSizeClass == .regular ? .horizontal : .vertical
    }

    static func axis(between first: CGRect?, and second: CGRect?) -> Axis? {
        guard let first, let second, !first.isEmpty, !second.isEmpty else { return nil }
        let overlap = first.intersection(second)
        if overlap.width > 1, overlap.height > 1 { return nil }
        return first.maxY <= second.minY + 1 || second.maxY <= first.minY + 1 ? .vertical : .horizontal
    }

    static func payload(zIndex: Int, axis: Axis?) -> JSONValue {
        let name: JSONValue =
            switch axis {
            case .horizontal: "horizontal"
            case .vertical: "vertical"
            case nil: .null
            }
        return ["zindex": JSONValue(zIndex), "axis": name]
    }

    static func problems(of node: Node, in store: NodeStore) -> Array<String> {
        var problems: Array<String> = []
        var parentID = node.parentID
        while let id = parentID, let parent = store.node(id) {
            let isScrolling = !BoxScroll.axes(of: parent).isEmpty
            if isScrolling || unsupportedAncestors.contains(parent.name) {
                let name = isScrolling ? "scrolling <\(parent.tag)>" : "<\(parent.tag)>"
                problems.append(
                    "An <ios:arrangement> is inside a \(name), which SwiftUI doesn't support, so it can't size its two parts. Put it outside the \(name), and put the \(name) inside a <primary> or <secondary> instead."
                )
                break
            }
            parentID = parent.parentID
        }
        var pending = node.children
        while let child = pending.popLast() {
            if unsupportedDescendants.contains(child.name) {
                problems.append(
                    "An <ios:arrangement> contains a <\(child.name)>, which SwiftUI doesn't support. Put the <ios:arrangement> inside the <\(child.name)>'s screen instead."
                )
                break
            }
            pending.append(contentsOf: child.children)
        }
        return problems
    }
}

private struct Placement {
    let axis: Axis?
    let isMeasured: Bool

    func payload(zIndex: Int) -> JSONValue? {
        isMeasured ? Arrangement.payload(zIndex: zIndex, axis: axis) : nil
    }
}

struct ArrangementElement: View {
    let node: Node
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @State private var frames: [Bool: CGRect] = [:]
    #if DEBUG
        @Environment(SvelteRuntime.self) private var runtime
    #endif

    var body: some View {
        let primary = node.attachment("primary")
        let secondary = node.attachment("secondary")
        let isOverlay = Arrangement.isOverlay(node.attributes["variant"])
        let axes = LayoutOptions.axes(node.attributes["axes"])
        arranged(primary: primary, secondary: secondary, isOverlay: isOverlay, axes: axes)
            #if DEBUG
                .onAppear {
                    for problem in Arrangement.problems(of: node, in: runtime.store) {
                        runtime.store.diagnostics.report(problem, element: node.name, location: node.location)
                    }
                }
            #endif
    }

    @ViewBuilder
    private func arranged(primary: Node?, secondary: Node?, isOverlay: Bool, axes: Axis.Set) -> some View {
        let isMeasured = (primary == nil || frames[true] != nil) && (secondary == nil || frames[false] != nil)
        let axis = primary != nil && secondary != nil ? Arrangement.axis(between: frames[true], and: frames[false]) : nil
        let placement = Placement(axis: axis, isMeasured: isMeasured)
        #if os(iOS) && !targetEnvironment(macCatalyst)
            if #available(iOS 27.1, *) {
                let view = ArrangementView {
                    part(primary, isPrimary: true, placement: placement)
                } secondary: {
                    part(secondary, isPrimary: false, placement: placement)
                }
                if isOverlay {
                    view.arrangementViewStyle(.overlay.axes(axes))
                } else {
                    view.arrangementViewStyle(.split.axes(axes))
                }
            } else {
                stacked(primary: primary, secondary: secondary, isOverlay: isOverlay, axes: axes, placement: placement)
            }
        #else
            stacked(primary: primary, secondary: secondary, isOverlay: isOverlay, axes: axes, placement: placement)
        #endif
    }

    @ViewBuilder
    private func stacked(primary: Node?, secondary: Node?, isOverlay: Bool, axes: Axis.Set, placement: Placement) -> some View {
        if isOverlay {
            ZStack {
                part(secondary, isPrimary: false, placement: placement)
                part(primary, isPrimary: true, placement: placement)
            }
        } else {
            let stacked = Arrangement.fallbackAxis(axes: axes, horizontalSizeClass: horizontalSizeClass)
            let layout = stacked == .horizontal ? AnyLayout(HStackLayout(spacing: 0)) : AnyLayout(VStackLayout(spacing: 0))
            layout {
                part(primary, isPrimary: true, placement: placement)
                part(secondary, isPrimary: false, placement: placement)
            }
        }
    }

    private func part(_ node: Node?, isPrimary: Bool, placement: Placement) -> some View {
        ArrangementPart(node: node, placement: placement, zIndex: isPrimary && isOverlay ? 1 : 0) { frames[isPrimary] = $0 }
    }

    private var isOverlay: Bool { Arrangement.isOverlay(node.attributes["variant"]) }
}

private struct ArrangementPart: View {
    let node: Node?
    let placement: Placement
    let zIndex: Int
    let onFrame: (CGRect) -> Void

    var body: some View {
        if let node {
            let attributes = node.attributes
            VStack(spacing: 0) { Children(node: node) }
                .onGeometryChange(for: CGRect.self) {
                    $0.frame(in: .global)
                } action: {
                    onFrame($0)
                }
                .modifier(PlacementReporter(node: node, payload: placement.payload(zIndex: zIndex)))
                .layoutPriority(attributes["layoutpriority"]?.number ?? 0)
                .modifier(PartLayout(attributes: attributes, fixed: Arrangement.fixedSize(attributes["fixedsize"])))
        }
    }
}

private struct PartLayout: ViewModifier {
    let attributes: [String: JSONValue]
    let fixed: (horizontal: Bool, vertical: Bool)?

    func body(content: Content) -> some View {
        #if os(iOS) && !targetEnvironment(macCatalyst)
            if #available(iOS 27.1, *) {
                let edge = Arrangement.overlayEdge(attributes["overlayedge"])
                content
                    .splitArrangementLayoutRatio(attributes["ratio"]?.number.map { CGFloat($0) })
                    .splitArrangementFixedLayoutSize(horizontal: fixed?.horizontal ?? false, vertical: fixed?.vertical ?? false)
                    .splitArrangementLayoutSize(
                        minWidth: length("minWidth"), idealWidth: length("idealWidth"), maxWidth: length("maxWidth"),
                        minHeight: length("minHeight"), idealHeight: length("idealHeight"), maxHeight: length("maxHeight")
                    )
                    .overlayArrangementEdge(edge.flatMap(Self.vertical))
                    .overlayArrangementEdge(edge.flatMap(Self.horizontal))
            } else {
                content
            }
        #else
            content
        #endif
    }

    private func length(_ key: String) -> CGFloat? {
        guard case let .object(size) = attributes["splitsize"] else { return nil }
        return size[key]?.number.map { CGFloat($0) }
    }

    private static func vertical(_ edge: Edge) -> VerticalEdge? {
        switch edge {
        case .top: .top
        case .bottom: .bottom
        default: nil
        }
    }

    private static func horizontal(_ edge: Edge) -> HorizontalEdge? {
        switch edge {
        case .leading: .leading
        case .trailing: .trailing
        default: nil
        }
    }
}

private struct PlacementReporter: ViewModifier {
    let node: Node
    let payload: JSONValue?
    @Environment(SvelteRuntime.self) private var runtime

    func body(content: Content) -> some View {
        content.onChange(of: payload, initial: true) { _, payload in
            if let payload { runtime.dispatch(node.id, "arrangementchange", payload) }
        }
    }
}
