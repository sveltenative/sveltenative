package dev.sveltenative

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import android.util.Base64
import android.view.MotionEvent
import android.view.ViewGroup
import java.io.ByteArrayOutputStream

class SvelteNativeView(context: Context) : ViewGroup(context) {
  internal val density = resources.displayMetrics.density
  internal val typesetter = Typesetter(density)
  private val host = NativeHost(this)
  private val views = HashMap<Int, NodeView>()
  private var generation = 0
  private var pressed = NodeView.NONE
  private var viewportWidth = -1
  private var viewportHeight = -1
  var onSend: ((String) -> Unit)? = null
  var onReload: (() -> Unit)? = null
  var preferredDark: Boolean? = null
  var preferredFontScale: Float? = null

  init {
    setBackgroundColor(Color.WHITE)
    clipChildren = false
    isMotionEventSplittingEnabled = false
  }

  fun run(asset: String = "main.hbc") {
    prepare()
    host.run(context.assets, asset)
  }

  fun evaluate(source: String, url: String) {
    prepare()
    host.evaluate(source, url)
  }

  fun receive(text: String) = host.receive(text)

  fun destroy() = host.destroy()

  private fun prepare() {
    val (width, height) = windowSize()
    updateEnv(width, height)
  }

  internal fun screenshot(): String {
    val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    draw(Canvas(bitmap))
    val out = ByteArrayOutputStream()
    bitmap.compress(Bitmap.CompressFormat.PNG, 100, out)
    bitmap.recycle()
    return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
  }

  internal fun tap(x: Float, y: Float) {
    val time = SystemClock.uptimeMillis()
    for (action in listOf(MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP)) {
      val event = MotionEvent.obtain(time, time, action, x * density, y * density, 0)
      dispatchTouchEvent(event)
      event.recycle()
    }
  }

  internal fun prefer(dark: Boolean?, fontScale: Float?) {
    preferredDark = dark ?: preferredDark
    preferredFontScale = fontScale ?: preferredFontScale
    if (viewportWidth < 0) return
    updateEnv(viewportWidth, viewportHeight)
    host.draw()
  }

  internal fun click(id: Int): Boolean = host.dispatch(id, "click")

  internal fun apply(frame: IntArray, count: Int, texts: Array<String?>, families: Array<String?>, tags: Array<String?>) {
    generation++
    val cursors = HashMap<ViewGroup, Int>()
    for (index in 0 until count) {
      val at = index * NodeView.STRIDE
      val id = frame[at]
      val view = views.getOrPut(id) { NodeView(context, id, this) }
      val parentNode = views[frame[at + 1]]
      val parent: ViewGroup = parentNode ?: this
      view.update(frame, at, texts[index], families[index], tags[index], parentNode)
      view.generation = generation
      val position = cursors[parent] ?: 0
      cursors[parent] = position + 1
      if (view.parent !== parent || parent.getChildAt(position) !== view) {
        (view.parent as? ViewGroup)?.removeView(view)
        parent.addView(view, position)
      }
    }
    val stale = views.values.filter { it.generation != generation }
    for (view in stale) {
      (view.parent as? ViewGroup)?.removeView(view)
      views.remove(view.nodeId)
    }
    for (view in views.values) updateAccessibility(view)
  }

  private fun updateAccessibility(view: NodeView) {
    val inButton = generateSequence(views[view.parentId]) { views[it.parentId] }.any { it.isButton }
    val label =
      when {
        view.isButton -> view.label()
        view.text != null && !inButton -> view.text
        else -> null
      }
    if (view.contentDescription?.toString() != label) view.contentDescription = label
    val importance = if (label != null) IMPORTANT_FOR_ACCESSIBILITY_YES else IMPORTANT_FOR_ACCESSIBILITY_NO
    if (view.importantForAccessibility != importance) view.importantForAccessibility = importance
  }

  @SuppressLint("ClickableViewAccessibility")
  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    val x = event.x / density
    val y = event.y / density
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        pressed = host.hitTest(x, y)
        if (pressed != NodeView.NONE) {
          host.press(pressed)
          host.draw()
        }
      }
      MotionEvent.ACTION_UP -> {
        val target = pressed
        if (target == NodeView.NONE) return true
        release()
        if (contains(target, host.hitTest(x, y))) click(target)
      }
      MotionEvent.ACTION_CANCEL -> if (pressed != NodeView.NONE) release()
    }
    return true
  }

  private fun release() {
    pressed = NodeView.NONE
    host.press(NodeView.NONE)
    host.draw()
  }

  private fun contains(ancestor: Int, id: Int): Boolean =
    generateSequence(views[id]) { views[it.parentId] }.any { it.nodeId == ancestor }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    if (w == viewportWidth && h == viewportHeight) return
    updateEnv(w, h)
    host.draw()
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    if (viewportWidth < 0) return
    updateEnv(viewportWidth, viewportHeight)
    host.draw()
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    setMeasuredDimension(MeasureSpec.getSize(widthMeasureSpec), MeasureSpec.getSize(heightMeasureSpec))
    for (index in 0 until childCount) {
      val child = getChildAt(index) as NodeView
      child.measure(
        MeasureSpec.makeMeasureSpec(child.frameRight - child.frameLeft, MeasureSpec.EXACTLY),
        MeasureSpec.makeMeasureSpec(child.frameBottom - child.frameTop, MeasureSpec.EXACTLY),
      )
    }
  }

  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
    for (index in 0 until childCount) {
      val child = getChildAt(index) as NodeView
      child.layout(child.frameLeft, child.frameTop, child.frameRight, child.frameBottom)
    }
  }

  private fun updateEnv(width: Int, height: Int) {
    viewportWidth = width
    viewportHeight = height
    val configuration = resources.configuration
    val dark =
      preferredDark ?: (configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES)
    val reducedMotion =
      Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
    host.setEnv(width / density, height / density, preferredFontScale ?: configuration.fontScale, dark, reducedMotion)
  }

  private fun windowSize(): Pair<Int, Int> {
    if (width > 0 && height > 0) return width to height
    val activity = context as? Activity
    if (activity != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      val bounds = activity.windowManager.currentWindowMetrics.bounds
      return bounds.width() to bounds.height()
    }
    val metrics = resources.displayMetrics
    return metrics.widthPixels to metrics.heightPixels
  }
}

