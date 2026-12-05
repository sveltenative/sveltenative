import SwiftUI

struct LoweredStack: View {
    static let column = "sn:column"
    static let row = "sn:row"

    let node: Node
    let isBoxItem: Bool

    static func view(of node: Node, isBoxItem: Bool) -> any View {
        guard let items = nativeItems(of: node) else { return Self(node: node, isBoxItem: isBoxItem) }
        let alignment = node.attributes["alignment"]?.string
        let spacing = CGFloat(node.attributes["spacing"]?.number ?? 0)
        let stack: any View =
            if node.name == Self.column {
                VStack(alignment: Styles.horizontalAlignment(alignment), spacing: spacing) { NativeItems(node: node) }
            } else if items == .plain {
                HStack(alignment: Styles.verticalAlignment(alignment), spacing: spacing) { NativeItems(node: node) }
            } else {
                HStack(alignment: Styles.verticalAlignment(alignment), spacing: spacing) { NativeRowItems(node: node) }
            }
        return !isBoxItem && isRoot(node) ? NativeRoot { AnyView(stack) } : stack
    }

    var body: some View {
        let alignment = node.attributes["alignment"]?.string
        let spacing = CGFloat(node.attributes["spacing"]?.number ?? 0)
        let own = Self.spec(of: node, stretches: true)
        let fills = !isBoxItem && own.width == .fill(1)
        if node.name == Self.column {
            let stack = FlexColumn(spacing: spacing, alignment: BoxFrame.factor(of: alignment), inset: own.inset) {
                LoweredItems(node: node, isRow: false)
            }
            if fills { BoxFrame(factor: BoxFrame.factor(of: alignment)) { stack } } else { stack }
        } else {
            let row = FlexRow(
                spacing: spacing, alignment: BoxFrame.factor(of: alignment), inset: own.inset,
                justify: node.attributes["boxjustify"]?.string, fitsContent: !isBoxItem && !fills
            ) {
                LoweredItems(node: node, isRow: true)
            }
            if fills { BoxFrame(factor: 0) { row } } else { row }
        }
    }

    private static func isRoot(_ node: Node) -> Bool {
        BoxScroll.segments(of: BoxStyle.declared(node)).contains(where: FitSlot.isFitted)
    }

    static func isFitRoot(_ node: Node) -> Bool {
        guard isLowered(node), isRoot(node), BoxQuery.all(of: node).isEmpty, isNative(node) else { return false }
        return !BoxScroll.segments(of: BoxStyle.of(node)).contains { segment in
            [BoxTag.marginStart, BoxTag.marginEnd].contains(segment.first) && segment.dropFirst().first == 0
        }
    }

    static func isLowered(_ node: Node) -> Bool {
        node.attributes["boxitems"] != nil && (node.name == column || node.name == row)
    }

    enum NativeItemKinds {
        case plain
        case spacedOrFixed
    }

    static func isNative(_ node: Node) -> Bool {
        nativeItems(of: node) != nil
    }

    static func nativeItems(of node: Node) -> NativeItemKinds? {
        guard node.attributes["boxitems"]?.string == "native", isLowered(node) else { return nil }
        let isRow = node.name == Self.row
        var flexible = 0
        var spacers = 0
        var fixed = 0
        for child in node.renderedChildren {
            if child.attributes["boxitems"]?.string == "native" {
                flexible += 1
            } else if isLean(child, isMeasured: true), child.attributes["boxstyle"] == nil {
                if child.name != "sn-icon" { flexible += 1 }
            } else if isRow, isSpacer(child) {
                spacers += 1
            } else if isRow, isCheckboxLabel(child) {
                fixed += 1
            } else {
                return nil
            }
        }
        guard !isRow || (flexible <= 1 && spacers <= 1) else { return nil }
        return spacers + fixed == 0 ? .plain : .spacedOrFixed
    }

    private static let spacerAttributes: Set<String> = ["grow", "shrink", "boxstyle"]
    private static let spacerTags: Set<Double> = [BoxTag.flexGrow, BoxTag.flexShrink, BoxTag.flexBasis]

    private static func isSpacer(_ node: Node) -> Bool {
        NodeShape.isGrowingGap(node) && node.attributes.keys.allSatisfy(spacerAttributes.contains)
            && node.modifiers.subtracting([.traits, .measured, .framing]).isEmpty
            && BoxScroll.segments(of: BoxStyle.declared(node)).allSatisfy { spacerTags.contains($0.first ?? 0) }
    }

