import SvelteNativeLayout
import SwiftUI

nonisolated struct BoxItemKey: LayoutValueKey {
    static let defaultValue: Node? = nil
}

nonisolated struct BoxFitKey: LayoutValueKey {
    static let defaultValue = false
}

struct BoxElement: View {
    let node: Node
    let isNested: Bool
    var layers: Array<Node>?
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @Environment(\.legibilityWeight) private var legibilityWeight
    @Environment(\.displayScale) private var displayScale
    @Environment(\.locale) private var locale
    @Environment(\.layoutDirection) private var layoutDirection
    @Environment(\.font) private var font
    @Environment(\.textBase) private var textBase
    @Environment(\.textCase) private var textCase
    @Environment(\.controlSize) private var controlSize
    @Environment(\.imageScale) private var imageScale
    @Environment(\.collapsesBoxMargins) private var collapsesBoxMargins
    @Environment(\.queryContainers) private var containers
    @Environment(SvelteRuntime.self) private var runtime

    var body: some View {
        let environment = BoxEnvironment(
            dynamicTypeSize: dynamicTypeSize, legibilityWeight: legibilityWeight, displayScale: displayScale, locale: locale,
            layoutDirection: layoutDirection, font: font, textBase: textBase, textCase: textCase, controlSize: controlSize,
            imageScale: imageScale, collapsesMargins: isNested && collapsesBoxMargins
        )
        let name = layers == nil ? node.attributes["container"]?.string : nil
        let own = name.map { _ in node.queryContainer }
        let scope = QueryScope(containers: containers, own: own, ownName: name ?? "")
        let outcomes = containers.outcomes(of: [node]) + scope.inner.outcomes(of: node.children)
        laidOut(environment: environment, scope: scope, outcomes: outcomes)
            .environment(\.queryContainers, scope.inner)
            .ifLet(own) { view, own in
                view.onGeometryChange(
                    for: BoxPlacement.self, of: { BoxPlacement(width: MainActor.assumeIsolated { own.placedWidth }, size: $0.size) },
                    action: { settle(own, at: $0) })
            }
    }

    @ViewBuilder private func laidOut(environment: BoxEnvironment, scope: QueryScope, outcomes: Array<Bool?>) -> some View {
        let axes = BoxScroll.axes(of: node)
        if let layers {
            let layout = BoxLayout(
                node: node, style: BoxSource(), environment: environment.uncollapsed, isNested: true, scope: scope, part: .content)
            layout {
                ForEach(layers) { layer in
                    NodeView(node: layer, isBoxItem: true).layoutValue(key: BoxItemKey.self, value: layer).zIndex(layer.paintOrder)
                }
            }
        } else if axes.isEmpty {
            let layout = BoxLayout(
                node: node, style: BoxStyle.source(of: node), environment: environment, isNested: isNested, scope: scope, outcomes: outcomes
            )
            layout { Children(node: node) }
        } else {
            ScrollBox(node: node, axes: axes, environment: environment, isNested: isNested, scope: scope, outcomes: outcomes)
        }
    }

    private func settle(_ own: QueryContainer, at placement: BoxPlacement) {
        own.settledWidth = placement.width
        guard !node.listens(to: "resize") else { return }
        runtime.dispatch(node.id, "resize", ["width": .number(placement.size.width), "height": .number(placement.size.height)])
    }

    static let names: Set<String> = ["div", "section", "header", "footer", "nav", "main", "article", "aside"]

    static func isBox(_ node: Node) -> Bool {
        guard node.kind == .element else { return false }
        if names.contains(node.name) { return true }
        guard [LoweredStack.column, LoweredStack.row].contains(node.name) else { return false }
        let style = BoxStyle.declared(node)
        return style.count > 1 && style[0] == 1 && [1, 2].contains(style[1])
    }
}

nonisolated enum BoxPart: Equatable {
    case whole
    case frame(fills: Axis.Set)
    case content
}

nonisolated struct BoxPlacement: Equatable {
    let width: CGFloat?
    let size: CGSize
}

