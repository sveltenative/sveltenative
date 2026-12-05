import SwiftUI

struct ScrollBox: View {
    let node: Node
    let axes: Axis.Set
    let environment: BoxEnvironment
    let isNested: Bool
    let scope: QueryScope
    let outcomes: Array<Bool?>

    var body: some View {
        let sources = BoxScroll.sources(of: node)
        let frame = BoxLayout(
            node: node, style: sources.frame, environment: environment, isNested: isNested, scope: QueryScope(containers: scope.containers),
            outcomes: outcomes, part: .frame(fills: BoxScroll.fills(axes, sources.frame.base)))
        let content = BoxLayout(
            node: node, style: sources.content, environment: environment.uncollapsed, isNested: true, scope: scope, outcomes: outcomes,
            part: .content)
        let isTargeted = node.attributes["snap"]?.string == "view" || ScrollIDBinding.tracks(node)
        let wrapsStack = BoxScroll.wrapsStack(node)
        frame {
            ScrollView(axes) {
                if node.attributes["lazy"]?.isTrue == true, axes != [.horizontal, .vertical] {
                    LazyRows(
                        node: node, axis: axes == .horizontal ? .horizontal : .vertical, source: sources.content, isTargeted: isTargeted
                    )
                } else {
                    content { Children(node: node).gated(isTargeted && wrapsStack) { $0.scrollTargetLayout() } }
                        .gated(isTargeted && !wrapsStack) { $0.scrollTargetLayout() }
                }
            }
            .modifier(ScrollIDBinding(node: node, anchor: axes == .horizontal ? .leading : .top))
            .modifier(Scrollable(node: node))
            .gated(node.modifiers.contains(.scrollStyled) || node.modifiers.contains(.scrollObserved)) {
                $0.modifier(ScrollOptions(node: node))
            }
            .padding(BoxScroll.border(of: node))
            .layoutValue(key: BoxScrollerKey.self, value: true)
        }
    }
}

private struct LazyRows: View {
    let node: Node
    let axis: Axis
    let source: BoxSource
    let isTargeted: Bool
    @Environment(\.queryContainers) private var containers
    #if DEBUG
        @Environment(SvelteRuntime.self) private var runtime
    #endif

    var body: some View {
        let rows = node.renderedChildren(isRemoved: containers.isRemoved)
        let layout = BoxScroll.LazyLayout(source.base)
        let pinned = BoxScroll.pinned(rows)
        let tail = BoxGrid.isGrid(source.base) ? BoxGrid.tail(of: source.base) : nil
        Group {
            switch axis {
            case .horizontal where tail != nil:
                LazyHGrid(
                    rows: BoxGrid.gridItems(BoxGrid.template(tail?[BoxTag.gridTemplateRows]), spacing: layout.rowGap),
                    alignment: layout.vertical,
                    spacing: layout.columnGap, pinnedViews: pinned
                ) {
                    ForEach(rows) { NodeView(node: $0, flow: .horizontal, stretches: layout.stretches) }
                }
            case .vertical where tail != nil:
                LazyVGrid(
                    columns: BoxGrid.gridItems(BoxGrid.template(tail?[BoxTag.gridTemplateColumns]), spacing: layout.columnGap),
                    alignment: layout.horizontal,
                    spacing: layout.rowGap, pinnedViews: pinned
                ) {
                    ForEach(rows) { row in
                        NodeView(node: row, flow: .vertical, stretches: layout.stretches)
                            .frame(
                                maxWidth: layout.stretches ? .infinity : nil,
                                alignment: Alignment(horizontal: layout.horizontal, vertical: .top))
                    }
                }
            case .horizontal:
                LazyHStack(alignment: layout.vertical, spacing: layout.columnGap, pinnedViews: pinned) {
                    ForEach(rows) { row in
                        NodeView(node: row, flow: .horizontal, stretches: layout.stretches)
                            .frame(
                                maxHeight: layout.stretches ? .infinity : nil,
                                alignment: Alignment(horizontal: .leading, vertical: layout.vertical))
                    }
                }
            case .vertical:
                LazyVStack(alignment: layout.horizontal, spacing: layout.rowGap, pinnedViews: pinned) {
                    ForEach(rows) { row in
                        NodeView(node: row, flow: .vertical, stretches: layout.stretches)
                            .frame(
                                maxWidth: layout.stretches ? .infinity : nil,
                                alignment: Alignment(horizontal: layout.horizontal, vertical: .top))
                    }
                }
            }
        }
        .gated(isTargeted) { $0.scrollTargetLayout() }
        .padding(layout.padding)
        #if DEBUG
            .onAppear {
                BoxScroll.noteLazy(node, axis: axis)
                let ignored = BoxScroll.ignored(by: axis, source: source, rows: rows)
                guard !ignored.isEmpty else { return }
                runtime.store.diagnostics.report(
                    "A lazy <\(node.name)> ignores \(ignored.joined(separator: ", ")), so it looks different here than on the web. Set lazy={false} on it to build every child up front with its full CSS layout.",
                    element: node.name, attribute: "lazy", location: node.location)
            }
        #endif
    }
}

