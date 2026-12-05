import SwiftUI
import Synchronization
import Testing

@testable import SvelteNative

@MainActor
final class RemovedTests {
    private var ids = 0

    private func element(_ name: String, _ attributes: [String: JSONValue] = [:], _ children: Array<Node> = []) -> Node {
        ids += 1
        let node = Node(id: ids, kind: .element, name: name, text: "")
        node.setOwnAttributes(attributes)
        node.children = children
        return node
    }

    private func bar(_ color: String, _ attributes: [String: JSONValue] = [:]) -> Node {
        element("sn:shape", attributes.merging(["background": .string(color), "width": .number(10), "height": .number(10)]) { $1 })
    }

    private func firstGreenRow(_ middle: [String: JSONValue]) throws -> Int? {
        let stack = element("sn:column", ["spacing": .number(8)], [bar("red"), bar("blue", middle), bar("green")])
        let content = AnyView(NodeShape.view(of: stack)).frame(width: 10, height: 100, alignment: .topLeading).background(.white)
        let renderer = ImageRenderer(content: content)
        renderer.scale = 1
        let pixels = try Pixels(renderer)
        return (0..<pixels.height).first { row in
            let pixel = pixels.pixel(5, row)
            return pixel[1] > 100 && pixel[0] < 100 && pixel[2] < 100
        }
    }

    @Test func takesARemovedElementOutOfTheLayout() throws {
        #expect(try firstGreenRow([:]) == 36)
        #expect(try firstGreenRow(["hidden": .bool(true)]) == 36)
        #expect(try firstGreenRow(["removed": .bool(true)]) == 18)
        #expect(try firstGreenRow(["removed": .bool(false)]) == 36)
    }

    @Test func rendersAgainOnlyWhenAChildIsRemovedOrShown() {
        let row = element("sn:row", ["rowbackground": .string("red")])
        let rows = element("sn-section", [:], [row, element("sn:row")])
        func changes(_ change: () -> Void) -> Bool {
            let changed = Mutex(false)
            withObservationTracking {
                _ = rows.renderedChildren
            } onChange: {
                changed.withLock { $0 = true }
            }
            change()
            return changed.withLock { $0 }
        }
        #expect(!changes { row.setOwnAttribute("rowbackground", .string("green")) })
        #expect(!changes { row.feedback = Node.Feedback(state: ["pressed": .bool(true)]) })
        #expect(changes { row.setOwnAttribute("removed", .bool(true)) })
        #expect(rows.renderedChildren.count == 1)
        #expect(!changes { row.setOwnAttribute("removed", .bool(true)) })
        #expect(changes { row.setOwnAttribute("removed", nil) })
        #expect(rows.renderedChildren.count == 2)
    }
}
