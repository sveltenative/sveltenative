import Charts
import Foundation
import SvelteNative
import SwiftUI

nonisolated enum PlotValue: Hashable {
    case category(String)
    case number(Double)
    case date(Date)

    enum Kind: String {
        case category, number, date
    }

    init?(_ value: JSONValue?) {
        switch value {
        case let .number(number): self = .number(number)
        case let .string(text): self = Self.date(text).map(Self.date) ?? .category(text)
        default: return nil
        }
    }

    var kind: Kind {
        switch self {
        case .category: .category
        case .number: .number
        case .date: .date
        }
    }

    var category: String? {
        if case let .category(text) = self { text } else { nil }
    }

    var number: Double? {
        if case let .number(number) = self { number } else { nil }
    }

    var date: Date? {
        if case let .date(date) = self { date } else { nil }
    }

    private static func date(_ text: String) -> Date? {
        guard text.first?.isNumber == true, text.contains("-") else { return nil }
        if let date = try? Date.ISO8601FormatStyle(includingFractionalSeconds: true).parse(text) { return date }
        if let date = try? Date.ISO8601FormatStyle().parse(text) { return date }
        return try? Date.ISO8601FormatStyle(timeZone: .current).year().month().day().parse(text)
    }
}

nonisolated enum MarkKind: String, CaseIterable {
    case bar = "barmark"
    case line = "linemark"
    case point = "pointmark"
    case area = "areamark"
    case rule = "rulemark"
    case sector = "sectormark"

    var attributes: Array<String> {
        let shared = ["x", "y", "series", "color", "opacity", "label"]
        return switch self {
        case .bar: shared + ["stacking", "radius"]
        case .line: shared + ["interpolation", "symbol", "linewidth"]
        case .point: shared + ["symbol", "size"]
        case .area: shared + ["stacking", "interpolation"]
        case .rule: ["x", "y", "color", "opacity", "label", "linewidth"]
        case .sector: ["angle", "series", "color", "opacity", "label", "innerradius", "outerradius", "angularinset", "radius"]
        }
    }
}

enum MarkShape {
    case bar, line, point, area
}

nonisolated enum Stacking: String, Decodable {
    case standard, normalized, center, unstacked

    var method: MarkStackingMethod {
        switch self {
        case .standard: .standard
        case .normalized: .normalized
        case .center: .center
        case .unstacked: .unstacked
        }
    }
}

nonisolated enum Interpolation: String, Decodable {
    case linear, catmullRom, cardinal, monotone, stepStart, stepCenter, stepEnd

    var method: InterpolationMethod {
        switch self {
        case .linear: .linear
        case .catmullRom: .catmullRom
        case .cardinal: .cardinal
        case .monotone: .monotone
        case .stepStart: .stepStart
        case .stepCenter: .stepCenter
        case .stepEnd: .stepEnd
        }
    }
}

nonisolated enum Symbol: String, Decodable {
    case circle, square, triangle, diamond, pentagon, plus, cross, asterisk

    var shape: BasicChartSymbolShape {
        switch self {
        case .circle: .circle
        case .square: .square
        case .triangle: .triangle
        case .diamond: .diamond
        case .pentagon: .pentagon
        case .plus: .plus
        case .cross: .cross
        case .asterisk: .asterisk
        }
    }
}

nonisolated struct MarkAttributes: Decodable {
    var x: JSONValue?
    var y: JSONValue?
    var series: String?
    var color: JSONValue?
    var opacity: Double?
    var label: String?
    var stacking: Stacking?
    var radius: Double?
    var interpolation: Interpolation?
    var symbol: Symbol?
    var linewidth: Double?
    var size: Double?
    var angle: Double?
    var innerradius: Double?
    var outerradius: Double?
    var angularinset: Double?
}

struct Mark: Identifiable {
    enum Position {
        case plotted(MarkShape, x: PlotValue, y: PlotValue)
        case vertical(PlotValue)
        case horizontal(PlotValue)
        case sector(Double)
    }

    let id: Int
    let position: Position
    let series: String?
    let style: AnyShapeStyle?
    let opacity: Double
    let label: String?
    let stacking: MarkStackingMethod
    let radius: Double
    let interpolation: InterpolationMethod
    let symbol: BasicChartSymbolShape?
    let lineWidth: Double?
    let size: Double?
    let sector: SectorShape

    var x: PlotValue? {
        switch position {
        case let .plotted(_, x, _), let .vertical(x): x
        case .horizontal, .sector: nil
        }
    }

