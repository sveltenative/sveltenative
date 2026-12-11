import Foundation
import OSLog
import UIKit

private let log = Logger(subsystem: "dev.sveltenative", category: "modules")

public typealias Module = ModuleBase & ModuleDefinitionProvider

@MainActor
public protocol ModuleDefinitionProvider: AnyObject {
  @ModuleDefinitionBuilder func definition() -> ModuleDefinition
}

@MainActor
open class ModuleBase {
  weak var natives: Natives?
  var name = ""

  public required init() {}

  public var viewController: UIViewController? {
    natives?.presenter()
  }

  @discardableResult
  public func emit(_ event: String, _ detail: some Encodable) -> Any? {
    natives?.emit(module: self, event: event, json: encodeJSON(detail))
  }

  @discardableResult
  public func emit(_ event: String, _ detail: Dictionary<String, Any> = [:]) -> Any? {
    natives?.emit(module: self, event: event, json: serialize(detail))
  }
}

@MainActor
public final class ViewContext {
  weak var natives: Natives?
  let handle: Double
  let events: Set<String>
  let viewName: String

  init(natives: Natives, handle: Double, events: Set<String>, viewName: String) {
    self.natives = natives
    self.handle = handle
    self.events = events
    self.viewName = viewName
  }

  public func invalidateSize() {
    natives?.resize(handle)
  }

  func resolved(_ url: URL) -> URL {
    natives?.owner.bundled(url) ?? url
  }

  @discardableResult
  public func emit(_ event: String, _ detail: some Encodable) -> Any? {
    send(event, encodeJSON(detail))
  }

  @discardableResult
  public func emit(_ event: String, _ detail: Dictionary<String, Any> = [:]) -> Any? {
    send(event, serialize(detail))
  }

  private func send(_ event: String, _ json: String?) -> Any? {
    guard events.contains(event) else {
      log.error("\(self.viewName, privacy: .public) emitted \(event, privacy: .public) without declaring it in Events")
      return nil
    }
    return natives?.send(handle, event, json ?? "{}")
  }
}

public struct ModuleDefinition {
  var name = ""
  var functions: Dictionary<String, FunctionItem> = [:]
  var events: Set<String> = []
  var starts: Dictionary<String, @MainActor () -> Void> = [:]
  var stops: Dictionary<String, @MainActor () -> Void> = [:]
  var creates: Array<@MainActor () -> Void> = []
  var destroys: Array<@MainActor () -> Void> = []
  var views: Array<ViewDefinition> = []
}

@MainActor
public protocol ModuleItem {
  func apply(to definition: inout ModuleDefinition)
}

@MainActor
public protocol ViewItem {
  func apply(to definition: inout ViewDefinition)
}

@resultBuilder
@MainActor
public enum ModuleDefinitionBuilder {
  public static func buildExpression(_ item: any ModuleItem) -> Array<any ModuleItem> { [item] }
  public static func buildBlock(_ parts: Array<any ModuleItem>...) -> Array<any ModuleItem> { parts.flatMap(\.self) }
  public static func buildOptional(_ part: Array<any ModuleItem>?) -> Array<any ModuleItem> { part ?? [] }
  public static func buildEither(first: Array<any ModuleItem>) -> Array<any ModuleItem> { first }
  public static func buildEither(second: Array<any ModuleItem>) -> Array<any ModuleItem> { second }
  public static func buildArray(_ parts: Array<Array<any ModuleItem>>) -> Array<any ModuleItem> { parts.flatMap(\.self) }

  public static func buildFinalResult(_ items: Array<any ModuleItem>) -> ModuleDefinition {
    var definition = ModuleDefinition()
    for item in items { item.apply(to: &definition) }
    return definition
  }
}

@resultBuilder
@MainActor
public enum ViewDefinitionBuilder {
  public static func buildExpression(_ item: any ViewItem) -> Array<any ViewItem> { [item] }
  public static func buildBlock(_ parts: Array<any ViewItem>...) -> Array<any ViewItem> { parts.flatMap(\.self) }
  public static func buildOptional(_ part: Array<any ViewItem>?) -> Array<any ViewItem> { part ?? [] }
  public static func buildEither(first: Array<any ViewItem>) -> Array<any ViewItem> { first }
  public static func buildEither(second: Array<any ViewItem>) -> Array<any ViewItem> { second }
}

public struct NameItem: ModuleItem {
  let name: String

  public func apply(to definition: inout ModuleDefinition) {
    definition.name = name
  }
}

public func Name(_ name: String) -> NameItem {
  NameItem(name: name)
}

public struct EventsItem: ModuleItem, ViewItem {
  let names: Array<String>

  public func apply(to definition: inout ModuleDefinition) {
    definition.events.formUnion(names)
  }

