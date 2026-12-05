import Foundation
import QuartzCore
import Synchronization
import Testing

@testable import SvelteNative

@_silgen_name("thread_selfcounts")
nonisolated private func threadSelfCounts(_ type: Int32, _ buffer: UnsafeMutableRawPointer, _ size: Int) -> Int32

nonisolated private func threadInstructions() -> UInt64 {
    var counts: (UInt64, UInt64) = (0, 0)
    let result = withUnsafeMutableBytes(of: &counts) { buffer in
        buffer.baseAddress.map { threadSelfCounts(1, $0, buffer.count) } ?? -1
    }
    return result == 0 ? counts.0 : 0
}

nonisolated private final class Reply: Sendable {
    let value = Mutex<String?>(nil)
}

private struct Sample {
    var instructions: Array<Double> = []
    var microseconds: Array<Double> = []
    var waits = 0
    var appliedOnReturn = 0
    var events = 0

    func median(_ values: Array<Double>) -> Double { values.sorted()[values.count / 2] }

    func line(_ label: String) -> String {
        String(
            format:
                "SYNC %@ %@: %.0f JS-thread instructions per event (median of %d), %.0f µs on the main thread before returning, %d main-thread waits, %d of %d applied before returning",
            JavaScriptEngine.default == .hermes ? "hermes" : "jsc", label, median(instructions), instructions.count, median(microseconds),
            waits, appliedOnReturn, events)
    }
}

private func find(_ testID: String, in node: Node?) -> Node? {
    guard let node else { return nil }
    if node.attributes["testid"] == .string(testID) { return node }
    for child in node.children {
        if let found = find(testID, in: child) { return found }
    }
    return nil
}

@MainActor
private func request(
    _ runtime: SvelteRuntime, _ function: String, _ arguments: Array<ScriptArgument>, within deadline: Duration
) -> String? {
    runtime.sendQueuedCalls(waits: false)
    runtime.engine.thread.waits.add(1, ordering: .relaxed)
    let reply = Reply()
    let done = DispatchSemaphore(value: 0)
    runtime.engine.async { engine in
        let value = engine.string(function, arguments)
        reply.value.withLock { $0 = value }
        done.signal()
    }
    let isOnTime = done.wait(timeout: .now() + .nanoseconds(Int(deadline / .nanoseconds(1)))) == .success
    runtime.drain()
    return isOnTime ? reply.value.withLock { $0 } : nil
}

@MainActor
private struct Meter {
    let runtime: SvelteRuntime
    let hop: UInt64

    init(_ runtime: SvelteRuntime) {
        self.runtime = runtime
        let first = runtime.engine.sync { _ in threadInstructions() }
        let second = runtime.engine.sync { _ in threadInstructions() }
        hop = second &- first
    }

    func measure(_ sample: inout Sample, isApplied: () -> Bool, _ event: () -> Void) async {
        let commits = runtime.engine.stats.withLock { $0.commits }
        let waits = runtime.engine.thread.waits.load(ordering: .relaxed)
        let before = runtime.engine.sync { _ in threadInstructions() }
        let start = CACurrentMediaTime()
        event()
        sample.microseconds.append((CACurrentMediaTime() - start) * 1_000_000)
        let waited = runtime.engine.thread.waits.load(ordering: .relaxed) - waits - 1
        let isAppliedOnReturn = runtime.engine.stats.withLock { $0.commits } > commits && isApplied()
        var turns = 0
        while !isApplied(), turns < 400 {
            pumpRunLoop()
            try? await Task.sleep(for: .milliseconds(1))
            turns += 1
        }
        let after = runtime.engine.sync { _ in threadInstructions() }
        sample.instructions.append(max(0, Double(after &- before) - Double(hop)))
        sample.waits += waited
        sample.appliedOnReturn += isAppliedOnReturn ? 1 : 0
        sample.events += 1
    }
}

