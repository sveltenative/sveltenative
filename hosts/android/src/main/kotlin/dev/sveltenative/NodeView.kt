package dev.sveltenative

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.os.Bundle
import android.view.ViewGroup
import android.view.accessibility.AccessibilityNodeInfo
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

@SuppressLint("ViewConstructor")
internal class NodeView(context: Context, val nodeId: Int, private val root: SvelteNativeView) : ViewGroup(context) {
  var parentId = NONE
  var generation = 0
  var absoluteX = 0f
  var absoluteY = 0f
  var frameLeft = 0
  var frameTop = 0
  var frameRight = 0
  var frameBottom = 0
  var text: String? = null
    private set
  var flags = 0
    private set

  private var boxWidth = 0f
  private var boxHeight = 0f
  var fillColor = 0
    private set
  private val borderWidth = FloatArray(4)
  private val borderColor = IntArray(4)
  private val radius = FloatArray(4)
  private val padding = FloatArray(4)
  private var color = 0
  private var family = ""
  private var fontSize = 0f
  private var fontWeight = 400
  private var letterSpacing = 0f
  private var lineHeight = -1f
  private var textAlign = 0
  private val fill = Paint(Paint.ANTI_ALIAS_FLAG)

  private var tag: String? = null
  val isButton get() = tag == "button"
  val isDisabled get() = flags and DISABLED != 0

  init {
    setWillNotDraw(false)
    clipChildren = false
    clipToPadding = false
  }

