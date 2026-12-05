import SwiftUI
import Testing

@testable import SvelteNative

@MainActor
struct ScrollEffectTests {
    @Test func readsEachEffectAsAnEdgeAndAnIdentityValue() throws {
        let transition = try #require(
            ScrollEffects.Transition(
                .object([
                    "opacity": .array([.number(0), .number(1)]),
                    "y": .array([.number(-20), .number(0), .number(40)]),
                    "axis": .string("horizontal"), "animated": .bool(true), "threshold": .number(0.6),
                ])))
        #expect(transition.opacity == ScrollEffects.Range(leading: 0, identity: 1, trailing: 0))
        #expect(transition.y == ScrollEffects.Range(leading: -20, identity: 0, trailing: 40))
        #expect(transition.scale == nil)
        #expect(transition.axis == .horizontal)
        #expect(transition.isAnimated)
        #expect(transition.threshold == 0.6)
        #expect(ScrollEffects.Transition(.object(["opacity": .array([.number(1)])])) == nil)
        #expect(ScrollEffects.Transition(.object(["axis": .string("vertical")])) == nil)
        #expect(ScrollEffects.Transition(nil) == nil)
    }

    @Test func interpolatesFromTheIdentityValueTowardTheEdgeTheElementIsNear() {
        let range = ScrollEffects.Range(leading: -20, identity: 0, trailing: 40)
        #expect(range.value(at: 0) == 0)
        #expect(range.value(at: -1) == -20)
        #expect(range.value(at: -0.5) == -10)
        #expect(range.value(at: 1) == 40)
        #expect(range.value(at: 0.25) == 10)
    }

    @Test func movesAgainstTheScrollByTheFactor() {
        let vertical = ScrollEffects.Parallax(.object(["factor": .number(0.2)]))
        #expect(vertical.offset(in: CGRect(x: 30, y: -100, width: 10, height: 10)) == CGSize(width: 0, height: 20))
        let horizontal = ScrollEffects.Parallax(.object(["axis": .string("horizontal"), "factor": .number(0.5)]))
        #expect(horizontal.offset(in: CGRect(x: 80, y: 30, width: 10, height: 10)) == CGSize(width: -40, height: 0))
        #expect(ScrollEffects.Parallax(nil).offset(in: CGRect(x: 80, y: 80, width: 10, height: 10)) == .zero)
    }

    #if canImport(AppKit)
        private func pixel(_ attributes: [String: JSONValue], at point: CGPoint) throws -> NSColor {
            let node = Node(id: 1, kind: .element, name: "sn:shape", text: "")
            node.setOwnAttributes(attributes)
            let view = ScrollView {
                VStack(spacing: 0) {
                    Color.clear.frame(height: 100)
                    Color.red.frame(height: 100).modifier(ScrollEffects(attributes: node.attributes))
                    Color.clear.frame(height: 200)
                }
            }
            .frame(width: 100, height: 150)
            .background(Color.white)
            let host = NSHostingView(rootView: view)
            host.sizingOptions = []
            host.frame = CGRect(x: 0, y: 0, width: 100, height: 150)
            let window = NSWindow.offscreen(showing: host, size: host.frame.size)
            defer { window.close() }
            for _ in 0..<5 {
                host.layoutSubtreeIfNeeded()
                pumpRunLoop()
            }
            let layer = try #require(host.layer)
            let space = try #require(CGColorSpace(name: CGColorSpace.sRGB))
            let context = try #require(
                CGContext(
                    data: nil, width: 100, height: 150, bitsPerComponent: 8, bytesPerRow: 0, space: space,
                    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
            context.translateBy(x: 0, y: 150)
            context.scaleBy(x: 1, y: -1)
            layer.render(in: context)
            let image = try #require(context.makeImage())
            let bitmap = NSBitmapImageRep(cgImage: image)
            let color = try #require(bitmap.colorAt(x: Int(point.x), y: Int(point.y)))
            return try #require(color.usingColorSpace(.sRGB))
        }

        @Test func shiftsTheElementAgainstTheScrollFromItsScrollViewsTop() throws {
            let plain = try pixel([:], at: CGPoint(x: 50, y: 70))
            #expect(plain.greenComponent > 0.9)
            let shifted = try pixel(["parallax": .object(["factor": .number(0.5)])], at: CGPoint(x: 50, y: 70))
            #expect(shifted.greenComponent < 0.5)
        }

        @Test func fadesAnElementThatIsPartlyOutOfView() throws {
            let plain = try pixel([:], at: CGPoint(x: 50, y: 120))
            #expect(plain.greenComponent < 0.5)
            let faded = try pixel(
                ["scrolltransition": .object(["opacity": .array([.number(0), .number(1)]), "threshold": .number(1)])],
                at: CGPoint(x: 50, y: 120))
            #expect(faded.greenComponent > plain.greenComponent + 0.2)
            #expect(faded.greenComponent < 0.95)
        }
    #endif
}