  public func apply(to definition: inout ViewDefinition) {
    definition.events.formUnion(names)
  }
}

public func Events(_ names: String...) -> EventsItem {
  EventsItem(names: names)
}

public struct FunctionItem: ModuleItem {
  let name: String
  let sync: (@MainActor (Array<Any>) throws -> String)?
  let async: (@Sendable (String) async throws -> String)?

  public func apply(to definition: inout ModuleDefinition) {
    definition.functions[name] = self
  }
}

public func Function<each A: Decodable, R: Encodable>(
  _ name: String, _ body: @escaping @MainActor (repeat each A) throws -> R
) -> FunctionItem {
  FunctionItem(
    name: name,
    sync: { values in
      let arguments = Arguments(values)
      return try encodeThrowing(body(repeat arguments.next((each A).self)))
    }, async: nil)
}

@_disfavoredOverload
public func Function<each A: Decodable>(_ name: String, _ body: @escaping @MainActor (repeat each A) throws -> Void)
  -> FunctionItem
{
  FunctionItem(
    name: name,
    sync: { values in
      let arguments = Arguments(values)
      try body(repeat arguments.next((each A).self))
      return "null"
    }, async: nil)
}

public func AsyncFunction<each A: Decodable & Sendable, R: Encodable & Sendable>(
  _ name: String, _ body: @escaping @Sendable (repeat each A) async throws -> R
) -> FunctionItem {
  FunctionItem(
    name: name, sync: nil,
    async: { json in
      let arguments = Arguments(try parseArguments(json))
      return try await encodeThrowing(body(repeat arguments.next((each A).self)))
    })
}

@_disfavoredOverload
public func AsyncFunction<each A: Decodable & Sendable>(
  _ name: String, _ body: @escaping @Sendable (repeat each A) async throws -> Void
) -> FunctionItem {
  FunctionItem(
    name: name, sync: nil,
    async: { json in
      let arguments = Arguments(try parseArguments(json))
      try await body(repeat arguments.next((each A).self))
      return "null"
    })
}

public struct ObserveItem: ModuleItem {
  let event: String
  let isStart: Bool
  let body: @MainActor () -> Void

  public func apply(to definition: inout ModuleDefinition) {
    if isStart { definition.starts[event] = body } else { definition.stops[event] = body }
  }
}

public func OnStartObserving(_ event: String, _ body: @escaping @MainActor () -> Void) -> ObserveItem {
  ObserveItem(event: event, isStart: true, body: body)
}

public func OnStopObserving(_ event: String, _ body: @escaping @MainActor () -> Void) -> ObserveItem {
  ObserveItem(event: event, isStart: false, body: body)
}

public struct LifecycleItem: ModuleItem {
  let isCreate: Bool
  let body: @MainActor () -> Void

  public func apply(to definition: inout ModuleDefinition) {
    if isCreate { definition.creates.append(body) } else { definition.destroys.append(body) }
  }
}

public func OnCreate(_ body: @escaping @MainActor () -> Void) -> LifecycleItem {
  LifecycleItem(isCreate: true, body: body)
}

public func OnDestroy(_ body: @escaping @MainActor () -> Void) -> LifecycleItem {
  LifecycleItem(isCreate: false, body: body)
}

public struct ViewDefinition: ModuleItem {
  let name: String
  let create: @MainActor (ViewContext) -> UIView
  var props: Dictionary<String, @MainActor (UIView, Any) throws -> Void> = [:]
  var functions: Dictionary<String, ViewFunctionItem> = [:]
  var events: Set<String> = []
  var destroys: Array<@MainActor (UIView) -> Void> = []

  public func apply(to definition: inout ModuleDefinition) {
    definition.views.append(self)
  }
}

@MainActor
public func View<V: UIView>(
  _ name: String, _ create: @escaping @MainActor (ViewContext) -> V,
  @ViewDefinitionBuilder _ items: () -> Array<any ViewItem> = { [] }
) -> ViewDefinition {
  var definition = ViewDefinition(name: name, create: create)
  for item in items() { item.apply(to: &definition) }
  return definition
}

public struct PropItem: ViewItem {
  let name: String
  let set: @MainActor (UIView, Any) throws -> Void

  public func apply(to definition: inout ViewDefinition) {
    definition.props[name] = set
  }
}

public func Prop<V: UIView, T: Decodable>(_ name: String, _ set: @escaping @MainActor (V, T) -> Void) -> PropItem {
  PropItem(name: name) { view, value in
    guard let view = view as? V else { return }
    set(view, try decodeValue(value, as: T.self))
  }
}

public struct ViewFunctionItem: ViewItem {
  let name: String
  let sync: (@MainActor (UIView, Array<Any>) throws -> String)?
  let async: (@MainActor (UIView, Array<Any>) async throws -> String)?

