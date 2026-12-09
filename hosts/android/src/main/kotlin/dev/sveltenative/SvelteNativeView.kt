package dev.sveltenative

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Rect
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import android.util.Base64
import android.view.Choreographer
import android.view.MotionEvent
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.ViewTreeObserver
import android.view.WindowManager
import android.view.inputmethod.InputMethodManager
import androidx.core.graphics.ColorUtils
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import java.io.ByteArrayOutputStream
import kotlin.math.ceil
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.roundToInt

class SvelteNativeView @JvmOverloads constructor(context: Context, origin: String = context.packageName) :
  ViewGroup(context) {
  internal val density = resources.displayMetrics.density
  internal val typesetter = Typesetter(density)
  private val host = NativeHost(this)
  private val storage = Storage.of(context, origin)
  private val views = HashMap<Int, NodeView>()
  private val pendingScrolls = LinkedHashSet<ScrollBox>()
  private val viewport = createScroll(0)
  private val touchSlop = ViewConfiguration.get(context).scaledTouchSlop
  private val keyboard = context.getSystemService(InputMethodManager::class.java)
  private var generation = 0
  private var pressed = NodeView.NONE
  private var downX = 0f
  private var downY = 0f
  private var touching = false
  private var lastFling = 0L
  private var applying = false
  private var quiet = false
  private var programmatic = false
  private var pendingFocus = NodeView.NONE
  private var framePosted = false
  private var frameWanted = false
  private var keyboardInset = 0
  private var safeArea = FloatArray(4)
  private var viewportWidth = -1
  private var viewportHeight = -1
  private var canvasColor = Color.WHITE
  var onSend: ((String) -> Unit)? = null
  var onReload: (() -> Unit)? = null
  var preferredDark: Boolean? = null
  var preferredFontScale: Float? = null

  private val frameCallback = Choreographer.FrameCallback(::frame)
  private val focusListener =
    ViewTreeObserver.OnGlobalFocusChangeListener { old, new ->
      if (quiet || applying) return@OnGlobalFocusChangeListener
      when {
        new is TextField -> host.focused(new.nodeId)
        old is TextField -> host.focused(NodeView.NONE)
      }
    }

  init {
    setBackgroundColor(Color.WHITE)
    clipChildren = false
    isMotionEventSplittingEnabled = false
    isFocusable = true
    isFocusableInTouchMode = true
    addView(viewport)
    ViewCompat.setOnApplyWindowInsetsListener(this) { _, insets ->
      applyInsets(insets)
      insets
    }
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

  fun destroy() {
    Choreographer.getInstance().removeFrameCallback(frameCallback)
    host.destroy()
    storage.flush()
  }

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

  internal fun attribute(id: Int, name: String): String? = host.attribute(id, name)

  internal fun input(id: Int, value: String): String? = host.input(id, value)

  internal fun key(id: Int, key: String): Boolean = host.key(id, key)

  internal fun storageLoad(): String = storage.load()

  internal fun storageSet(key: String, value: String?) = storage.set(key, value)

  internal fun storageClear() = storage.clear()

  internal fun createScroll(id: Int) = ScrollBox(context, id, ::scrolled)

  internal fun forgetScroll(box: ScrollBox) {
    pendingScrolls.remove(box)
  }

  internal fun apply(frame: IntArray, count: Int, texts: Array<String?>, families: Array<String?>, tags: Array<String?>) {
    applying = true
    try {
      place(frame, count, texts, families, tags)
    } finally {
      applying = false
    }
    if (pendingFocus != NodeView.NONE) focus(pendingFocus)
  }

  private fun place(frame: IntArray, count: Int, texts: Array<String?>, families: Array<String?>, tags: Array<String?>) {
    generation++
    val cursors = HashMap<ViewGroup, Int>()
    for (index in 0 until count) {
      val at = index * NodeView.STRIDE
      val id = frame[at]
      val view = views.getOrPut(id) { NodeView(context, id, this) }
      val parentNode = views[frame[at + 1]]
      val parent: ViewGroup = parentNode?.container ?: viewport.content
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
      view.scroll?.let(::forgetScroll)
      views.remove(view.nodeId)
    }
    for (view in views.values) updateAccessibility(view)
    placeViewport()
    updateBars()
  }

  private fun placeViewport() {
    if (viewportWidth < 0) return
    val html = views[0]
    val axes = html?.scrollAxes ?: 0
    fun extent(viewport: Int, frameEnd: Int, origin: Float, content: Float, axis: Int) =
      if (html == null || axes and axis == 0) viewport else max(viewport, max(frameEnd, ceil((origin + content) * density).toInt()))
    viewport.place(
      0,
      0,
      viewportWidth,
      viewportHeight,
      extent(viewportWidth, html?.frameRight ?: 0, html?.absoluteX ?: 0f, html?.contentWidth ?: 0f, NodeView.HORIZONTAL),
      extent(viewportHeight, html?.frameBottom ?: 0, html?.absoluteY ?: 0f, html?.contentHeight ?: 0f, NodeView.VERTICAL),
    )
  }

  private fun updateBars() {
    val base = if (views[0]?.isDark == true) DARK_CANVAS else Color.WHITE
    val propagated =
      listOf(views[0], views[1]).firstNotNullOfOrNull { view -> view?.fillColor?.takeIf { it ushr 24 != 0 } }
    val canvas = propagated?.let { ColorUtils.compositeColors(it, base) } ?: base
    if (canvasColor != canvas) {
      canvasColor = canvas
      setBackgroundColor(canvas)
    }
    val window = (context as? Activity)?.window ?: return
    val isLight = Color.luminance(canvas) > 0.5f
    val controller = WindowCompat.getInsetsController(window, this)
    if (controller.isAppearanceLightStatusBars != isLight) controller.isAppearanceLightStatusBars = isLight
    if (controller.isAppearanceLightNavigationBars != isLight) controller.isAppearanceLightNavigationBars = isLight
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
    val importance =
      if (label != null || view.isToggle) IMPORTANT_FOR_ACCESSIBILITY_YES else IMPORTANT_FOR_ACCESSIBILITY_NO
    if (view.importantForAccessibility != importance) view.importantForAccessibility = importance
  }

  @SuppressLint("ClickableViewAccessibility")
  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    val x = event.x / density
    val y = event.y / density
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        touching = true
        downX = event.x
        downY = event.y
        val isFlingStop = SystemClock.uptimeMillis() - lastFling < FLING_GRACE
        pressed = if (isFlingStop) NodeView.NONE else host.hitTest(x, y)
        if (pressed != NodeView.NONE) {
          host.press(pressed)
          host.draw()
        }
      }
      MotionEvent.ACTION_MOVE ->
        if (pressed != NodeView.NONE && hypot(event.x - downX, event.y - downY) > touchSlop) release()
      MotionEvent.ACTION_POINTER_DOWN, MotionEvent.ACTION_CANCEL -> if (pressed != NodeView.NONE) release()
    }
    super.dispatchTouchEvent(event)
    val action = event.actionMasked
    if (action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_CANCEL) touching = false
    if (action == MotionEvent.ACTION_UP && pressed != NodeView.NONE) {
      val target = pressed
      release()
      if (contains(target, host.hitTest(x, y))) activate(target)
    }
    return true
  }

  private fun activate(target: Int) {
    val field = views[target]?.field
    if (field != null && !field.isFocused && field.isEnabled) {
      field.requestFocus()
      showKeyboard(field)
    }
    click(target)
  }

  private fun release() {
    pressed = NodeView.NONE
    host.press(NodeView.NONE)
    host.draw()
  }

  private fun contains(ancestor: Int, id: Int): Boolean =
    generateSequence(views[id]) { views[it.parentId] }.any { it.nodeId == ancestor }

  internal fun focus(id: Int) {
    val field = views[id]?.field
    if (field == null) {
      pendingFocus = id
      return
    }
    pendingFocus = NodeView.NONE
    if (!field.isFocused) silently { field.requestFocus() }
    showKeyboard(field)
  }

  internal fun blur(id: Int) {
    if (pendingFocus == id) pendingFocus = NodeView.NONE
    val field = views[id]?.field ?: return
    if (!field.isFocused) return
    silently { field.clearFocus() }
    keyboard.hideSoftInputFromWindow(windowToken, 0)
  }

  internal fun type(id: Int, text: String) {
    val field = views[id]?.field ?: return
    if (!field.isFocused) {
      field.requestFocus()
      showKeyboard(field)
    }
    field.type(text)
  }

  internal fun scrollTo(id: Int, x: Float, y: Float) {
    val box = box(id) ?: return
    scripted { box.scrollToOffset((x * density).roundToInt(), (y * density).roundToInt()) }
  }

  internal fun scrollBy(id: Int, dx: Float, dy: Float) {
    val box = box(id) ?: return
    scripted { box.scrollByOffset((dx * density).roundToInt(), (dy * density).roundToInt()) }
    pendingScrolls.remove(box)
    report(box)
  }

  private fun box(id: Int): ScrollBox? = if (id == 0) viewport else views[id]?.scroll

  private fun silently(body: () -> Unit) {
    quiet = true
    try {
      body()
    } finally {
      quiet = false
    }
  }

  private fun scripted(body: () -> Unit) {
    programmatic = true
    try {
      body()
    } finally {
      programmatic = false
    }
  }

  private fun showKeyboard(field: TextField) {
    if (!field.showSoftInputOnFocus) return
    if (!keyboard.showSoftInput(field, 0)) field.post { if (field.isFocused) keyboard.showSoftInput(field, 0) }
  }

  private fun scrolled(box: ScrollBox) {
    host.setScroll(box.nodeId, box.offsetX / density, box.offsetY / density)
    if (!touching && !programmatic) lastFling = SystemClock.uptimeMillis()
    pendingScrolls.add(box)
    postFrame()
  }

  private fun report(box: ScrollBox) {
    val x = box.offsetX / density
    val y = box.offsetY / density
    host.setScroll(box.nodeId, x, y)
    if (x == box.reportedX && y == box.reportedY) return
    box.reportedX = x
    box.reportedY = y
    host.scrolled(box.nodeId, x, y)
  }

  internal fun requestFrame() {
    frameWanted = true
    postFrame()
  }

  private fun postFrame() {
    if (framePosted) return
    framePosted = true
    Choreographer.getInstance().postFrameCallback(frameCallback)
  }

  private fun frame(nanos: Long) {
    framePosted = false
    val boxes = pendingScrolls.toList()
    pendingScrolls.clear()
    for (box in boxes) report(box)
    if (frameWanted) {
      frameWanted = false
      host.frame(nanos)
    }
  }

  private fun applyInsets(insets: WindowInsetsCompat) {
    val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
    val next = floatArrayOf(bars.top / density, bars.right / density, bars.bottom / density, bars.left / density)
    if (!next.contentEquals(safeArea)) {
      safeArea = next
      if (viewportWidth >= 0) {
        updateEnv(viewportWidth, viewportHeight)
        host.draw()
      }
    }
    val ime = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
    if (ime == keyboardInset) return
    keyboardInset = ime
    viewport.setPadding(0, 0, 0, ime)
    if (ime > 0) post(::revealFocused)
  }

  private fun revealFocused() {
    val node = (findFocus() as? TextField)?.parent as? NodeView ?: return
    scripted { node.requestRectangleOnScreen(Rect(0, 0, node.width, node.height), true) }
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    viewTreeObserver.addOnGlobalFocusChangeListener(focusListener)
    val window = (context as? Activity)?.window ?: return
    WindowCompat.setDecorFitsSystemWindows(window, false)
    @Suppress("DEPRECATION")
    window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
    @Suppress("DEPRECATION")
    window.statusBarColor = Color.TRANSPARENT
    @Suppress("DEPRECATION")
    window.navigationBarColor = Color.TRANSPARENT
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      window.isStatusBarContrastEnforced = false
      window.isNavigationBarContrastEnforced = false
    }
    window.attributes =
      window.attributes.apply {
        layoutInDisplayCutoutMode =
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
          } else {
            WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
          }
      }
    ViewCompat.requestApplyInsets(this)
  }

  override fun onDetachedFromWindow() {
    viewTreeObserver.removeOnGlobalFocusChangeListener(focusListener)
    super.onDetachedFromWindow()
  }

  override fun onWindowVisibilityChanged(visibility: Int) {
    super.onWindowVisibilityChanged(visibility)
    if (visibility != VISIBLE) storage.flush()
  }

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
    val width = MeasureSpec.getSize(widthMeasureSpec)
    val height = MeasureSpec.getSize(heightMeasureSpec)
    setMeasuredDimension(width, height)
    viewport.measure(
      MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY),
      MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY),
    )
  }

  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
    viewport.layout(0, 0, r - l, b - t)
  }

  private fun updateEnv(width: Int, height: Int) {
    viewportWidth = width
    viewportHeight = height
    val configuration = resources.configuration
    val dark =
      preferredDark ?: (configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES)
    val reducedMotion =
      Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
    host.setEnv(width / density, height / density, preferredFontScale ?: configuration.fontScale, dark, reducedMotion, safeArea)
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

  private companion object {
    const val FLING_GRACE = 100L
    const val DARK_CANVAS = 0xFF121212.toInt()
  }
}