    static func isCheckboxLabel(_ node: Node) -> Bool {
        guard node.kind == .element, node.name == "label", node.attributes.isEmpty,
            node.modifiers.subtracting([.traits, .measured]).isEmpty
        else { return false }
        let children = node.renderedChildren
        return children.count == 1 && children.first?.isCheckbox == true
    }

    private static let leanTags: Set<String> = ["p", "h1", "h2", "h3", "h4", "h5", "h6", "sn-icon"]
    private static let leanModifiers: ModifierSet = [.typography, .tinted, .weighted, .designed, .italicized, .colored, .fonted]

    static func isLean(_ node: Node, isMeasured: Bool = false) -> Bool {
        node.kind == .element && leanTags.contains(node.name) && node.attributes["alignment"] == nil
            && node.modifiers.subtracting(isMeasured ? [.traits, .measured] : .traits).isSubset(of: leanModifiers)
    }

    static func spec(of node: Node, stretches: Bool) -> FlexSpec {
        var spec = FlexSpec(width: stretches ? .fill(1) : .fit)
        var isContentBox = false
        for segment in BoxScroll.segments(of: BoxStyle.of(node)) {
            let values = Array(segment)
            guard let tag = values.first, values.count > 1 else { continue }
            let unit = values[1]
            let value = values.count > 2 ? CGFloat(values[2]) : 0
            switch tag {
            case BoxTag.boxSizing: isContentBox = unit == 1
            case BoxTag.flexGrow: spec.grow = CGFloat(unit)
            case BoxTag.flexShrink: spec.shrink = CGFloat(unit)
            case BoxTag.flexBasis: spec.basis = unit == 1 ? .length(value) : unit == 2 ? .fraction(value) : nil
            case BoxTag.width:
                spec.fixedWidth = unit == 1 ? value : nil
                spec.width = unit == 2 ? .fill(value) : unit == 0 && stretches ? .fill(1) : .fit
            case BoxTag.height: spec.fixedHeight = unit == 1 ? value : nil
            case BoxTag.paddingTop, BoxTag.borderTop:
                if unit == 1 {
                    spec.edges.height += value
                    spec.inset.y += value
                }
            case BoxTag.paddingStart, BoxTag.borderStart:
                if unit == 1 {
                    spec.edges.width += value
                    spec.inset.x += value
                }
            case BoxTag.paddingBottom, BoxTag.borderBottom:
                if unit == 1 { spec.edges.height += value }
            case BoxTag.paddingEnd, BoxTag.borderEnd:
                if unit == 1 { spec.edges.width += value }
            default: break
            }
        }
        if isContentBox {
            spec.fixedWidth = spec.fixedWidth.map { $0 + spec.edges.width }
            spec.fixedHeight = spec.fixedHeight.map { $0 + spec.edges.height }
            if case let .length(length) = spec.basis { spec.basis = .length(length + spec.edges.width) }
        }
        return spec
    }
}

struct NativeRoot: Layout {
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache _: inout Void) -> CGSize {
        guard let stack = subviews.first else { return .zero }
        let size = stack.sizeThatFits(proposal)
        guard let width = proposal.width, size.width > width else { return size }
        return stack.sizeThatFits(ProposedViewSize(width: size.width, height: proposal.height))
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache _: inout Void) {
        let isOverflowing = proposal.width.map { bounds.width > $0 } ?? false
        subviews.first?.place(
            at: bounds.origin, anchor: .topLeading,
            proposal: isOverflowing ? ProposedViewSize(width: bounds.width, height: proposal.height) : proposal)
    }
}

private struct NativeItems: View {
    let node: Node
    @Environment(\.queryContainers) private var containers

    var body: some View {
        ForEach(node.renderedChildren(isRemoved: containers.isRemoved)) { child in
            NodeView(node: child, isLean: LoweredStack.isLean(child, isMeasured: true))
        }
    }
}

private struct NativeRowItems: View {
    let node: Node
    @Environment(\.queryContainers) private var containers

    var body: some View {
        ForEach(node.renderedChildren(isRemoved: containers.isRemoved)) { child in
            if LoweredStack.isCheckboxLabel(child) {
                NodeView(node: child).fixedSize(horizontal: true, vertical: false)
            } else if NodeShape.isGrowingGap(child) {
                NodeView(node: child).layoutPriority(-1)
            } else {
                NodeView(node: child, isLean: LoweredStack.isLean(child, isMeasured: true))
            }
        }
    }
}

private struct LoweredItems: View {
    let node: Node
    let isRow: Bool
    @Environment(\.queryContainers) private var containers