nonisolated struct BoxEnvironment: Equatable, Sendable {
    let dynamicTypeSize: DynamicTypeSize
    let legibilityWeight: LegibilityWeight?
    let displayScale: CGFloat
    let locale: Locale
    let layoutDirection: LayoutDirection
    let font: Font?
    let textBase: TextBase
    let textCase: Text.Case?
    let controlSize: ControlSize
    let imageScale: Image.Scale
    var collapsesMargins: Bool

    var uncollapsed: Self {
        var environment = self
        environment.collapsesMargins = false
        return environment
    }
}

extension EnvironmentValues {
    @Entry var collapsesBoxMargins = false
}

enum BoxStyle {
    static let inline: Set<String> = [
        "span", "a", "button", "img", "input", "select", "textarea", "label", "strong", "em", "code",
        "small", "time", "output", "sn-icon", "iframe", "progress", "meter", "svg", "canvas",
    ]
    private static let fitContent: Array<Double> = [19, 5, 0]

    static func of(_ node: Node) -> Array<Double> {
        guard node.kind == .element else { return [] }
        let style = declared(node) + attributed(node.attributes)
        return inline.contains(node.name) ? fitContent + style : style
    }

    static func source(of node: Node) -> BoxSource {
        BoxSource(base: of(node), queries: BoxQuery.all(of: node))
    }

    static func attributed(_ attributes: [String: JSONValue]) -> Array<Double> {
        var style: Array<Double> = []
        switch attributes["boxsizing"]?.string {
        case "border-box": style += [3, 0]
        case "content-box": style += [3, 1]
        default: break
        }
        for (name, tag) in [("width", 19.0), ("height", 20), ("minwidth", 21), ("minheight", 22), ("maxwidth", 23), ("maxheight", 24)] {
            switch attributes[name] {
            case let .number(points): style += [tag, 1, points]
            case .string("infinity") where tag < 21: style += [tag, 2, 1]
            default: break
            }
        }
        guard let margin = Edges(attributes["margin"]) else { return style }
        for (edge, tag) in [(margin.top, 25.0), (margin.leading, 26), (margin.bottom, 27), (margin.trailing, 28)] {
            switch edge {
            case let .number(points): style += [tag, 1, points]
            case .string("auto"): style += [tag, 0, 0]
            default: break
            }
        }
        return style
    }

    nonisolated static func isBlock(_ style: Array<Double>) -> Bool {
        !(style.count > 1 && style[0] == 1 && style[1] != 0)
    }

    static func declared(_ node: Node) -> Array<Double> {
        guard case let .array(values) = node.attributes["boxstyle"] else { return [] }
        return values.compactMap(\.number)
    }
}

struct BoxLayout: Layout {
    let node: Node
    let style: BoxSource
    let environment: BoxEnvironment
    let isNested: Bool
    var scope = QueryScope()
    var outcomes: Array<Bool?> = []
    var part = BoxPart.whole

    func makeCache(subviews: Subviews) -> BoxEngine {
        let engine = BoxEngine()
        engine.sync(style: style, environment: environment, scope: scope, subviews: subviews)
        return engine
    }

    func updateCache(_ cache: inout BoxEngine, subviews: Subviews) {
        cache.sync(style: style, environment: environment, scope: scope, subviews: subviews)
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout BoxEngine) -> CGSize {
        let fills: Axis.Set = if case let .frame(fills) = part { fills } else { [] }
        let size = cache.size(for: proposal, isNested: isNested, fills: fills, subviews: subviews)
        if proposal.height == nil, part != .content {
            _ = onMain { node.boxMargins = [size.top_positive, size.top_negative, size.bottom_positive, size.bottom_negative] }
        }
        return CGSize(width: CGFloat(size.width), height: CGFloat(size.height))
    }

    func placeSubviews(in bounds: CGRect, proposal _: ProposedViewSize, subviews: Subviews, cache: inout BoxEngine) {
        guard case .frame = part else {
            cache.place(in: bounds, subviews: subviews)
            return
        }
        subviews.first?.place(at: bounds.origin, anchor: .topLeading, proposal: ProposedViewSize(bounds.size))
    }

    func explicitAlignment(
        of guide: VerticalAlignment, in bounds: CGRect, proposal _: ProposedViewSize, subviews: Subviews, cache: inout BoxEngine
    ) -> CGFloat? {
        guard guide == .firstTextBaseline || guide == .lastTextBaseline else { return nil }
        return cache.baseline(in: bounds.size, subviews: subviews).map { bounds.minY + $0 }
    }
}

