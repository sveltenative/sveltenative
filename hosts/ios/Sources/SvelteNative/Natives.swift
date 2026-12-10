import Foundation
import OSLog
import UIKit

private let log = Logger(subsystem: "dev.sveltenative", category: "modules")
private let settleEvent = "#settle"
private let sizeEvent = "#size"

@MainActor
private final class Loaded {
  let instance: ModuleBase
  let definition: ModuleDefinition
  var handles: Set<Double> = []
  var observers: Dictionary<String, Int> = [:]

  init(instance: ModuleBase, definition: ModuleDefinition) {
    self.instance = instance
    self.definition = definition
  }
}

@MainActor
private final class Hosted {
  let view: UIView
  let node: UInt32
  let definition: ViewDefinition

  init(view: UIView, node: UInt32, definition: ViewDefinition) {
    self.view = view
    self.node = node
    self.definition = definition
  }
}

@MainActor
final class Natives {
  static var registered: Array<any Module.Type> = []

  private unowned let owner: SvelteNativeView
  private var loaded: Array<Loaded>?
  private var modules: Dictionary<String, Loaded> = [:]
  private var bound: Dictionary<Double, Loaded> = [:]
  private var definitions: Dictionary<String, ViewDefinition> = [:]
  private var hosted: Dictionary<Double, Hosted> = [:]
  private var nodes: Dictionary<UInt32, Double> = [:]
  private var tasks: Dictionary<Int, Task<Void, Never>> = [:]
  private var nextTask = 0

  init(owner: SvelteNativeView) {
    self.owner = owner
  }

  private func load() {
    guard loaded == nil else { return }
    var all: Array<Loaded> = []
    let types: Array<any Module.Type> = [Frames.self, Canvases.self, Media.self] + Self.registered
    for type in types {
      let instance = type.init()
      let definition = instance.definition()
      instance.name = definition.name
      instance.natives = self
      let entry = Loaded(instance: instance, definition: definition)
      all.append(entry)
      if modules[definition.name] != nil {
        log.error("two modules are named \(definition.name, privacy: .public)")
      }
      modules[definition.name] = entry
      for view in definition.views { definitions[view.name] = view }
    }
    loaded = all
    for entry in all {
      for body in entry.definition.creates { body() }
    }
  }

  func call(_ handle: Double, name: String, method: String, props json: String) -> String {
    load()
    switch method {
    case "has": return definitions[name] != nil ? "true" : "false"
    case "hasModule": return modules[name] != nil ? "true" : "false"
    case "module":
      guard let entry = modules[name] else { return "" }
      entry.handles.insert(handle)
      bound[handle] = entry
      return "true"
    case "call":
      if let entry = hosted[handle] { return invoke(entry, handle: handle, parseObject(json)) }
      guard let entry = bound[handle] else { return reply(error: "\(name) is not connected") }
      return invoke(entry, handle: handle, parseObject(json))
    case "observe", "unobserve":
      guard let entry = bound[handle], let event = parseObject(json)["event"] as? String else { return "" }
      observe(entry, event: event, isStarting: method == "observe")
      return ""
    case "create":
      return create(handle, name: name, parseObject(json))
    case "update":
      guard let hosted = hosted[handle] else { return "" }
      apply(parseObject(json), to: hosted)
      return measure(hosted.view)
    case "destroy":
      destroy(handle)
      return ""
    default:
      return ""
    }
  }

  private func reply(value json: String) -> String {
    "{\"value\":\(json)}"
  }

  private func reply(error message: String) -> String {
    serialize(["error": message]) ?? "{\"error\":\"failed\"}"
  }

  private func invoke(_ entry: Loaded, handle: Double, _ request: Dictionary<String, Any>) -> String {
    let name = entry.definition.name
    let fn = request["fn"] as? String ?? ""
    guard let function = entry.definition.functions[fn] else { return reply(error: "\(name) has no function \(fn)") }
    let arguments = request["args"] as? Array<Any> ?? []
    let label = "\(name).\(fn)"
    if let sync = function.sync { return run(label) { try sync(arguments) } }
    guard let async = function.async, let json = serialize(arguments) else {
      return reply(error: "\(label) could not start")
    }
    return track(handle, request, label, Task.detached { try await async(json) })
  }

  private func invoke(_ entry: Hosted, handle: Double, _ request: Dictionary<String, Any>) -> String {
    let name = entry.definition.name
    let fn = request["fn"] as? String ?? ""
    guard let function = entry.definition.functions[fn] else { return reply(error: "\(name) has no function \(fn)") }
    let arguments = request["args"] as? Array<Any> ?? []
    let label = "\(name).\(fn)"
    let view = entry.view
    if let sync = function.sync { return run(label) { try sync(view, arguments) } }
    guard let async = function.async else { return reply(error: "\(label) could not start") }
    return track(handle, request, label, Task { try await async(view, arguments) })
  }