nonisolated struct BoxScrollerKey: LayoutValueKey {
    static let defaultValue = false
}

enum BoxScroll {
    private static let contentTags: Set<Double> = [
        BoxTag.display, BoxTag.flexDirection, BoxTag.flexWrap, BoxTag.justifyContent, BoxTag.alignContent,
        BoxTag.alignItems, BoxTag.justifyItems, BoxTag.paddingTop, BoxTag.paddingStart, BoxTag.paddingBottom,
        BoxTag.paddingEnd, BoxTag.rowGap, BoxTag.columnGap,
    ]
    private static let borderTags: ClosedRange<Double> = BoxTag.borderTop...BoxTag.borderEnd

    static func axes(of node: Node) -> Axis.Set {
        guard node.kind == .element, BoxElement.names.contains(node.name) else { return [] }
        var axes: Axis.Set = []
        for segment in segments(of: BoxStyle.declared(node)) where segment.count == 2 && segment.last == 3 {
            if segment.first == BoxTag.overflowX { axes.insert(.horizontal) }
            if segment.first == BoxTag.overflowY { axes.insert(.vertical) }
        }
        return axes
    }

    static func wrapsStack(_ node: Node) -> Bool {
        let children = node.renderedChildren
        guard children.count == 1, let child = children.first else { return false }
        return child.kind == .element && !BoxElement.isBox(child)
    }

    static func sources(of node: Node) -> (frame: BoxSource, content: BoxSource) {
        let declared = BoxStyle.declared(node)
        let parts = [declared, BoxStyle.attributed(node.attributes, over: declared)].map(split)
        let queries = BoxQuery.all(of: node).map { ($0, split($0.style)) }
        return (
            BoxSource(
                base: parts.flatMap(\.frame), queries: queries.map { BoxQuery(conditions: $0.0.conditions, style: $0.1.frame) }),
            BoxSource(
                base: parts.flatMap(\.content), queries: queries.map { BoxQuery(conditions: $0.0.conditions, style: $0.1.content) })
        )
    }

    static func fills(_ axes: Axis.Set, _ frame: Array<Double>) -> Axis.Set {
        guard axes.contains(.vertical) else { return [] }
        let isSized = segments(of: frame).contains {
            [BoxTag.height, BoxTag.maxHeight].contains($0.first) && $0.count == 3 && $0.dropFirst().first != 0
        }
        return isSized ? [] : .vertical
    }

    static func border(of node: Node) -> EdgeInsets {
        var edges: [Double: CGFloat] = [:]
        for segment in segments(of: BoxStyle.declared(node)) {
            guard let tag = segment.first, borderTags.contains(tag), segment.count == 3, segment.dropFirst().first == 1 else { continue }
            edges[tag] = CGFloat(segment.last ?? 0)
        }
        return EdgeInsets(
            top: edges[BoxTag.borderTop] ?? 0, leading: edges[BoxTag.borderStart] ?? 0, bottom: edges[BoxTag.borderBottom] ?? 0,
            trailing: edges[BoxTag.borderEnd] ?? 0)
    }

    private static func split(_ style: Array<Double>) -> (frame: Array<Double>, content: Array<Double>) {
        var frame: Array<Double> = []
        var content: Array<Double> = []
        for segment in segments(of: style) {
            guard let tag = segment.first else { continue }
            if tag >= BoxTag.gridTemplateRows || contentTags.contains(tag) {
                content += segment
            } else if !borderTags.contains(tag) {
                frame += segment
            }
        }
        return (frame, content)
    }