nonisolated final class BoxEngine {
    private let tree = sn_layout_tree_new()
    private let root: UInt32
    private var leaves: Array<UInt32> = []
    private var readers: Set<UInt32> = []
    private var slots: [Key: Slot] = [:]
    private var source: BoxSource?
    private var style: Array<Double>?
    private var environment: BoxEnvironment?
    private var scope = QueryScope()
    private var isQueried = false
    private var placed: CGSize?

    private struct Key: Hashable {
        let id: Int?
        let occurrence: Int
    }

    private struct Item {
        let id: Int?
        let isScroller: Bool
        var state: State?
    }

    private struct State {
        let source: BoxSource
        let style: Array<Double>
        let revision: Int
        let contentRevision: Int
    }

    private struct Slot {
        let leaf: UInt32
        var source = BoxSource()
        var style: Array<Double> = []
        var revision = -1
        var contentRevision = -1
    }

    init() {
        root = sn_layout_node_new(tree)
        sn_layout_node_set_tag(tree, root, -1)
    }

    deinit {
        sn_layout_tree_free(tree)
    }

    func sync(style source: BoxSource, environment: BoxEnvironment, scope: QueryScope, subviews: LayoutSubviews) {
        var isChanged = false
        self.scope = scope
        self.source = source
        isQueried = !source.queries.isEmpty
        if let style = onMain({ source.resolved(in: scope.containers) }), style != self.style {
            self.style = style
            Self.apply(style, to: root, in: tree)
            isChanged = true
        }
        let isRemeasured = environment != self.environment
        self.environment = environment
        let items = Self.items(of: subviews, in: scope.inner, isFlow: BoxStyle.isBlock(self.style ?? []))
        var previous = slots
        var occurrences: [Int?: Int] = [:]
        var order: Array<UInt32> = []
        order.reserveCapacity(items.count)
        slots.removeAll(keepingCapacity: true)
        for (index, item) in items.enumerated() {
            let occurrence = occurrences[item.id, default: 0]
            occurrences[item.id] = occurrence + 1
            let key = Key(id: item.id, occurrence: occurrence)
            var slot = previous.removeValue(forKey: key) ?? Slot(leaf: sn_layout_node_new(tree))
            sn_layout_node_set_tag(tree, slot.leaf, Int64(index))
            if let state = item.state {
                slot.source = state.source
                if state.style != slot.style {
                    slot.style = state.style
                    Self.apply(state.style, to: slot.leaf, in: tree)
                    isChanged = true
                }
                if state.revision != slot.revision || state.contentRevision != slot.contentRevision {
                    slot.revision = state.revision
                    slot.contentRevision = state.contentRevision
                    sn_layout_node_mark_dirty(tree, slot.leaf)
                    readers.remove(slot.leaf)
                    isChanged = true
                }
            }
            if !slot.source.queries.isEmpty { isQueried = true }
            if isRemeasured || item.isScroller {
                sn_layout_node_mark_dirty(tree, slot.leaf)
                isChanged = true
            }
            slots[key] = slot
            order.append(slot.leaf)
        }
        for slot in previous.values {
            sn_layout_node_free(tree, slot.leaf)
            readers.remove(slot.leaf)
        }
        if order != leaves {
            leaves = order
            leaves.withUnsafeBufferPointer { sn_layout_node_set_children(tree, root, $0.baseAddress, $0.count) }
            isChanged = true
        }
        if isChanged { placed = nil }
    }

    private static func items(of subviews: LayoutSubviews, in inner: QueryContainers, isFlow: Bool) -> Array<Item> {
        onMain {
            subviews.map { subview in
                if let run = subview[BoxRunKey.self] {
                    return Item(
                        id: run.first?.id, isScroller: false,
                        state: State(
                            source: BoxSource(), style: BoxSource().resolved(in: inner),
                            revision: run.map(\.layoutRevision).max() ?? 0, contentRevision: run.first?.contentRevision ?? 0
                        ))
                }
                let node = subview[BoxItemKey.self]
                var source = node.map(BoxStyle.source) ?? BoxSource()
                if isFlow, subview[BoxFitKey.self] { source.base = FitSlot.unfitted(source.base) }
                return Item(
                    id: node?.id, isScroller: subview[BoxScrollerKey.self],
                    state: State(
                        source: source, style: source.resolved(in: inner), revision: node?.layoutRevision ?? 0,
                        contentRevision: node?.contentRevision ?? 0
                    ))
            }
        }
            ?? subviews.map { subview in
                Item(
                    id: subview[BoxRunKey.self]?.first?.id ?? subview[BoxItemKey.self]?.id,
                    isScroller: subview[BoxScrollerKey.self])
            }
    }

    func size(for proposal: ProposedViewSize, isNested: Bool, fills: SwiftUI.Axis.Set, subviews: LayoutSubviews) -> SNSize {
        let width = Self.axis(proposal.width, isNested: isNested || fills.contains(.horizontal))
        let height = Self.axis(proposal.height, isNested: isNested || fills.contains(.vertical))
        let flags = isNested ? 0 : UInt32(SNLayoutStretches)
        return compute(width, height, flags: flags, subviews: subviews)
    }

    func place(in bounds: CGRect, subviews: LayoutSubviews) {
        let width = Self.Axis(known: Float(roundingUp: bounds.width))
        let height = Self.Axis(known: Float(roundingUp: bounds.height))
        let flags = UInt32(SNLayoutPerform)
        let resolved = resolve(width, height, flags: flags)
        if placed != bounds.size || !readers.isEmpty {
            _ = run(resolved, height, flags: flags, subviews: subviews)
            placed = bounds.size
        }
        if let own = scope.own { _ = onMain { own.placedWidth = own.width } }
        for (index, subview) in subviews.enumerated() {
            let frame = sn_layout_node_frame(tree, leaves[index])
            subview.place(
                at: CGPoint(x: bounds.minX + CGFloat(frame.x), y: bounds.minY + CGFloat(frame.y)),
                anchor: .topLeading,
                proposal: ProposedViewSize(width: CGFloat(frame.width), height: CGFloat(frame.height))
            )
        }
    }

    func baseline(in size: CGSize, subviews: LayoutSubviews) -> CGFloat? {
        let width = Self.Axis(known: Float(roundingUp: size.width))
        let height = Self.Axis(known: Float(roundingUp: size.height))
        let baseline = compute(width, height, flags: UInt32(SNLayoutBaselines), subviews: subviews).baseline
        return baseline.isFinite ? CGFloat(baseline) : nil
    }

    private struct Axis {
        var known = Float.nan
        var available = Float.nan
        var parent = Float.nan

        init(known: Float) {
            self.known = known
            available = known
            parent = known
        }

        init(available: Float, parent: Float = .nan) {
            self.available = available
            self.parent = parent
        }

        init(known: Float, parent: Float) {
            self.known = known
            available = known
            self.parent = parent
        }
    }

    private static func axis(_ proposal: CGFloat?, isNested: Bool) -> Axis {
        guard let proposal, proposal.isFinite else { return Axis(available: .nan) }
        if proposal <= 0 { return Axis(available: -1) }
        let points = Float(roundingUp: proposal)
        return isNested ? Axis(known: points) : Axis(available: points, parent: points)
    }

    private func compute(_ width: Axis, _ height: Axis, flags: UInt32, subviews: LayoutSubviews) -> SNSize {
        run(resolve(width, height, flags: flags), height, flags: flags, subviews: subviews)
    }

    private func resolve(_ width: Axis, _ height: Axis, flags: UInt32) -> Axis {
        guard isQueried || scope.own != nil else { return width }
        let containers = scope.containers
        if let source, let style = onMain({ source.resolved(in: containers) }), style != self.style {
            self.style = style
            Self.apply(style, to: root, in: tree)
            placed = nil
        }
        guard let own = scope.own else {
            resolveLeaves(in: scope.containers)
            return width
        }
        let inline = sn_layout_contain(tree, root, width.known, width.available, width.parent, height.parent, flags)
        let contentWidth = CGFloat(max(inline.size - inline.insets, 0))
        let isResized =
            onMain {
                defer { own.width = contentWidth }
                return own.width != contentWidth
            } ?? false
        if isResized {
            for leaf in leaves { sn_layout_node_mark_dirty(tree, leaf) }
            placed = nil
        }
        resolveLeaves(in: scope.inner)
        return Axis(known: inline.size, parent: width.parent)
    }

    private func resolveLeaves(in containers: QueryContainers) {
        for (key, slot) in slots where !slot.source.queries.isEmpty {
            let source = slot.source
            guard let style = onMain({ source.resolved(in: containers) }), style != slot.style else { continue }
            slots[key]?.style = style
            Self.apply(style, to: slot.leaf, in: tree)
            placed = nil
        }
    }

    private func run(_ width: Axis, _ height: Axis, flags: UInt32, subviews: LayoutSubviews) -> SNSize {
        for leaf in readers { sn_layout_node_mark_dirty(tree, leaf) }
        var probing = Probing(subviews: subviews)
        let size = withUnsafeMutablePointer(to: &probing) { context in
            sn_layout_compute(
                tree, root, width.known, height.known, width.available, height.available, width.parent, height.parent,
                environment?.collapsesMargins == true ? flags | UInt32(SNLayoutCollapsesMargins) : flags, Probing.probe, context
            )
        }
        for tag in probing.readers where leaves.indices.contains(tag) { readers.insert(leaves[tag]) }
        return size
    }

    private static func apply(_ declared: Array<Double>, to node: UInt32, in tree: OpaquePointer?) {
        let style = BoxScroll.segments(of: declared).flatMap { $0.count == 2 && $0.first == 2 && $0.last == 3 ? [2, 1] : Array($0) }
        style.withUnsafeBufferPointer { sn_layout_node_set_style(tree, node, $0.baseAddress, $0.count) }
    }
}

