// Generated from kitchen.native.ts by Svelte Native. Edits are overwritten.
package dev.sveltenative.specs

import androidx.annotation.Keep
import dev.sveltenative.DOMException
import dev.sveltenative.JSFunction
import dev.sveltenative.JSONValue
import dev.sveltenative.NativeModule
import dev.sveltenative.NativeReader
import dev.sveltenative.NativeRecord
import dev.sveltenative.NativeResult
import dev.sveltenative.NativeWriter
import dev.sveltenative.nativeEnum
import kotlinx.coroutines.flow.Flow

enum class Mode(val value: String) {
  Fast("fast"),
  SlowMotion("slow-motion"),
}

data class Point(
  val x: Double,
  val y: Double,
) : NativeRecord {
  override fun write(w: NativeWriter) {
    w.f64(x)
    w.f64(y)
  }

  companion object {
    fun read(r: NativeReader): Point = Point(x = r.f64(), y = r.f64())
  }
}

data class ShapeCircle(
  val center: Point,
  val radius: Double,
) : Shape {
  override val nativeTag: Int get() = 0

  override fun write(w: NativeWriter) {
    center.write(w)
    w.f64(radius)
  }

  companion object {
    fun read(r: NativeReader): ShapeCircle = ShapeCircle(center = Point.read(r), radius = r.f64())
  }
}

data class ShapeSquare(
  val side: Double,
) : Shape {
  override val nativeTag: Int get() = 1

  override fun write(w: NativeWriter) {
    w.f64(side)
  }

  companion object {
    fun read(r: NativeReader): ShapeSquare = ShapeSquare(side = r.f64())
  }
}

sealed interface Shape : NativeRecord {
  val nativeTag: Int

  fun writeTagged(w: NativeWriter) {
    w.u8(nativeTag)
    write(w)
  }

  companion object {
    fun read(r: NativeReader): Shape =
      when (r.u8()) {
        0 -> ShapeCircle.read(r)
        1 -> ShapeSquare.read(r)
        else -> throw DOMException.data("Shape has no such kind")
      }
  }
}

enum class KitchenObservable {
  Level,
  Moved,
  Ready,
}

/** Exercises every type the generators handle. */
abstract class KitchenSpec : NativeModule("Kitchen", "2f5b688380b5be10") {
  /** Adds two numbers. */
  abstract fun add(a: Double, b: Double): Double

  abstract fun count(items: List<String>): Int

  abstract fun mode(): Mode

  abstract fun setMode(mode: Mode, isStrict: Boolean)

  abstract fun area(shape: Shape): Double

  abstract fun shapes(): List<Shape>

  abstract fun lookup(table: Map<String, Double>, key: String?): Double?

  abstract fun bytes(data: ByteArray): ByteArray

  abstract fun echo(value: JSONValue): JSONValue

  abstract suspend fun load(url: String): List<Point>

  abstract suspend fun pause(ms: Double)

  abstract fun ticks(interval: Double): Flow<Int>

  abstract fun headings(): Flow<Point>

  abstract fun each(items: List<String>, isKept: JSFunction<String, Boolean>): Int

  abstract suspend fun ping(done: JSFunction<Unit, Unit>)

  abstract fun big(value: Long): Long

  abstract val version: String

  abstract var volume: Double

  abstract val level: Double

  open fun observe(member: KitchenObservable, active: Boolean) {}

  fun levelDidChange() {
    nativeEmit(20, null)
  }

  fun emitMoved(detail: Point) {
    val w = NativeWriter()
    try {
      detail.write(w)
    } catch (error: Exception) {
      nativeFailed(error)
      return
    }
    nativeEmit(21, w)
  }

  fun emitReady() {
    nativeEmit(22, null)
  }

  final override val nativeSignatures: Array<String> = arrayOf("(DD)D", "()I", "()I", "(IZ)V", "()D", "()[B", "()[B", "([B)[B", "()[B", "(DLjava/lang/String;)V", "(DD)V", "(DD)V", "(D)V", "(D)I", "(DD)V", "()[B", "()Ljava/lang/String;", "()D", "(D)V", "()D", "", "", "")

