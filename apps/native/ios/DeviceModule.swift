import SvelteNative
import UIKit

final class DeviceModule: Module {
  private var timer: Timer?
  private var count = 0

  func definition() -> ModuleDefinition {
    Name("Device")
    Events("tick")

    Function("haptic") { (style: String) in
      let strength: UIImpactFeedbackGenerator.FeedbackStyle =
        switch style {
        case "heavy": .heavy
        case "medium": .medium
        default: .light
        }
      UIImpactFeedbackGenerator(style: strength).impactOccurred()
    }

    Function("model") {
      UIDevice.current.model
    }

    AsyncFunction("battery") { () async -> Double in
      await MainActor.run {
        UIDevice.current.isBatteryMonitoringEnabled = true
        return Double(max(0, UIDevice.current.batteryLevel))
      }
    }

    OnStartObserving("tick") { [unowned self] in
      timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [unowned self] _ in
        MainActor.assumeIsolated {
          count += 1
          emit("tick", ["count": count])
        }
      }
    }

    OnStopObserving("tick") { [unowned self] in
      timer?.invalidate()
      timer = nil
    }

    View("Slider", SliderView.init) {
      Events("change")
      Prop("value") { (view: SliderView, value: Double) in view.model.value = value }
      Prop("min") { (view: SliderView, value: Double) in view.model.min = value }
      Prop("max") { (view: SliderView, value: Double) in view.model.max = value }
      Prop("step") { (view: SliderView, value: Double) in view.model.step = value }
      Prop("label") { (view: SliderView, value: String) in view.model.label = value }
      Function("reset") { (view: SliderView) in view.reset() }
    }
  }
}
