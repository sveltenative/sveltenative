import SwiftUI

struct DeclaredFrame: Layout {
    enum Length: Equatable {
        case points(CGFloat)
        case fraction(CGFloat)
        case minContent, maxContent, fitContent, stretch

        init?(unit: Double, value: Double) {
            switch unit {
            case 1: self = .points(max(CGFloat(value), 0))
            case 2: self = .fraction(max(CGFloat(value), 0))
            case 3: self = .minContent
            case 4: self = .maxContent
            case 5: self = .fitContent
            case 6: self = .stretch
            default: return nil
            }
        }
    }

    @MainActor private static let properties: [Double: (String, WritableKeyPath<Self, Length?>)] = [
        BoxTag.width: ("width", \.width), BoxTag.height: ("height", \.height),
        BoxTag.minWidth: ("minwidth", \.minWidth), BoxTag.minHeight: ("minheight", \.minHeight),
        BoxTag.maxWidth: ("maxwidth", \.maxWidth), BoxTag.maxHeight: ("maxheight", \.maxHeight),
    ]

    var width: Length?
    var height: Length?
    var minWidth: Length?
    var minHeight: Length?
    var maxWidth: Length?
    var maxHeight: Length?

    @MainActor init?(node: Node) {
        guard node.attributes["boxstyle"] != nil, !LoweredStack.isLowered(node) else { return nil }
        var isEmpty = true
        for segment in BoxScroll.segments(of: BoxStyle.declared(node)) where segment.count == 3 {
            let values = Array(segment)
            guard let property = Self.properties[values[0]], node.attributes[property.0] == nil,
                let length = Length(unit: values[1], value: values[2])
            else { continue }
            self[keyPath: property.1] = length
            isEmpty = false
        }
        if isEmpty { return nil }
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache _: inout Void) -> CGSize {
        guard let content = subviews.first else { return .zero }
        let horizontal = Bounds(
            lower: resolved(minWidth, proposal.width, content, along: .horizontal) ?? 0,
            upper: resolved(maxWidth, proposal.width, content, along: .horizontal) ?? .infinity)
        let vertical = Bounds(
            lower: resolved(minHeight, proposal.height, content, along: .vertical) ?? 0,
            upper: resolved(maxHeight, proposal.height, content, along: .vertical) ?? .infinity)
        let width = resolved(width, proposal.width, content, along: .horizontal).map(horizontal.clamped)
        let height = resolved(height, proposal.height, content, along: .vertical).map(vertical.clamped)
        if let width, let height { return CGSize(width: width, height: height) }
        let natural = content.sizeThatFits(
            ProposedViewSize(
                width: width ?? proposal.width.map(horizontal.clamped), height: height ?? proposal.height.map(vertical.clamped)))
        return CGSize(width: width ?? horizontal.clamped(natural.width), height: height ?? vertical.clamped(natural.height))
    }

    func placeSubviews(in bounds: CGRect, proposal _: ProposedViewSize, subviews: Subviews, cache _: inout Void) {
        subviews.first?.place(at: bounds.origin, anchor: .topLeading, proposal: ProposedViewSize(bounds.size))
    }

    private struct Bounds {
        let lower: CGFloat
        let upper: CGFloat

        func clamped(_ length: CGFloat) -> CGFloat {
            max(lower, min(upper, length))
        }
    }

    private func resolved(_ length: Length?, _ available: CGFloat?, _ content: LayoutSubview, along axis: Axis) -> CGFloat? {
        let space = available.flatMap { $0.isFinite ? $0 : nil }
        switch length {
        case nil: return nil
        case let .points(points): return points
        case let .fraction(fraction): return space.map { $0 * fraction }
        case .stretch: return space
        case .minContent, .maxContent, .fitContent:
            guard axis == .horizontal else { return nil }
            let largest = content.sizeThatFits(.unspecified).width
            if length == .maxContent { return largest }
            let smallest = content.sizeThatFits(ProposedViewSize(width: 0, height: nil)).width
            return length == .minContent ? smallest : min(largest, max(smallest, space ?? largest))
        }
    }
}
