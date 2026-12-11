import SvelteNative
import UIKit

final class SliderModule: Module {
  func definition() -> ModuleDefinition {
    Name("Sliders")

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
