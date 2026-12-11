package dev.sveltenative.example

import dev.sveltenative.Module
import dev.sveltenative.ModuleDefinition

class SliderModule : Module() {
  override fun definition() =
    ModuleDefinition {
      Name("Sliders")

      View("Slider", ::SliderView) {
        Events("change")
        Prop("value") { view: SliderView, value: Double -> view.value = value.toFloat() }
        Prop("min") { view: SliderView, value: Double -> view.min = value.toFloat() }
        Prop("max") { view: SliderView, value: Double -> view.max = value.toFloat() }
        Prop("step") { view: SliderView, value: Double -> view.step = value.toFloat() }
        Prop("label") { view: SliderView, value: String -> view.label = value }
        Function("reset") { view: SliderView -> view.reset() }
      }
    }
}
