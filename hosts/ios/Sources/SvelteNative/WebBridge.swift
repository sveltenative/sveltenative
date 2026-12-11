import Network
import PhotosUI
import SvelteNativeEngine
import UIKit
import UniformTypeIdentifiers
import WebKit

private struct PickedFile: Sendable {
  var name: String
  var type: String
  var lastModified: Double
  var data: Data
}

private final class Upload: @unchecked Sendable {
  private let stream: OutputStream
  private let queue = DispatchQueue(label: "dev.sveltenative.upload")

  init(stream: OutputStream) {
    self.stream = stream
    queue.async { self.stream.open() }
  }

  func write(_ data: Data) {
    queue.async {
      data.withUnsafeBytes { buffer in
        guard let base = buffer.bindMemory(to: UInt8.self).baseAddress else { return }
        var offset = 0
        while offset < buffer.count {
          let written = self.stream.write(base + offset, maxLength: buffer.count - offset)
          if written <= 0 { return }
          offset += written
        }
      }
    }
  }

  func finish() {
    queue.async { self.stream.close() }
  }
}

private final class ValidationBubble: UIView {
  init(message: String) {
    super.init(frame: .zero)
    backgroundColor = .systemBackground
    layer.cornerRadius = 8
    layer.shadowColor = UIColor.black.cgColor
    layer.shadowOpacity = 0.25
    layer.shadowRadius = 6
    layer.shadowOffset = CGSize(width: 0, height: 2)
    let icon = UIImageView(image: UIImage(systemName: "exclamationmark.square.fill"))
    icon.tintColor = .systemOrange
    icon.setContentHuggingPriority(.required, for: .horizontal)
    let label = UILabel()
    label.text = message
    label.numberOfLines = 0
    label.font = .preferredFont(forTextStyle: .subheadline)
    let stack = UIStackView(arrangedSubviews: [icon, label])
    stack.spacing = 8
    stack.alignment = .center
    stack.translatesAutoresizingMaskIntoConstraints = false
    addSubview(stack)
    NSLayoutConstraint.activate([
      stack.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 10),
      stack.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -10),
      stack.topAnchor.constraint(equalTo: topAnchor, constant: 8),
      stack.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -8),
    ])
    isAccessibilityElement = true
    accessibilityLabel = message
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) is not supported")
  }
}

