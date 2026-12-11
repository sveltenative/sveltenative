package dev.sveltenative

import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.Typeface
import android.os.Build
import android.os.LocaleList
import android.text.TextPaint
import kotlin.math.min
import kotlin.math.roundToInt

internal class Typesetter(private val density: Float, private val fonts: Fonts) {
  private data class Font(
    val family: String,
    val size: Float,
    val weight: Int,
    val italic: Boolean,
    val letterSpacing: Float,
    val numeric: Int,
    val features: String,
  )

  private class Segment(val start: Int, val end: Int, val paint: TextPaint)

  private val paints = HashMap<Font, TextPaint>()
  private val keys = java.util.IdentityHashMap<TextPaint, Font>()
  private val variants = HashMap<Pair<TextPaint, Typeface>, TextPaint>()
  private val faces = HashMap<String, Typeface?>()
  private val families = HashMap<String, List<String>>()

  private val metrics = Paint.FontMetrics()
  private val bounds = Rect()

  fun reset() {
    paints.clear()
    keys.clear()
    variants.clear()
  }

  fun paint(
    family: String,
    size: Float,
    weight: Int,
    italic: Boolean,
    letterSpacing: Float,
    numeric: Int = 0,
    features: String = "",
  ): TextPaint =
    Font(family, size, weight, italic, letterSpacing, numeric, features).let { font ->
      paints.getOrPut(font) {
        TextPaint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG or Paint.LINEAR_TEXT_FLAG).apply {
          hinting = Paint.HINTING_OFF
          typeface = primary(family, weight, italic, font)
          textSize = size * this@Typesetter.density
          this.letterSpacing = if (size > 0) letterSpacing / size else 0f
          fontFeatureSettings = settings(numeric, features)
          features.split(',').firstOrNull { it.startsWith('#') }?.let { textLocales = LocaleList.forLanguageTags(it.substring(1)) }
          val axes = axes(font)
          if (axes.isNotEmpty() && names(family).none { fonts.faces.containsKey(it) }) {
            fontVariationSettings = axes.joinToString { "'${it.first}' ${it.second}" }
          }
          keys[this] = font
        }
      }
    }

  fun measure(
    text: String,
    family: String,
    size: Float,
    weight: Int,
    italic: Boolean,
    letterSpacing: Float,
    numeric: Int,
    features: String,
    out: FloatArray,
  ) {
    val paint = paint(family, size, weight, italic, letterSpacing, numeric, features)
    if (text.isNotEmpty()) {
      var width = 0f
      for (segment in segments(text, paint, family, weight, italic)) width += segment.paint.getRunAdvance(text, segment.start, segment.end, segment.start, segment.end, false, segment.end)
      out[0] = width / density
      return
    }
    paint.getFontMetrics(metrics)
    val ascent = (-metrics.ascent).roundToInt() / density
    val descent = metrics.descent.roundToInt() / density
    paint.getTextBounds("x", 0, 1, bounds)
    out[0] = 0f
    out[1] = ascent
    out[2] = descent
    out[3] = ascent + descent + metrics.leading.roundToInt() / density
    out[4] = -bounds.top / density
    val widths = widths(family, weight, italic, keys[paint])
    out[5] = (widths?.get(0) ?: 0f).let { (it * size * density).roundToInt() / density }
    out[6] = (widths?.get(1) ?: 0f).let { (it * size * density).roundToInt() / density }
    out[7] = -metrics.ascent / density
    val modern = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
    out[8] = if (modern) paint.underlinePosition / density else 0f
    out[9] = if (modern) paint.underlineThickness / density else 0f
  }

  fun draw(
    canvas: Canvas,
    text: String,
    paint: TextPaint,
    family: String,
    weight: Int,
    italic: Boolean,
    width: Float,
    baseline: Float,
    rtl: Boolean,
    wordSpacing: Float,
    gaps: IntArray = IntArray(0),
    gap: Float = 0f,
  ) =
    pieces(text, paint, family, weight, italic, width, rtl, wordSpacing, gaps, gap) { piece, start, end, left, _ ->
      if (piece !== paint) {
        piece.color = paint.color
        piece.shader = paint.shader
        piece.style = paint.style
        piece.strokeWidth = paint.strokeWidth
        piece.maskFilter = paint.maskFilter
      }
      val half = piece.letterSpacing * piece.textSize / 2f
      canvas.drawTextRun(text, start, end, 0, text.length, if (rtl) left + half else left - half, baseline, rtl, piece)
    }

  fun characters(
    text: String,
    paint: TextPaint,
    family: String,
    weight: Int,
    italic: Boolean,
    width: Float,
    rtl: Boolean,
    wordSpacing: Float,
    gaps: IntArray,
    gap: Float,
    visit: (Int, Int, Float, Float, TextPaint) -> Unit,
  ) =
    pieces(text, paint, family, weight, italic, width, rtl, wordSpacing, gaps, gap) { piece, start, end, left, advance ->
      val widths = FloatArray(end - start)
      piece.getTextWidths(text, start, end, widths)
      var offset = 0f
      var index = start
      while (index < end) {
        val next = min(end, index + Character.charCount(text.codePointAt(index)))
        var size = 0f
        for (at in index until next) size += widths[at - start]
        visit(index, next, if (rtl) left + advance - offset - size else left + offset, size, piece)
        offset += size
        index = next
      }
    }

  private inline fun pieces(
    text: String,
    paint: TextPaint,
    family: String,
    weight: Int,
    italic: Boolean,
    width: Float,
    rtl: Boolean,
    wordSpacing: Float,
    gaps: IntArray,
    gap: Float,
    action: (TextPaint, Int, Int, Float, Float) -> Unit,
  ) {
    var cursor = if (rtl) width else 0f
    for (segment in segments(text, paint, family, weight, italic)) {
      var start = segment.start
      while (start < segment.end) {
        var end = if (wordSpacing == 0f) segment.end else start
        if (wordSpacing != 0f) {
          while (end < segment.end && !isSpace(text[end])) end++
          while (end < segment.end && isSpace(text[end])) end++
        }
        if (gap != 0f) end = gaps.firstOrNull { it in start + 1 until end } ?: end
        val spaced = gap != 0f && end in gaps
        val extra = wordSpacing * (start until end).count { isSpace(text[it]) } + if (spaced) gap else 0f
        val advance = segment.paint.getRunAdvance(text, start, end, start, end, rtl, end)
        if (rtl) cursor -= advance + extra
        action(segment.paint, start, end, if (rtl) cursor + extra else cursor, advance)
        if (!rtl) cursor += advance + extra
        start = end
      }
    }
  }

  private fun names(family: String): List<String> =
    families.getOrPut(family) { family.split(',').map { it.trim().trim('"', '\'').lowercase() }.filter { it.isNotEmpty() } }

  private fun axes(font: Font?): List<Pair<String, Float>> {
    val axes = ArrayList<Pair<String, Float>>()
    for (setting in font?.features?.split(',') ?: return axes) {
      val parts = setting.split(':').takeIf { it.size == 2 && it[0].length == 4 } ?: continue
      axes += parts[0] to (parts[1].toFloatOrNull() ?: continue)
    }
    return axes
  }

  private fun webAxes(font: Font?): List<Pair<String, Float>> {
    font ?: return emptyList()
    val axes = axes(font)
    return if (axes.any { it.first == "opsz" } || "opsz:none" in font.features.split(',')) axes else axes + ("opsz" to font.size)
  }

  private fun matching(name: String, weight: Int, italic: Boolean, font: Font?): List<WebFace>? {
    val candidates = fonts.faces[name] ?: return null
    val usable = candidates.filter { it.state != WebFace.State.Failed }
    val width = axes(font).firstOrNull { it.first == "wdth" }?.second ?: 100f
    val best =
      usable.minWithOrNull(
        compareBy<WebFace>({ it.rank(weight, italic, width).first }, { it.rank(weight, italic, width).second }, { it.rank(weight, italic, width).third }),
      ) ?: return emptyList()
    return usable.filter { it.weight == best.weight && it.stretch == best.stretch && it.style == best.style }.asReversed()
  }

  private fun web(name: String, weight: Int, italic: Boolean, point: Int, font: Font?): Typeface? {
    for (face in matching(name, weight, italic, font) ?: return null) {
      if (!face.covers(point)) continue
      val typeface = face.typeface(weight, webAxes(font))
      if (typeface == null) fonts.load(face) else return typeface
    }
    return null
  }

  private fun primary(family: String, weight: Int, italic: Boolean, font: Font): Typeface {
    for (name in names(family)) {
      if (fonts.faces.containsKey(name)) {
        web(name, weight, italic, 0x20, font)?.let { return it }
        continue
      }
      resolve(name)?.let { return Typeface.create(it, weight.coerceIn(1, 1000), italic) }
    }
    return Typeface.create(Typeface.SERIF, weight.coerceIn(1, 1000), italic)
  }

  private fun widths(family: String, weight: Int, italic: Boolean, font: Font?): FloatArray? {
    for (name in names(family)) {
      if (fonts.faces.containsKey(name)) {
        val face = matching(name, weight, italic, font)?.firstOrNull { it.covers(0x20) } ?: continue
        val file = (face.state as? WebFace.State.Loaded)?.file ?: return null
        return FontTables.read(file)
      }
      if (resolve(name) == null) continue
      return FontTables.system(system(name), weight, italic)
    }
    return FontTables.system("serif", weight, italic)
  }

  private fun system(name: String): String =
    when (name) {
      "system-ui", "ui-sans-serif", "-apple-system", "blinkmacsystemfont" -> "sans-serif"
      "ui-serif" -> "serif"
      "ui-monospace" -> "monospace"
      else -> name
    }

  private fun segments(text: String, paint: TextPaint, family: String, weight: Int, italic: Boolean): List<Segment> {
    val names = names(family)
    if (names.none { fonts.faces.containsKey(it) }) return listOf(Segment(0, text.length, paint))
    val out = ArrayList<Segment>()
    var index = 0
    while (index < text.length) {
      val point = text.codePointAt(index)
      val next = index + Character.charCount(point)
      var chosen: Typeface? = null
      for (name in names) {
        chosen = if (fonts.faces.containsKey(name)) web(name, weight, italic, point, keys[paint]) else resolve(name)?.let { Typeface.create(it, weight.coerceIn(1, 1000), italic) }
        if (chosen != null) break
      }
      val variant = if (chosen == null || chosen === paint.typeface) paint else variants.getOrPut(paint to chosen) { TextPaint(paint).apply { typeface = chosen } }
      val last = out.lastOrNull()
      val joins = last != null && (last.paint === variant || Character.getType(point) == Character.NON_SPACING_MARK.toInt())
      if (last != null && joins) out[out.size - 1] = Segment(last.start, next, last.paint) else out.add(Segment(index, next, variant))
      index = next
    }
    return out
  }

  private fun isSpace(char: Char) = char == ' ' || char == '\u00A0'

  private fun settings(numeric: Int, features: String): String? {
    val parts = ArrayList<String>()
    for ((bit, tag) in NUMERIC) if (numeric and bit != 0) parts += "'$tag' 1"
    for (feature in features.split(',')) {
      val (tag, value) = feature.split('=').takeIf { it.size == 2 } ?: continue
      parts += "'$tag' $value"
    }
    return parts.takeIf { it.isNotEmpty() }?.joinToString(", ")
  }

  private fun resolve(name: String): Typeface? {
    if (faces.containsKey(name)) return faces[name]
    val found =
      when (name) {
        "system-ui", "ui-sans-serif", "-apple-system", "blinkmacsystemfont", "sans-serif" -> Typeface.SANS_SERIF
        "serif", "ui-serif" -> Typeface.SERIF
        "monospace", "ui-monospace" -> Typeface.MONOSPACE
        else -> Typeface.create(name, Typeface.NORMAL).takeIf { it !== Typeface.DEFAULT }
      }
    faces[name] = found
    return found
  }

  private companion object {
    val NUMERIC = listOf(1 to "lnum", 2 to "onum", 4 to "pnum", 8 to "tnum", 16 to "zero")
  }
}