  fun update(frame: IntArray, at: Int, text: String?, family: String?, tag: String?, parent: NodeView?) {
    val density = root.density
    parentId = frame[at + 1]
    boxWidth = Float.fromBits(frame[at + 4])
    boxHeight = Float.fromBits(frame[at + 5])
    absoluteX = (parent?.absoluteX ?: 0f) + Float.fromBits(frame[at + 2])
    absoluteY = (parent?.absoluteY ?: 0f) + Float.fromBits(frame[at + 3])
    val parentLeft = ((parent?.absoluteX ?: 0f) * density).roundToInt()
    val parentTop = ((parent?.absoluteY ?: 0f) * density).roundToInt()
    frameLeft = (absoluteX * density).roundToInt() - parentLeft
    frameTop = (absoluteY * density).roundToInt() - parentTop
    frameRight = ((absoluteX + boxWidth) * density).roundToInt() - parentLeft
    frameBottom = ((absoluteY + boxHeight) * density).roundToInt() - parentTop
    flags = frame[at + 6]
    alpha = Float.fromBits(frame[at + 7])
    fillColor = frame[at + 8]
    for (side in 0 until 4) {
      borderWidth[side] = Float.fromBits(frame[at + 9 + side])
      borderColor[side] = frame[at + 13 + side]
      radius[side] = Float.fromBits(frame[at + 17 + side])
      padding[side] = Float.fromBits(frame[at + 27 + side])
    }
    color = frame[at + 21]
    fontSize = Float.fromBits(frame[at + 22])
    fontWeight = frame[at + 23]
    letterSpacing = Float.fromBits(frame[at + 24])
    lineHeight = Float.fromBits(frame[at + 25])
    textAlign = frame[at + 26]
    this.text = text
    this.family = family ?: ""
    this.tag = tag
    measure(
      MeasureSpec.makeMeasureSpec(frameRight - frameLeft, MeasureSpec.EXACTLY),
      MeasureSpec.makeMeasureSpec(frameBottom - frameTop, MeasureSpec.EXACTLY),
    )
    layout(frameLeft, frameTop, frameRight, frameBottom)
    invalidate()
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    setMeasuredDimension(frameRight - frameLeft, frameBottom - frameTop)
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

  override fun onDraw(canvas: Canvas) {
    if (flags and VISIBLE == 0) return
    val w = (frameRight - frameLeft).toFloat()
    val h = (frameBottom - frameTop).toFloat()
    val border = borders()
    val outer = outerRadii(w, h)
    if (fillColor ushr 24 != 0) {
      fill.color = fillColor
      if (outer.all { it == 0f }) canvas.drawRect(0f, 0f, w, h, fill) else canvas.drawPath(roundRect(0f, 0f, w, h, outer), fill)
    }
    if (border.any { it > 0f }) drawBorder(canvas, w, h, border, outer)
    text?.let { drawText(canvas, it) }
  }

  override fun dispatchDraw(canvas: Canvas) {
    if (flags and CLIPS == 0) return super.dispatchDraw(canvas)
    val w = (frameRight - frameLeft).toFloat()
    val h = (frameBottom - frameTop).toFloat()
    val border = borders()
    canvas.save()
    canvas.clipPath(
      roundRect(border[3], border[0], w - border[1], h - border[2], innerRadii(outerRadii(w, h), border)),
    )
    super.dispatchDraw(canvas)
    canvas.restore()
  }

  private fun borders(): FloatArray =
    FloatArray(4) { side ->
      val value = borderWidth[side] * root.density
      if (value <= 0f) 0f else max(1f, floor(value))
    }

  private fun outerRadii(w: Float, h: Float): FloatArray {
    val r = FloatArray(4) { radius[it] * root.density }
    fun ratio(length: Float, sum: Float) = if (sum > 0f) length / sum else 1f
    val scale = minOf(1f, ratio(w, r[0] + r[1]), ratio(w, r[3] + r[2]), ratio(h, r[0] + r[3]), ratio(h, r[1] + r[2]))
    return floatArrayOf(r[0], r[0], r[1], r[1], r[2], r[2], r[3], r[3]).also { radii ->
      for (index in radii.indices) radii[index] *= scale
    }
  }

  private fun innerRadii(outer: FloatArray, border: FloatArray): FloatArray =
    floatArrayOf(
      max(0f, outer[0] - border[3]),
      max(0f, outer[1] - border[0]),
      max(0f, outer[2] - border[1]),
      max(0f, outer[3] - border[0]),
      max(0f, outer[4] - border[1]),
      max(0f, outer[5] - border[2]),
      max(0f, outer[6] - border[3]),
      max(0f, outer[7] - border[2]),
    )

  private fun roundRect(l: Float, t: Float, r: Float, b: Float, radii: FloatArray) =
    Path().apply { addRoundRect(l, t, max(l, r), max(t, b), radii, Path.Direction.CW) }

  private fun drawBorder(canvas: Canvas, w: Float, h: Float, border: FloatArray, outer: FloatArray) {
    val (top, right, bottom, left) = border.toList()
    val ring = roundRect(0f, 0f, w, h, outer)
    ring.op(roundRect(left, top, w - right, h - bottom, innerRadii(outer, border)), Path.Op.DIFFERENCE)
    if (borderColor.all { it == borderColor[0] }) {
      if (borderColor[0] ushr 24 == 0) return
      fill.color = borderColor[0]
      canvas.drawPath(ring, fill)
      return
    }
    val sides =
      arrayOf(
        floatArrayOf(0f, 0f, w, 0f, w - right, top, left, top),
        floatArrayOf(w, 0f, w, h, w - right, h - bottom, w - right, top),
        floatArrayOf(w, h, 0f, h, left, h - bottom, w - right, h - bottom),
        floatArrayOf(0f, h, 0f, 0f, left, top, left, h - bottom),
      )
    for (side in 0 until 4) {
      if (border[side] == 0f || borderColor[side] ushr 24 == 0) continue
      val points = sides[side]
      val trapezoid =
        Path().apply {
          moveTo(points[0], points[1])
          lineTo(points[2], points[3])
          lineTo(points[4], points[5])
          lineTo(points[6], points[7])
          close()
        }
      trapezoid.op(ring, Path.Op.INTERSECT)
      fill.color = borderColor[side]
      canvas.drawPath(trapezoid, fill)
    }
  }

  private fun drawText(canvas: Canvas, text: String) {
    val density = root.density
    val paint = root.typesetter.paint(family, fontSize, fontWeight, flags and ITALIC != 0, letterSpacing)
    val left = (borderWidth[3] + padding[3]) * density
    val top = (borderWidth[0] + padding[0]) * density
    val contentWidth = (boxWidth - borderWidth[1] - borderWidth[3] - padding[1] - padding[3]) * density
    val block = root.typesetter.layout(text, paint, lineHeight, contentWidth.takeIf { flags and WRAPS != 0 })
    paint.color = color
    for ((index, line) in block.lines.withIndex()) {
      val x =
        when (textAlign) {
          1 -> left + (contentWidth - line.width) / 2
          2 -> left + contentWidth - line.width
          else -> left
        }
      canvas.drawText(text, line.start, line.end, x, top + index * block.lineHeight + block.baseline, paint)
    }
  }

  override fun getAccessibilityClassName(): CharSequence =
    when {
      isButton -> "android.widget.Button"
      text != null -> "android.widget.TextView"
      else -> "android.view.ViewGroup"
    }

  override fun onInitializeAccessibilityNodeInfo(info: AccessibilityNodeInfo) {
    super.onInitializeAccessibilityNodeInfo(info)
    if (!isButton) return
    info.isClickable = !isDisabled
    info.isEnabled = !isDisabled
    if (!isDisabled) info.addAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_CLICK)
  }

  override fun performAccessibilityAction(action: Int, arguments: Bundle?): Boolean {
    if (isButton && action == AccessibilityNodeInfo.ACTION_CLICK) return root.click(nodeId)
    return super.performAccessibilityAction(action, arguments)
  }

  fun label(): String {
    val out = StringBuilder()
    fun collect(view: NodeView) {
      view.text?.let(out::append)
      for (index in 0 until view.childCount) collect(view.getChildAt(index) as NodeView)
    }
    collect(this)
    return out.toString().trim()
  }

  companion object {
    const val NONE = -1
    const val STRIDE = 31
    const val VISIBLE = 1
    const val CLIPS = 1 shl 1
    const val ITALIC = 1 shl 2
    const val DISABLED = 1 shl 3
    const val WRAPS = 1 shl 4
  }
}
