import Foundation
import OSLog
import SvelteNative

private let log = Logger(subsystem: "dev.sveltenative", category: "dev")

@MainActor
final class DevSession: NSObject, URLSessionWebSocketDelegate {
  let view: SvelteNativeView

  private let server: URL
  private var session: URLSession!
  private var socket: URLSessionWebSocketTask?
  private var isOpen = false
  private var queue: Array<String> = []
  private var generation = 0
  private var delay = Duration.milliseconds(250)

  init(server: URL) {
    self.server = server
    var origin = URLComponents()
    origin.scheme = server.scheme
    origin.host = server.host
    origin.port = server.port
    let name = origin.string ?? server.absoluteString
    origin.path = "/"
    view = SvelteNativeView(origin: name, baseURL: origin.url, url: server)
    super.init()
    session = URLSession(configuration: .default, delegate: self, delegateQueue: .main)
    view.onSend = { [weak self] text in self?.send(text) }
    view.onReload = { [weak self] in self?.start() }
  }

  func start() {
    generation += 1
    let current = generation
    Task {
      do {
        let (client, response) = try await session.data(from: server.appending(path: "__sveltenative/client.js"))
        guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
        guard current == generation else { return }
        delay = .milliseconds(250)
        connect()
        view.reset()
        view.load(client, sourceURL: "sveltenative-client.js")
      } catch {
        log.info("\(self.server, privacy: .public) is unreachable: \(error.localizedDescription, privacy: .public)")
        retry(current)
      }
    }
  }

  private func connect() {
    socket?.cancel(with: .goingAway, reason: nil)
    isOpen = false
    queue = []
    var components = URLComponents(url: server, resolvingAgainstBaseURL: false)
    components?.scheme = server.scheme == "https" ? "wss" : "ws"
    components?.path = "/__sveltenative"
    guard let url = components?.url else { return }
    let task = session.webSocketTask(with: url)
    task.maximumMessageSize = 256 * 1024 * 1024
    socket = task
    task.resume()
    listen(task)
  }

  private func listen(_ task: URLSessionWebSocketTask) {
    task.receive { [weak self] result in
      Task { @MainActor in
        guard let self, task === self.socket else { return }
        switch result {
        case .success(.string(let text)):
          self.view.receive(text)
          self.listen(task)
        case .success(.data(let data)):
          self.view.receive(String(decoding: data, as: UTF8.self))
          self.listen(task)
        case .success:
          self.listen(task)
        case .failure:
          self.drop(task)
        }
      }
    }
  }

  private func send(_ text: String) {
    guard isOpen, let socket else {
      queue.append(text)
      return
    }
    socket.send(.string(text)) { _ in }
  }

  private func drop(_ task: URLSessionWebSocketTask) {
    guard task === socket else { return }
    socket = nil
    isOpen = false
    retry(generation)
  }

  private func retry(_ attempt: Int) {
    guard attempt == generation else { return }
    let wait = delay
    delay = min(delay * 2, .seconds(4))
    Task {
      try? await Task.sleep(for: wait)
      guard attempt == generation else { return }
      start()
    }
  }

  private func opened(_ task: URLSessionWebSocketTask) {
    guard task === socket else { return }
    isOpen = true
    let pending = queue
    queue = []
    for text in pending { send(text) }
  }

  nonisolated func urlSession(
    _ session: URLSession, webSocketTask: URLSessionWebSocketTask, didOpenWithProtocol protocol: String?
  ) {
    MainActor.assumeIsolated { opened(webSocketTask) }
  }

  nonisolated func urlSession(
    _ session: URLSession, webSocketTask: URLSessionWebSocketTask,
    didCloseWith closeCode: URLSessionWebSocketTask.CloseCode, reason: Data?
  ) {
    MainActor.assumeIsolated { drop(webSocketTask) }
  }

  nonisolated func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: (any Error)?) {
    guard let webSocketTask = task as? URLSessionWebSocketTask else { return }
    MainActor.assumeIsolated { drop(webSocketTask) }
  }
}