    var y: PlotValue? {
        switch position {
        case let .plotted(_, _, y), let .horizontal(y): y
        case .vertical, .sector: nil
        }
    }

    var angle: Double? {
        if case let .sector(angle) = position { angle } else { nil }
    }
}

struct SectorShape {
    let innerRadius: Double?
    let outerRadius: Double?
    let angularInset: Double

    var inner: MarkDimension {
        innerRadius.map { .ratio($0) } ?? .automatic
    }

    var outer: MarkDimension {
        outerRadius.map { .ratio($0) } ?? .automatic
    }
}

struct MarkProblem {
    let element: NativeElement
    let error: (any Error)?
    let message: String

    func report() {
        if let error { element.report(error) } else { element.warn(message) }
    }
}

struct Marks {
    var marks: Array<Mark> = []
    var problems: Array<MarkProblem> = []
    var series: Array<String> = []

    init(_ elements: Array<NativeElement>) {
        var axes: [String: PlotValue.Kind] = [:]
        var isPie: Bool?
        for element in elements {
            guard let kind = MarkKind(rawValue: element.name) else {
                problems.append(
                    Self.problem(element, "<chart> draws only marks, such as <barmark> and <linemark>, so it skips <\(element.tag)>."))
                continue
            }
            let attributes: MarkAttributes
            do {
                attributes = try element.decode(MarkAttributes.self)
            } catch {
                problems.append(MarkProblem(element: element, error: error, message: String(describing: error)))
                continue
            }
            guard let position = Self.position(kind, attributes, element, &problems) else { continue }
            let mark = Mark(
                id: element.id, position: position, series: attributes.series, style: attributes.color.flatMap(NativeElement.style),
                opacity: attributes.opacity ?? 1, label: attributes.label, stacking: attributes.stacking?.method ?? .standard,
                radius: attributes.radius ?? 0, interpolation: attributes.interpolation?.method ?? .linear,
                symbol: attributes.symbol?.shape, lineWidth: attributes.linewidth, size: attributes.size,
                sector: SectorShape(
                    innerRadius: attributes.innerradius, outerRadius: attributes.outerradius, angularInset: attributes.angularinset ?? 0))
            if let problem = Self.mismatch(mark, element, &axes, &isPie) {
                problems.append(problem)
                continue
            }
            if let name = mark.series, !series.contains(name) { series.append(name) }
            marks.append(mark)
        }
    }

    private static func problem(_ element: NativeElement, _ message: String) -> MarkProblem {
        MarkProblem(element: element, error: nil, message: message)
    }

    private static func position(
        _ kind: MarkKind, _ attributes: MarkAttributes, _ element: NativeElement, _ problems: inout Array<MarkProblem>
    ) -> Mark.Position? {
        let x = PlotValue(attributes.x)
        let y = PlotValue(attributes.y)
        for (name, value, plotted) in [("x", attributes.x, x), ("y", attributes.y, y)] where value != nil && plotted == nil {
            problems.append(
                problem(element, "<\(element.tag)>'s \(name) should be a number, a string, or a date, so the chart skips the mark."))
            return nil
        }
        let shape: MarkShape
        switch kind {
        case .sector:
            if let angle = attributes.angle, angle >= 0 { return .sector(angle) }
            problems.append(problem(element, "<sectormark> needs an angle of zero or more, so the chart skips it."))
            return nil
        case .rule:
            if let x { return .vertical(x) }
            if let y { return .horizontal(y) }
            problems.append(
                problem(element, "<rulemark> needs an x for a vertical line or a y for a horizontal one, so the chart skips it."))
            return nil
        case .bar: shape = .bar
        case .line: shape = .line
        case .point: shape = .point
        case .area: shape = .area
        }
        guard let x, let y else {
            problems.append(problem(element, "<\(element.tag)> needs both x and y, so the chart skips it."))
            return nil
        }
        return .plotted(shape, x: x, y: y)
    }

    private static func mismatch(
        _ mark: Mark, _ element: NativeElement, _ axes: inout [String: PlotValue.Kind], _ isPie: inout Bool?
    ) -> MarkProblem? {
        let isSector = mark.angle != nil
        if let expected = isPie, expected != isSector {
            return problem(
                element,
                isSector
                    ? "<sectormark> draws a pie, so it can't share a <chart> with marks on x and y axes. The chart skips it."
                    : "<\(element.tag)> needs x and y axes, but this <chart> draws a pie of <sectormark>s. The chart skips the mark.")
        }
        isPie = isSector
        for (axis, value) in [("x", mark.x), ("y", mark.y)] {
            guard let kind = value?.kind else { continue }
            if let expected = axes[axis], expected != kind {
                return problem(
                    element,
                    "<\(element.tag)>'s \(axis) is a \(kind.rawValue), but the chart's \(axis) axis already shows \(expected.rawValue) values, and one axis can't mix them. The chart skips the mark."
                )
            }
            axes[axis] = kind
        }
        return nil
    }
}

