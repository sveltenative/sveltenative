package dev.sveltenative.example

import android.os.BatteryManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import dev.sveltenative.Module
import dev.sveltenative.ModuleDefinition

class DeviceModule : Module() {
  private val handler = Handler(Looper.getMainLooper())
  private var count = 0
  private val tick =
    object : Runnable {
      override fun run() {
        count += 1
        emit("tick", mapOf("count" to count))
        handler.postDelayed(this, 1000)
      }
    }

  override fun definition() =
    ModuleDefinition {
      Name("Device")
      Events("tick")

      Function("haptic") { style: String ->
        val vibrator = context.getSystemService(Vibrator::class.java)
        val effect =
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            VibrationEffect.createPredefined(
              when (style) {
                "heavy" -> VibrationEffect.EFFECT_HEAVY_CLICK
                "medium" -> VibrationEffect.EFFECT_CLICK
                else -> VibrationEffect.EFFECT_TICK
              },
            )
          } else {
            VibrationEffect.createOneShot(20, VibrationEffect.DEFAULT_AMPLITUDE)
          }
        vibrator?.vibrate(effect)
      }

      Function("model") { -> Build.MODEL }

      AsyncFunction("battery") { ->
        val battery = context.getSystemService(BatteryManager::class.java)
        (battery?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY) ?: 0) / 100.0
      }

      OnStartObserving("tick") { handler.postDelayed(tick, 1000) }

      OnStopObserving("tick") { handler.removeCallbacks(tick) }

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
