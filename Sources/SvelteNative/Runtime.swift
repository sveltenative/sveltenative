import Foundation
import GameController
import Network
import Observation
import SwiftUI

#if canImport(UIKit)
    import UIKit
#elseif os(macOS)
    import AppKit
#endif

@Observable
public final class SvelteRuntime {
    struct Mount {
        let component: String
        var props: String
        var actions: [String: ActionBody]
    }

    private(set) var store: NodeStore
    private(set) var error: ScriptError?
    private(set) var diagnostics: Array<Diagnostic> = []
    private(set) var appearance: ColorScheme?
    private(set) var scrollRequest: ScrollRequest?
    private(set) var scrollOffsetRequest: ScrollOffsetRequest?
    private(set) var bundleIdentity: BundleIdentity?
    private(set) var loads = 0

    nonisolated static let typingLimit = Duration.milliseconds(8)
    nonisolated static let actionLimit = Duration.milliseconds(100)

    @ObservationIgnored let engine: ScriptEngine
    @ObservationIgnored private let storage: (name: String, group: String?)
    @ObservationIgnored var snapshot: Snapshot?
    @ObservationIgnored var held: Array<(id: Int, replay: (Bool) -> Void)> = []
    @ObservationIgnored var heldInputs: Set<Int> = []
    @ObservationIgnored private let bundleEngine: JavaScriptEngine
    @ObservationIgnored private(set) var isStarted = false
    @ObservationIgnored private var isFrameRequested = false
    @ObservationIgnored private var inbox: Array<Inbound> = []
    @ObservationIgnored private var isDraining = false
    @ObservationIgnored private(set) var queuedCalls: Array<(function: String, arguments: Array<ScriptArgument>)> = []
    @ObservationIgnored private var isFlushScheduled = false
    @ObservationIgnored var inputs = PendingInputs()
    @ObservationIgnored private var watchesFramesUntil = ContinuousClock.now
    @ObservationIgnored var mounts: [Int: Mount] = [:]
    @ObservationIgnored var nextMountID = 1
    @ObservationIgnored private let loaded: LoadedBundle
    @ObservationIgnored private var isLoaded = false
    @ObservationIgnored private var recoveringGeneration: Int?
    @ObservationIgnored private var download: Task<Void, Never>?
    @ObservationIgnored private var watcher: Task<Void, Never>?
    @ObservationIgnored let frames = FrameMonitor()
    @ObservationIgnored private var pathMonitor: NWPathMonitor?
    @ObservationIgnored private var memoryObserver: (any NSObjectProtocol)?
    @ObservationIgnored private var hardwareKeys: HardwareKeys?
    @ObservationIgnored private var pendingURLs: Array<URL> = []
    @ObservationIgnored private(set) var unknownMethods: Set<String> = []
    @ObservationIgnored private var requestSerial = 0
    @ObservationIgnored private var settlements: [Int: CheckedContinuation<Void, Never>] = [:]
    @ObservationIgnored private(set) var environment = HostEnvironment.current
    @ObservationIgnored private let source: URL
    @ObservationIgnored private let devServer: URL?
    @ObservationIgnored private(set) var modules: [String: NativeModule] = [:]
    @ObservationIgnored private(set) var components: [String: NativeComponent] = [:]
    @ObservationIgnored var calls: [Int: Task<Void, Never>] = [:]
    @ObservationIgnored var credits: [Int: NativeStreamCredit] = [:]
    @ObservationIgnored let handles = NativeHandles()
    let windows = HostWindows()
    var ownedNames: [String: Set<String>] { components.mapValues(\.owned) }
    @ObservationIgnored private(set) var generation = 0
    @ObservationIgnored private var renderedGeneration = 0
    var isCurrent: Bool { renderedGeneration == generation }
    @ObservationIgnored private var configurationWarnings: Array<String> = []
    @ObservationIgnored private let isDevServer: Bool
    @ObservationIgnored public var onError: (@MainActor (ScriptError) -> Void)?
    @ObservationIgnored static private(set) var created = 0
    #if DEBUG
        @ObservationIgnored let devtools = DevtoolsState()
    #endif