    var body: some View {
        let stretches = !isRow && node.attributes["boxitems"]?.string == "stretch"
        ForEach(node.renderedChildren(isRemoved: containers.isRemoved)) { child in
            NodeView(node: child, isBoxItem: true, isLean: LoweredStack.isLean(child))
                .environment(\.collapsesBoxMargins, false)
                .layoutValue(key: FlexSpecKey.self, value: LoweredStack.spec(of: child, stretches: stretches))
                .zIndex(child.paintOrder)
        }
    }
}

nonisolated enum FitWidth: Equatable {
    case fit
    case fill(CGFloat)
}

nonisolated enum FlexBasis: Equatable {
    case length(CGFloat)
    case fraction(CGFloat)
}

nonisolated struct FlexSpec: Equatable {
    var width: FitWidth
    var fixedWidth: CGFloat?
    var fixedHeight: CGFloat?
    var edges = CGSize.zero
    var inset = CGPoint.zero
    var grow: CGFloat = 0
    var shrink: CGFloat = 1
    var basis: FlexBasis?

    func height(of content: LayoutSubview, width: CGFloat) -> CGFloat {
        max(fixedHeight ?? FlexProbe.engine(content.sizeThatFits(ProposedViewSize(width: width, height: nil)).height), edges.height)
    }
}

nonisolated struct FlexSpecKey: LayoutValueKey {
    static let defaultValue = FlexSpec(width: .fit)
}

struct FlexColumn: Layout {
    let spacing: CGFloat
    let alignment: CGFloat
    let inset: CGPoint

    func makeCache(subviews: Subviews) -> Array<FlexProbe> {
        FlexProbe.cache(for: subviews)
    }

    func updateCache(_ cache: inout Array<FlexProbe>, subviews: Subviews) {
        cache = FlexProbe.cache(for: subviews)
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout Array<FlexProbe>) -> CGSize {
        var size = CGSize(width: 0, height: spacing * CGFloat(max(subviews.count - 1, 0)))
        for item in FlexChild.items(subviews, &cache) {
            let width = item.width(in: proposal.width)
            size.width = max(size.width, width)
            size.height += item.height(width)
        }
        return size
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Array<FlexProbe>) {
        var y = Float(inset.y)
        for item in FlexChild.items(subviews, &cache) {
            let width = item.width(in: proposal.width ?? bounds.width)
            let height = item.height(width)
            let x = Float(inset.x) + (Float(roundingUp: bounds.width) - Float(width)) * Float(alignment)
            item.subview.place(
                at: CGPoint(x: FlexProbe.position(x, from: bounds.minX, inset.x), y: FlexProbe.position(y, from: bounds.minY, inset.y)),
                anchor: .topLeading, proposal: ProposedViewSize(width: width, height: height))
            y += Float(height) + Float(spacing)
        }
    }
}

struct FlexRow: Layout {
    let spacing: CGFloat
    let alignment: CGFloat
    let inset: CGPoint
    let justify: String?
    let fitsContent: Bool

    func makeCache(subviews: Subviews) -> Array<FlexProbe> {
        FlexProbe.cache(for: subviews)
    }

    func updateCache(_ cache: inout Array<FlexProbe>, subviews: Subviews) {
        cache = FlexProbe.cache(for: subviews)
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout Array<FlexProbe>) -> CGSize {
        let items = FlexChild.items(subviews, &cache)
        let gaps = gaps(items.count)
        var size = CGSize.zero
        let widths: Array<CGFloat>
        if let width = proposal.width, width.isFinite, width > 0 {
            size.width = fitsContent ? fitted(width, items, gaps: gaps) : width
            widths = Self.resolved(items, width: size.width, gaps: gaps)
        } else {
            let isNarrowest = proposal.width?.isFinite ?? false
            widths = items.map { isNarrowest ? $0.narrowest : $0.widest }
            size.width = gaps
            for width in widths { size.width += width }
        }
        for (item, width) in zip(items, widths) { size.height = max(size.height, item.height(width)) }
        return size
    }

    func placeSubviews(in bounds: CGRect, proposal _: ProposedViewSize, subviews: Subviews, cache: inout Array<FlexProbe>) {
        let items = FlexChild.items(subviews, &cache)
        let gaps = gaps(items.count)
        let widths = Self.resolved(items, width: bounds.width, gaps: gaps)
        var free = bounds.width - gaps
        for width in widths { free -= width }
        let (offset, extra) = distributed(free, count: items.count)
        var x = Float(inset.x) + Float(offset)
        for (item, width) in zip(items, widths) {
            let height = item.height(width)
            let y = Float(inset.y) + (Float(roundingUp: bounds.height) - Float(height)) * Float(alignment)
            item.subview.place(
                at: CGPoint(x: FlexProbe.position(x, from: bounds.minX, inset.x), y: FlexProbe.position(y, from: bounds.minY, inset.y)),
                anchor: .topLeading, proposal: ProposedViewSize(width: width, height: height))
            x += Float(width) + Float(spacing) + Float(extra)
        }
    }

