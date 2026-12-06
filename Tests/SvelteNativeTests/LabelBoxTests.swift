import SwiftUI
import Testing

@testable import SvelteNative

@MainActor
struct LabelBoxTests {
    private func blues(in attributes: [String: JSONValue]) throws -> Int {
        let label = Node(id: 2, kind: .element, name: "label", text: "")
        label.setOwnAttributes(attributes.merging(["background": .string("blue")]) { $1 })
        label.children = [Node(id: 3, kind: .text, name: "", text: "")]
        let row = Node(id: 1, kind: .element, name: "sn:row", text: "")
        row.setOwnAttributes(["spacing": .number(0), "boxitems": .string("fit")])
        row.children = [label]
        let script = FileManager.default.temporaryDirectory.appending(path: "\(UUID().uuidString).js")
        try "".write(to: script, atomically: true, encoding: .utf8)
        let runtime = SvelteRuntime(source: .bundle(script))
        let content = AnyView(NodeShape.view(of: row)).environment(runtime)
            .frame(width: 300, height: 40, alignment: .topLeading).background(.white)
        let renderer = ImageRenderer(content: content)
        renderer.scale = 1
        let pixels = try Pixels(renderer)
        return (0..<pixels.width).count { x in
            let pixel = pixels.pixel(x, 5)
            return pixel[2] > 200 && pixel[0] < 100
        }
    }

    @Test func sizesALabelFromItsBoxWhetherTheWidthIsAnAttributeOrClassDerived() throws {
        let attribute = try blues(in: ["width": .number(120), "height": .number(20)])
        let derived = try blues(in: ["boxstyle": [19, 1, 120, 20, 1, 20]])
        #expect(attribute == 120)
        #expect(derived == attribute)
    }
}
