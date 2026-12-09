package dev.sveltenative

import android.graphics.BlendMode
import android.graphics.BlurMaskFilter
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.DashPathEffect
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffColorFilter
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.RenderEffect
import android.graphics.Shader
import android.graphics.SweepGradient
import android.os.Build
import androidx.annotation.RequiresApi
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

internal class Shadow(val x: Float, val y: Float, val blur: Float, val spread: Float, val color: Int, val inset: Boolean) {
  constructor(reader: SvgDrawing.Reader) :
    this(reader.float(), reader.float(), reader.float(), reader.float(), reader.color(), reader.int() == 1)
}

internal class Layer(reader: SvgDrawing.Reader) {
  val kind = reader.int()
  val tile = FloatArray(4) { reader.float() }
  val repeatX = reader.int() != NO_REPEAT
  val repeatY = reader.int() != NO_REPEAT
  val clip = reader.int()
  val geometry = FloatArray(9) { reader.float() }
  private val count = reader.int()
  val colors = IntArray(count)
  val offsets = FloatArray(count)

  init {
    for (index in 0 until count) {
      colors[index] = reader.color()
      offsets[index] = reader.float()
    }
  }

  fun shader(density: Float): Shader? {
    if (colors.size < 2) return null
    val g = FloatArray(geometry.size) { geometry[it] * if (it == ANGLE) 1f else density }
    return when (kind) {
      LINEAR -> LinearGradient(g[0], g[1], g[2], g[3], colors, offsets, Shader.TileMode.CLAMP)
      RADIAL ->
        RadialGradient(g[4], g[5], max(g[6], 1e-3f), colors, offsets, Shader.TileMode.CLAMP).apply {
          setLocalMatrix(Matrix().apply { setScale(1f, g[7] / max(g[6], 1e-3f), g[4], g[5]) })
        }
      CONIC ->
        SweepGradient(g[4], g[5], colors, offsets).apply {
          setLocalMatrix(Matrix().apply { setRotate(g[ANGLE] - 90f, g[4], g[5]) })
        }
      else -> null
    }
  }

  private companion object {
    const val NO_REPEAT = 3
    const val LINEAR = 2
    const val RADIAL = 3
    const val CONIC = 4
    const val ANGLE = 8
  }
}

internal class Filter(reader: SvgDrawing.Reader) {
  val kind = reader.int()
  val amount = reader.float()
  val shadow = Shadow(reader)
  val matrix = FloatArray(20) { reader.float() }.also { for (row in 0 until 4) it[row * 5 + 4] *= 255f }
}

internal class Effects(val key: Long, values: FloatArray) {
  val shadows: List<Shadow>
  val layers: List<Layer>
  val filters: List<Filter>

  init {
    val reader = SvgDrawing.Reader(values)
    shadows = List(reader.int()) { Shadow(reader) }
    layers = List(reader.int()) { Layer(reader) }
    filters = List(reader.int()) { Filter(reader) }
  }

  val opacity: Float get() = filters.filter { it.kind == OPACITY }.fold(1f) { alpha, filter -> alpha * min(1f, filter.amount) }

  fun colorFilter(): ColorMatrixColorFilter? {
    val matrices = filters.filter { it.kind !in setOf(BLUR, OPACITY, DROP_SHADOW) }
    if (matrices.isEmpty()) return null
    val combined = ColorMatrix()
    for (filter in matrices) combined.postConcat(ColorMatrix(filter.matrix))
    return ColorMatrixColorFilter(combined)
  }

  @RequiresApi(Build.VERSION_CODES.S)
  fun renderEffect(density: Float): RenderEffect? {
    var effect: RenderEffect? = null
    fun blurred(sigma: Float, input: RenderEffect?): RenderEffect? {
      if (sigma <= 0.5f) return input
      val radius = (sigma - 0.5f) / 0.57735f
      return if (input == null) {
        RenderEffect.createBlurEffect(radius, radius, Shader.TileMode.DECAL)
      } else {
        RenderEffect.createBlurEffect(radius, radius, input, Shader.TileMode.DECAL)
      }
    }
    fun colored(filter: android.graphics.ColorFilter, input: RenderEffect?): RenderEffect =
      if (input == null) RenderEffect.createColorFilterEffect(filter) else RenderEffect.createColorFilterEffect(filter, input)
    for (filter in filters) {
      effect =
        when (filter.kind) {
          OPACITY -> effect
          BLUR -> blurred(filter.amount * density, effect)
          DROP_SHADOW -> {
            val shadow = filter.shadow
            val base = effect ?: RenderEffect.createOffsetEffect(0f, 0f)
            val tinted = colored(PorterDuffColorFilter(shadow.color, PorterDuff.Mode.SRC_IN), base)
            val moved = RenderEffect.createOffsetEffect(shadow.x * density, shadow.y * density, blurred(shadow.blur * density, tinted) ?: tinted)
            RenderEffect.createBlendModeEffect(moved, base, BlendMode.SRC_OVER)
          }
          else -> colored(ColorMatrixColorFilter(filter.matrix), effect)
        }
    }
    return effect
  }

  companion object {
    val NONE = Effects(0L, FloatArray(3))
    const val BLUR = 0
    const val OPACITY = 6
    const val DROP_SHADOW = 9
  }
}

internal fun roundedPath(l: Float, t: Float, r: Float, b: Float, radii: FloatArray) =
  Path().apply { addRoundRect(l, t, max(l, r), max(t, b), radii, Path.Direction.CW) }