nonisolated private struct Probing {
    let subviews: LayoutSubviews
    var readers: Array<Int> = []

    static let probe: SNProbe = { context, tag, width, height, wantsBaseline in
        guard let context else { return sized(0, 0, baseline: .nan, margins: []) }
        let probing = context.assumingMemoryBound(to: Self.self)
        let subview = probing.pointee.subviews[Int(tag)]
        let reads = onMain { ContainerReading.count }
        defer { if onMain({ ContainerReading.count }) != reads { probing.pointee.readers.append(Int(tag)) } }
        let node = subview[BoxItemKey.self]
        #if DEBUG
            _ = onMain { node?.measurements += 1 }
        #endif
        let proposal = ProposedViewSize(width: dimension(width), height: dimension(height))
        guard wantsBaseline else {
            let size = subview.sizeThatFits(proposal)
            return sized(size.width, size.height, baseline: .nan, margins: onMain { node?.boxMargins ?? [] } ?? [])
        }
        let dimensions = subview.dimensions(in: proposal)
        return sized(
            dimensions.width, dimensions.height, baseline: Float(dimensions[VerticalAlignment.firstTextBaseline]),
            margins: onMain { node?.boxMargins ?? [] } ?? []
        )
    }

    private static func sized(_ width: CGFloat, _ height: CGFloat, baseline: Float, margins: Array<Float>) -> SNSize {
        let margins = margins.count == 4 ? margins : [0, 0, 0, 0]
        return SNSize(
            width: Float(roundingUp: width), height: Float(roundingUp: height), baseline: baseline,
            top_positive: margins[0], top_negative: margins[1], bottom_positive: margins[2], bottom_negative: margins[3]
        )
    }

    private static func dimension(_ value: Float) -> CGFloat? {
        value.isNaN ? nil : CGFloat(value)
    }
}

