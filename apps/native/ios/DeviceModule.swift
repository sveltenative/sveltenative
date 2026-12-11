import SvelteNative
import UIKit

final class DeviceModule: DeviceSpec {
  private var timer: Timer?
  private var count = 0

  func haptic(style: ImpactStyle) {
    let strength: UIImpactFeedbackGenerator.FeedbackStyle =
      switch style {
      case .heavy: .heavy
      case .medium: .medium
      case .light: .light
      }
    UIImpactFeedbackGenerator(style: strength).impactOccurred()
  }

  func model() -> String {
    UIDevice.current.model
  }

  func battery() async -> Double {
    UIDevice.current.isBatteryMonitoringEnabled = true
    return Double(max(0, UIDevice.current.batteryLevel))
  }

  func observe(_ member: DeviceObservable, active: Bool) {
    timer?.invalidate()
    timer = nil
    guard active else { return }
    timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
      MainActor.assumeIsolated {
        guard let self else { return }
        self.count += 1
        self.emitTick(DeviceTickDetail(count: self.count))
      }
    }
  }
}
