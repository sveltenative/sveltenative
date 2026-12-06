import Network
import XCTest

final class HostLink: @unchecked Sendable {
    struct Command: Encodable {
        var reset: Reset?
        var scroll: Scroll?
        var inspect: String?
        var snapshot: Bool?
        var activate: Activate?
    }

    struct Activate: Encodable {
        let snapshot: Int
        let index: Int
    }

    struct Reset: Encodable {
        let catalog: String?
    }

    struct Scroll: Encodable {
        let x: Double
        let y: Double
        let by: Double
    }

    private struct Message: Decodable {
        let arguments: Array<String>?
        let refused: String?
        let scrolled: Double?
        let inspected: String?
        let snapshot: HostSnapshot?
        let activated: Bool?
    }

    static let shared = HostLink()
    static let environmentKey = "SVELTE_HOST_CONTROL"

    private let queue = DispatchQueue(label: "HostLink")
    private var listener: NWListener?
    private var connection: NWConnection?
    private var arguments: Array<String>?
    private var buffer = Data()
    private var reply: Message?
    private let replied = DispatchSemaphore(value: 0)
    private let greeted = DispatchSemaphore(value: 0)
    private(set) var port = ""

    private init() {
        let parameters = NWParameters.tcp
        parameters.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: .any)
        guard let listener = try? NWListener(using: parameters) else { return }
        let ready = DispatchSemaphore(value: 0)
        listener.stateUpdateHandler = { state in
            if case .ready = state { ready.signal() }
        }
        listener.newConnectionHandler = { [weak self] connection in self?.accept(connection) }
        listener.start(queue: queue)
        _ = ready.wait(timeout: .now() + 5)
        port = listener.port.map { String($0.rawValue) } ?? ""
        self.listener = listener
    }

    func forget() {
        queue.sync {
            connection?.cancel()
            connection = nil
            arguments = nil
        }
    }

    func reset(catalog: String?, launchedWith accepts: (Array<String>) -> Bool) -> String? {
        var launched = queue.sync { arguments }
        if launched == nil {
            _ = greeted.wait(timeout: .now() + 2)
            launched = queue.sync { arguments }
        }
        guard let arguments = launched else { return "The app never connected." }
        guard accepts(arguments) else { return "The app was launched with \(arguments)." }
        guard let reply = send(Command(reset: Reset(catalog: catalog)), timeout: 15) else {
            forget()
            return "The app didn't answer a reset within 15 seconds."
        }
        return reply.refused
    }

    func scroll(at point: CGPoint, by distance: CGFloat) -> CGFloat? {
        if queue.sync(execute: { arguments }) == nil { _ = greeted.wait(timeout: .now() + 2) }
        return send(Command(scroll: Scroll(x: point.x, y: point.y, by: distance)), timeout: 5)?.scrolled.map { CGFloat($0) }
    }

    var isConnected: Bool {
        queue.sync { arguments != nil }
    }

    func inspect(_ json: String) -> String? {
        if !isConnected { _ = greeted.wait(timeout: .now() + 2) }
        return send(Command(inspect: json), timeout: 30)?.inspected
    }

    func snapshot() -> HostSnapshot? {
        if !isConnected { _ = greeted.wait(timeout: .now() + 2) }
        return send(Command(snapshot: true), timeout: 10)?.snapshot
    }

    func activate(_ index: Int, in snapshot: Int) -> String? {
        guard let reply = send(Command(activate: Activate(snapshot: snapshot, index: index)), timeout: 10) else {
            return "The app didn't answer within 10 seconds."
        }
        return reply.activated == true ? nil : reply.refused ?? "The app refused."
    }

    private func send(_ command: Command, timeout: TimeInterval) -> Message? {
        let data = (try? JSONEncoder().encode(command)) ?? Data()
        while replied.wait(timeout: .now()) == .success {}
        queue.sync {
            reply = nil
            connection?.send(content: data + Data([10]), completion: .contentProcessed { _ in })
        }
        guard replied.wait(timeout: .now() + timeout) == .success else { return nil }
        return queue.sync { reply }
    }

    private func accept(_ incoming: NWConnection) {
        connection?.cancel()
        connection = incoming
        arguments = nil
        buffer = Data()
        incoming.start(queue: queue)
        receive(on: incoming)
    }

    private func receive(on incoming: NWConnection) {
        incoming.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, isComplete, error in
            guard let self, incoming === connection else { return }
            if let data { buffer.append(data) }
            while let end = buffer.firstIndex(of: 10) {
                let line = buffer[..<end]
                buffer.removeSubrange(...end)
                guard let message = try? JSONDecoder().decode(Message.self, from: line) else { continue }
                if let launched = message.arguments {
                    arguments = launched
                    greeted.signal()
                } else {
                    reply = message
                    replied.signal()
                }
            }
            if isComplete || error != nil {
                connection = nil
                arguments = nil
            } else {
                receive(on: incoming)
            }
        }
    }
}