  final override fun nativeObserve(slot: Int, active: Boolean) {
    when (slot) {
      20 -> observe(KitchenObservable.Level, active)
      21 -> observe(KitchenObservable.Moved, active)
      22 -> observe(KitchenObservable.Ready, active)
    }
  }

  @Keep
  protected fun __sn0(a0: Double, a1: Double): Double {
    return add(a0, a1)
  }

  @Keep
  protected fun __sn1(): Int {
    val r = nativeReader()
    val a0 = r.array { this.string() }
    return count(a0)
  }

  @Keep
  protected fun __sn2(): Int {
    return mode().ordinal
  }

  @Keep
  protected fun __sn3(a0: Int, a1: Boolean) {
    setMode(nativeEnum(Mode.entries, a0), a1)
  }

  @Keep
  protected fun __sn4(): Double {
    val r = nativeReader()
    val a0 = Shape.read(r)
    return area(a0)
  }

  @Keep
  protected fun __sn5(): ByteArray {
    val value = shapes()
    val w = NativeWriter()
    w.array(value) { x1 -> x1.writeTagged(this) }
    return w.bytes()
  }

  @Keep
  protected fun __sn6(): ByteArray {
    val r = nativeReader()
    val a0 = r.map { this.f64() }
    val a1 = r.optional { this.string() }
    val value = lookup(a0, a1)
    val w = NativeWriter()
    w.optional(value) { x1 -> this.f64(x1) }
    return w.bytes()
  }

  @Keep
  protected fun __sn7(a0: ByteArray): ByteArray {
    val value = bytes(a0)
    val w = NativeWriter()
    w.buffer(value)
    return w.bytes()
  }

  @Keep
  protected fun __sn8(): ByteArray {
    val r = nativeReader()
    val a0 = r.json()
    val value = echo(a0)
    val w = NativeWriter()
    w.json(value)
    return w.bytes()
  }

  @Keep
  protected fun __sn9(call: Double, a0: String) {
    nativeLaunch(call) {
      val value = load(a0)
      val w = NativeWriter()
      w.array(value) { x1 -> x1.write(this) }
      NativeResult.Bytes(w.bytes())
    }
  }

  @Keep
  protected fun __sn10(call: Double, a0: Double) {
    nativeLaunch(call) {
      pause(a0)
      NativeResult.Void
    }
  }

  @Keep
  protected fun __sn11(call: Double, a0: Double) {
    nativeStream(call, ticks(a0), false) { item ->
      NativeResult.Number(item.toDouble())
    }
  }

  @Keep
  protected fun __sn12(call: Double) {
    nativeStream(call, headings(), true) { item ->
      val value = item
      val w = NativeWriter()
      value.write(w)
      NativeResult.Bytes(w.bytes())
    }
  }

  @Keep
  protected fun __sn13(a1: Double): Int {
    val r = nativeReader()
    val a0 = r.array { this.string() }
    return each(a0, nativeCallback<String, Boolean>(a1, { x -> this.string(x) }, { this.bool() }))
  }

  @Keep
  protected fun __sn14(call: Double, a0: Double) {
    nativeLaunch(call) {
      ping(nativeCallback<Unit, Unit>(a0, {}, {}))
      NativeResult.Void
    }
  }

  @Keep
  protected fun __sn15(): ByteArray {
    val r = nativeReader()
    val a0 = r.i64()
    val value = big(a0)
    val w = NativeWriter()
    w.i64(value)
    return w.bytes()
  }

  @Keep
  protected fun __sn16(): String {
    return version
  }

  @Keep
  protected fun __sn17(): Double {
    return volume
  }

  @Keep
  protected fun __sn18(value: Double) {
    volume = value
  }

  @Keep
  protected fun __sn19(): Double {
    return level
  }
}