internal fun grow(radii: FloatArray, amount: Float) = FloatArray(radii.size) { if (radii[it] > 0f) max(0f, radii[it] + amount) else 0f }

private fun blur(sigma: Float): BlurMaskFilter? =
  if (sigma <= 0.5f) null else BlurMaskFilter((sigma - 0.5f) / 0.57735f, BlurMaskFilter.Blur.NORMAL)

internal fun Canvas.drawOuterShadows(shadows: List<Shadow>, w: Float, h: Float, radii: FloatArray, density: Float, paint: Paint) {
  val box = roundedPath(0f, 0f, w, h, radii)
  for (shadow in shadows.asReversed()) {
    if (shadow.inset || shadow.color ushr 24 == 0) continue
    val spread = shadow.spread * density
    val x = shadow.x * density
    val y = shadow.y * density
    save()
    clipOutPath(box)
    paint.color = shadow.color
    paint.maskFilter = blur(shadow.blur * density / 2f)
    drawPath(roundedPath(x - spread, y - spread, x + w + spread, y + h + spread, grow(radii, spread)), paint)
    restore()
  }
  paint.maskFilter = null
}

internal fun Canvas.drawInsetShadows(shadows: List<Shadow>, padding: RectF, radii: FloatArray, density: Float, paint: Paint) {
  if (shadows.none { it.inset }) return
  save()
  clipPath(roundedPath(padding.left, padding.top, padding.right, padding.bottom, radii))
  for (shadow in shadows.asReversed()) {
    if (!shadow.inset || shadow.color ushr 24 == 0) continue
    val spread = shadow.spread * density
    val x = shadow.x * density
    val y = shadow.y * density
    val margin = shadow.blur * density * 2 + abs(x) + abs(y) + abs(spread) + 1
    val shape =
      Path().apply {
        fillType = Path.FillType.EVEN_ODD
        addRect(padding.left - margin, padding.top - margin, padding.right + margin, padding.bottom + margin, Path.Direction.CW)
        addPath(
          roundedPath(padding.left + spread + x, padding.top + spread + y, padding.right - spread + x, padding.bottom - spread + y, grow(radii, -spread)),
        )
      }
    paint.color = shadow.color
    paint.maskFilter = blur(shadow.blur * density / 2f)
    drawPath(shape, paint)
  }
  paint.maskFilter = null
  restore()
}

internal fun Canvas.drawLayer(layer: Layer, clip: Path, area: RectF, density: Float, paint: Paint) {
  val shader = layer.shader(density) ?: return
  val tileX = layer.tile[0] * density
  val tileY = layer.tile[1] * density
  val tileW = layer.tile[2] * density
  val tileH = layer.tile[3] * density
  if (tileW <= 0f || tileH <= 0f) return
  fun starts(origin: Float, size: Float, low: Float, high: Float, repeats: Boolean): List<Float> {
    if (!repeats) return listOf(origin)
    val first = origin - ceil((origin - low) / size) * size
    val count = min(MAX_TILES, floor((high - first) / size).toInt() + 1)
    return List(max(0, count)) { first + it * size }
  }
  save()
  clipPath(clip)
  paint.shader = shader
  paint.color = Color.BLACK
  for (y in starts(tileY, tileH, area.top, area.bottom, layer.repeatY)) {
    for (x in starts(tileX, tileW, area.left, area.right, layer.repeatX)) {
      save()
      translate(x, y)
      drawRect(0f, 0f, tileW, tileH, paint)
      restore()
    }
  }
  paint.shader = null
  restore()
}

internal fun Canvas.drawOutline(
  width: Float,
  style: Int,
  color: Int,
  offset: Float,
  w: Float,
  h: Float,
  radii: FloatArray,
  density: Float,
  fill: Paint,
  stroke: Paint,
) {
  val auto = style == AUTO
  val ring = (if (auto) max(2f, width) else width) * density
  val gap = offset * density
  val left = -gap - ring
  val top = -gap - ring
  val right = w + gap + ring
  val bottom = h + gap + ring
  fun inset(amount: Float) = roundedPath(left + amount, top + amount, right - amount, bottom - amount, grow(radii, gap + ring - amount))
  fun band(start: Float, thickness: Float) =
    Path().apply {
      fillType = Path.FillType.EVEN_ODD
      addPath(inset(start))
      addPath(inset(start + thickness))
    }
  when (style) {
    DASHED, DOTTED -> {
      stroke.color = color
      stroke.strokeWidth = ring
      stroke.strokeCap = if (style == DOTTED) Paint.Cap.ROUND else Paint.Cap.BUTT
      stroke.pathEffect = DashPathEffect(if (style == DOTTED) floatArrayOf(0f, ring * 2) else floatArrayOf(ring * 3, ring * 3), 0f)
      drawPath(inset(ring / 2), stroke)
      stroke.pathEffect = null
      stroke.strokeCap = Paint.Cap.BUTT
    }
    DOUBLE -> {
      fill.color = color
      drawPath(band(0f, ring / 3), fill)
      drawPath(band(ring - ring / 3, ring / 3), fill)
    }
    else -> {
      fill.color = color
      drawPath(band(0f, ring), fill)
      if (auto) {
        fill.color = Color.WHITE
        drawPath(band(ring, density), fill)
      }
    }
  }
}

private const val MAX_TILES = 512
private const val AUTO = 1
private const val DASHED = 3
private const val DOTTED = 4
private const val DOUBLE = 5