    struct LazyLayout {
        var rowGap: CGFloat = 0
        var columnGap: CGFloat = 0
        var padding = EdgeInsets()
        var horizontal = HorizontalAlignment.leading
        var vertical = VerticalAlignment.top
        var stretches = true

        init(_ style: Array<Double>) {
            for segment in BoxScroll.segments(of: style) {
                guard let tag = segment.first, let value = segment.last else { continue }
                let points = segment.count == 3 && segment.dropFirst().first == 1 ? CGFloat(value) : nil
                switch tag {
                case BoxTag.alignItems:
                    stretches = value == 0 || value == 7
                    horizontal = value == 5 ? .center : value == 2 || value == 4 ? .trailing : .leading
                    vertical = value == 5 ? .center : value == 2 || value == 4 ? .bottom : .top
                case BoxTag.paddingTop: padding.top = points ?? padding.top
                case BoxTag.paddingStart: padding.leading = points ?? padding.leading
                case BoxTag.paddingBottom: padding.bottom = points ?? padding.bottom
                case BoxTag.paddingEnd: padding.trailing = points ?? padding.trailing
                case BoxTag.rowGap: rowGap = points ?? rowGap
                case BoxTag.columnGap: columnGap = points ?? columnGap
                default: break
                }
            }
        }
    }

    static func pinned(_ rows: Array<Node>) -> PinnedScrollableViews {
        var pinned: PinnedScrollableViews = []
        for row in rows where row.name == "sn-section" {
            if row.attachment("header").map(isSticky) == true { pinned.insert(.sectionHeaders) }
            if row.attachment("footer").map(isSticky) == true { pinned.insert(.sectionFooters) }
        }
        return pinned
    }

    static func isSticky(_ node: Node) -> Bool {
        segments(of: BoxStyle.declared(node)).contains { $0.count == 2 && $0.first == BoxTag.position && $0.last == 3 }
    }

    #if DEBUG
        static func ignored(by axis: Axis, source: BoxSource, rows: Array<Node>) -> Array<String> {
            var values: [Double: Double] = [:]
            for segment in segments(of: source.base) where segment.count == 2 {
                if let tag = segment.first, let value = segment.last { values[tag] = value }
            }
            var ignored: Array<String> = []
            let direction = values[6] ?? 0
            let stacksInRow = values[1] == 1 && (direction == 0 || direction == 2)
            if values[1] != 2, stacksInRow != (axis == .horizontal) {
                ignored.append(values[1] == 1 ? "its flex-direction" : "its block layout")
            }
            if values[1] != 2, direction == 2 || direction == 3 { ignored.append("its reversed flex-direction") }
            if (values[7] ?? 0) != 0 { ignored.append("flex-wrap") }
            if (values[8] ?? 0) != 0 { ignored.append("justify-content") }
            if (values[9] ?? 0) != 0 { ignored.append("align-content") }
            if !source.queries.isEmpty { ignored.append("its container variants") }
            let margins: ClosedRange<Double> = 25...28
            let hasMargins = rows.prefix(50).contains { row in
                segments(of: BoxStyle.declared(row)).contains { segment in
                    segment.first.map(margins.contains) == true && segment.count == 3 && segment.last != 0
                }
            }
            if hasMargins { ignored.append("its children's margins") }
            if rows.prefix(50).contains(where: { BoxGrid.spans(BoxStyle.declared($0)) }) { ignored.append("its children's grid spans") }
            return ignored
        }

        @MainActor private static var noted: Set<Int> = []

        @MainActor static func noteLazy(_ node: Node, axis: Axis) {
            guard noted.insert(node.id).inserted else { return }
            Diagnostics.logger.debug(
                "A scrolling <\(node.name, privacy: .public)> builds its children lazily in a \(axis == .horizontal ? "LazyHStack" : "LazyVStack", privacy: .public). Set lazy={false} on it to build them all up front."
            )
        }
    #endif

    nonisolated static func segments(of style: Array<Double>) -> Array<ArraySlice<Double>> {
        var segments: Array<ArraySlice<Double>> = []
        var index = 0
        while index < style.count {
            let tag = style[index]
            guard tag < BoxTag.gridTemplateRows else {
                segments.append(style[index...])
                break
            }
            let end = min(index + (tag == BoxTag.flexBasis || tag >= BoxTag.width ? 3 : 2), style.count)
            segments.append(style[index..<end])
            index = end
        }
        return segments
    }
}
