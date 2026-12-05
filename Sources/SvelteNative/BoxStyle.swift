import SwiftUI

enum BoxStyle {
    static let inline: Set<String> = [
        "span", "a", "button", "img", "input", "select", "textarea", "label", "strong", "em", "code",
        "small", "time", "output", "sn-icon", "iframe", "progress", "meter", "svg", "canvas",
    ]
    private static let fitContent: Array<Double> = [19, 5, 0]

    static func of(_ node: Node, in flow: BoxFlow? = nil) -> Array<Double> {
        guard node.kind == .element else { return [] }
        let declared = declared(node)
        let style = declared + attributed(node.attributes, over: declared, in: flow)
        return inline.contains(node.name) ? fitContent + style : style
    }

    static func source(of node: Node, in flow: BoxFlow? = nil) -> BoxSource {
        BoxSource(base: of(node, in: flow), queries: BoxQuery.all(of: node))
    }

    static func attributed(_ attributes: [String: JSONValue], over declared: Array<Double>, in flow: BoxFlow? = nil) -> Array<Double> {
        var style: Array<Double> = []
        switch attributes["boxsizing"]?.string {
        case "border-box": style += [3, 0]
        case "content-box": style += [3, 1]
        default: break
        }
        for (name, tag) in [("width", 19.0), ("height", 20), ("minwidth", 21), ("minheight", 22), ("maxwidth", 23), ("maxheight", 24)] {
            switch attributes[name] {
            case let .number(points): style += [tag, 1, points]
            case .string("infinity") where tag < 21 && flow == nil: style += [tag, 2, 1]
            default: break
            }
        }
        style += framed(attributes, over: declared, in: flow)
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

    private static func framed(_ attributes: [String: JSONValue], over declared: Array<Double>, in flow: BoxFlow?) -> Array<Double> {
        let taken = Set(BoxScroll.segments(of: declared).compactMap(\.first))
        var style: Array<Double> = []
        func add(_ segments: Array<Array<Double>>) {
            for segment in segments where !taken.contains(segment[0]) { style += segment }
        }
        if attributes["grow"]?.isTrue == true { add([[BoxTag.flexGrow, 1]]) }
        if let ratio = attributes["aspectratio"]?.number, ratio > 0 { add([[BoxTag.aspectRatio, ratio]]) }
        for (ideal, size, tag) in [("idealwidth", "width", BoxTag.width), ("idealheight", "height", BoxTag.height)] {
            if attributes[size] == nil, let points = attributes[ideal]?.number { add([[tag, 1, points]]) }
        }
        if let flow {
            for (names, tags, axis) in [
                (["width", "minwidth", "maxwidth"], [BoxTag.width, BoxTag.minWidth, BoxTag.maxWidth], Axis.horizontal),
                (["height", "minheight", "maxheight"], [BoxTag.height, BoxTag.minHeight, BoxTag.maxHeight], .vertical),
            ] where taken.isDisjoint(with: tags) && names.contains(where: { attributes[$0] == .string("infinity") }) {
                add(flow.filling(axis))
            }
        }
        let fixed = Sizing.fixedAxes(attributes["fixedsize"])
        if fixed?.horizontal == true {
            if attributes["width"] == nil { add([[BoxTag.width, 4, 0]]) }
            if flow == .row { add([[BoxTag.flexShrink, 0]]) }
        }
        if fixed?.vertical == true {
            if attributes["height"] == nil { add([[BoxTag.height, 4, 0]]) }
            if flow == .column { add([[BoxTag.flexShrink, 0]]) }
        }
        if attributes["shrink"] == .bool(false) || (attributes["layoutpriority"]?.number ?? 0) > 0 { add([[BoxTag.flexShrink, 0]]) }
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

nonisolated enum BoxFlow {
    case block, row, column, grid

    init(_ style: Array<Double>) {
        var display: Double = 0
        var direction: Double = 0
        for segment in BoxScroll.segments(of: style) where segment.count == 2 {
            if segment.first == BoxTag.display { display = segment.last ?? 0 }
            if segment.first == BoxTag.flexDirection { direction = segment.last ?? 0 }
        }
        switch display {
        case 1: self = [0, 2].contains(direction) ? .row : .column
        case 2: self = .grid
        default: self = .block
        }
    }

    func filling(_ axis: Axis) -> Array<Array<Double>> {
        let grows: Array<Array<Double>> = [[BoxTag.flexGrow, 1], [BoxTag.flexShrink, 1], [BoxTag.flexBasis, 2, 0]]
        let stretches: Array<Array<Double>> = [[BoxTag.alignSelf, 7]]
        switch (self, axis) {
        case (.row, .horizontal), (.column, .vertical): return grows
        case (.row, .vertical), (.column, .horizontal): return stretches
        case (.block, .horizontal): return [[BoxTag.width, 6, 0]]
        default: return []
        }
    }
}
