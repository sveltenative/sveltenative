package dev.sveltenative

import android.content.res.AssetManager
import android.os.Build
import android.os.Handler
import android.os.Looper

internal class NativeHost(private val view: SvelteNativeView) {
  private val handler = Handler(Looper.getMainLooper())
  private val timers = HashMap<Int, Runnable>()
  private val measured = FloatArray(3)
  private var handle = nativeCreate(measured, deviceName)

  fun setEnv(width: Float, height: Float, fontScale: Float, dark: Boolean, reducedMotion: Boolean, safeArea: FloatArray) =
    nativeSetEnv(handle, width, height, fontScale, dark, reducedMotion, safeArea[0], safeArea[1], safeArea[2], safeArea[3])

  fun run(assets: AssetManager, path: String) = nativeRun(handle, assets, path)

  fun evaluate(source: String, url: String) = nativeEvaluate(handle, source.toByteArray(), url)

  fun receive(text: String) = nativeReceive(handle, text)

  fun draw() { if (handle != 0L) nativeRender(handle) }

  fun hitTest(x: Float, y: Float): Int = if (handle == 0L) NodeView.NONE else nativeHitTest(handle, x, y)

  fun press(id: Int) { if (handle != 0L) nativePress(handle, id) }

  fun dispatch(id: Int, type: String): Boolean = handle != 0L && nativeDispatch(handle, id, type)

  fun attribute(id: Int, name: String): String? = if (handle == 0L) null else nativeAttribute(handle, id, name)

  fun input(id: Int, value: String): String? = if (handle == 0L) null else nativeInput(handle, id, value)

  fun key(id: Int, key: String): Boolean = handle != 0L && nativeKey(handle, id, key)

  fun focused(id: Int) { if (handle != 0L) nativeFocused(handle, id) }

  fun setScroll(id: Int, x: Float, y: Float) { if (handle != 0L) nativeSetScroll(handle, id, x, y) }

  fun scrolled(id: Int, x: Float, y: Float) { if (handle != 0L) nativeScrolled(handle, id, x, y) }

  fun frame(nanos: Long) { if (handle != 0L) nativeFrame(handle, nanos) }

  fun destroy() {
    for (runnable in timers.values) handler.removeCallbacks(runnable)
    timers.clear()
    nativeDestroy(handle)
    handle = 0
  }

  fun measure(
    text: String,
    family: String,
    size: Float,
    weight: Int,
    italic: Boolean,
    letterSpacing: Float,
    lineHeight: Float,
    wraps: Boolean,
    maxWidth: Float,
    out: FloatArray,
  ) = view.typesetter.measure(text, family, size, weight, italic, letterSpacing, lineHeight, wraps, maxWidth, out)

  fun render(frame: IntArray, count: Int, texts: Array<String?>, families: Array<String?>, tags: Array<String?>) =
    view.apply(frame, count, texts, families, tags)

  fun scheduleTimer(id: Int, delay: Long) {
    val runnable = Runnable {
      timers.remove(id)
      nativeFireTimer(handle, id)
    }
    timers[id] = runnable
    handler.postDelayed(runnable, delay)
  }

  fun cancelTimer(id: Int) {
    timers.remove(id)?.let(handler::removeCallbacks)
  }

  fun screenshot(): String = view.screenshot()

  fun tap(x: Float, y: Float) = view.tap(x, y)

  fun prefer(dark: Int, fontScale: Float) =
    view.prefer(if (dark < 0) null else dark == 1, fontScale.takeUnless { it.isNaN() })

  fun send(text: String) {
    view.onSend?.invoke(text)
  }

  fun reload() {
    val reload = view.onReload ?: return
    handler.post(reload)
  }

  fun focus(id: Int) = view.focus(id)

  fun blur(id: Int) = view.blur(id)

  fun scrollTo(id: Int, x: Float, y: Float) = view.scrollTo(id, x, y)

  fun scrollBy(id: Int, dx: Float, dy: Float) = view.scrollBy(id, dx, dy)

  fun type(id: Int, text: String) = view.type(id, text)

  fun requestFrame() = view.requestFrame()

  fun storageLoad(): String = view.storageLoad()

  fun storageSet(key: String, value: String?) = view.storageSet(key, value)

  fun storageClear() = view.storageClear()

  private external fun nativeCreate(measured: FloatArray, name: String): Long
  private external fun nativeSetEnv(
    handle: Long,
    width: Float,
    height: Float,
    fontScale: Float,
    dark: Boolean,
    reducedMotion: Boolean,
    top: Float,
    right: Float,
    bottom: Float,
    left: Float,
  )
  private external fun nativeRun(handle: Long, assets: AssetManager, path: String)
  private external fun nativeEvaluate(handle: Long, source: ByteArray, url: String)
  private external fun nativeReceive(handle: Long, text: String)
  private external fun nativeRender(handle: Long)
  private external fun nativeHitTest(handle: Long, x: Float, y: Float): Int
  private external fun nativePress(handle: Long, id: Int)
  private external fun nativeDispatch(handle: Long, id: Int, type: String): Boolean
  private external fun nativeAttribute(handle: Long, id: Int, name: String): String?
  private external fun nativeInput(handle: Long, id: Int, value: String): String?
  private external fun nativeKey(handle: Long, id: Int, key: String): Boolean
  private external fun nativeFocused(handle: Long, id: Int)
  private external fun nativeSetScroll(handle: Long, id: Int, x: Float, y: Float)
  private external fun nativeScrolled(handle: Long, id: Int, x: Float, y: Float)
  private external fun nativeFrame(handle: Long, nanos: Long)
  private external fun nativeFireTimer(handle: Long, id: Int)
  private external fun nativeDestroy(handle: Long)

  companion object {
    init {
      System.loadLibrary("hermesvm")
      System.loadLibrary("sveltenative")
    }

    private val deviceName: String by lazy {
      val avd =
        runCatching {
          ProcessBuilder("getprop", "ro.boot.qemu.avd_name").start().inputStream.bufferedReader().use { it.readText().trim() }
        }.getOrDefault("")
      avd.ifEmpty { Build.MODEL }
    }
  }
}
