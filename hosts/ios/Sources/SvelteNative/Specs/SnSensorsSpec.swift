// Generated from sensors.native.ts by Svelte Native. Edits are overwritten.

import Foundation

enum SensorKind: String, NativeEnum {
  case accelerometer = "accelerometer"
  case linearAcceleration = "linear-acceleration"
  case gravity = "gravity"
  case gyroscope = "gyroscope"
  case absoluteOrientation = "absolute-orientation"
  case relativeOrientation = "relative-orientation"
}

struct SensorSample: Sendable, Equatable {
  var kind: SensorKind
  var x: Double
  var y: Double
  var z: Double
  var real: Double

  init(kind: SensorKind, x: Double, y: Double, z: Double, real: Double) {
    self.kind = kind
    self.x = x
    self.y = y
    self.z = z
    self.real = real
  }
}

extension SensorSample: NativeRecord {
  init(reading r: inout NativeReader) throws {
    kind = try r.enumeration(SensorKind.self)
    x = try r.f64()
    y = try r.f64()
    z = try r.f64()
    real = try r.f64()
  }

  func write(to w: inout NativeWriter) throws {
    w.enumeration(kind)
    w.f64(x)
    w.f64(y)
    w.f64(z)
    w.f64(real)
  }
}

enum SnSensorsObservable: Sendable {
  case sampled
}

@MainActor
protocol SnSensorsSpec: NativeModule {
  func has(kind: SensorKind) throws -> Bool
  func start(kind: SensorKind, frequency: Double) throws
  func stop(kind: SensorKind) throws
  func observe(_ member: SnSensorsObservable, active: Bool)
}

extension SnSensorsSpec {
  static var nativeName: String { "sn.sensors" }

  static var nativeHash: String { "6e354b5b87eee2d8" }

  func nativeSlots() -> [NativeSlot] {
    [
    .sync { a in
      let p0 = try a.enumeration(0, SensorKind.self)
      return .bool(try self.has(kind: p0))
    },
    .sync { a in
      let p0 = try a.enumeration(0, SensorKind.self)
      let p1 = try a.number(1)
      try self.start(kind: p0, frequency: p1)
      return .void
    },
    .sync { a in
      let p0 = try a.enumeration(0, SensorKind.self)
      try self.stop(kind: p0)
      return .void
    },
    .event { active, _ in self.observe(.sampled, active: active) },
    ]
  }

  func observe(_ member: SnSensorsObservable, active: Bool) {}

  func emitSampled(_ detail: SensorSample) {
    var w = nativeWriter()
    do {
      try detail.write(to: &w)
    } catch {
      nativeFailed(error)
      return
    }
    nativeEmit(3, w)
  }
}