    private func gaps(_ count: Int) -> CGFloat {
        spacing * CGFloat(max(count - 1, 0))
    }

    private func fitted(_ width: CGFloat, _ items: Array<FlexChild>, gaps: CGFloat) -> CGFloat {
        var widest = gaps
        var narrowest = gaps
        for item in items {
            widest += item.widest
            narrowest += item.narrowest
        }
        return max(narrowest, min(width, widest))
    }

    private func distributed(_ free: CGFloat, count: Int) -> (offset: CGFloat, extra: CGFloat) {
        let items = CGFloat(count)
        switch justify {
        case "end": return (free, 0)
        case "center": return (free / 2, 0)
        case "between" where count > 1 && free > 0: return (0, free / (items - 1))
        case "around" where free > 0: return (free / items / 2, free / items)
        case "evenly" where free > 0: return (free / (items + 1), free / (items + 1))
        default: return (0, 0)
        }
    }

    private static func resolved(_ items: Array<FlexChild>, width: CGFloat, gaps: CGFloat) -> Array<CGFloat> {
        let bases = items.map { $0.base(in: width) }
        var targets = zip(items, bases).map { item, base in item.spec.basis == nil ? base : max(base, item.narrowest) }
        var used = gaps
        for target in targets { used += target }
        let isGrowing = used < width
        guard isGrowing || used > width else { return targets }
        var frozen = items.indices.map { index in
            (items[index].spec.grow == 0 && items[index].spec.shrink == 0)
                || (isGrowing ? bases[index] > targets[index] : bases[index] < targets[index])
        }
        var initialFree = width - gaps
        for index in items.indices { initialFree -= frozen[index] ? targets[index] : bases[index] }
        while frozen.contains(false) {
            var free = width - gaps
            var grows: CGFloat = 0
            var shrinks: CGFloat = 0
            var scaled: CGFloat = 0
            for index in items.indices {
                if frozen[index] {
                    free -= targets[index]
                } else {
                    free -= bases[index]
                    grows += items[index].spec.grow
                    shrinks += items[index].spec.shrink
                    scaled += items[index].spec.shrink * (bases[index] - items[index].spec.edges.width)
                }
            }
            if isGrowing, grows < 1 {
                free = min(initialFree * grows - gaps, free)
            } else if !isGrowing, shrinks < 1 {
                free = max(initialFree * shrinks - gaps, free)
            }
            var violation: CGFloat = 0
            var violations = Array(repeating: CGFloat(0), count: items.count)
            for index in items.indices where !frozen[index] {
                if free.isNormal, isGrowing, grows > 0 {
                    targets[index] = bases[index] + free * items[index].spec.grow / grows
                } else if free.isNormal, !isGrowing, scaled > 0 {
                    let factor = items[index].spec.shrink * (bases[index] - items[index].spec.edges.width)
                    targets[index] = bases[index] + free * factor / scaled
                }
                let minimum = isGrowing && items[index].spec.basis == nil ? 0 : items[index].narrowest
                let clamped = max(targets[index], minimum, 0)
                violations[index] = clamped - targets[index]
                violation += violations[index]
                targets[index] = clamped
            }
            for index in items.indices where !frozen[index] {
                frozen[index] = violation > 0 ? violations[index] > 0 : violation < 0 ? violations[index] < 0 : true
            }
        }
        return targets
    }
}

nonisolated final class FlexProbe {
    var widest: CGFloat?
    var narrowest: CGFloat?
    var heights: [CGFloat: CGFloat] = [:]

    static func engine(_ value: CGFloat) -> CGFloat {
        CGFloat(Float(roundingUp: value))
    }

    static func position(_ offset: Float, from origin: CGFloat, _ inset: CGFloat) -> CGFloat {
        origin - inset + CGFloat(offset)
    }

    static func cache(for subviews: LayoutSubviews) -> Array<FlexProbe> {
        subviews.map { _ in FlexProbe() }
    }
}