    public init(
        source: SvelteSource,
        storage: String? = nil,
        appGroup: String? = nil,
        modules: Array<NativeModule> = [],
        components: Array<NativeComponent> = [],
        engine: JavaScriptEngine = .default,
        onError: (@MainActor (ScriptError) -> Void)? = nil
    ) {
        Self.created += 1
        let group = AppGroup.resolve(appGroup, warnings: &configurationWarnings)
        self.source = source.url
        isDevServer = source.isDevServer
        devServer = source.isDevServer ? Self.devServer(beside: source.url) : nil
        loaded = LoadedBundle(source: devServer ?? source.url)
        self.onError = onError
        let builtIn = BuiltInModules.all(group: group) + [BuiltInModules.bundle(loaded), BuiltInModules.share(windows)]
        let registry = Registry(builtIn: builtIn, modules: modules, components: components)
        self.modules = registry.modules
        self.components = registry.components
        configurationWarnings += registry.warnings
        let diagnostics = Diagnostics()
        store = NodeStore(diagnostics: diagnostics)
        self.storage = (storage ?? Self.storageName(for: source), group)
        bundleEngine = engine
        self.engine = ScriptEngine(
            storage: LocalStorage(name: self.storage.name, group: group), diagnostics: diagnostics,
            modules: Self.manifest(of: self.modules),
            engine: engine)
        diagnostics.onReport { [weak self] diagnostic, generation in
            DispatchQueue.main.async { MainActor.assumeIsolated { self?.show(diagnostic, from: generation) } }
        }
        self.engine.onMessages { [weak self] in
            DispatchQueue.main.async { MainActor.assumeIsolated { self?.drain() } }
        }
        store.onTransitionEnd = { [weak self] id, type in self?.dispatch(id, type) }
        connectSignals()
        store.onAnimationEnd = { [weak self] in self?.call("__svelteAnimationEnd", [JSONValue($0)], waits: false) }
        reportConfiguration()
    }

    isolated deinit {
        stop()
    }

    public func stop() {
        guard isStarted else { return }
        isStarted = false
        generation += 1
        cancelNativeCalls()
        download?.cancel()
        download = nil
        queuedCalls.removeAll()
        watcher?.cancel()
        watcher = nil
        pathMonitor?.cancel()
        pathMonitor = nil
        if let memoryObserver { NotificationCenter.default.removeObserver(memoryObserver) }
        memoryObserver = nil
        hardwareKeys?.stop()
        hardwareKeys = nil
        frames.stop()
        isFrameRequested = false
        for continuation in settlements.values { continuation.resume() }
        settlements.removeAll()
        engine.measuredFrames.withLock { $0.removeAll() }
        inbox.removeAll()
        snapshot = nil
        releaseHeld(claimed: [])
        engine.sync { $0.stop() }
    }

    public func start() {
        guard !isStarted else { return }
        isStarted = true
        frames.onFrame = { [weak self] gap in self?.frame(gap: gap) ?? false }
        #if canImport(UIKit) && !os(watchOS)
            memoryObserver = NotificationCenter.default.addObserver(
                forName: UIApplication.didReceiveMemoryWarningNotification, object: nil, queue: .main
            ) { [weak self] _ in
                MainActor.assumeIsolated { self?.receiveMemoryWarning() }
            }
        #endif
        #if DEBUG
            if let route = Self.launchRoute { pendingURLs.insert(route, at: 0) }
        #endif
        if generation == 0, !isDevServer, mounts.count <= 1 {
            snapshot = Snapshot(beside: source, storage: LocalStorage.stored(storage.name, group: storage.group))
        }
        if snapshot == nil {
            loadSource()
        } else if let id = mounts.keys.first {
            hydrate(id)
        }
        guard isDevServer else { return }
        let initial = loaded.version
        watcher = Task.detached { [weak self] in
            var seen = initial
            while !Task.isCancelled {
                try? await Task.sleep(for: .milliseconds(500))
                if seen == nil { seen = await self?.loaded.version }
                guard let program = await self?.loaded.program,
                    let version = await BundleLoader.version(of: program, after: seen), version != seen
                else { continue }
                seen = version
                await self?.reload(ifNewerThan: version)
            }
        }
    }