extension Float {
    nonisolated init(roundingUp value: CGFloat) {
        let rounded = Float(value)
        self = CGFloat(rounded) < value ? rounded.nextUp : rounded
    }
}

struct BoxFill: Layout {
    let node: Node
    let alignment: HorizontalAlignment
    var verticalFactor: CGFloat = 0
    var centersContent = false

    func updateCache(_: inout Void, subviews _: Subviews) {
        _ = onMain { node.contentRevision += 1 }
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache _: inout Void) -> CGSize {
        guard let content = subviews.first else { return .zero }
        if let width = proposal.width, let height = proposal.height, width.isFinite, height.isFinite {
            return CGSize(width: width, height: height)
        }
        return content.sizeThatFits(proposal)
    }

    func placeSubviews(in bounds: CGRect, proposal _: ProposedViewSize, subviews: Subviews, cache _: inout Void) {
        guard let content = subviews.first else { return }
        guard !centersContent else {
            content.place(at: CGPoint(x: bounds.midX, y: bounds.midY), anchor: .center, proposal: ProposedViewSize(bounds.size))
            return
        }
        let natural = content.sizeThatFits(ProposedViewSize(width: bounds.width, height: nil)).height
        let isNatural = Float(roundingUp: natural) == Float(roundingUp: bounds.height)
        let proposal = ProposedViewSize(width: bounds.width, height: isNatural ? nil : bounds.height)
        let size = alignment == .leading && (isNatural || verticalFactor == 0) ? bounds.size : content.sizeThatFits(proposal)
        let width = alignment == .leading ? bounds.width : size.width
        let height = isNatural ? bounds.height : size.height
        let factor: CGFloat = alignment == .center ? 0.5 : alignment == .trailing ? 1 : 0
        content.place(
            at: CGPoint(x: bounds.minX + (bounds.width - width) * factor, y: bounds.minY + (bounds.height - height) * verticalFactor),
            anchor: .topLeading, proposal: proposal)
    }
}

