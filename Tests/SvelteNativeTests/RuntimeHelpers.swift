import Foundation
import Synchronization
import Testing

@testable import SvelteNative

nonisolated extension ScriptContext {
    func evaluateScript(_ source: String) -> (any ScriptValue)? {
        evaluate(.source(source), url: nil)
    }
}

extension SvelteRuntime {
    func settle() {
        for _ in 0..<10 {
            sendQueuedCalls()
            engine.sync { _ in }
            drain()
            if queuedCalls.isEmpty, isCurrent { return }
        }
    }

    func evaluate<Result: Sendable>(_ body: @Sendable (any ScriptContext) -> Result) -> Result? {
        sendQueuedCalls()
        let result = engine.sync { $0.context.map(body) }
        drain()
        return result
    }
}

extension FrameMonitor {
    var isRunning: Bool { link.map { !$0.isPaused } ?? false }
}

func makeTestContext() -> (any ScriptContext)? {
    makeScriptContext(for: .default)
}

let mountScript = """
    __nativeCommit(JSON.stringify([0, 1, 6, 0, 7, "span", 1, 1, 0, 2, 0, 0, 0]));
    let names = 1;
    const attr = (id, name, value) => __nativeCommit(JSON.stringify([7, name, 4, id, names++, value]));
    globalThis.__svelteDispatch = (id, type, payload) => attr(id, type, payload);

    """

@MainActor
func runtime(_ script: String, modules: Array<NativeModule> = []) throws -> SvelteRuntime {
    let url = FileManager.default.temporaryDirectory.appending(path: "\(UUID().uuidString).js")
    try script.write(to: url, atomically: true, encoding: .utf8)
    let runtime = SvelteRuntime(source: .bundle(url), modules: modules)
    runtime.start()
    runtime.settle()
    return runtime
}

func pumpRunLoop() {
    CFRunLoopRunInMode(.defaultMode, 0.005, false)
}

func eventually(_ condition: () -> Bool) async throws {
    let deadline = ContinuousClock.now + .seconds(60)
    while !condition(), ContinuousClock.now < deadline {
        pumpRunLoop()
        try await Task.sleep(for: .milliseconds(5))
    }
    #expect(condition())
}

func webRuntime() throws -> SvelteRuntime {
    let url = try #require(Bundle.module.url(forResource: "web", withExtension: "js", subdirectory: "Fixtures"))
    let runtime = SvelteRuntime(source: .bundle(url))
    runtime.start()
    return runtime
}

func runWebScript(
    _ script: String, on server: TestServer, in given: SvelteRuntime? = nil, lead: @escaping @Sendable (Int, Int) -> Int
) async throws -> (
    report: String?, lead: Int
) {
    let runtime = try given ?? webRuntime()
    let report = Mutex<String?>(nil)
    let maximum = Mutex(0)
    let done: @Sendable (String) -> Void = { json in report.withLock { $0 = json } }
    let progress: @Sendable (Int) -> Void = { bytes in
        let ahead = lead(bytes, server.transferredBodyBytes)
        maximum.withLock { $0 = max($0, ahead) }
    }
    runtime.evaluate { context in
        context.setGlobal(
            "__nativeReport",
            context.function { context, arguments in
                done(arguments.argument(0, in: context).toString() ?? "")
                return context.undefined()
            })
        context.setGlobal(
            "__nativeProgress",
            context.function { context, arguments in
                progress(Int(arguments.argument(0, in: context).toInt32()))
                return context.undefined()
            })
        _ = context.evaluateScript(script)
    }
    let deadline = ContinuousClock.now + .seconds(60)
    while report.withLock({ $0 }) == nil, ContinuousClock.now < deadline {
        try await Task.sleep(for: .milliseconds(10))
    }
    return (report.withLock { $0 }, maximum.withLock { $0 })
}
