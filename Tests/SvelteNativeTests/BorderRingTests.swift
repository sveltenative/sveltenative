import SwiftUI
import Testing

@testable import SvelteNative

@MainActor
struct BorderRingTests {
    private func alphas(_ view: some View) throws -> Array<UInt8> {
        let renderer = ImageRenderer(content: view.padding(10))
        renderer.scale = 2
        let pixels = try Pixels(renderer)
        return stride(from: 3, to: pixels.bytes.count, by: 4).map { pixels.bytes[$0] }
    }

    private func border(width: CGFloat, radius: CGFloat) throws -> Array<UInt8> {
        let node = Node(id: 1, kind: .element, name: "div", text: "")
        node.setOwnAttributes([
            "width": .number(100), "height": .number(100), "boxsizing": .string("border-box"),
            "border": .string("\(Int(width)) solid #000000"), "radius": .number(radius),
        ])
        let script = FileManager.default.temporaryDirectory.appending(path: "\(UUID().uuidString).js")
        try "".write(to: script, atomically: true, encoding: .utf8)
        let runtime = SvelteRuntime(source: .bundle(script))
        return try alphas(NodeView(node: node).environment(runtime).frame(width: 100, height: 100))
    }

    private func largestDifference(_ left: Array<UInt8>, _ right: Array<UInt8>) -> Int {
        zip(left, right).map { abs(Int($0) - Int($1)) }.max() ?? 255
    }

    @Test func antialiasesARoundBorderOnceLikeStrokeBorder() throws {
        let reference = try alphas(Circle().strokeBorder(Color.black, lineWidth: 4).frame(width: 100, height: 100))
        #expect(largestDifference(try border(width: 4, radius: 9999), reference) <= 1)
    }

    @Test func antialiasesARoundedRectangleBorderOnceLikeStrokeBorder() throws {
        let reference = try alphas(
            RoundedRectangle(cornerRadius: 16).strokeBorder(Color.black, lineWidth: 2).frame(width: 100, height: 100))
        #expect(largestDifference(try border(width: 2, radius: 16), reference) <= 1)
    }
}