    func drain() {
        receive()
        guard !isDraining, !inbox.isEmpty else { return }
        isDraining = true
        defer { isDraining = false }
        let start = ContinuousClock.now
        var isStopped = false
        var index = 0
        while index < inbox.count {
            let inbound = inbox[index]
            index += 1
            guard inbound.generation == generation else { continue }
            if renderedGeneration != generation {
                renderedGeneration = generation
                store.reset(ownedNames: ownedNames)
            }
            switch inbound.message {
            case let .commit(json, animation, completion) where !isStopped:
                engine.stats.withLock { $0.commits += 1 }
                if store.apply(json, animation: animation, completion: completion) {
                    if isLoaded, let recovering = recoveringGeneration, generation > recovering { recoveringGeneration = nil }
                    if let claimed = store.takeHydration() { releaseHeld(claimed: claimed) }
                    continue
                }
                onError?(ScriptError(kind: .bridge, message: store.error ?? "The bundle sent a malformed batch.", frames: []))
                guard let recovering = recoveringGeneration else {
                    recoveringGeneration = generation
                    loadSource()
                    continue
                }
                if generation > recovering {
                    stopEngine()
                    isStopped = true
                }
            case let .action(mount, name, json) where !isStopped: perform(mount, name, json)
            case let .invoke(id, method, json) where !isStopped: invoke(id, method, json)
            case let .nativeCall(request) where !isStopped: callModule(request)
            case let .cancelCall(id): cancelCall(id)
            case let .pullStream(id): pullStream(id)
            case let .releaseHandle(id): releaseHandle(id)
            case .requestFrame where !isStopped:
                isFrameRequested = true
                frames.resume()
            case let .watchFrames(milliseconds):
                watchesFramesUntil = max(watchesFramesUntil, .now + .milliseconds(min(max(milliseconds, 0), 60_000)))
                frames.resume()
            case let .error(error):
                if store.isHydrating { dropSnapshot() }
                report(error)
            case .recovered where error?.kind == .script: dismissError()
            case let .loaded(identity):
                bundleIdentity = identity
                loads += 1
                isLoaded = true
                for url in pendingURLs { deliver(url) }
                pendingURLs.removeAll()
                call("__svelteAppEvent", ["launch", .null], waits: false)
            case let .failedToLoad(error):
                bundleIdentity = nil
                loads += 1
                dropSnapshot()
                report(error)
            default: break
            }
        }
        inbox.removeAll()
        let stale = engine.measuredFrames.withLock { Array($0.keys) }.filter { store.node($0) == nil }
        if !stale.isEmpty { engine.measuredFrames.withLock { for id in stale { $0[id] = nil } } }
        let nodes = store.nodeCount
        let elapsed = (ContinuousClock.now - start).milliseconds
        engine.stats.withLock { stats in
            stats.nodes = nodes
            stats.applyTime += elapsed
        }
    }

    func invoke(_ id: Int, _ method: String, _ json: String) {
        #if DEBUG
            if method == "inspect" {
                inspect(id, json)
                return
            }
            if method == "devtoolsReply" {
                devtools.replies.removeValue(forKey: id)?.resume(returning: json)
                return
            }
        #endif
        let options =
            (try? JSONValue(parsing: json)).flatMap { value -> [String: JSONValue]? in
                if case let .object(options) = value { options } else { nil }
            } ?? [:]
        if method == "settled" {
            if let request = options["request"]?.integer { settlements.removeValue(forKey: request)?.resume() }
            return
        }
        if method == "announce" {
            Accessibility.announce(options["message"]?.string, priority: options["priority"]?.string)
            return
        }
        if method == "colorScheme" {
            appearance =
                switch options["value"]?.string {
                case "light": .light
                case "dark": .dark
                default: nil
                }
            return
        }
        guard Self.nodeMethods.contains(method) else {
            if unknownMethods.insert(method).inserted {
                Diagnostics.logger.warning("Ignoring the unknown invocation method \(method, privacy: .public)")
            }
            return
        }
        guard let node = store.node(id) else { return }
        requestSerial += 1
        switch method {
        case "focus", "blur":
            node.focusRequest = FocusRequest(isFocused: method == "focus", serial: requestSerial)
        case "scrollIntoView":
            scroll(to: id, anchor: UnitPoint(anchor: options["anchor"]?.string), options)
        case "scrollTo":
            scrollOffsetRequest = ScrollOffsetRequest(
                container: id, x: options["x"]?.number, y: options["y"]?.number, isAnimated: isAnimated(options), serial: requestSerial)
        case "track":
            node.isMeasured = true
        case "showPicker":
            node.pickerRequest = requestSerial
        case "setPointerCapture":
            node.capturePointer?()
        default:
            break
        }
    }

