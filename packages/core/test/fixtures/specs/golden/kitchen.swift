// Generated from kitchen.native.ts by Svelte Native. Edits are overwritten.

import Foundation
import SvelteNative

public enum Mode: String, NativeEnum {
  case fast = "fast"
  case slowMotion = "slow-motion"
}

public struct Point: Sendable, Equatable {
  public var x: Double
  public var y: Double

  public init(x: Double, y: Double) {
    self.x = x
    self.y = y
  }
}

extension Point: NativeRecord {
  public init(reading r: inout NativeReader) throws {
    x = try r.f64()
    y = try r.f64()
  }

  public func write(to w: inout NativeWriter) throws {
    w.f64(x)
    w.f64(y)
  }
}

public struct ShapeCircle: Sendable, Equatable {
  public var center: Point
  public var radius: Double

  public init(center: Point, radius: Double) {
    self.center = center
    self.radius = radius
  }
}

extension ShapeCircle: NativeRecord {
  public init(reading r: inout NativeReader) throws {
    center = try Point(reading: &r)
    radius = try r.f64()
  }

  public func write(to w: inout NativeWriter) throws {
    try center.write(to: &w)
    w.f64(radius)
  }
}

public struct ShapeSquare: Sendable, Equatable {
  public var side: Double

  public init(side: Double) {
    self.side = side
  }
}

extension ShapeSquare: NativeRecord {
  public init(reading r: inout NativeReader) throws {
    side = try r.f64()
  }

  public func write(to w: inout NativeWriter) throws {
    w.f64(side)
  }
}

public enum Shape: Sendable, Equatable {
  case circle(ShapeCircle)
  case square(ShapeSquare)
}

extension Shape: NativeRecord {
  public init(reading r: inout NativeReader) throws {
    switch try r.u8() {
    case 0: self = .circle(try ShapeCircle(reading: &r))
    case 1: self = .square(try ShapeSquare(reading: &r))
    default: throw DOMError.data("Shape has no such kind")
    }
  }

  public func write(to w: inout NativeWriter) throws {
    switch self {
    case .circle(let value):
      w.u8(0)
      try value.write(to: &w)
    case .square(let value):
      w.u8(1)
      try value.write(to: &w)
    }
  }
}

public enum KitchenObservable: Sendable {
  case level
  case moved
  case ready
}

/// Exercises every type the generators handle.
@MainActor
public protocol KitchenSpec: NativeModule {
  /// Adds two numbers.
  func add(a: Double, b: Double) throws -> Double
  func count(items: [String]) throws -> Int
  func mode() throws -> Mode
  func setMode(mode: Mode, isStrict: Bool) throws
  func area(shape: Shape) throws -> Double
  func shapes() throws -> [Shape]
  func lookup(table: [String: Double], key: String?) throws -> Double?
  func bytes(data: Data) throws -> Data
  func echo(value: JSONValue) throws -> JSONValue
  @concurrent func load(url: String) async throws -> [Point]
  @concurrent func pause(ms: Double) async throws
  func ticks(interval: Double) throws -> AsyncThrowingStream<Int, Error>
  func headings() throws -> AsyncThrowingStream<Point, Error>
  func each(items: [String], isKept: JSFunction<String, Bool>) throws -> Int
  @concurrent func ping(done: JSFunction<Void, Void>) async throws
  func big(value: Int64) throws -> Int64
  var version: String { get }
  var volume: Double { get set }
  var level: Double { get }
  func observe(_ member: KitchenObservable, active: Bool)
}

extension KitchenSpec {
  public static var nativeName: String { "Kitchen" }

  public static var nativeHash: String { "2f5b688380b5be10" }

  public func observe(_ member: KitchenObservable, active: Bool) {}

  public func levelDidChange() {
    nativeEmit(20, nil)
  }

  public func emitMoved(_ detail: Point) {
    var w = NativeWriter()
    do {
      try detail.write(to: &w)
    } catch {
      nativeFailed(error)
      return
    }
    nativeEmit(21, w)
  }

