import Network
@_spi(Diagnostics) import SvelteNative
import TipKit

@MainActor
final class HostControl {
    private struct Command: Decodable {
        struct Reset: Decodable {
            let catalog: String?
        }

        struct Scroll: Decodable {
            let x: Double
            let y: Double
            let by: Double
        }

        struct Activate: Decodable {
            let snapshot: Int
            let index: Int
        }

        let reset: Reset?
        let scroll: Scroll?
        let inspect: String?
        let snapshot: Bool?
        let activate: Activate?
    }

    private struct Reply: Encodable {
        var arguments: Array<String>?
        var refused: String?
        var scrolled: Double?
        var inspected: String?
        var snapshot: HostAccessibility.Snapshot?
        var activated: Bool?
    }

    private let connection: NWConnection
    private let session: HostSession
    private var buffer = Data()

    private static var current: HostControl?

    static func connect(to session: HostSession) {
        #if DEBUG
            let environment = ProcessInfo.processInfo.environment
            guard environment["SVELTE_SOURCE"] == nil, let value = environment["SVELTE_HOST_CONTROL"], let port = NWEndpoint.Port(value)
            else { return }
            current = HostControl(port: port, session: session)
        #endif
    }

    private init(port: NWEndpoint.Port, session: HostSession) {
        self.session = session
        connection = NWConnection(host: "127.0.0.1", port: port, using: .tcp)
        connection.start(queue: .main)
        send(Reply(arguments: Array(ProcessInfo.processInfo.arguments.dropFirst())))
        receive()
    }

    private func receive() {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, isComplete, error in
            MainActor.assumeIsolated {
                guard let self else { return }
                if let data { self.buffer.append(data) }
                while let end = self.buffer.firstIndex(of: 10) {
                    let line = self.buffer[..<end]
                    self.buffer.removeSubrange(...end)
                    if let command = try? JSONDecoder().decode(Command.self, from: line) {
                        Task { await self.handle(command) }
                    }
                }
                if isComplete || error != nil {
                    self.connection.cancel()
                } else {
                    self.receive()
                }
            }
        }
    }

    private func handle(_ command: Command) async {
        if let scroll = command.scroll {
            send(Reply(scrolled: await Self.scroll(at: CGPoint(x: scroll.x, y: scroll.y), by: scroll.by)))
        } else if let reset = command.reset {
            send(Reply(refused: await session.reset(catalog: reset.catalog)))
        } else if let json = command.inspect {
            send(Reply(inspected: await session.inspect(json)))
        } else if command.snapshot == true {
            send(Reply(snapshot: HostAccessibility.snapshot()))
        } else if let activate = command.activate {
            if let refusal = HostAccessibility.activate(activate.index, in: activate.snapshot) {
                send(Reply(refused: refusal))
            } else {
                await settle()
                send(Reply(activated: true))
            }
        }
    }

    private func settle() async {
        await session.idle()
        var last = HostAccessibility.signature
        var stable = 0
        for _ in 0..<90 {
            try? await Task.sleep(for: .milliseconds(16))
            let current = HostAccessibility.signature
            stable = !HostAccessibility.isTransitioning && current == last ? stable + 1 : 0
            last = current
            if stable >= 3 { return }
        }
    }

    private static func scroll(at point: CGPoint, by distance: Double) async -> Double {
        let windows = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap(\.windows)
        let scrollView = windows.reversed().lazy.compactMap { window -> UIScrollView? in
            var view = window.hitTest(window.convert(point, from: nil), with: nil)
            while let current = view {
                if let scrollView = current as? UIScrollView, scrollView.contentSize.height > scrollView.bounds.height { return scrollView }
                view = current.superview
            }
            return nil
        }.first
        guard let scrollView else { return 0 }
        let inset = scrollView.adjustedContentInset
        let top = -inset.top
        let bottom = max(top, scrollView.contentSize.height - scrollView.bounds.height + inset.bottom)
        let start = scrollView.contentOffset.y
        let target = distance > 0 ? max(start, min(start + distance, bottom)) : min(start, max(start + distance, top))
        scrollView.setContentOffset(CGPoint(x: scrollView.contentOffset.x, y: target), animated: false)
        _ = await FrameProbe.nextCommit()
        _ = await FrameProbe.nextCommit()
        return scrollView.contentOffset.y - start
    }

    private func send(_ reply: Reply) {
        guard var data = try? JSONEncoder().encode(reply) else { return }
        data.append(10)
        connection.send(content: data, completion: .contentProcessed { _ in })
    }
}

@MainActor
@Observable
final class HostSession {
    private struct Claimed {
        weak var runtime: SvelteRuntime?
    }

    private(set) var generation = 0
    private(set) var props: [String: JSONValue]
    @ObservationIgnored private let make: () -> SvelteRuntime
    @ObservationIgnored private var spare: SvelteRuntime?
    @ObservationIgnored private var claimed: Array<Claimed> = []

    init(props: [String: JSONValue], make: @escaping () -> SvelteRuntime) {
        self.props = props
        self.make = make
    }

    func prepare() {
        let runtime = make()
        runtime.start()
        spare = runtime
    }

    func claim() -> SvelteRuntime {
        let runtime = spare ?? make()
        spare = nil
        claimed = claimed.filter { $0.runtime != nil } + [Claimed(runtime: runtime)]
        return runtime
    }

    func idle() async {
        await claimed.last?.runtime?.idle()
    }

    func inspect(_ json: String) async -> String {
        #if DEBUG
            if let runtime = claimed.last?.runtime { return await runtime.inspect(json) }
        #endif
        return #"{"ok":false,"error":{"code":"no_app","message":"The app has no running runtime."}}"#
    }

    func reset(catalog: String?) async -> String? {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        guard scenes.count == 1, let scene = scenes.first else { return "The app has \(scenes.count) scenes." }
        for window in scene.windows {
            window.endEditing(true)
            if let root = window.rootViewController, root.presentedViewController != nil {
                await withCheckedContinuation { continuation in root.dismiss(animated: false) { continuation.resume() } }
            }
        }
        if let window = scene.windows.first(where: { $0.rootViewController?.presentedViewController != nil }) {
            return "\(window) still presents a view controller."
        }
        do {
            try Tips.resetDatastore()
        } catch {
            return "TipKit's datastore can't be reset: \(error)"
        }
        for window in scene.windows { window.overrideUserInterfaceStyle = .unspecified }
        for entry in claimed { entry.runtime?.stop() }
        claimed = []
        SvelteRuntime.clearStorage(SvelteHostApp.storageName)
        props = catalog.map { ["catalog": .string($0)] } ?? [:]
        prepare()
        generation += 1
        let deadline = ContinuousClock.now + .seconds(10)
        while claimed.first?.runtime?.isMounted != true {
            guard ContinuousClock.now < deadline else { return "The app didn't mount within 10 seconds." }
            try? await Task.sleep(for: .milliseconds(10))
        }
        _ = await FrameProbe.nextCommit()
        _ = await FrameProbe.nextCommit()
        return nil
    }
}