    private static let nodeMethods: Set<String> = [
        "focus", "blur", "scrollIntoView", "scrollTo", "track", "showPicker", "setPointerCapture",
    ]

    private func scroll(to target: Int, anchor: UnitPoint?, _ options: [String: JSONValue]) {
        scrollRequest = ScrollRequest(target: target, anchor: anchor, isAnimated: isAnimated(options), serial: requestSerial)
    }

    private func isAnimated(_ options: [String: JSONValue]) -> Bool {
        options["animated"].map { $0 != .bool(false) } ?? true
    }

    func measured(_ node: Node, frame: CGRect) {
        node.frame = frame
        engine.measuredFrames.withLock { $0[node.id] = frame }
    }

    private func stopEngine() {
        engine.sync { $0.stop() }
    }

    private func perform(_ mount: Int, _ name: String, _ json: String) {
        guard let action = mounts[mount]?.actions[name] else { return }
        do {
            try action((try? JSONValue(parsing: json)) ?? .null)
        } catch {
            store.diagnostics.report(
                "The \(name) action's payload didn't decode, so the action didn't run. \(AttributeNames.describe(error))",
                value: json)
        }
    }

    private func frame(gap: Double) -> Bool {
        engine.stats.withLock { $0.maxFrameGap = max($0.maxFrameGap, gap) }
        guard isFrameRequested else { return ContinuousClock.now < watchesFramesUntil }
        isFrameRequested = false
        call("__svelteFrame", [JSONValue((ContinuousClock.now - engine.origin).milliseconds)], waits: false)
        return true
    }

    #if DEBUG
        static var launchRoute: URL? {
            guard let index = CommandLine.arguments.firstIndex(of: "-route"), CommandLine.arguments.indices.contains(index + 1) else {
                return nil
            }
            return URL(string: "route:" + CommandLine.arguments[index + 1])
        }
    #endif

    private func receive() {
        for (generation, message) in engine.takeMessages() { inbox.append(Inbound(generation: generation, message: message)) }
    }
}

extension SvelteRuntime {
    func receiveMemoryWarning() {
        ImagePipeline.memory.removeAll()
        guard isStarted else { return }
        call("__svelteAppEvent", ["memorywarning", .null], waits: false)
        let engine = engine
        engine.async { $0.collectGarbage() }
    }

    func receiveKey(_ code: GCKeyCode, isPressed: Bool, modifiers: HardwareKeys.Modifiers) {
        guard isStarted else { return }
        let payload = HardwareKeys.payload(code, isPressed: isPressed, modifiers: modifiers)
        call("__svelteKey", [.string(Self.json(payload))], waits: false)
    }

    func dispatch(_ id: Int, _ type: String, _ payload: JSONValue = .null, waits: Bool = false) {
        dispatch(id, type, argument: .json(payload), waits: waits)
    }

    func dispatch(_ id: Int, _ type: String, argument: ScriptArgument, waits: Bool = false) {
        if store.isPrerendered(id) {
            held.append((id, { [weak self] isClaimed in if isClaimed { self?.dispatch(id, type, argument: argument, waits: waits) } }))
            return
        }
        guard isCurrent else { return }
        queueInputs()
        call("__svelteDispatch", [.json(JSONValue(id)), .json(.string(type)), argument], waits: waits)
    }

    func submit(_ id: Int) {
        dispatch(id, "submit", waits: true)
    }

    func focus(_ node: Node) {
        requestSerial += 1
        node.focusRequest = FocusRequest(isFocused: true, serial: requestSerial)
    }

    func dispatchAndWait(_ id: Int, _ type: String) async {
        if store.isPrerendered(id) {
            let isClaimed = await withCheckedContinuation { continuation in
                held.append((id, { continuation.resume(returning: $0) }))
            }
            guard isClaimed else { return }
        }
        guard isCurrent, !Task.isCancelled else { return }
        queueInputs()
        requestSerial += 1
        let request = requestSerial
        await withTaskCancellationHandler {
            await withCheckedContinuation { continuation in
                settlements[request] = continuation
                call("__svelteDispatch", [JSONValue(id), .string(type), .null, JSONValue(request)])
            }
        } onCancel: {
            Task { @MainActor [weak self] in self?.cancelTask(request, of: id) }
        }
    }