  public func apply(to definition: inout ViewDefinition) {
    definition.functions[name] = self
  }
}

private func cast<V: UIView>(_ view: UIView) throws -> V {
  guard let view = view as? V else { throw NativeError("the view is not a \(describe(V.self))") }
  return view
}

public func Function<V: UIView, each A: Decodable, R: Encodable>(
  _ name: String, _ body: @escaping @MainActor (V, repeat each A) throws -> R
) -> ViewFunctionItem {
  ViewFunctionItem(
    name: name,
    sync: { view, values in
      let arguments = Arguments(values)
      return try encodeThrowing(body(cast(view), repeat arguments.next((each A).self)))
    }, async: nil)
}

@_disfavoredOverload
public func Function<V: UIView, each A: Decodable>(
  _ name: String, _ body: @escaping @MainActor (V, repeat each A) throws -> Void
) -> ViewFunctionItem {
  ViewFunctionItem(
    name: name,
    sync: { view, values in
      let arguments = Arguments(values)
      try body(cast(view), repeat arguments.next((each A).self))
      return "null"
    }, async: nil)
}

public func AsyncFunction<V: UIView, each A: Decodable, R: Encodable>(
  _ name: String, _ body: @escaping @MainActor (V, repeat each A) async throws -> R
) -> ViewFunctionItem {
  ViewFunctionItem(
    name: name, sync: nil,
    async: { view, values in
      let arguments = Arguments(values)
      return try await encodeThrowing(body(cast(view), repeat arguments.next((each A).self)))
    })
}

@_disfavoredOverload
public func AsyncFunction<V: UIView, each A: Decodable>(
  _ name: String, _ body: @escaping @MainActor (V, repeat each A) async throws -> Void
) -> ViewFunctionItem {
  ViewFunctionItem(
    name: name, sync: nil,
    async: { view, values in
      let arguments = Arguments(values)
      try await body(cast(view), repeat arguments.next((each A).self))
      return "null"
    })
}

public struct ViewDestroyItem: ViewItem {
  let body: @MainActor (UIView) -> Void

  public func apply(to definition: inout ViewDefinition) {
    definition.destroys.append(body)
  }
}

public func OnDestroy<V: UIView>(_ body: @escaping @MainActor (V) -> Void) -> ViewDestroyItem {
  ViewDestroyItem { view in
    if let view = view as? V { body(view) }
  }
}

final class Arguments {
  private let values: Array<Any>
  private var index = 0

  init(_ values: Array<Any>) {
    self.values = values
  }

  func next<T: Decodable>(_ type: T.Type) throws -> T {
    let value: Any = index < values.count ? values[index] : NSNull()
    index += 1
    do {
      return try decodeValue(value, as: type)
    } catch {
      throw NativeError("argument \(index) is not a \(describe(type)): \(describe(error))")
    }
  }
}

struct NativeError: Error, CustomStringConvertible {
  let description: String

  init(_ description: String) {
    self.description = description
  }
}

private func describe(_ type: Any.Type) -> String {
  String(describing: type)
}

func describe(_ error: Error) -> String {
  switch error {
  case let error as NativeError: return error.description
  case DecodingError.typeMismatch(let type, _): return "expected \(describe(type))"
  case DecodingError.valueNotFound(let type, _): return "expected \(describe(type))"
  case DecodingError.keyNotFound(let key, _): return "\(key.stringValue) is missing"
  case DecodingError.dataCorrupted(let context): return context.debugDescription
  default: return error.localizedDescription
  }
}

func decodeValue<T: Decodable>(_ value: Any, as type: T.Type) throws -> T {
  if !(value is NSNull), let direct = value as? T { return direct }
  let data = try JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed])
  return try JSONDecoder().decode(T.self, from: data)
}

func parseArguments(_ json: String) throws -> Array<Any> {
  try JSONSerialization.jsonObject(with: Data(json.utf8), options: [.fragmentsAllowed]) as? Array<Any> ?? []
}

func parseObject(_ json: String) -> Dictionary<String, Any> {
  (try? JSONSerialization.jsonObject(with: Data(json.utf8))) as? Dictionary<String, Any> ?? [:]
}

func encodeThrowing<T: Encodable>(_ value: T) throws -> String {
  String(decoding: try JSONEncoder().encode(value), as: UTF8.self)
}

func encodeJSON<T: Encodable>(_ value: T) -> String? {
  try? encodeThrowing(value)
}

func serialize(_ value: Any) -> String? {
  guard let data = try? JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed]) else { return nil }
  return String(decoding: data, as: UTF8.self)
}

func deserialize(_ json: String) -> Any? {
  guard !json.isEmpty else { return nil }
  return try? JSONSerialization.jsonObject(with: Data(json.utf8), options: [.fragmentsAllowed])
}