private nonisolated struct FlexChild {
    let subview: LayoutSubview
    let spec: FlexSpec
    let probe: FlexProbe

    static func items(_ subviews: LayoutSubviews, _ cache: inout Array<FlexProbe>) -> Array<Self> {
        if cache.count != subviews.count { cache = FlexProbe.cache(for: subviews) }
        return zip(subviews, cache).map { Self(subview: $0, spec: $0[FlexSpecKey.self], probe: $1) }
    }

    var widest: CGFloat {
        if let widest = probe.widest { return widest }
        let natural = subview.sizeThatFits(.unspecified)
        let size = CGSize(width: FlexProbe.engine(natural.width), height: FlexProbe.engine(natural.height))
        let width = max(spec.fixedWidth ?? size.width, spec.edges.width)
        probe.widest = width
        if spec.fixedWidth == nil, size.width >= spec.edges.width {
            probe.heights[width] = max(spec.fixedHeight ?? size.height, spec.edges.height)
        }
        return width
    }

    var narrowest: CGFloat {
        if let narrowest = probe.narrowest { return narrowest }
        let content = FlexProbe.engine(subview.sizeThatFits(ProposedViewSize(width: 0, height: nil)).width)
        let width = max(spec.fixedWidth.map { min($0, content) } ?? content, spec.edges.width)
        probe.narrowest = width
        return width
    }

    func width(in proposal: CGFloat?) -> CGFloat {
        if let fixedWidth = spec.fixedWidth { return max(fixedWidth, spec.edges.width) }
        guard let proposal, proposal.isFinite else { return widest }
        guard proposal > 0 else { return narrowest }
        switch spec.width {
        case let .fill(fraction): return max(proposal * fraction, spec.edges.width)
        case .fit: return widest <= proposal ? widest : max(narrowest, proposal)
        }
    }

    func base(in width: CGFloat) -> CGFloat {
        switch spec.basis {
        case let .length(length): max(length, spec.edges.width)
        case let .fraction(fraction): max(width * fraction, spec.edges.width)
        case nil: widest
        }
    }

    func height(_ width: CGFloat) -> CGFloat {
        if let height = probe.heights[width] { return height }
        let height = spec.height(of: subview, width: width)
        probe.heights[width] = height
        return height
    }
}

struct BoxFrame: Layout {
    let factor: CGFloat

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache _: inout Void) -> CGSize {
        guard let content = subviews.first else { return .zero }
        guard let width = proposal.width, width.isFinite, width > 0 else {
            return content.sizeThatFits(ProposedViewSize(width: proposal.width, height: nil))
        }
        return CGSize(width: width, height: content.sizeThatFits(ProposedViewSize(width: width, height: nil)).height)
    }

    func placeSubviews(in bounds: CGRect, proposal _: ProposedViewSize, subviews: Subviews, cache _: inout Void) {
        guard let content = subviews.first else { return }
        let proposal = ProposedViewSize(width: bounds.width, height: nil)
        let width = content.sizeThatFits(proposal).width
        content.place(
            at: CGPoint(x: bounds.minX + (bounds.width - width) * factor, y: bounds.minY), anchor: .topLeading, proposal: proposal)
    }

    static func factor(of alignment: String?) -> CGFloat {
        switch alignment {
        case "center": 0.5
        case "trailing", "bottom", "end": 1
        default: 0
        }
    }
}

struct FitSlot: Layout {
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache _: inout Void) -> CGSize {
        guard let content = subviews.first else { return .zero }
        let size = content.sizeThatFits(ProposedViewSize(width: Self.width(of: content, in: proposal.width), height: nil))
        return CGSize(width: max(proposal.width.flatMap { $0.isFinite ? $0 : nil } ?? 0, size.width), height: size.height)
    }

    func placeSubviews(in bounds: CGRect, proposal _: ProposedViewSize, subviews: Subviews, cache _: inout Void) {
        guard let content = subviews.first else { return }
        content.place(
            at: bounds.origin, anchor: .topLeading,
            proposal: ProposedViewSize(width: Self.width(of: content, in: bounds.width), height: nil))
    }

    static func isFitted(_ segment: ArraySlice<Double>) -> Bool {
        segment.first == BoxTag.width && segment.dropFirst().first == 5
    }

    static func unfitted(_ style: Array<Double>) -> Array<Double> {
        Array(BoxScroll.segments(of: style).filter { !isFitted($0) }.joined())
    }

    private static func width(of content: LayoutSubview, in proposed: CGFloat?) -> CGFloat? {
        guard let proposed, proposed.isFinite else { return proposed }
        let width = content.sizeThatFits(ProposedViewSize(width: proposed, height: nil)).width
        return max(width, proposed)
    }
}
