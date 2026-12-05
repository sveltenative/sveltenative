import SwiftUI
import Testing

@testable import SvelteNative

@MainActor
struct ShapeTests {
    private func bounds(_ data: String) -> CGRect {
        SVGPath.parse(data).boundingRect
    }

    private func expectClose(_ rect: CGRect, _ expected: CGRect, sourceLocation: SourceLocation = #_sourceLocation) {
        let values = [rect.minX, rect.minY, rect.width, rect.height]
        let wanted = [expected.minX, expected.minY, expected.width, expected.height]
        for (value, target) in zip(values, wanted) {
            #expect(abs(value - target) < 0.5, "\(rect) is not \(expected)", sourceLocation: sourceLocation)
        }
    }

    @Test func parsesLinesAndClosesPaths() {
        expectClose(bounds("M0 0 L10 0 L10 10 Z"), CGRect(x: 0, y: 0, width: 10, height: 10))
        expectClose(bounds("m5 5 h10 v10 h-10 z"), CGRect(x: 5, y: 5, width: 10, height: 10))
        expectClose(bounds("M0,0L10-5l5,5"), CGRect(x: 0, y: -5, width: 15, height: 5))
        expectClose(bounds("M0 0 10 0 10 10"), CGRect(x: 0, y: 0, width: 10, height: 10))
        expectClose(bounds("M.5.5L1e1 1E1"), CGRect(x: 0.5, y: 0.5, width: 9.5, height: 9.5))
    }

    @Test func parsesCurves() {
        expectClose(bounds("M0 0 C0 10 10 10 10 0"), CGRect(x: 0, y: 0, width: 10, height: 7.5))
        expectClose(bounds("M0 0 C0 10 10 10 10 0 S20 -10 20 0"), CGRect(x: 0, y: -7.5, width: 20, height: 15))
        expectClose(bounds("M0 0 Q5 10 10 0 T20 0"), CGRect(x: 0, y: -5, width: 20, height: 10))
    }

    @Test func parsesArcs() {
        expectClose(bounds("M0 50 A50 50 0 0 1 100 50"), CGRect(x: 0, y: 0, width: 100, height: 50))
        expectClose(bounds("M0 50a50 50 0 01100 0"), CGRect(x: 0, y: 0, width: 100, height: 50))
        expectClose(bounds("M0 50 A50 50 0 0 0 100 50"), CGRect(x: 0, y: 50, width: 100, height: 50))
        expectClose(bounds("M0 0 A1 1 0 0 1 100 0"), CGRect(x: 0, y: -50, width: 100, height: 50))
        expectClose(bounds("M0 0 A0 5 0 0 1 10 0"), CGRect(x: 0, y: 0, width: 10, height: 0))
    }

    @Test func stopsAtInvalidData() {
        expectClose(bounds("M0 0 L10 10 X 50 50"), CGRect(x: 0, y: 0, width: 10, height: 10))
        expectClose(bounds("M0 0 L10"), .zero)
        #expect(SVGPath.parse("").isEmpty)
        #expect(SVGPath.parse("12 34").isEmpty)
    }

    @Test func fitsTheViewBoxIntoTheFrame() {
        let shape = SVGShape(path: SVGPath.parse("M0 0 H24 V24 H0 Z"), viewBox: SVGShape.viewBox("0 0 24 24"))
        expectClose(shape.path(in: CGRect(x: 0, y: 0, width: 48, height: 96)).boundingRect, CGRect(x: 0, y: 24, width: 48, height: 48))
        #expect(SVGShape.viewBox("0,0,24") == nil)
        #expect(SVGShape.viewBox(nil) == nil)
        let raw = SVGShape(path: SVGPath.parse("M2 2 H4"), viewBox: nil)
        expectClose(raw.path(in: CGRect(x: 0, y: 0, width: 100, height: 100)).boundingRect, CGRect(x: 2, y: 2, width: 2, height: 0))
    }

    private func pixels(_ view: some View) throws -> Pixels {
        let renderer = ImageRenderer(content: view.padding(4).background(.white))
        renderer.scale = 2
        return try Pixels(renderer)
    }

    private func lowered(_ attributes: [String: JSONValue], width: Double, height: Double) throws -> Pixels {
        let node = Node(id: 1, kind: .element, name: LoweredShape.name, text: "")
        node.setOwnAttributes(attributes.merging(["width": .number(width), "height": .number(height)]) { $1 })
        return try pixels(AnyView(NodeShape.view(of: node)))
    }

    private func drawn(_ shape: some Shape, _ fill: JSONValue, width: CGFloat, height: CGFloat) throws -> Pixels {
        try pixels(shape.fill(Palette.style(fill) ?? AnyShapeStyle(.clear)).frame(width: width, height: height))
    }

    private func largestDifference(_ a: Pixels, _ b: Pixels) -> Int {
        guard a.bytes.count == b.bytes.count else { return .max }
        var largest = 0
        for (left, right) in zip(a.bytes, b.bytes) { largest = max(largest, abs(Int(left) - Int(right))) }
        return largest
    }

    @Test func fillsTheSameShapesAsSwiftUI() throws {
        let blue = JSONValue.string("#3366cc")
        let gradient = JSONValue.object([
            "linear": .array([.string("teal"), .string("blue")]), "start": .string("topLeading"), "end": .string("bottomTrailing"),
        ])
        let corners = RectangleCornerRadii(topLeading: 32, bottomLeading: 0, bottomTrailing: 32, topTrailing: 0)
        let uneven = JSONValue.object(["topLeading": .number(32), "bottomTrailing": .number(32)])
        let pairs: Array<(Pixels, Pixels)> = [
            (
                try lowered(["background": blue, "radius": .number(16)], width: 160, height: 100),
                try drawn(RoundedRectangle(cornerRadius: 16, style: .continuous), blue, width: 160, height: 100)
            ),
            (try lowered(["background": gradient], width: 160, height: 100), try drawn(Rectangle(), gradient, width: 160, height: 100)),
            (
                try lowered(["background": blue, "clipshape": uneven], width: 160, height: 100),
                try drawn(UnevenRoundedRectangle(cornerRadii: corners, style: .continuous), blue, width: 160, height: 100)
            ),
            (
                try lowered(["background": blue, "clipshape": .string("ellipse")], width: 160, height: 90),
                try drawn(Ellipse(), blue, width: 160, height: 90)
            ),
            (
                try lowered(["background": blue, "clipshape": .string("circle")], width: 100, height: 100),
                try drawn(Circle(), blue, width: 100, height: 100)
            ),
        ]
        for (index, (lowered, drawn)) in pairs.enumerated() {
            #expect(largestDifference(lowered, drawn) <= 1, "shape \(index)")
        }
    }

    @Test func roundsFullyIntoCirclesAndCapsules() throws {
        let green = JSONValue.string("#15803d")
        let full = JSONValue.number(33_554_428)
        let circle = try lowered(["background": green, "radius": full], width: 100, height: 100)
        let capsule = try lowered(["background": green, "radius": full], width: 160, height: 48)
        #expect(largestDifference(circle, try drawn(Circle(), green, width: 100, height: 100)) <= 1)
        #expect(largestDifference(capsule, try drawn(Capsule(style: .continuous), green, width: 160, height: 48)) <= 1)
    }
}
