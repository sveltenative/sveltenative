// Generated from sensors.native.ts by Svelte Native. Edits are overwritten.
package dev.sveltenative.specs

import androidx.annotation.Keep
import dev.sveltenative.BlobRef
import dev.sveltenative.DOMException
import dev.sveltenative.JSFunction
import dev.sveltenative.JSONValue
import dev.sveltenative.NativeModule
import dev.sveltenative.NativeObject
import dev.sveltenative.NativeReader
import dev.sveltenative.NativeRecord
import dev.sveltenative.NativeResult
import dev.sveltenative.NativeWriter
import dev.sveltenative.nativeEnum
import kotlinx.coroutines.flow.Flow

internal enum class SensorKind(val value: String) {
  Accelerometer("accelerometer"),
  LinearAcceleration("linear-acceleration"),
  Gravity("gravity"),
  Gyroscope("gyroscope"),
  AbsoluteOrientation("absolute-orientation"),
  RelativeOrientation("relative-orientation"),
}

internal data class SensorSample(
  val kind: SensorKind,
  val x: Double,
  val y: Double,
  val z: Double,
  val real: Double,
) : NativeRecord {
  override fun write(w: NativeWriter) {
    w.u8(kind.ordinal)
    w.f64(x)
    w.f64(y)
    w.f64(z)
    w.f64(real)
  }

  companion object {
    fun read(r: NativeReader): SensorSample = SensorSample(kind = nativeEnum(SensorKind.entries, r.u8()), x = r.f64(), y = r.f64(), z = r.f64(), real = r.f64())
  }
}

internal enum class SnSensorsObservable {
  Sampled,
}

internal abstract class SnSensorsSpec : NativeModule("sn.sensors", "6e354b5b87eee2d8") {
  abstract fun has(kind: SensorKind): Boolean

  abstract fun start(kind: SensorKind, frequency: Double)

  abstract fun stop(kind: SensorKind)

  open fun observe(member: SnSensorsObservable, active: Boolean) {}

  fun emitSampled(detail: SensorSample) {
    val w = nativeWriter()
    try {
      detail.write(w)
    } catch (error: Exception) {
      nativeFailed(error)
      return
    }
    nativeEmit(3, w)
  }

  final override val nativeSignatures: Array<String> = arrayOf("(I)Z", "(ID)V", "(I)V", "")

  final override fun nativeObserve(slot: Int, active: Boolean, target: Double) {
    when (slot) {
      3 -> observe(SnSensorsObservable.Sampled, active)
    }
  }

  @Keep
  protected fun __sn0(a0: Int): Boolean {
    return has(nativeEnum(SensorKind.entries, a0))
  }

  @Keep
  protected fun __sn1(a0: Int, a1: Double) {
    start(nativeEnum(SensorKind.entries, a0), a1)
  }

  @Keep
  protected fun __sn2(a0: Int) {
    stop(nativeEnum(SensorKind.entries, a0))
  }
}