    private func cancelTask(_ request: Int, of id: Int) {
        guard let continuation = settlements.removeValue(forKey: request) else { return }
        call("__svelteDispatch", [JSONValue(id), "taskcancel", JSONValue(request), .null])
        continuation.resume()
    }

    func call(_ function: String, _ arguments: Array<JSONValue>, waits: Bool = true) {
        call(function, arguments.map(ScriptArgument.json), waits: waits)
    }

    func call(_ function: String, _ arguments: Array<ScriptArgument>, waits: Bool = true) {
        engine.stats.withLock { $0.calls += 1 }
        queuedCalls.append((function, arguments))
        if waits, isCurrent {
            sendQueuedCalls()
        } else if !isFlushScheduled {
            isFlushScheduled = true
            DispatchQueue.main.async { [weak self] in
                guard let self else { return }
                isFlushScheduled = false
                sendQueuedCalls(waits: false)
            }
        }
    }

    func sendQueuedCalls(waits: Bool = true, within limit: Duration = SvelteRuntime.actionLimit) {
        guard !queuedCalls.isEmpty else { return }
        let calls = queuedCalls
        queuedCalls.removeAll()
        guard waits, isCurrent else {
            engine.async { engine in
                for call in calls { engine.call(call.function, call.arguments) }
            }
            return
        }
        _ = engine.sync(within: limit) { engine in
            for call in calls { engine.call(call.function, call.arguments) }
        }
        drain()
    }
}

extension SvelteRuntime {
    public func reload() {
        recoveringGeneration = nil
        loadSource()
    }

    private func reload(ifNewerThan version: String) {
        guard download == nil, version != loaded.version else { return }
        recoveringGeneration = nil
        loadSource()
    }

    func loadSource() {
        download?.cancel()
        download = nil
        guard isDevServer, let remote = devServer ?? (source.isFileURL ? nil : source) else {
            load(nil, from: source)
            return
        }
        let hint =
            devServer == nil
            ? BundleLoader.devServerHint
            : " Check that npm run serve is running and that this device is on the same network as your Mac. The app loads from the server as soon as it answers."
        download = Task {
            let result = await BundleLoader.download(remote, engine: bundleEngine, hint: hint)
            guard !Task.isCancelled else { return }
            download = nil
            load(result, from: remote)
        }
    }

    private static func devServer(beside source: URL) -> URL? {
        guard source.isFileURL,
            let data = try? Data(contentsOf: source.deletingLastPathComponent().appending(path: "dev-server.json")),
            let listing = try? JSONDecoder().decode([String: String].self, from: data),
            let url = listing["url"].flatMap(URL.init(string:)),
            url.scheme == "http" || url.scheme == "https"
        else { return nil }
        return url
    }

    private func observeDevice() {
        guard pathMonitor == nil else { return }
        let monitor = NWPathMonitor()
        monitor.pathUpdateHandler = { [weak self] path in
            let isOnline = path.status == .satisfied
            Task { @MainActor in self?.updateEnvironment(["onLine": .bool(isOnline)]) }
        }
        monitor.start(queue: .main)
        pathMonitor = monitor
        hardwareKeys = HardwareKeys { [weak self] code, isPressed, modifiers in
            self?.receiveKey(code, isPressed: isPressed, modifiers: modifiers)
        }
    }

    private func load(_ downloaded: Result<BundleLoader.Bundle, BundleLoader.Failure>?, from loaded: URL) {
        observeDevice()
        generation += 1
        cancelNativeCalls()
        isLoaded = false
        switch downloaded {
        case let .success(bundle):
            self.loaded.version = bundle.version
            self.loaded.program = bundle.origin
        case .failure: break
        case nil: self.loaded.version = BundleLoader.fileVersion(of: source)
        }
        isFrameRequested = false
        queuedCalls.removeAll()
        inputs.keep(where: store.isPrerendered)
        for continuation in settlements.values { continuation.resume() }
        settlements.removeAll()
        engine.measuredFrames.withLock { $0.removeAll() }
        store.diagnostics.reset()
        diagnostics = []
        reportConfiguration()
        error = nil
        let mounts = self.mounts.keys.sorted().map { arguments(for: $0).map(ScriptArgument.json) }
        let environment = Self.json(environment)
        let generation = generation
        engine.async {
            $0.load(loaded, downloaded: downloaded, environment: environment, mounts: mounts, generation: generation)
        }
    }
}

