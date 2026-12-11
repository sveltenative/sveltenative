package dev.sveltenative

import android.app.Activity
import android.content.Context
import android.util.Log
import androidx.annotation.Keep
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

private const val TAG = "SvelteNative"

public open class DOMException(public val name: String, message: String) : Exception(message) {
  public companion object {
    public fun notAllowed(message: String): DOMException = DOMException("NotAllowedError", message)
    public fun notFound(message: String): DOMException = DOMException("NotFoundError", message)
    public fun notSupported(message: String): DOMException = DOMException("NotSupportedError", message)
    public fun invalidState(message: String): DOMException = DOMException("InvalidStateError", message)
    public fun abort(message: String): DOMException = DOMException("AbortError", message)
    public fun network(message: String): DOMException = DOMException("NetworkError", message)
    public fun timeout(message: String): DOMException = DOMException("TimeoutError", message)
    public fun data(message: String): DOMException = DOMException("DataError", message)
    public fun security(message: String): DOMException = DOMException("SecurityError", message)
    public fun operation(message: String): DOMException = DOMException("OperationError", message)

    internal fun nameOf(error: Throwable): String =
      when (error) {
        is DOMException -> error.name
        is CancellationException -> "AbortError"
        is SecurityException -> "NotAllowedError"
        else -> "OperationError"
      }

    internal fun messageOf(error: Throwable): String = error.message ?: error.toString()
  }
}

public sealed interface JSONValue {
  public data object Null : JSONValue
  public data class Bool(val value: Boolean) : JSONValue
  public data class Number(val value: Double) : JSONValue
  public data class Text(val value: String) : JSONValue
  public data class List(val value: kotlin.collections.List<JSONValue>) : JSONValue
  public data class Object(val value: Map<String, JSONValue>) : JSONValue
}

public sealed interface NativeResult {
  public data object Void : NativeResult
  public data class Number(val value: Double) : NativeResult
  public data class Bool(val value: Boolean) : NativeResult
  public data class Text(val value: String) : NativeResult
  public class Bytes(public val value: ByteArray) : NativeResult
}

public interface NativeRecord {
  public fun write(w: NativeWriter)
}

public class NativeReader(private val buffer: ByteBuffer) {
  init {
    buffer.order(ByteOrder.LITTLE_ENDIAN)
    buffer.position(0)
  }

  private fun need(size: Int) {
    if (buffer.remaining() < size) throw DOMException.data("the arguments ended early")
  }

  public fun u8(): Int {
    need(1)
    return buffer.get().toInt() and 0xff
  }

  public fun bool(): Boolean = u8() != 0

  private fun u32(): Int {
    need(4)
    return buffer.getInt()
  }

  public fun int(): Int = u32()

  public fun i64(): Long {
    need(8)
    return buffer.getLong()
  }

  public fun f64(): Double {
    need(8)
    return buffer.getDouble()
  }

  public fun string(): String {
    val count = u32()
    need(count * 2)
    val chars = CharArray(count)
    for (index in 0 until count) chars[index] = buffer.getChar()
    return String(chars)
  }

  public fun buffer(): ByteArray {
    val count = u32()
    need(count)
    val out = ByteArray(count)
    buffer.get(out)
    return out
  }

  public fun date(): java.util.Date = java.util.Date(f64().toLong())

  public fun url(): java.net.URI = java.net.URI(string())

  public fun <T> array(item: NativeReader.() -> T): List<T> = List(u32()) { item() }

  public fun <T> map(item: NativeReader.() -> T): Map<String, T> {
    val count = u32()
    val out = LinkedHashMap<String, T>(count)
    repeat(count) {
      val key = string()
      out[key] = item()
    }
    return out
  }

  public fun <T> optional(item: NativeReader.() -> T): T? = if (u8() == 0) null else item()

  public fun json(): JSONValue =
    when (u8()) {
      0 -> JSONValue.Null
      1 -> JSONValue.Bool(false)
      2 -> JSONValue.Bool(true)
      3 -> JSONValue.Number(f64())
      4 -> JSONValue.Text(string())
      5 -> JSONValue.List(array { json() })
      6 -> JSONValue.Object(map { json() })
      else -> throw DOMException.data("unknown JSON tag")
    }

  public fun unsupported(): Nothing = throw DOMException.notSupported("this release can't pass that type")
}

public class NativeWriter {
  private var buffer: ByteBuffer = ByteBuffer.allocate(256).order(ByteOrder.LITTLE_ENDIAN)

  private fun room(size: Int) {
    if (buffer.remaining() >= size) return
    val next = ByteBuffer.allocate(maxOf(buffer.capacity() * 2, buffer.position() + size)).order(ByteOrder.LITTLE_ENDIAN)
    buffer.flip()
    next.put(buffer)
    buffer = next
  }

  public fun bytes(): ByteArray = buffer.array().copyOf(buffer.position())