struct MinContent: Layout {
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache _: inout Void) -> CGSize {
        guard let content = subviews.first else { return .zero }
        guard proposal.width == 0, subviews.count > 1 else { return content.sizeThatFits(proposal) }
        let width = subviews[1].sizeThatFits(.unspecified).width
        return CGSize(width: width, height: content.sizeThatFits(ProposedViewSize(width: width, height: proposal.height)).height)
    }

    func placeSubviews(in bounds: CGRect, proposal _: ProposedViewSize, subviews: Subviews, cache _: inout Void) {
        for subview in subviews {
            subview.place(at: bounds.origin, anchor: .topLeading, proposal: ProposedViewSize(bounds.size))
        }
    }
}

struct BoxItem: ViewModifier {
    let node: Node

    func body(content: Content) -> some View {
        let alignment = node.attributes["alignment"]?.string
        let isLowered = LoweredStack.isLowered(node)
        let isRow = isLowered && node.name == LoweredStack.row
        let fill = BoxFill(
            node: node, alignment: isRow ? .leading : Self.alignment(alignment),
            verticalFactor: isLowered ? BoxFrame.factor(of: isRow ? alignment : node.attributes["boxjustify"]?.string) : 0,
            centersContent: node.name == "img" && node.attributes["fit"]?.string != "tile")
        fill { content }
    }

    private static func alignment(_ name: String?) -> HorizontalAlignment {
        switch name {
        case "center": .center
        case "trailing": .trailing
        default: .leading
        }
    }
}

struct MinContentWords: ViewModifier {
    let nodes: Array<Node>

    init(node: Node) {
        nodes = [node]
    }

    init(nodes: Array<Node>) {
        self.nodes = nodes
    }

    func body(content: Content) -> some View {
        if nodes.count == 1, let node = nodes.first, MinContentText.isStyled(node) {
            MinContent {
                content
                MinContentText(node: node)
            }
        } else {
            let words = nodes.map(Self.words(of:)).filter { !$0.isEmpty }.joined(separator: "\n")
            if words.isEmpty {
                content
            } else {
                MinContent {
                    content
                    Text(verbatim: words).fixedSize().hidden()
                }
            }
        }
    }

    static let blocks: Set<String> = ["p", "h1", "h2", "h3", "h4", "h5", "h6"]
    static let textual = Markup.inline.union(blocks)

    static func words(of node: Node) -> String {
        guard node.kind == .text || textual.contains(node.name) else { return "" }
        var text = ""
        collect(node, into: &text)
        return text.split(whereSeparator: \.isWhitespace).joined(separator: "\n")
    }

    private static func collect(_ node: Node, into text: inout String) {
        if node.kind == .text {
            text += " " + node.text
            return
        }
        for child in node.children { collect(child, into: &text) }
    }
}

nonisolated func onMain<T: Sendable>(_ body: @MainActor () -> T) -> T? {
    Thread.isMainThread ? MainActor.assumeIsolated(body) : nil
}