extension SvelteRuntime {
    public func open(_ url: URL) {
        if isLoaded {
            deliver(url)
        } else if !pendingURLs.contains(url) {
            pendingURLs.append(url)
        }
    }

    private func deliver(_ url: URL) {
        call("__svelteAppEvent", ["openurl", .string(url.absoluteString)], waits: false)
    }

    func updateEnvironment(_ changes: [String: JSONValue]) {
        var changed: [String: JSONValue] = [:]
        for (key, value) in changes where environment[key] != value {
            environment[key] = value
            changed[key] = value
        }
        guard !changed.isEmpty else { return }
        store.signals.updateEnvironment(.object(environment))
        guard isStarted else { return }
        call("__svelteEnvironment", [.string(Self.json(changed))], waits: changed["fontScale"] != nil)
    }

    static func json(_ value: some Encodable) -> String {
        guard let data = try? BridgeJSON.encoder().encode(value) else { return "{}" }
        return String(bytes: data, encoding: .utf8) ?? "{}"
    }

    private static func manifest(of modules: [String: NativeModule]) -> String {
        json(modules.mapValues(\.manifest))
    }

    private func reportConfiguration() {
        for warning in configurationWarnings { store.diagnostics.report(warning) }
    }

    private func show(_ diagnostic: Diagnostic, from generation: Int) {
        guard generation == store.diagnostics.generation else { return }
        diagnostics.append(diagnostic)
    }

    func dismissDiagnostics() {
        diagnostics = []
    }

    func report(_ error: ScriptError) {
        Diagnostics.javascript.error("\(String(describing: error), privacy: .public)")
        self.error = error
        onError?(error)
    }

    func dismissError() {
        error = nil
        store.dismissError()
    }

    var currentError: ScriptError? {
        error ?? store.error.map { ScriptError(kind: .bridge, message: $0, frames: []) }
    }

    @_spi(Diagnostics) public var isMounted: Bool {
        mounts.keys.contains { store.root(for: $0) != nil }
    }

    @_spi(Diagnostics) public func idle() async {
        await withCheckedContinuation { continuation in DispatchQueue.main.async { continuation.resume() } }
        let engine = engine
        await withCheckedContinuation { continuation in engine.async { _ in continuation.resume() } }
        await withCheckedContinuation { continuation in DispatchQueue.main.async { continuation.resume() } }
    }

    func phase(of mount: Int?, isOverdue: Bool) -> MountPhase {
        if !store.isCompatible { return .incompatible }
        if let root = store.root(for: mount) { return .mounted(root) }
        if let currentError { return .failed(currentError) }
        return isOverdue ? .unresponsive : .loading
    }

    public func emit(_ event: String, from module: String) {
        emit(event, from: module, json: .null, buffers: [])
    }

    public func emit(_ event: String, from module: String, _ payload: some Encodable) {
        let context = NativeCall(json: Data(), buffers: [], handles: handles)
        guard let encoded = try? context.encode(payload), let json = String(bytes: encoded.json, encoding: .utf8) else { return }
        emit(event, from: module, json: .string(json), buffers: encoded.buffers)
    }

    private func emit(_ event: String, from module: String, json: JSONValue, buffers: Array<Data>) {
        #if DEBUG
            if let declared = modules[module]?.events, !declared.isEmpty, !declared.contains(event) {
                store.diagnostics.report(
                    "The native module \(module) emits \(event), but it doesn't declare that event. Add Event(\"\(event)\") to the module.")
            }
        #endif
        queueInputs()
        call("__svelteNativeEvent", [.json(.string(module)), .json(.string(event)), .json(json), .buffers(buffers)])
    }
}

private struct Inbound {
    let generation: Int
    let message: ScriptEngine.Message
}