struct AxisLabels {
    let x: String
    let y: String
}

struct MarkContent: ChartContent {
    let mark: Mark
    let labels: AxisLabels

    var body: some ChartContent {
        annotated(sized(symbolized(stroked(colored(plotted.opacity(mark.opacity))))))
    }

    @ChartContentBuilder private var plotted: some ChartContent {
        switch mark.position {
        case let .plotted(shape, x, y):
            switch (x, y) {
            case let (.category(x), .category(y)): plot(shape, .value(labels.x, x), .value(labels.y, y))
            case let (.category(x), .number(y)): plot(shape, .value(labels.x, x), .value(labels.y, y))
            case let (.category(x), .date(y)): plot(shape, .value(labels.x, x), .value(labels.y, y))
            case let (.number(x), .category(y)): plot(shape, .value(labels.x, x), .value(labels.y, y))
            case let (.number(x), .number(y)): plot(shape, .value(labels.x, x), .value(labels.y, y))
            case let (.number(x), .date(y)): plot(shape, .value(labels.x, x), .value(labels.y, y))
            case let (.date(x), .category(y)): plot(shape, .value(labels.x, x), .value(labels.y, y))
            case let (.date(x), .number(y)): plot(shape, .value(labels.x, x), .value(labels.y, y))
            case let (.date(x), .date(y)): plot(shape, .value(labels.x, x), .value(labels.y, y))
            }
        case let .vertical(x):
            switch x {
            case let .category(x): RuleMark(x: .value(labels.x, x))
            case let .number(x): RuleMark(x: .value(labels.x, x))
            case let .date(x): RuleMark(x: .value(labels.x, x))
            }
        case let .horizontal(y):
            switch y {
            case let .category(y): RuleMark(y: .value(labels.y, y))
            case let .number(y): RuleMark(y: .value(labels.y, y))
            case let .date(y): RuleMark(y: .value(labels.y, y))
            }
        case let .sector(angle):
            SectorMark(
                angle: .value(labels.y, angle), innerRadius: mark.sector.inner, outerRadius: mark.sector.outer,
                angularInset: mark.sector.angularInset
            )
            .cornerRadius(mark.radius)
        }
    }

    @ChartContentBuilder private func plot<X: Plottable, Y: Plottable>(
        _ shape: MarkShape, _ x: PlottableValue<X>, _ y: PlottableValue<Y>
    ) -> some ChartContent {
        switch shape {
        case .bar: BarMark(x: x, y: y, stacking: mark.stacking).cornerRadius(mark.radius)
        case .line: LineMark(x: x, y: y).interpolationMethod(mark.interpolation)
        case .point: PointMark(x: x, y: y)
        case .area: AreaMark(x: x, y: y, stacking: mark.stacking).interpolationMethod(mark.interpolation)
        }
    }

    @ChartContentBuilder private func colored(_ content: some ChartContent) -> some ChartContent {
        if let series = mark.series {
            content.foregroundStyle(by: .value("Series", series))
        } else if let style = mark.style {
            content.foregroundStyle(style)
        } else {
            content
        }
    }

    @ChartContentBuilder private func stroked(_ content: some ChartContent) -> some ChartContent {
        if let lineWidth = mark.lineWidth { content.lineStyle(StrokeStyle(lineWidth: lineWidth)) } else { content }
    }

    @ChartContentBuilder private func symbolized(_ content: some ChartContent) -> some ChartContent {
        if let symbol = mark.symbol { content.symbol(symbol) } else { content }
    }

    @ChartContentBuilder private func sized(_ content: some ChartContent) -> some ChartContent {
        if let size = mark.size { content.symbolSize(CGSize(width: size, height: size)) } else { content }
    }

    @ChartContentBuilder private func annotated(_ content: some ChartContent) -> some ChartContent {
        if let label = mark.label, mark.angle != nil {
            content.annotation(position: .overlay) {
                Text(label).font(.caption.bold()).foregroundStyle(.white)
            }
        } else if let label = mark.label {
            content.annotation(position: .top, alignment: .leading) {
                Text(label).font(.caption).foregroundStyle(.secondary)
            }
        } else {
            content
        }
    }
}