  public func emitReady() {
    nativeEmit(22, nil)
  }

  public func nativeSlots() -> [NativeSlot] {
    [
    .sync { a in
      let p0 = try a.number(0)
      let p1 = try a.number(1)
      return .number(try self.add(a: p0, b: p1))
    },
    .sync { a in
      var r = a.reader
      let p0 = try r.array { (r: inout NativeReader) throws in try r.string() }
      return .number(Double(try self.count(items: p0)))
    },
    .sync { a in
      return .number(Double(try self.mode().nativeIndex))
    },
    .sync { a in
      let p0 = try a.enumeration(0, Mode.self)
      let p1 = try a.bool(1)
      try self.setMode(mode: p0, isStrict: p1)
      return .void
    },
    .sync { a in
      var r = a.reader
      let p0 = try Shape(reading: &r)
      return .number(try self.area(shape: p0))
    },
    .sync { a in
      let value = try self.shapes()
      var w = NativeWriter()
      try w.array(value) { (w: inout NativeWriter, x) throws in try x.write(to: &w) }
      return .bytes(w.bytes)
    },
    .sync { a in
      var r = a.reader
      let p0 = try r.map { (r: inout NativeReader) throws in try r.f64() }
      let p1 = try r.optional { (r: inout NativeReader) throws in try r.string() }
      let value = try self.lookup(table: p0, key: p1)
      var w = NativeWriter()
      try w.optional(value) { (w: inout NativeWriter, x) throws in w.f64(x) }
      return .bytes(w.bytes)
    },
    .sync { a in
      let p0 = try a.buffer(0)
      let value = try self.bytes(data: p0)
      var w = NativeWriter()
      w.buffer(value)
      return .bytes(w.bytes)
    },
    .sync { a in
      var r = a.reader
      let p0 = try r.json()
      let value = try self.echo(value: p0)
      var w = NativeWriter()
      w.json(value)
      return .bytes(w.bytes)
    },
    .async { a in
      let p0 = try a.string(1)
      return {
        let value = try await self.load(url: p0)
        var w = NativeWriter()
        try w.array(value) { (w: inout NativeWriter, x) throws in try x.write(to: &w) }
        return .bytes(w.bytes)
      }
    },
    .async { a in
      let p0 = try a.number(1)
      return {
        try await self.pause(ms: p0)
        return .void
      }
    },
    .stream { a in
      let p0 = try a.number(1)
      return NativeStream(try self.ticks(interval: p0), latest: false) { item in
        return .number(Double(item))
      }
    },
    .stream { a in
      return NativeStream(try self.headings(), latest: true) { item in
        let value = item
        var w = NativeWriter()
        try value.write(to: &w)
        return .bytes(w.bytes)
      }
    },
    .sync { a in
      var r = a.reader
      let p0 = try r.array { (r: inout NativeReader) throws in try r.string() }
      let p1 = try a.callback(0, encode: { (w: inout NativeWriter, x) throws in w.string(x) }, decode: { (r: inout NativeReader) throws in try r.bool() })
      return .number(Double(try self.each(items: p0, isKept: p1)))
    },
    .async { a in
      let p0 = try a.callback(1, encode: { _, _ in }, decode: { _ in })
      return {
        try await self.ping(done: p0)
        return .void
      }
    },
    .sync { a in
      var r = a.reader
      let p0 = try r.i64()
      let value = try self.big(value: p0)
      var w = NativeWriter()
      w.i64(value)
      return .bytes(w.bytes)
    },
    .sync { _ in
      return .string(self.version)
    },
    .sync { _ in
      return .number(self.volume)
    },
    .sync { a in
      self.volume = try a.number(0)
      return .void
    },
    .sync { _ in
      return .number(self.level)
    },
    .event { active in self.observe(.level, active: active) },
    .event { active in self.observe(.moved, active: active) },
    .event { active in self.observe(.ready, active: active) },
    ]
  }
}
