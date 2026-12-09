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

  fun setEnv(width: Float, height: Float, fontScale: Float, dark: Boolean, reducedMotion: Boolean) =
    nativeSetEnv(handle, width, height, fontScale, dark, reducedMotion)

  fun run(assets: AssetManager, path: String) = nativeRun(handle, assets, path)

  fun evaluate(source: String, url: String) = nativeEvaluate(handle, source.toByteArray(), url)

  fun receive(text: String) = nativeReceive(handle, text)

  fun draw() = nativeRender(handle)

  fun hitTest(x: Float, y: Float): Int = nativeHitTest(handle, x, y)

  fun press(id: Int) = nativePress(handle, id)

  fun dispatch(id: Int, type: String): Boolean = nativeDispatch(handle, id, type)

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

  private external fun nativeCreate(measured: FloatArray, name: String): Long
  private external fun nativeSetEnv(
    handle: Long,
    width: Float,
    height: Float,
    fontScale: Float,
    dark: Boolean,
    reducedMotion: Boolean,
  )
  private external fun nativeRun(handle: Long, assets: AssetManager, path: String)
  private external fun nativeEvaluate(handle: Long, source: ByteArray, url: String)
  private external fun nativeReceive(handle: Long, text: String)
  private external fun nativeRender(handle: Long)
  private external fun nativeHitTest(handle: Long, x: Float, y: Float): Int
  private external fun nativePress(handle: Long, id: Int)
  private external fun nativeDispatch(handle: Long, id: Int, type: String): Boolean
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
