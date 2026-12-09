package dev.sveltenative

import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.Typeface
import android.text.TextPaint
import kotlin.math.roundToInt

internal class Typesetter(private val density: Float) {
  private data class Font(
    val family: String,
    val size: Float,
    val weight: Int,
    val italic: Boolean,
    val letterSpacing: Float,
    val numeric: Int,
    val features: String,
  )

  private val paints = HashMap<Font, TextPaint>()
  private val faces = HashMap<String, Typeface>()
  private val metrics = Paint.FontMetrics()
  private val bounds = Rect()

  fun paint(
    family: String,
    size: Float,
    weight: Int,
    italic: Boolean,
    letterSpacing: Float,
    numeric: Int = 0,
    features: String = "",
  ): TextPaint =
    paints.getOrPut(Font(family, size, weight, italic, letterSpacing, numeric, features)) {
      TextPaint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
        typeface = Typeface.create(face(family), weight.coerceIn(1, 1000), italic)
        textSize = size * this@Typesetter.density
        this.letterSpacing = if (size > 0) letterSpacing / size else 0f
        fontFeatureSettings = settings(numeric, features)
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
      out[0] = paint.measureText(text) / density
      return
    }
    paint.getFontMetrics(metrics)
    val ascent = (-metrics.ascent / density).roundToInt().toFloat()
    val descent = (metrics.descent / density).roundToInt().toFloat()
    paint.getTextBounds("x", 0, 1, bounds)
    out[0] = 0f
    out[1] = ascent
    out[2] = descent
    out[3] = ascent + descent + (metrics.leading / density).roundToInt()
    out[4] = -bounds.top / density
  }

  fun draw(canvas: Canvas, text: String, paint: TextPaint, width: Float, baseline: Float, rtl: Boolean, wordSpacing: Float) {
    if (wordSpacing == 0f) {
      val x = if (rtl) width - paint.measureText(text) else 0f
      canvas.drawTextRun(text, 0, text.length, 0, text.length, x, baseline, rtl, paint)
      return
    }
    var cursor = if (rtl) width else 0f
    var start = 0
    while (start < text.length) {
      var end = start
      while (end < text.length && !isSpace(text[end])) end++
      val word = end
      while (end < text.length && isSpace(text[end])) end++
      val extra = wordSpacing * (end - word)
      val advance = paint.measureText(text, start, end)
      if (rtl) cursor -= advance + extra
      canvas.drawTextRun(text, start, end, 0, text.length, if (rtl) cursor + extra else cursor, baseline, rtl, paint)
      if (!rtl) cursor += advance + extra
      start = end
    }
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

  private fun face(family: String): Typeface =
    faces.getOrPut(family) {
      family.split(',').firstNotNullOfOrNull { resolve(it.trim().trim('"', '\'').lowercase()) } ?: Typeface.DEFAULT
    }

  private fun resolve(name: String): Typeface? =
    when (name) {
      "system-ui", "ui-sans-serif", "-apple-system", "blinkmacsystemfont", "sans-serif" -> Typeface.SANS_SERIF
      "serif", "ui-serif" -> Typeface.SERIF
      "monospace", "ui-monospace" -> Typeface.MONOSPACE
      else -> Typeface.create(name, Typeface.NORMAL).takeIf { it !== Typeface.DEFAULT }
    }

  private companion object {
    val NUMERIC = listOf(1 to "lnum", 2 to "onum", 4 to "pnum", 8 to "tnum", 16 to "zero")
  }
}