@MainActor
final class WebBridge: NSObject, URLSessionWebSocketDelegate, PHPickerViewControllerDelegate,
  UIDocumentPickerDelegate
{
  private static var sessions: Dictionary<String, Dictionary<String, String>> = [:]
  private unowned let host: UIView
  private let transport: Transport
  private let store: DataStore
  private let engine: () -> SNEngine?
  private let control: (UInt32) -> (any TextControl)?
  private let bottomInset: () -> CGFloat
  private var uploads: Dictionary<UInt32, Upload> = [:]
  private var selections: Dictionary<UInt32, (start: Int, end: Int, anchor: Int)> = [:]
  private var sockets: Dictionary<Double, URLSessionWebSocketTask> = [:]
  private var socketIDs: Dictionary<Int, Double> = [:]
  private var socketSession: URLSession?
  private var bubble: UIView?
  private var bubbleGeneration = 0
  private var picking: Double?
  private weak var picker: UIViewController?
  private var valuePicker: ValuePicker?
  private var scale: Float = 0
  private var generation = 0
  private let paths = NWPathMonitor()
  private var isOnline = true

  init(
    host: UIView, transport: Transport, store: DataStore, engine: @escaping () -> SNEngine?,
    control: @escaping (UInt32) -> (any TextControl)?, bottomInset: @escaping () -> CGFloat
  ) {
    self.host = host
    self.transport = transport
    self.store = store
    self.engine = engine
    self.control = control
    self.bottomInset = bottomInset
    super.init()
    paths.pathUpdateHandler = { [weak self] path in
      let isOnline = path.status == .satisfied
      Task { @MainActor [weak self] in self?.networkChanged(isOnline) }
    }
    paths.start(queue: DispatchQueue(label: "dev.sveltenative.network"))
    NotificationCenter.default.addObserver(
      self, selector: #selector(localeChanged), name: NSLocale.currentLocaleDidChangeNotification, object: nil)
  }

  deinit {
    paths.cancel()
  }

  @objc private func localeChanged() {
    emit("languages", 0, ["languages": Locale.preferredLanguages])
  }

  private func networkChanged(_ next: Bool) {
    guard next != isOnline else { return }
    isOnline = next
    emit("network", 0, ["isOnline": next])
  }

  func handle(_ op: String, id: Double, json: String, data: Data?) -> String {
    let detail = (try? JSONSerialization.jsonObject(with: Data(json.utf8))) as? Dictionary<String, Any> ?? [:]
    switch op {
    case "network":
      isOnline = paths.currentPath.status == .satisfied
      return isOnline ? "true" : "false"
    case "system": return encode(Self.system)
    case "scale": return "\(Double(scale == 0 ? Float(host.traitCollection.displayScale) : scale))"
    case "session.load": return encode(Self.sessions[origin(detail)] ?? [:])
    case "session.set": storeSession(detail)
    case "session.clear": Self.sessions[origin(detail)] = nil
    case "store.read": readStore(id, data ?? Data(), detail["limit"] as? Int, detail["reverse"] as? Bool ?? false)
    case "store.write": writeStore(id, data ?? Data())
    case "store.estimate": return encode(store.estimate())
    case "selection.set": select(UInt32(id), detail)
    case "clipboard.write": Clipboard.write(Clipboard.decode(detail, data))
    case "clipboard.read": readClipboard(id)
    case "bubble.show": showBubble(detail)
    case "bubble.hide": hideBubble()
    case "datalist.show": showSuggestions(UInt32(id), detail)
    case "datalist.hide": hideSuggestions(UInt32(id))
    case "picker.open": openPicker(id, detail)
    case "picker.complete":
      guard let valuePicker else { return "false" }
      valuePicker.complete(detail["value"] as? String)
      return "true"
    case "file.pick": pick(id, detail)
    case "download.save": save(detail, data ?? Data())
    case "file.complete": return complete(detail, data ?? Data()) ? "true" : "false"
    case "upload.start": startUpload(UInt32(id), detail)
    case "upload.chunk": if let data { uploads[UInt32(id)]?.write(data) }
    case "upload.end": uploads.removeValue(forKey: UInt32(id))?.finish()
    case "ws.open": openSocket(id, detail)
    case "ws.send": send(id, detail, data)
    case "ws.close": closeSocket(id, detail)
    default: break
    }
    return ""
  }

  func scaleChanged(_ next: Float) {
    guard next != scale else { return }
    let isKnown = scale != 0
    scale = next
    if isKnown { emit("scale", 0, ["scale": Double(next)]) }
  }

  func selectionChanged(_ control: any TextControl) {
    guard let range = control.selectedTextRange else { return }
    let start = control.offset(from: control.beginningOfDocument, to: range.start)
    let end = control.offset(from: control.beginningOfDocument, to: range.end)
    var anchor = start
    if let last = selections[control.nodeID], start != end {
      if start == last.start, end == last.end { anchor = last.anchor }
      else if end == last.end { anchor = end }
    }
    selections[control.nodeID] = (start, end, anchor)
    emit("selection", Double(control.nodeID), ["anchor": anchor, "focus": anchor == start ? end : start])
  }

  func reset() {
    generation += 1
    selections.removeAll()
    for task in sockets.values { task.cancel(with: .goingAway, reason: nil) }
    sockets.removeAll()
    socketIDs.removeAll()
    for upload in uploads.values { upload.finish() }
    uploads.removeAll()
    hideBubble()
    picking = nil
    picker?.dismiss(animated: false)
    valuePicker?.controller?.dismiss(animated: false)
    valuePicker = nil
  }

  private func readClipboard(_ id: Double) {
    let generation = generation
    Clipboard.read { [weak self] entries in
      guard let self, self.generation == generation else { return }
      guard let entries else { return self.emit("clipboard.read", id, ["denied": true]) }
      let (detail, data) = Clipboard.encode(entries)
      self.emit("clipboard.read", id, detail, data: data)
    }
  }

  private func emit(_ op: String, _ id: Double, _ detail: Dictionary<String, Any> = [:], data: Data? = nil) {
    _ = engine()?.webEvent(op, id: id, json: encode(detail), data: data)
  }

  private func readStore(_ id: Double, _ range: Data, _ limit: Int?, _ isReverse: Bool) {
    let generation = generation
    store.read(range, limit: limit, isReverse: isReverse) { [weak self] result in
      Task { @MainActor [weak self] in
        guard let self, self.generation == generation else { return }
        switch result {
        case .success(let data): emit("store.done", id, data: data)
        case .failure(let failure): emit("store.done", id, ["error": failure.message, "quota": failure.isQuota])
        }
      }
    }
  }

  private func writeStore(_ id: Double, _ ops: Data) {
    let generation = generation
    store.write(ops) { [weak self] failure in
      Task { @MainActor [weak self] in
        guard let self, self.generation == generation else { return }
        if let failure {
          emit("store.done", id, ["error": failure.message, "quota": failure.isQuota])
        } else {
          emit("store.done", id)
        }
      }
    }
  }

  private static let system: [String: String] = {
    let version = UIDevice.current.systemVersion.split(separator: ".")
    let browser = "\(version.first ?? "0").\(version.count > 1 ? version[1] : "0")"
    let key = "sveltenativeUserAgentOS \(ProcessInfo.processInfo.operatingSystemVersionString)"
    var os = UserDefaults.standard.string(forKey: key)
    if os == nil, let agent = WKWebView(frame: .zero).value(forKey: "userAgent") as? String,
      let range = agent.range(of: #"OS [\d_]+ like"#, options: .regularExpression)
    {
      os = String(agent[range].dropFirst(3).dropLast(5))
      UserDefaults.standard.set(os, forKey: key)
    }
    return ["os": os ?? version.joined(separator: "_"), "browser": browser, "model": ""]
  }()

  private func encode(_ value: Any) -> String {
    guard let data = try? JSONSerialization.data(withJSONObject: value) else { return "{}" }
    return String(data: data, encoding: .utf8) ?? "{}"
  }

  private func origin(_ detail: Dictionary<String, Any>) -> String {
    detail["origin"] as? String ?? ""
  }

  private func storeSession(_ detail: Dictionary<String, Any>) {
    guard let key = detail["key"] as? String else { return }
    var items = Self.sessions[origin(detail)] ?? [:]
    items[key] = detail["value"] as? String
    Self.sessions[origin(detail)] = items
  }

  private func select(_ id: UInt32, _ detail: Dictionary<String, Any>) {
    guard let control = control(id) else { return }
    let start = detail["start"] as? Int ?? 0
    let end = detail["end"] as? Int ?? start
    selections[id] = (start, end, detail["direction"] as? String == "backward" ? end : start)
    let range = NSRange(location: start, length: max(0, end - start))
    control.requestedSelection = range
    control.select(range)
  }


  private func showBubble(_ detail: Dictionary<String, Any>) {
    hideBubble()
    let number = { (key: String) in CGFloat(detail[key] as? Double ?? 0) }
    let anchor = CGRect(x: number("x"), y: number("y"), width: number("width"), height: number("height"))
    let view = ValidationBubble(message: detail["message"] as? String ?? "")
    let limit = min(host.bounds.width - 32, 320)
    let size = view.systemLayoutSizeFitting(
      CGSize(width: limit, height: 0), withHorizontalFittingPriority: .fittingSizeLevel,
      verticalFittingPriority: .fittingSizeLevel)
    let width = min(size.width, limit)
    let x = min(max(16, anchor.minX), host.bounds.width - 16 - width)
    let below = anchor.maxY + 6
    let floor = min(host.bounds.height - bottomInset(), CGFloat(detail["limit"] as? Double ?? .infinity))
    let y = below + size.height > floor ? anchor.minY - 6 - size.height : below
    view.frame = CGRect(x: x, y: y, width: width, height: size.height)
    host.addSubview(view)
    bubble = view
    bubbleGeneration += 1
    let generation = bubbleGeneration
    Task { @MainActor [weak self] in
      try? await Task.sleep(for: .seconds(5))
      guard let self, bubbleGeneration == generation else { return }
      hideBubble()
    }
  }

  private func hideBubble() {
    bubble?.removeFromSuperview()
    bubble = nil
  }

  private func presenter() -> UIViewController? {
    var top = host.window?.rootViewController
    while let next = top?.presentedViewController { top = next }
    return top
  }

  private func showSuggestions(_ id: UInt32, _ detail: Dictionary<String, Any>) {
    guard let field = control(id) as? TextField else { return }
    let options = (detail["options"] as? Array<Dictionary<String, Any>> ?? []).map {
      (value: $0["value"] as? String ?? "", label: $0["label"] as? String ?? "")
    }
    let bar = field.inputAccessoryView as? SuggestionBar ?? SuggestionBar()
    bar.show(options) { [weak self] value in self?.emit("datalist.picked", Double(id), ["value": value]) }
    if field.inputAccessoryView !== bar {
      field.inputAccessoryView = bar
      field.reloadInputViews()
    }
  }

  private func hideSuggestions(_ id: UInt32) {
    guard let field = control(id) as? TextField, field.inputAccessoryView != nil else { return }
    field.inputAccessoryView = nil
    field.reloadInputViews()
  }

  private func openPicker(_ id: Double, _ detail: Dictionary<String, Any>) {
    valuePicker?.complete(nil)
    let text = { (key: String) in detail[key] as? String ?? "" }
    let number = { (key: String) in CGFloat(detail[key] as? Double ?? 0) }
    let picker = ValuePicker(type: text("type"), value: text("value")) { [weak self] value in
      guard let self else { return }
      valuePicker = nil
      emit("picker.picked", id, ["value": value ?? NSNull()])
    }
    guard let presenter = presenter() else {
      emit("picker.picked", id, ["value": NSNull()])
      return
    }
    valuePicker = picker
    picker.present(
      from: presenter, in: host,
      anchor: CGRect(x: number("x"), y: number("y"), width: number("width"), height: number("height")),
      low: text("min"), high: text("max"), step: text("step"))
  }

  private func pick(_ id: Double, _ detail: Dictionary<String, Any>) {
    guard let presenter = presenter() else {
      emit("file.picked", id, ["files": NSNull()])
      return
    }
    picking = id
    let accept = (detail["accept"] as? String ?? "").split(separator: ",")
      .map { $0.trimmingCharacters(in: .whitespaces).lowercased() }.filter { !$0.isEmpty }
    let isMultiple = detail["multiple"] as? Bool ?? false
    let hasImages = accept.contains { $0.hasPrefix("image/") }
    let hasVideos = accept.contains { $0.hasPrefix("video/") }
    if !accept.isEmpty, accept.allSatisfy({ $0.hasPrefix("image/") || $0.hasPrefix("video/") }) {
      var configuration = PHPickerConfiguration()
      configuration.selectionLimit = isMultiple ? 0 : 1
      configuration.preferredAssetRepresentationMode = .current
      configuration.filter =
        hasImages && hasVideos ? .any(of: [.images, .videos]) : hasVideos ? .videos : .images
      let picker = PHPickerViewController(configuration: configuration)
      picker.delegate = self
      self.picker = picker
      presenter.present(picker, animated: true)
      return
    }
    let picker = UIDocumentPickerViewController(forOpeningContentTypes: contentTypes(accept), asCopy: true)
    picker.allowsMultipleSelection = isMultiple
    picker.delegate = self
    self.picker = picker
    presenter.present(picker, animated: true)
  }

  private func save(_ detail: Dictionary<String, Any>, _ data: Data) {
    guard let presenter = presenter() else { return }
    let name = (detail["name"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "download"
    let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    let file = directory.appendingPathComponent(name)
    do {
      try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
      try data.write(to: file)
    } catch {
      return
    }
    presenter.present(UIDocumentPickerViewController(forExporting: [file], asCopy: true), animated: true)
  }

  private func complete(_ detail: Dictionary<String, Any>, _ data: Data) -> Bool {
    guard picking != nil, let picker else { return false }
    let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    var offset = data.startIndex
    var urls: Array<URL> = []
    for file in detail["files"] as? Array<Dictionary<String, Any>> ?? [] {
      let end = offset + (file["size"] as? Int ?? 0)
      let url = directory.appendingPathComponent(file["name"] as? String ?? "file")
      try? data[offset..<end].write(to: url)
      urls.append(url)
      offset = end
    }
    if let document = picker as? UIDocumentPickerViewController {
      document.dismiss(animated: false)
      documentPicker(document, didPickDocumentsAt: urls)
      return true
    }
    picker.dismiss(animated: false)
    deliver(
      urls.compactMap { url in
        let provider = NSItemProvider(contentsOf: url)
        provider?.suggestedName = url.deletingPathExtension().lastPathComponent
        return provider
      })
    return true
  }

  private func contentTypes(_ accept: Array<String>) -> Array<UTType> {
    let types = accept.compactMap { token -> UTType? in
      if token.hasPrefix(".") { return UTType(filenameExtension: String(token.dropFirst())) }
      switch token {
      case "image/*": return .image
      case "video/*": return .movie
      case "audio/*": return .audio
      case "text/*": return .text
      default: return UTType(mimeType: token)
      }
    }
    return types.isEmpty ? [.item] : types
  }

  private func deliver(_ files: Array<PickedFile>?) {
    guard let id = picking else { return }
    picking = nil
    guard let files, !files.isEmpty else {
      emit("file.picked", id, ["files": NSNull()])
      return
    }
    var data = Data()
    var list: Array<Dictionary<String, Any>> = []
    for file in files {
      data.append(file.data)
      list.append([
        "name": file.name, "type": file.type, "size": file.data.count, "lastModified": file.lastModified,
      ])
    }
    emit("file.picked", id, ["files": list], data: data)
  }

  func picker(_ picker: PHPickerViewController, didFinishPicking results: Array<PHPickerResult>) {
    picker.dismiss(animated: true)
    deliver(results.map(\.itemProvider))
  }

  private func deliver(_ providers: Array<NSItemProvider>) {
    Task { @MainActor [weak self] in
      var files: Array<PickedFile> = []
      for provider in providers {
        if let file = await Self.load(provider) { files.append(file) }
      }
      self?.deliver(files)
    }
  }

  private static func load(_ provider: NSItemProvider) async -> PickedFile? {
    let types = provider.registeredContentTypes
    guard let type = types.first(where: { $0.conforms(to: .image) || $0.conforms(to: .movie) }) ?? types.first
    else { return nil }
    let suggested = provider.suggestedName
    return await withCheckedContinuation { continuation in
      _ = provider.loadFileRepresentation(for: type, openInPlace: false) { url, _, _ in
        guard let url, let data = try? Data(contentsOf: url) else {
          continuation.resume(returning: nil)
          return
        }
        let name = suggested.map { url.pathExtension.isEmpty ? $0 : "\($0).\(url.pathExtension)" }
        continuation.resume(
          returning: PickedFile(
            name: name ?? url.lastPathComponent, type: type.preferredMIMEType ?? "application/octet-stream",
            lastModified: Date().timeIntervalSince1970 * 1000, data: data))
      }
    }
  }

  func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: Array<URL>) {
    let files = urls.compactMap { url -> PickedFile? in
      guard let data = try? Data(contentsOf: url) else { return nil }
      let modified = (try? url.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate
      return PickedFile(
        name: url.lastPathComponent,
        type: UTType(filenameExtension: url.pathExtension)?.preferredMIMEType ?? "",
        lastModified: (modified ?? Date()).timeIntervalSince1970 * 1000, data: data)
    }
    deliver(files)
  }

  func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
    deliver(nil)
  }

  private func startUpload(_ id: UInt32, _ detail: Dictionary<String, Any>) {
    let headers = detail["headers"] as? Array<Array<String>> ?? []
    guard
      let stream = transport.startStream(
        id, method: detail["method"] as? String ?? "POST", url: detail["url"] as? String ?? "", headers: headers,
        credentials: detail["credentials"] as? Bool ?? true)
    else { return }
    uploads[id] = Upload(stream: stream)
  }

  private func openSocket(_ id: Double, _ detail: Dictionary<String, Any>) {
    guard let url = URL(string: detail["url"] as? String ?? "") else {
      emit("ws.error", id)
      emit("ws.close", id, ["code": 1006, "reason": "", "wasClean": false])
      return
    }
    let session =
      socketSession ?? URLSession(configuration: .default, delegate: self, delegateQueue: OperationQueue.main)
    socketSession = session
    let protocols = detail["protocols"] as? Array<String> ?? []
    let task = protocols.isEmpty ? session.webSocketTask(with: url) : session.webSocketTask(with: url, protocols: protocols)
    sockets[id] = task
    socketIDs[task.taskIdentifier] = id
    task.resume()
    listen(task, id)
  }

  private func listen(_ task: URLSessionWebSocketTask, _ id: Double) {
    task.receive { [weak self] result in
      Task { @MainActor in
        guard let self, self.sockets[id] === task else { return }
        switch result {
        case .success(.string(let text)): self.emit("ws.message", id, ["text": text])
        case .success(.data(let data)): self.emit("ws.message", id, [:], data: data)
        case .success: break
        case .failure: return
        }
        self.listen(task, id)
      }
    }
  }

  private func send(_ id: Double, _ detail: Dictionary<String, Any>, _ data: Data?) {
    guard let task = sockets[id] else { return }
    let text = detail["text"] as? String ?? ""
    let size = data?.count ?? text.utf8.count
    let message: URLSessionWebSocketTask.Message = data.map { .data($0) } ?? .string(text)
    task.send(message) { [weak self] _ in
      Task { @MainActor in self?.emit("ws.sent", id, ["size": size]) }
    }
  }

  private func closeSocket(_ id: Double, _ detail: Dictionary<String, Any>) {
    guard let task = sockets[id] else { return }
    let code = (detail["code"] as? Int).flatMap { URLSessionWebSocketTask.CloseCode(rawValue: $0) } ?? .normalClosure
    task.cancel(with: code, reason: (detail["reason"] as? String)?.data(using: .utf8))
  }

  private func finished(_ task: URLSessionTask, code: Int, reason: Data?, error: (any Error)?) {
    guard let id = socketIDs.removeValue(forKey: task.taskIdentifier) else { return }
    sockets[id] = nil
    let isClean = error == nil && code != 1006
    if !isClean { emit("ws.error", id) }
    emit(
      "ws.close", id,
      [
        "code": isClean ? code : 1006, "reason": reason.flatMap { String(data: $0, encoding: .utf8) } ?? "",
        "wasClean": isClean,
      ])
  }

  nonisolated func urlSession(
    _ session: URLSession, webSocketTask: URLSessionWebSocketTask, didOpenWithProtocol protocol: String?
  ) {
    MainActor.assumeIsolated {
      guard let id = socketIDs[webSocketTask.taskIdentifier] else { return }
      emit("ws.open", id, ["protocol": `protocol` ?? "", "extensions": ""])
    }
  }

  nonisolated func urlSession(
    _ session: URLSession, webSocketTask: URLSessionWebSocketTask,
    didCloseWith closeCode: URLSessionWebSocketTask.CloseCode, reason: Data?
  ) {
    MainActor.assumeIsolated {
      finished(webSocketTask, code: closeCode.rawValue, reason: reason, error: nil)
    }
  }

  nonisolated func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: (any Error)?) {
    MainActor.assumeIsolated {
      let socket = task as? URLSessionWebSocketTask
      finished(task, code: socket?.closeCode.rawValue ?? 1006, reason: socket?.closeReason, error: error)
    }
  }
}

final class SuggestionBar: UIInputView {
  private let scroll = UIScrollView()
  private let stack = UIStackView()

  init() {
    super.init(frame: CGRect(x: 0, y: 0, width: 0, height: 52), inputViewStyle: .default)
    backgroundColor = .clear
    allowsSelfSizing = true
    scroll.showsHorizontalScrollIndicator = false
    stack.axis = .horizontal
    stack.spacing = 4
    let glass = UIVisualEffectView(effect: UIGlassEffect())
    glass.cornerConfiguration = .capsule()
    glass.translatesAutoresizingMaskIntoConstraints = false
    scroll.translatesAutoresizingMaskIntoConstraints = false
    stack.translatesAutoresizingMaskIntoConstraints = false
    addSubview(glass)
    glass.contentView.addSubview(scroll)
    scroll.addSubview(stack)
    NSLayoutConstraint.activate([
      heightAnchor.constraint(equalToConstant: 52),
      glass.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 8),
      glass.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -8),
      glass.topAnchor.constraint(equalTo: topAnchor, constant: 4),
      glass.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -4),
      scroll.leadingAnchor.constraint(equalTo: glass.contentView.leadingAnchor),
      scroll.trailingAnchor.constraint(equalTo: glass.contentView.trailingAnchor),
      scroll.topAnchor.constraint(equalTo: glass.contentView.topAnchor),
      scroll.bottomAnchor.constraint(equalTo: glass.contentView.bottomAnchor),
      stack.leadingAnchor.constraint(equalTo: scroll.contentLayoutGuide.leadingAnchor, constant: 8),
      stack.trailingAnchor.constraint(equalTo: scroll.contentLayoutGuide.trailingAnchor, constant: -8),
      stack.topAnchor.constraint(equalTo: scroll.frameLayoutGuide.topAnchor),
      stack.bottomAnchor.constraint(equalTo: scroll.frameLayoutGuide.bottomAnchor),
    ])
  }

  required init?(coder: NSCoder) { nil }

  func show(_ options: Array<(value: String, label: String)>, pick: @escaping (String) -> Void) {
    for view in stack.arrangedSubviews { view.removeFromSuperview() }
    for option in options {
      var configuration = UIButton.Configuration.plain()
      configuration.title = option.value
      configuration.subtitle = option.label.isEmpty ? nil : option.label
      configuration.titleAlignment = .center
      configuration.baseForegroundColor = .label
      let button = UIButton(configuration: configuration, primaryAction: UIAction { _ in pick(option.value) })
      button.accessibilityLabel = option.label.isEmpty ? option.value : "\(option.value), \(option.label)"
      stack.addArrangedSubview(button)
    }
    scroll.contentOffset = .zero
  }
}
