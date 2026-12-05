import Foundation
import Synchronization

nonisolated enum ScriptArgument: Sendable {
    case json(JSONValue)
    case date(Date)
    case buffers(Array<Data>)
    case files(Array<NativeFileInfo>)

    func bridged(in context: any ScriptContext) -> any ScriptValue {
        switch self {
        case let .json(value): context.json(value)
        case let .date(date): context.number(date.timeIntervalSince1970 * 1000)
        case let .buffers(buffers): context.array(buffers.map(context.bytes))
        case let .files(files):
            context.array(
                files.map { file in
                    context.global.property("__svelteNativeFile").call([context.json(file.json)]) ?? context.undefined()
                })
        }
    }
}

nonisolated struct NativeRequest: Sendable {
    let id: Int
    let module: String
    let method: String
    let json: String
    let buffers: Array<Data>
}

actor ScriptEngine {
    nonisolated let origin = ContinuousClock.now
    enum Message: Sendable {
        case commit(String, String?, Int?)
        case action(Int, String, String)
        case invoke(Int, String, String)
        case nativeCall(NativeRequest)
        case cancelCall(Int)
        case pullStream(Int)
        case releaseHandle(Int)
        case error(ScriptError)
        case recovered
        case loaded(BundleIdentity?)
        case failedToLoad(ScriptError)
        case requestFrame
        case watchFrames(Double)
    }

    struct ScheduledTimer {
        let timer: Foundation.Timer
        let callback: any ScriptValue
        let arguments: Array<any ScriptValue>
        let repeats: Bool
        let nesting: Int
    }

    nonisolated let thread = JavaScriptThread(name: "SvelteNative.JavaScript")
    nonisolated let stats = Mutex(Stats())
    nonisolated let measuredFrames = Mutex<[Int: CGRect]>([:])
    private struct Outbox {
        var messages: Array<(generation: Int, message: Message)> = []
        var generation = 0
        var isScheduled = false
    }

    private nonisolated let outbox = Mutex(Outbox())
    private nonisolated let deliver = Mutex<(@Sendable () -> Void)?>(nil)
    private(set) var context: (any ScriptContext)?
    var timers: [Int: ScheduledTimer] = [:]
    var timerNesting = 0
    private nonisolated struct EvaluatedModule: Sendable {
        let code: String
        let bytecodeMap: String?
    }

    private nonisolated let modulesByURL = Mutex<[String: EvaluatedModule]>([:])
    var nextTimerID = 1
    var environment = "{}"
    let modules: String
    let network: NetworkClient
    let crypto: WebCrypto
    nonisolated let fetchFlow = FetchFlow()
    let storage: LocalStorage
    let indexedDB: IndexedDBStore
    private nonisolated let diagnostics: Diagnostics
    private nonisolated let isReportingException = Atomic(false)
    let engine: JavaScriptEngine

    nonisolated var unownedExecutor: UnownedSerialExecutor { thread.asUnownedSerialExecutor() }

    init(
        storage: sending LocalStorage, diagnostics: Diagnostics = Diagnostics(), modules: String = "{}",
        engine: JavaScriptEngine = .default
    ) {
        indexedDB = IndexedDBStore(name: storage.name, group: storage.group)
        self.storage = storage
        self.diagnostics = diagnostics
        self.modules = modules
        self.engine = engine
        network = NetworkClient(flow: fetchFlow)
        let crypto = WebCrypto()
        self.crypto = crypto
        network.engine = self
        crypto.engine = self
        Self.live.withLock { $0[ObjectIdentifier(self)] = LiveEngine(engine: self, name: storage.name, group: storage.group) }
    }

    deinit {
        Self.live.withLock { _ = $0.removeValue(forKey: ObjectIdentifier(self)) }
        thread.stop()
    }

    nonisolated func onMessages(_ deliver: @escaping @Sendable () -> Void) {
        self.deliver.withLock { $0 = deliver }
    }

    nonisolated func sync<T: Sendable>(_ body: @Sendable (isolated ScriptEngine) -> T) -> T {
        thread.performAndWait { assumeIsolated(body) }
    }

    nonisolated func sync<T: Sendable>(within limit: Duration, _ body: @escaping @Sendable (isolated ScriptEngine) -> T) -> T? {
        thread.performAndWait(within: limit) { self.assumeIsolated(body) }
    }

    nonisolated func async(_ body: @escaping @Sendable (isolated ScriptEngine) -> Void) {
        thread.perform { self.assumeIsolated(body) }
    }

    nonisolated func takeMessages() -> Array<(generation: Int, message: Message)> {
        outbox.withLock { box in
            box.isScheduled = false
            defer { box.messages = [] }
            return box.messages
        }
    }

    private nonisolated func post(_ message: Message) {
        let shouldSchedule = outbox.withLock { box in
            box.messages.append((box.generation, message))
            defer { box.isScheduled = true }
            return !box.isScheduled
        }
        if shouldSchedule { deliver.withLock { $0 }?() }
    }

    func load(
        _ source: URL, downloaded: Result<BundleLoader.Bundle, BundleLoader.Failure>? = nil, environment: String,
        mounts: Array<Array<ScriptArgument>>, generation: Int
    ) {
        stop()
        outbox.withLock { $0.generation = generation }
        switch downloaded
            ?? Diagnostics.signposter.withIntervalSignpost("Load bundle", around: { BundleLoader.load(source, engine: engine) })
        {
        case let .success(bundle):
            post(.loaded(evaluate(bundle, source: source, environment: environment, mounts: mounts)))
        case let .failure(failure):
            post(.failedToLoad(ScriptError(kind: .load, message: failure.message, frames: [])))
        }
    }

    private func evaluate(
        _ bundle: BundleLoader.Bundle, source: URL, environment: String, mounts: Array<Array<ScriptArgument>>
    ) -> BundleIdentity? {
        self.environment = environment
        network.origin = NetworkClient.origin(of: source)
        let map = bundle.map.flatMap { try? SourceMap(json: $0) }
        guard let context = makeContext() else {
            post(.error(ScriptError(message: "Couldn't create a JavaScript context.", frames: [])))
            return nil
        }
        modulesByURL.withLock { $0 = [:] }
        let bytecodeMap = bundle.bytecodeMap.flatMap { try? SourceMap(bytecode: $0, then: map) }
        let maps = ScriptError.maps(bundle: source, map: map, bytecodeMap: bytecodeMap) { [weak self] file, isAddress in
            guard let module = self?.modulesByURL.withLock({ $0[file] ?? $0["file://" + file] }) else { return nil }
            let map = SourceMap(inlinedIn: module.code)
            guard isAddress else { return map }
            return module.bytecodeMap.flatMap { try? SourceMap(bytecode: Data($0.utf8), then: map) }
        }
        context.exceptionHandler = { [weak self] context, exception in
            guard let self else { return }
            let report = context.global.property("reportError")
            guard report.isObject,
                isReportingException.compareExchange(expected: false, desired: true, ordering: .relaxed).exchanged
            else {
                post(.error(ScriptError(exception: exception, maps: maps)))
                return
            }
            _ = report.call([exception])
            isReportingException.store(false, ordering: .relaxed)
        }
        install(into: context, maps: maps)
        installErrorReporting(into: context, maps: maps)
        self.context = context
        network.context = context
        Diagnostics.signposter.withIntervalSignpost("Evaluate bundle") {
            _ = context.evaluate(bundle.program, url: source)
        }
        let identity = BundleIdentity(context.global.property("__svelteBundle"))
        for mount in mounts { call("__svelteMount", mount) }
        return identity
    }

    private func makeContext() -> (any ScriptContext)? {
        makeScriptContext(for: engine)
    }

    func stop() {
        for scheduled in timers.values { scheduled.timer.invalidate() }
        timers = [:]
        network.reset()
        network.context = nil
        crypto.reset()
        context = nil
        outbox.withLock { $0.messages = [] }
    }

    func collectGarbage() {
        context?.collectGarbage()
    }

    @discardableResult func call(_ function: String, _ arguments: Array<ScriptArgument>) -> Bool {
        guard let context else { return false }
        let callee = context.global.property(function)
        guard callee.isFunction else { return false }
        let interval = Diagnostics.signposter.beginInterval("Call", "\(function, privacy: .public)")
        let result = callee.call(arguments.map { $0.bridged(in: context) })
        Diagnostics.signposter.endInterval("Call", interval)
        return result.map { $0.isBoolean && $0.isTruthy } ?? false
    }

    func string(_ function: String, _ arguments: Array<ScriptArgument>) -> String? {
        guard let context else { return nil }
        let callee = context.global.property(function)
        guard callee.isFunction, let result = callee.call(arguments.map { $0.bridged(in: context) }), result.isString else { return nil }
        return result.toString()
    }

    func install(into context: any ScriptContext, maps: @escaping ScriptError.SourceMaps) {
        for (name, value) in bridgeGlobals(in: context) + callGlobals(in: context) + runtimeGlobals(in: context, maps: maps) {
            context.setGlobal(name, value)
        }
        installTimers(into: context)
        installStorage(into: context)
        NativeFiles.shared.install(into: context)
        installHostAPIs(into: context)
    }

    private func bridgeGlobals(in context: any ScriptContext) -> Array<(String, any ScriptValue)> {
        let commit = context.function { [weak self] context, arguments in
            let animation = arguments.argument(1, in: context)
            let completion = arguments.argument(2, in: context)
            self?.post(
                .commit(
                    arguments.argument(0, in: context).toString() ?? "",
                    animation.isString ? animation.toString() : nil,
                    completion.isNumber ? Int(completion.toInt32()) : nil))
            return context.undefined()
        }
        let requestFrame = context.function { [weak self] context, _ in
            self?.post(.requestFrame)
            return context.undefined()
        }
        let collectGarbage = context.function { context, _ in
            context.collectGarbage()
            return context.undefined()
        }
        let watchFrames = context.function { [weak self] context, arguments in
            self?.post(.watchFrames(arguments.argument(0, in: context).toDouble()))
            return context.undefined()
        }
        let recovered = context.function { [weak self] context, _ in
            self?.post(.recovered)
            return context.undefined()
        }
        return [
            ("__nativeCommit", commit),
            ("__nativeGC", collectGarbage),
            ("__nativeRequestFrame", requestFrame),
            ("__nativeStats", statsFunction(in: context)),
            ("__nativeWatchFrames", watchFrames),
            ("__nativeRecovered", recovered),
        ]
    }

    private func statsFunction(in context: any ScriptContext) -> any ScriptValue {
        context.function { [weak self] context, _ in
            let object = context.object()
            guard let self else { return object }
            for (name, value) in self.stats.withLock({ $0.report() }) { object.setProperty(name, context.number(value)) }
            return object
        }
    }

    private func callGlobals(in context: any ScriptContext) -> Array<(String, any ScriptValue)> {
        let action = context.function { [weak self] context, arguments in
            self?.post(
                .action(
                    Int(arguments.argument(0, in: context).toInt32()), arguments.argument(1, in: context).toString() ?? "",
                    arguments.argument(2, in: context).toString() ?? ""))
            return context.undefined()
        }
        let invoke = context.function { [weak self] context, arguments in
            self?.post(
                .invoke(
                    Int(arguments.argument(0, in: context).toInt32()), arguments.argument(1, in: context).toString() ?? "",
                    arguments.argument(2, in: context).toString() ?? ""))
            return context.undefined()
        }
        let nativeCall = context.function { [weak self] context, arguments in
            let buffers = arguments.argument(4, in: context)
            let count = buffers.isArray ? Int(buffers.property("length").toInt32()) : 0
            let data = (0..<count).map { buffers.element(at: $0).bytes ?? Data() }
            self?.post(
                .nativeCall(
                    NativeRequest(
                        id: Int(arguments.argument(0, in: context).toInt32()),
                        module: arguments.argument(1, in: context).toString() ?? "",
                        method: arguments.argument(2, in: context).toString() ?? "",
                        json: arguments.argument(3, in: context).toString() ?? "", buffers: data)))
            return context.undefined()
        }
        let cancelCall = context.function { [weak self] context, arguments in
            self?.post(.cancelCall(Int(arguments.argument(0, in: context).toInt32())))
            return context.undefined()
        }
        let pullStream = context.function { [weak self] context, arguments in
            self?.post(.pullStream(Int(arguments.argument(0, in: context).toInt32())))
            return context.undefined()
        }
        let releaseHandle = context.function { [weak self] context, arguments in
            self?.post(.releaseHandle(Int(arguments.argument(0, in: context).toInt32())))
            return context.undefined()
        }
        return [
            ("__nativeInvoke", invoke),
            ("__nativeCall", nativeCall),
            ("__nativeCancel", cancelCall),
            ("__nativePull", pullStream),
            ("__nativeRelease", releaseHandle),
            ("__nativeAction", action),
        ]
    }

    private func runtimeGlobals(in context: any ScriptContext, maps: @escaping ScriptError.SourceMaps) -> Array<(String, any ScriptValue)> {
        let log = context.function { context, arguments in
            Diagnostics.log(
                ScriptError.symbolicate(arguments.argument(1, in: context).toString() ?? "", maps: maps),
                level: arguments.argument(0, in: context).toString() ?? "")
            return context.undefined()
        }
        #if DEBUG
            let engine = engine
        #endif
        let evaluate = context.function { [weak self] context, arguments in
            let code = arguments.argument(0, in: context).toString() ?? ""
            let url = arguments.argument(1, in: context).toString() ?? ""
            let map = arguments.argument(3, in: context)
            self?.modulesByURL.withLock {
                $0[url] = EvaluatedModule(code: code, bytecodeMap: map.isString ? map.toString() : nil)
            }
            #if DEBUG
                let encoded = arguments.argument(2, in: context)
                if engine == .hermes, encoded.isString {
                    guard let bytecode = encoded.toString().flatMap({ Data(base64Encoded: $0) }), bytecode.isHermesBytecode else {
                        context.exception = context.typeError("__nativeEvaluate got module bytecode for \(url) that isn't Hermes bytecode.")
                        return context.undefined()
                    }
                    return context.evaluate(.bytecode(bytecode), url: URL(string: url)) ?? context.undefined()
                }
            #endif
            return context.evaluate(.source(code), url: URL(string: url)) ?? context.undefined()
        }
        let diagnostic = context.function { [weak self] context, arguments in
            self?.diagnostics.report(json: arguments.argument(0, in: context).toString() ?? "")
            return context.undefined()
        }
        let origin = origin
        let now = context.function { context, _ in
            context.number((ContinuousClock.now - origin).milliseconds)
        }
        return [
            ("__nativeLog", log),
            ("__nativeEvaluate", evaluate),
            ("__nativeDiagnostic", diagnostic),
            ("__nativeNow", now),
            ("__nativeTimeOrigin", context.number(Date().timeIntervalSince1970 * 1000 - (ContinuousClock.now - origin).milliseconds)),
            ("__nativeProtocol", context.number(Double(NodeStore.protocolVersion))),
        ]
    }

    private func installErrorReporting(into context: any ScriptContext, maps: @escaping ScriptError.SourceMaps) {
        let reportError = context.function { [weak self] context, arguments in
            self?.post(.error(ScriptError(exception: arguments.argument(0, in: context), maps: maps)))
            return context.undefined()
        }
        context.setGlobal("__nativeReportError", reportError)
        #if DEBUG
            context.observeUnhandledRejections { [weak self] reason in
                self?.post(.error(ScriptError(exception: reason, maps: maps)))
            }
        #endif
    }
}