  public fun u8(value: Int) {
    room(1)
    buffer.put(value.toByte())
  }

  public fun bool(value: Boolean): Unit = u8(if (value) 1 else 0)

  private fun u32(value: Int) {
    room(4)
    buffer.putInt(value)
  }

  public fun int(value: Int): Unit = u32(value)

  public fun i64(value: Long) {
    room(8)
    buffer.putLong(value)
  }

  public fun f64(value: Double) {
    room(8)
    buffer.putDouble(value)
  }

  public fun string(value: String) {
    u32(value.length)
    room(value.length * 2)
    for (char in value) buffer.putChar(char)
  }

  public fun buffer(value: ByteArray) {
    u32(value.size)
    room(value.size)
    buffer.put(value)
  }

  public fun date(value: java.util.Date): Unit = f64(value.time.toDouble())

  public fun url(value: java.net.URI): Unit = string(value.toString())

  public fun <T> array(values: List<T>, item: NativeWriter.(T) -> Unit) {
    u32(values.size)
    for (value in values) item(value)
  }

  public fun <T> map(values: Map<String, T>, item: NativeWriter.(T) -> Unit) {
    u32(values.size)
    for ((key, value) in values) {
      string(key)
      item(value)
    }
  }

  public fun <T : Any> optional(value: T?, item: NativeWriter.(T) -> Unit) {
    if (value == null) {
      u8(0)
      return
    }
    u8(1)
    item(value)
  }

  public fun json(value: JSONValue) {
    when (value) {
      JSONValue.Null -> u8(0)
      is JSONValue.Bool -> u8(if (value.value) 2 else 1)
      is JSONValue.Number -> {
        u8(3)
        f64(value.value)
      }
      is JSONValue.Text -> {
        u8(4)
        string(value.value)
      }
      is JSONValue.List -> {
        u8(5)
        array(value.value) { json(it) }
      }
      is JSONValue.Object -> {
        u8(6)
        map(value.value) { json(it) }
      }
    }
  }

  public fun unsupported(): Nothing = throw DOMException.notSupported("this release can't pass that type")
}

public abstract class NativeModule(public val nativeName: String, public val nativeHash: String) {
  internal var modules: NativeModules? = null
  internal var base = 0

  public val context: Context
    get() = modules?.view?.context ?: error("$nativeName is not attached to an app")

  public val activity: Activity?
    get() = modules?.view?.natives?.activity

  public abstract val nativeSignatures: Array<String>

  @Keep
  public open fun nativeObserve(slot: Int, active: Boolean) {}

  protected fun nativeReader(): NativeReader =
    NativeReader(modules?.scratch ?: throw DOMException.invalidState("$nativeName has no arguments buffer"))

  protected fun nativeEmit(slot: Int, writer: NativeWriter?) {
    modules?.emit(base + slot, writer?.bytes())
  }

  protected fun nativeLaunch(call: Double, body: suspend () -> NativeResult) {
    modules?.launch(call, body)
  }

  protected fun nativeFailed(error: Throwable) {
    Log.e(TAG, "$nativeName failed to encode an event", error)
  }
}

internal class NativeModules(val view: SvelteNativeView, private val settle: (Double, Boolean, NativeResult?, String, String) -> Unit, private val emit: (Int, ByteArray?) -> ByteArray?) {
  companion object {
    val registered = LinkedHashMap<String, () -> NativeModule>()
  }

  private var scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
  private val modules = HashMap<String, NativeModule>()
  private var next = 0
  var scratch: ByteBuffer? = null

  fun bind(name: String, hash: String): Int {
    modules[name]?.let { return if (it.nativeHash == hash) it.base else -2 }
    val module = registered[name]?.invoke() ?: return -1
    if (module.nativeHash != hash) return -2
    module.modules = this
    module.base = next
    next += module.nativeSignatures.size
    modules[name] = module
    return module.base
  }

  fun moduleOf(name: String): NativeModule? = modules[name]

  fun emit(id: Int, data: ByteArray?): ByteArray? = emit.invoke(id, data)

  fun launch(call: Double, body: suspend () -> NativeResult) {
    scope.launch {
      val outcome = runCatching { body() }
      outcome.fold(
        { settle(call, true, it, "", "") },
        { settle(call, false, null, DOMException.nameOf(it), DOMException.messageOf(it)) },
      )
    }
  }

  fun reset() {
    scope.cancel()
    scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    for (module in modules.values) module.modules = null
    modules.clear()
    next = 0
    scratch = null
  }
}

public fun registerNativeModules(vararg modules: Pair<String, () -> NativeModule>) {
  NativeModules.registered.putAll(modules)
}

public fun <T : Enum<T>> nativeEnum(entries: List<T>, index: Int): T =
  entries.getOrNull(index) ?: throw DOMException.data("${entries.firstOrNull()?.javaClass?.simpleName ?: "the enum"} has no case $index")
