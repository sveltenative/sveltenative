package dev.sveltenative.example

import android.os.BatteryManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import dev.sveltenative.specs.DeviceObservable
import dev.sveltenative.specs.DeviceSpec
import dev.sveltenative.specs.DeviceTickDetail
import dev.sveltenative.specs.ImpactStyle

class DeviceModule : DeviceSpec() {
  private val handler = Handler(Looper.getMainLooper())
  private var count = 0
  private val tick =
    object : Runnable {
      override fun run() {
        count += 1
        emitTick(DeviceTickDetail(count))
        handler.postDelayed(this, 1000)
      }
    }

  override fun haptic(style: ImpactStyle) {
    val vibrator = context.getSystemService(Vibrator::class.java)
    val effect =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        VibrationEffect.createPredefined(
          when (style) {
            ImpactStyle.Heavy -> VibrationEffect.EFFECT_HEAVY_CLICK
            ImpactStyle.Medium -> VibrationEffect.EFFECT_CLICK
            ImpactStyle.Light -> VibrationEffect.EFFECT_TICK
          },
        )
      } else {
        VibrationEffect.createOneShot(20, VibrationEffect.DEFAULT_AMPLITUDE)
      }
    vibrator?.vibrate(effect)
  }

  override fun model(): String = Build.MODEL

  override suspend fun battery(): Double {
    val battery = context.getSystemService(BatteryManager::class.java)
    return (battery?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY) ?: 0) / 100.0
  }

  override fun observe(member: DeviceObservable, active: Boolean) {
    handler.removeCallbacks(tick)
    if (active) handler.postDelayed(tick, 1000)
  }
}