  private func run(_ label: String, _ body: () throws -> String) -> String {
    do {
      return reply(value: try body())
    } catch {
      return reply(error: "\(label): \(describe(error))")
    }
  }

  private func track(
    _ handle: Double, _ request: Dictionary<String, Any>, _ label: String, _ work: Task<String, any Error>
  ) -> String {
    guard let id = (request["id"] as? NSNumber)?.doubleValue else {
      work.cancel()
      return reply(error: "\(label) could not start")
    }
    nextTask += 1
    let key = nextTask
    tasks[key] = Task { [weak self] in
      let detail: Dictionary<String, Any>
      do {
        let value = try await withTaskCancellationHandler {
          try await work.value
        } onCancel: {
          work.cancel()
        }
        detail = ["id": id, "value": deserialize(value) ?? NSNull()]
      } catch {
        detail = ["id": id, "error": "\(label): \(describe(error))"]
      }
      guard let self, self.tasks.removeValue(forKey: key) != nil else { return }
      _ = self.send(handle, settleEvent, serialize(detail) ?? "{}")
    }
    return "{\"pending\":true}"
  }

  private func observe(_ entry: Loaded, event: String, isStarting: Bool) {
    let count = entry.observers[event] ?? 0
    let next = max(0, count + (isStarting ? 1 : -1))
    entry.observers[event] = next
    if count == 0, next == 1 { entry.definition.starts[event]?() }
    if count == 1, next == 0 { entry.definition.stops[event]?() }
  }

  private func create(_ handle: Double, name: String, _ request: Dictionary<String, Any>) -> String {
    guard let definition = definitions[name], let node = (request["node"] as? NSNumber)?.uint32Value else {
      log.error("no native view is named \(name, privacy: .public)")
      return ""
    }
    let context = ViewContext(natives: self, handle: handle, events: definition.events, viewName: name)
    let view = definition.create(context)
    let entry = Hosted(view: view, node: node, definition: definition)
    hosted[handle] = entry
    nodes[node] = handle
    apply(request["props"] as? Dictionary<String, Any> ?? [:], to: entry)
    owner.embed(node)
    return measure(view)
  }

  private func measure(_ view: UIView) -> String {
    let size = view.intrinsicContentSize
    return serialize(["width": max(0, size.width), "height": max(0, size.height)]) ?? ""
  }

  func resize(_ handle: Double) {
    guard let entry = hosted[handle] else { return }
    _ = send(handle, sizeEvent, measure(entry.view))
  }

  private func apply(_ props: Dictionary<String, Any>, to entry: Hosted) {
    for (key, value) in props {
      guard let set = entry.definition.props[key] else { continue }
      do {
        try set(entry.view, value)
      } catch {
        log.error(
          "\(entry.definition.name, privacy: .public).\(key, privacy: .public): \(describe(error), privacy: .public)")
      }
    }
  }

  private func destroy(_ handle: Double) {
    guard let entry = hosted.removeValue(forKey: handle) else { return }
    if nodes[entry.node] == handle { nodes[entry.node] = nil }
    owner.embed(entry.node)
    entry.view.removeFromSuperview()
    for body in entry.definition.destroys { body(entry.view) }
  }

  func view(for node: UInt32) -> UIView? {
    nodes[node].flatMap { hosted[$0]?.view }
  }

  func node(of view: UIView) -> UInt32? {
    for entry in hosted.values where entry.view === view { return entry.node }
    return nil
  }

  func send(_ handle: Double, _ event: String, _ json: String) -> Any? {
    deserialize(owner.nativeEvent(handle, type: event, detail: json))
  }

  func emit(module: ModuleBase, event: String, json: String?) -> Any? {
    guard let entry = modules[module.name], entry.instance === module else { return nil }
    guard entry.definition.events.contains(event) else {
      log.error("\(module.name, privacy: .public) emitted \(event, privacy: .public) without declaring it in Events")
      return nil
    }
    var result: Any?
    for handle in entry.handles { result = send(handle, event, json ?? "{}") ?? result }
    return result
  }

  func presenter() -> UIViewController? {
    var top = owner.window?.rootViewController
    while let next = top?.presentedViewController, !next.isBeingDismissed { top = next }
    return top
  }

  func reset() {
    for task in tasks.values { task.cancel() }
    tasks = [:]
    for handle in Array(hosted.keys) { destroy(handle) }
    for entry in loaded ?? [] {
      for (event, count) in entry.observers where count > 0 { entry.definition.stops[event]?() }
      for body in entry.definition.destroys { body() }
      entry.instance.natives = nil
    }
    loaded = nil
    modules = [:]
    bound = [:]
    definitions = [:]
  }
}

extension SvelteNativeView {
  public static func register(_ modules: any Module.Type...) {
    Natives.registered.append(contentsOf: modules)
  }
}