struct BundleIdentity: Equatable, Sendable {
    let version: String
    let protocolVersion: Int

    nonisolated init(version: String, protocolVersion: Int) {
        self.version = version
        self.protocolVersion = protocolVersion
    }

    nonisolated init?(_ value: any ScriptValue) {
        guard value.isObject else { return nil }
        let version = value.property("version")
        let protocolVersion = value.property("protocol")
        guard version.isString, protocolVersion.isNumber else { return nil }
        self.init(version: version.toString() ?? "", protocolVersion: Int(protocolVersion.toInt32()))
    }
}

extension ScriptEngine {
    struct Stats: Sendable {
        var nodes = 0
        var maxFrameGap = 0.0
        var applyTime = 0.0
        var calls = 0
        var commits = 0

        mutating func report() -> [String: Double] {
            defer {
                maxFrameGap = 0
                applyTime = 0
            }
            return [
                "nodes": Double(nodes), "maxFrameGapMs": maxFrameGap, "applyMs": applyTime, "calls": Double(calls),
                "commits": Double(commits),
            ]
        }
    }
}

nonisolated extension Duration {
    var milliseconds: Double {
        Double(components.seconds) * 1000 + Double(components.attoseconds) / 1e15
    }
}

#if DEBUG
    extension ScriptEngine {
        func has(_ function: String) -> Bool {
            guard let callee = context?.global.property(function) else { return false }
            return !callee.isUndefined
        }

        func installInspector(into context: any ScriptContext) {
            for (name, method) in [("__nativeInspect", "inspect"), ("__nativeDevtoolsReply", "devtoolsReply")] {
                context.setGlobal(name) { [weak self] context, arguments in
                    self?.post(
                        .invoke(
                            Int(arguments.argument(0, in: context).toInt32()), method, arguments.argument(1, in: context).toString() ?? ""))
                    return context.undefined()
                }
            }
        }
    }
#endif