@MainActor
@Suite(.serialized)
struct SyncChannelTests {
    private func fixture(_ component: String, props: String) throws -> (runtime: SvelteRuntime, root: Node) {
        let url = try #require(Bundle.module.url(forResource: "app", withExtension: "js", subdirectory: "Fixtures"))
        let runtime = SvelteRuntime(source: .bundle(url))
        let id = runtime.mount(component, props: props, actions: [:])
        runtime.settle()
        return (runtime, try #require(runtime.store.root(for: id)))
    }

    @Test func countsWhatAListCellCostsOnEachPath() async throws {
        var samples: [String: Sample] = [:]
        for path in ["async call", "call that waits", "request"] {
            let (runtime, root) = try fixture("SyncCells", props: #"{"ahead":20}"#)
            let list = try #require(find("list", in: root))
            let meter = Meter(runtime)
            var sample = Sample()
            for index in 20..<80 {
                let isApplied = { list.children.count == index + 1 }
                await meter.measure(&sample, isApplied: isApplied) {
                    switch path {
                    case "async call": runtime.call("__svelteCell", [JSONValue(index)], waits: false)
                    case "call that waits": runtime.call("__svelteCell", [JSONValue(index)], waits: true)
                    default:
                        let reply = request(
                            runtime, "__svelteRequest",
                            [.json("cell"), .json(JSONValue(list.id)), .json(.string(#"{"index":\#(index)}"#))],
                            within: .milliseconds(100))
                        #expect(reply == #"{"index":\#(index)}"#)
                    }
                }
                #expect(list.children.count == index + 1)
            }
            print(sample.line("cell, \(path)"))
            samples[path] = sample
        }
        #expect(samples["async call"]?.appliedOnReturn == 0)
        #expect(samples["async call"]?.waits == 0)
        #expect(samples["call that waits"]?.appliedOnReturn == 60)
        #expect(samples["call that waits"]?.waits == 60)
        #expect(samples["request"]?.appliedOnReturn == 60)
    }

    @Test func countsWhatSendingEveryRowAheadCosts() throws {
        for ahead in [20, 1000] {
            let url = try #require(Bundle.module.url(forResource: "app", withExtension: "js", subdirectory: "Fixtures"))
            let runtime = SvelteRuntime(source: .bundle(url))
            runtime.start()
            runtime.settle()
            let before = runtime.engine.sync { _ in threadInstructions() }
            let id = runtime.mount("SyncCells", props: #"{"ahead":\#(ahead)}"#, actions: [:])
            runtime.settle()
            let after = runtime.engine.sync { _ in threadInstructions() }
            let list = try #require(find("list", in: runtime.store.root(for: id)))
            #expect(list.children.count == ahead)
            print(
                String(
                    format: "SYNC %@ mount with %d rows ahead: %.0f JS-thread instructions, %d nodes",
                    JavaScriptEngine.default == .hermes ? "hermes" : "jsc", ahead, Double(after &- before),
                    runtime.store.nodeCount))
        }
    }

    @Test func countsWhatEachFrameOfADragCostsOnEachPath() async throws {
        var samples: [String: Sample] = [:]
        for path in ["native signals", "async dispatch", "dispatch that waits", "request"] {
            let (runtime, root) = try fixture(path == "native signals" ? "SignalCard" : "SignalEvents", props: "{}")
            let card = try #require(find("card", in: root))
            let source = SignalSource.all(in: card.attributes["signals"]).first { $0.kind == .drag }
            let meter = Meter(runtime)
            var sample = Sample()
            for frame in 0...120 {
                let x = Double(frame) * 2.5
                let isApplied = { card.attributes["rotation"] == .number(x / 20) }
                let payload: JSONValue = [
                    "phase": .string(frame == 0 ? "down" : "move"), "location": ["x": .number(x), "y": .number(x / 2)],
                ]
                await meter.measure(&sample, isApplied: isApplied) {
                    switch path {
                    case "native signals":
                        let origin: JSONValue = ["x": 0, "y": 0]
                        runtime.store.signals.update(
                            source?.id ?? 0,
                            [
                                "active": true, "translation": ["x": .number(x), "y": .number(x / 2)], "location": origin,
                                "start": origin, "velocity": origin, "predictedEnd": origin,
                            ])
                    case "async dispatch": runtime.dispatch(card.id, "pointer", payload)
                    case "dispatch that waits": runtime.dispatch(card.id, "pointer", payload, waits: true)
                    default:
                        _ = request(
                            runtime, "__svelteDispatch", [.json(JSONValue(card.id)), .json("pointer"), .json(payload)],
                            within: .milliseconds(100))
                    }
                }
                #expect(isApplied())
            }
            print(sample.line("drag frame, \(path)"))
            samples[path] = sample
        }
        #expect(samples["native signals"]?.waits == 0)
        #expect(samples["async dispatch"]?.appliedOnReturn == 0)
        #expect(samples["dispatch that waits"]?.appliedOnReturn == 120)
        #expect(samples["request"]?.appliedOnReturn == 120)
    }

    @Test func readsAFrameOnlyAfterTheHostHasLaidTheElementOut() throws {
        let (runtime, root) = try fixture("SyncCells", props: #"{"ahead":0}"#)
        let box = try #require(find("box", in: root))
        let width = try #require(find("width", in: root))
        runtime.dispatch(box.id, "pointer", ["phase": "down", "location": ["x": 0, "y": 0]], waits: true)
        #expect(width.children.first?.text == "0")
        #expect(box.isMeasured)
        runtime.measured(box, frame: CGRect(x: 0, y: 0, width: 80, height: 40))
        runtime.dispatch(box.id, "pointer", ["phase": "down", "location": ["x": 0, "y": 0]], waits: true)
        #expect(width.children.first?.text == "80")
    }

    @Test func fallsBackAtTheTimeLimitAndAppliesTheLateBatchesInOrder() async throws {
        let runtime = try runtime(
            mountScript + """
                const events = [];
                const log = (entry) => {
                  events.push(entry);
                  attr(1, "events", events.join(" "));
                };
                globalThis.__svelteDispatch = (id, type, payload) => {
                  log(`${type}:${payload}`);
                  if (type === "input") attr(id, "value", payload.toUpperCase());
                  return type === "click";
                };
                globalThis.__svelteDragStart = () => {
                  log("drag");
                  return JSON.stringify({ text: "card" });
                };

                """)
        let field = try #require(runtime.store.node(1))
        #expect(runtime.dispatchCancelable(1, "click"))
        #expect(runtime.dragData(1) == DragPayload(value: ["text": "card"]))
        let applied = field.attributes["events"]
        let busy: @Sendable (isolated ScriptEngine) -> Void = { _ in
            let end = CACurrentMediaTime() + 0.3
            while CACurrentMediaTime() < end {}
        }
        func timed<Result>(_ call: () -> Result) -> (result: Result, milliseconds: Double) {
            runtime.engine.async(busy)
            let start = CACurrentMediaTime()
            let result = call()
            return (result, (CACurrentMediaTime() - start) * 1000)
        }
        field.setOwnAttribute("value", .string("ab"))
        let typing = timed { runtime.sendInput(1, "ab") }
        #expect(typing.milliseconds < 8 + 1)
        #expect(field.attributes["value"] == .string("ab"))
        #expect(field.attributes["events"] == applied)
        let cancelable = timed { runtime.dispatchCancelable(1, "click") }
        #expect(cancelable.milliseconds < 100 + 1)
        #expect(!cancelable.result)
        let drag = timed { runtime.dragData(1) }
        #expect(drag.milliseconds < 100 + 1)
        #expect(drag.result == DragPayload(value: [:]))
        let action = timed { runtime.call("__svelteDispatch", [JSONValue(1), "tap", .null], waits: true) }
        #expect(action.milliseconds < 100 + 1)
        #expect(field.attributes["events"]?.string?.contains("tap") != true)
        try await eventually { field.attributes["events"]?.string?.hasSuffix("tap:null") == true }
        #expect(field.attributes["events"] == .string("click:null drag input:ab click:null drag tap:null"))
        #expect(field.attributes["value"] == .string("AB"))
        print(
            String(
                format:
                    "SYNC %@ busy JavaScript thread: text input returned after %.2f ms, a cancelable event after %.2f ms, a drag start after %.2f ms, a call that waits after %.2f ms",
                JavaScriptEngine.default == .hermes ? "hermes" : "jsc", typing.milliseconds, cancelable.milliseconds,
                drag.milliseconds, action.milliseconds))
    }
}
