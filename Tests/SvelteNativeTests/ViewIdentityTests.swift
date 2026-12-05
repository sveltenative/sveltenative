#if canImport(AppKit)
    import AppKit
    import Foundation
    import SwiftUI
    import Testing

    @testable import SvelteNative

    @MainActor private final class Identities {
        var seen: Array<UUID> = []
    }

    private struct Probe: View {
        let identities: Identities
        @State private var identity = UUID()

        var body: some View {
            Color.clear.frame(width: 10, height: 10).onAppear { identities.seen.append(identity) }
        }
    }

    private let samples: [String: String] = [
        "framealignment": "\"topLeading\"", "width": "100", "height": "50", "linebox": "20", "minwidth": "10", "idealwidth": "50",
        "maxwidth": "200", "minheight": "10", "idealheight": "20", "maxheight": "200", "aspectratio": "1",
        "padding": "8", "containerrelativeframe": "{ fraction: 0.8 }", "safeareapadding": "8", "contentmargins": "{ top: 8 }",
        "scrolltransition": "{ opacity: [0, 1] }", "parallax": "{ factor: 0.2 }", "phases": "[{}, { scale: 1.1 }]",
        "keyframes": "{ x: [{ value: 4, duration: 100 }] }",
        "fixedsize": "true", "layoutpriority": "1", "grow": "true", "shrink": "false",
        "boxsizing": "\"border-box\"", "border": "\"red\"",
        "margin": "8", "font": "\"title\"", "fontname": "\"Georgia\"", "fontfallbacks": "[\"Times\"]", "size": "20",
        "design": "\"serif\"", "weight": "\"bold\"", "italic": "true", "textcase": "\"uppercase\"", "imagescale": "\"large\"",
        "color": "\"red\"", "tint": "\"blue\"",
        "controlsize": "\"large\"", "background": "\"red\"", "opacity": "0.5", "radius": "8", "cornerstyle": "\"circular\"",
        "brightness": "0.2", "colormultiply": "\"red\"", "blendmode": "\"multiply\"", "compositinggroup": "true", "drawinggroup": "true",
        "geometrygroup": "true", "redacted": "\"placeholder\"", "unredacted": "true", "privacysensitive": "true", "labelshidden": "true",
        "lighten": "0.2", "grayscale": "1", "saturation": "0.5", "contrast": "1.5", "huerotation": "90", "colorinvert": "true",
        "luminancetoalpha": "true", "shader": "{ function: \"paint\" }",
        "boxshadow": "{ y: 2, blur: 4 }", "clipshape": "\"circle\"", "clipped": "true", "backgroundextensioneffect": "true", "shadow": "4",
        "blur": "2", "mask": "[{ linear: [{ color: \"#000000\" }, { color: \"#00000000\" }] }]", "anchorname": "\"a\"",
        "contentshape": "\"circle\"",
        "ring": "{ width: 2 }", "glasseffect": "true", "glassid": "\"a\"", "glassunion": "\"u\"", "offset": "{ x: 4 }",
        "position": "{ x: 4, y: 4 }", "rotation": "10", "rotationanchor": "\"top\"", "scale": "2", "scaleanchor": "\"top\"",
        "aria-hidden": "true", "testid": "\"probe\"", "role": "\"heading\"", "aria-level": "1",
        "aria-description": "\"Hint\"", "inputlabels": "[\"Probe\"]", "aria-label": "\"Probe\"",
        "a11ysortpriority": "1", "traits": "[\"playsSound\"]",
        "aria-selected": "true", "aria-pressed": "false", "aria-checked": "true", "aria-modal": "true",
        "aria-valuetext": "\"Value\"", "aria-valuenow": "3", "aria-valuemin": "1", "aria-valuemax": "5",
        "accessibilityfocused": "false",
        "dragdistance": "5", "signals": "[]",
        "tapcount": "2", "hovereffect": "\"lift\"", "touchaction": "\"none\"", "toolbarrole": "\"editor\"",
        "popovertip": "{ id: \"probe\", title: \"Probe\" }",
        "rotor": "\"Warnings\"", "linkedgroup": "\"total\"", "gesture": "{ \"priority\": \"high\" }",
        "focus": "\"email\"", "focusid": "\"email\"",
        "focusable": "true",
        "focused": "false", "keys": "[\"left\"]", "draggable": "true",
        "submitscope": "true",
        "dir": "\"rtl\"", "lang": "\"tr\"", "colorscheme": "\"dark\"", "dynamictypesize": "\"large\"", "feedbacktrigger": "1",
        "preferredcolorscheme": "\"dark\"", "scrolldismisseskeyboard": "\"immediately\"", "sensoryfeedback": "\"success\"",
        "disabled": "true", "hidden": "true", "removed": "true", "ignoressafearea": "true", "hittestable": "false", "animated": "true",
        "animation": "\"spring\"", "disablesanimations": "true", "contenttransition": "\"numeric\"", "intersection": "[0,0.5]",
        "namespace": "\"ns\"", "matchedid": "\"m\"", "matchedtransitionsource": "\"card\"", "transition": "\"opacity\"", "in": "\"scale\"",
        "out": "\"slide\"",
        "zindex": "1", "deletedisabled": "true", "movedisabled": "true", "selectiondisabled": "true", "rowbackground": "\"red\"",
        "rowinsets": "4",
        "rowseparator": "\"hidden\"", "rowseparatortint": "\"red\"", "tag": "1",
    ]

    private let events = ModifierSet.byEvent.keys.sorted()

    private let restructuring: Set<String> = [
        "aria-label", "aspectratio", "compositinggroup", "containerrelativeframe", "contentshape",
        "drawinggroup",
        "geometrygroup", "labelshidden", "privacysensitive", "colorinvert", "luminancetoalpha", "backgroundextensioneffect", "shader",
        "phases", "keyframes",
        "hidden", "removed", "lighten", "linebox", "position", "tag", "focusable", "draggable", "listens a11yactivate",
        "listens a11yescape", "toolbarrole", "rotor", "linkedgroup",
    ]

    private let restructuringOnce = Set(ModifierSet.byValue.keys)

    private let probeScript = """
        let names = 0;
        const named = new Map();
        const ops = [];
        const name = (text) => {
          if (!named.has(text)) { named.set(text, names++); ops.push(7, text); }
          return named.get(text);
        };
        const commit = () => __nativeCommit(JSON.stringify(ops.splice(0)));
        globalThis.change = (attribute, value) => { ops.push(4, 2, name(attribute), value); commit(); };
        globalThis.add = (spec) => {
          const [tag, presentation] = spec.split(" ");
          const attributes = presentation == null ? [] : [name("presentation"), presentation];
          ops.push(1, 2, 0, 50, name(tag), attributes.length / 2, ...attributes, 0);
          commit();
        };
        globalThis.drop = () => { ops.push(3, 50); commit(); };
        globalThis.__svelteMount = (id) => {
          const declared = \(Array(samples.keys).sorted())
          ops.push(0, 1, 6, id);
          const stack = name("sn:column"), probe = name("probe"), txt = name("span");
          const attributes = declared.map((attribute) => [name(attribute), null]);
          attributes.push([name("listens"), \(events)]);
          ops.push(1, 1, 0, 2, stack, attributes.length, ...attributes.flat(), 2, 3, probe, 0, 0, 4, txt, 0, 0);
          commit();
        };
        """

    private func sceneScript(declaring: Array<String>) -> String {
        """
        let names = 0, ids = 2;
        const named = new Map();
        const ops = [];
        const name = (text) => {
          if (!named.has(text)) { named.set(text, names++); ops.push(7, text); }
          return named.get(text);
        };
        const declared = \(declaring.sorted());
        const element = (tag, attributes, children = []) => {
          const record = [ids++, name(tag)];
          const pairs = Object.entries(attributes);
          for (const attribute of declared) if (!(attribute in attributes)) pairs.push([attribute, null]);
          record.push(pairs.length);
          for (const [key, value] of pairs) record.push(name(key), value);
          record.push(children.length);
          for (const child of children) record.push(...child);
          return record;
        };
        const text = (value) => [-(ids++), value];
        globalThis.__svelteMount = (id) => {
          ops.push(0, 1, 6, id);
          const scene = element("sn:column", { font: "largeTitle", spacing: 8 }, [
            element("span", {}, [text("Hello")]),
            element("button", {}, [element("sn-icon", { name: "star" })]),
            element("sn:row", { weight: "bold", design: "serif" }, [element("span", {}, [text("Bold")])]),
            element("sn:row", { alignment: "top", spacing: 16 }, [
              element("sn:shape", { background: "teal", radius: 6, width: 12, height: 12 }),
              element("span", {}, [text("Wrote the first published algorithm for a computing machine.")]),
            ]),
          ]);
          ops.push(1, 1, 0, ...scene);
          __nativeCommit(JSON.stringify(ops.splice(0)));
        };
        """
    }

    @MainActor
    @Suite(.serialized)
    struct ViewIdentityTests {
        private func render(_ identities: Identities) async throws -> (SvelteRuntime, NSHostingView<SvelteView>) {
            let url = FileManager.default.temporaryDirectory.appending(path: "\(UUID().uuidString).js")
            try probeScript.write(to: url, atomically: true, encoding: .utf8)
            let probe = NativeComponent("probe") { _ in Probe(identities: identities) }
            let runtime = SvelteRuntime(source: .bundle(url), components: [probe])
            let host = NSHostingView(rootView: SvelteView(runtime: runtime))
            host.sizingOptions = []
            host.frame = CGRect(x: 0, y: 0, width: 320, height: 480)
            NSWindow.offscreen(showing: host, size: CGSize(width: 320, height: 480))
            try await eventually {
                host.layoutSubtreeIfNeeded()
                return identities.seen.count == 1
            }
            return (runtime, host)
        }

        private func run(_ script: String, on runtime: SvelteRuntime, _ host: NSHostingView<SvelteView>) async {
            _ = runtime.evaluate { $0.evaluateScript(script) != nil }
            for _ in 0..<3 {
                pumpRunLoop()
                host.layoutSubtreeIfNeeded()
                await Task.yield()
            }
        }

        private func snapshot(declaring: Array<String>) async throws -> Data {
            let url = FileManager.default.temporaryDirectory.appending(path: "\(UUID().uuidString).js")
            try sceneScript(declaring: declaring).write(to: url, atomically: true, encoding: .utf8)
            let runtime = SvelteRuntime(source: .bundle(url))
            let host = NSHostingView(rootView: SvelteView(runtime: runtime))
            host.sizingOptions = []
            host.frame = CGRect(x: 0, y: 0, width: 320, height: 480)
            let window = NSWindow.offscreen(showing: host, size: CGSize(width: 320, height: 480))
            try await eventually { runtime.store.node(2) != nil }
            let root = try #require(runtime.store.node(1))
            let renderer = ImageRenderer(
                content: NodeView(node: root).environment(runtime).frame(width: 320, height: 480).background(Color.white))
            renderer.scale = 2
            let image = try #require(renderer.cgImage)
            window.close()
            return try #require(image.dataProvider?.data as Data?)
        }

        private func difference(_ plain: Data, _ declared: Data) -> (count: Int, bounds: CGRect) {
            var count = 0
            var bounds = CGRect.null
            for pixel in stride(from: 0, to: min(plain.count, declared.count), by: 4)
            where (0..<4).contains(where: { abs(Int(plain[pixel + $0]) - Int(declared[pixel + $0])) > 8 }) {
                count += 1
                let index = pixel / 4
                bounds = bounds.union(CGRect(x: index % 640, y: index / 640, width: 1, height: 1))
            }
            return (count, bounds)
        }

        private var drawnByImageRenderer: Array<String> {
            let fixed = ProcessInfo.processInfo.isOperatingSystemAtLeast(
                OperatingSystemVersion(majorVersion: 27, minorVersion: 2, patchVersion: 0))
            let blank: Set<String> = fixed ? [] : ["accessibilityfocused"]
            return samples.keys.filter { !blank.contains($0) }
        }

        @Test func rendersTheSameWhenEveryAttributeIsDeclared() async throws {
            let attributes = drawnByImageRenderer
            let plain = try await snapshot(declaring: [])
            let declared = try await snapshot(declaring: attributes)
            #expect(Set(plain).count > 1)
            #expect(plain.count == declared.count)
            let limit = plain.count / 4 / 1000
            let (differing, bounds) = difference(plain, declared)
            guard differing >= limit else { return }
            var groups: [ModifierSet: Array<String>] = [:]
            for attribute in attributes { groups[ModifierSet.byAttribute[attribute] ?? [], default: []].append(attribute) }
            var culprits: Array<String> = []
            for attributes in groups.values {
                let (count, _) = difference(plain, try await snapshot(declaring: attributes))
                guard count >= limit else { continue }
                culprits.append("\(attributes.sorted()) (\(count) pixels)")
                for attribute in attributes where attributes.count > 1 {
                    let (alone, _) = difference(plain, try await snapshot(declaring: [attribute]))
                    if alone >= limit { culprits.append("\(attribute) (\(alone) pixels)") }
                }
            }
            Issue.record(
                "\(differing) pixels differ, within \(bounds) at 2x. Declaring these alone changes the rendering: \(culprits.sorted())")
        }

        @Test func coversEveryModifierAttribute() {
            #expect(Set(samples.keys) == Set(ModifierSet.byAttribute.keys))
        }

        @Test(arguments: ["details", "sn-section", "sn-tab"])
        func keepsSiblingsWhenAChildRendersSeveralViews(tag: String) async throws {
            let identities = Identities()
            let (runtime, host) = try await render(identities)
            for _ in 0..<3 {
                await run("add(\"\(tag)\")", on: runtime, host)
                await run("drop()", on: runtime, host)
            }
            #expect(Set(identities.seen).count == 1, "Recreated the sibling when <\(tag)> came or went")
        }

        @Test(arguments: ["dialog popover", "dialog sheet"])
        func restructuresAParentOnlyTheFirstTimeAChildChangesItsShape(tag: String) async throws {
            let identities = Identities()
            let (runtime, host) = try await render(identities)
            await run("add(\"\(tag)\")", on: runtime, host)
            await run("drop()", on: runtime, host)
            let settled = Set(identities.seen)
            #expect(settled.count <= 2)
            for _ in 0..<2 {
                await run("add(\"\(tag)\")", on: runtime, host)
                await run("drop()", on: runtime, host)
            }
            #expect(Set(identities.seen) == settled, "Recreated the sibling after <\(tag)> came back")
        }

        @Test func keepsChildStateWhileItsParentsAttributesChange() async throws {
            let identities = Identities()
            let (runtime, host) = try await render(identities)
            func recreations() async -> Set<String> {
                var recreated: Set<String> = []
                for (attribute, value) in samples.sorted(by: { $0.key < $1.key }) {
                    let before = identities.seen.count
                    await run("change(\"\(attribute)\", \(value))", on: runtime, host)
                    await run("change(\"\(attribute)\", null)", on: runtime, host)
                    if identities.seen.count != before { recreated.insert(attribute) }
                }
                for event in events {
                    let before = identities.seen.count
                    await run("change(\"listens\", \(events.filter { $0 != event }))", on: runtime, host)
                    await run("change(\"listens\", \(events))", on: runtime, host)
                    if identities.seen.count != before { recreated.insert("listens \(event)") }
                }
                return recreated
            }
            let first = await recreations()
            #expect(first.isSubset(of: restructuring.union(restructuringOnce)), "Recreated the child: \(first.sorted())")
            let second = await recreations()
            #expect(second == restructuring, "Recreated the child: \(second.sorted())")
        }
    }
#endif
