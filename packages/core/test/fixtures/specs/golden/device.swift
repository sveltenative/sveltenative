// Generated from device.native.ts by Svelte Native. Edits are overwritten.

import Foundation
import SvelteNative

public enum ImpactStyle: String, NativeEnum {
  case light = "light"
  case medium = "medium"
  case heavy = "heavy"
}

public struct DeviceTickDetail: Sendable, Equatable {
  public var count: Int

  public init(count: Int) {
    self.count = count
  }
}

extension DeviceTickDetail: NativeRecord {
  public init(reading r: inout NativeReader) throws {
    count = try r.int()
  }

  public func write(to w: inout NativeWriter) throws {
    try w.int(count)
  }
}

public enum DeviceObservable: Sendable {
  case tick
}

/// The device's model, haptics, and battery.
@MainActor
public protocol DeviceSpec: NativeModule {
  /// Plays one haptic impact.
  func haptic(style: ImpactStyle) throws
  /// The device's model name.
  func model() throws -> String
  /// The battery level, from 0 to 1.
  @concurrent func battery() async throws -> Double
  func observe(_ member: DeviceObservable, active: Bool)
}

extension DeviceSpec {
  public static var nativeName: String { "Device" }

  public static var nativeHash: String { "31c1603fc1d9530c" }

  public func observe(_ member: DeviceObservable, active: Bool) {}

  /// Fires once a second while something listens.
  public func emitTick(_ detail: DeviceTickDetail) {
    var w = NativeWriter()
    do {
      try detail.write(to: &w)
    } catch {
      nativeFailed(error)
      return
    }
    nativeEmit(3, w)
  }

  public func nativeSlots() -> [NativeSlot] {
    [
    .sync { a in
      let p0 = try a.enumeration(0, ImpactStyle.self)
      try self.haptic(style: p0)
      return .void
    },
    .sync { a in
      return .string(try self.model())
    },
    .async { a in
      return {
        return .number(try await self.battery())
      }
    },
    .event { active in self.observe(.tick, active: active) },
    ]
  }
}
