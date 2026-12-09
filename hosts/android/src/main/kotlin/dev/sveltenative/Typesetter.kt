package dev.sveltenative

import android.graphics.Paint
import android.graphics.Typeface
import android.text.TextPaint
import java.text.BreakIterator
import kotlin.math.roundToInt

internal class Typesetter(private val density: Float) {
  class Line(val start: Int, val end: Int, val width: Float)

  class Block(val lines: List<Line>, val lineHeight: Float, val baseline: Float) {
    val width = lines.maxOf { it.width }
    val height = lineHeight * lines.size
  }

  private data class Font(
    val family: String,
    val size: Float,
    val weight: Int,
    val italic: Boolean,
    val letterSpacing: Float,
  )

  private val paints = HashMap<Font, TextPaint>()
  private val faces = HashMap<String, Typeface>()
  private val breaker = BreakIterator.getLineInstance()

  fun paint(family: String, size: Float, weight: Int, italic: Boolean, letterSpacing: Float): TextPaint =
    paints.getOrPut(Font(family, size, weight, italic, letterSpacing)) {
      TextPaint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
        typeface = Typeface.create(face(family), weight.coerceIn(1, 1000), italic)
        textSize = size * this@Typesetter.density
        this.letterSpacing = if (size > 0) letterSpacing / size else 0f
      }
    }

  fun layout(text: String, paint: TextPaint, lineHeight: Float, maxWidth: Float?): Block {
    val metrics = paint.fontMetrics
    val ascent = (-metrics.ascent).roundToInt().toFloat()
    val descent = metrics.descent.roundToInt().toFloat()
    val height = if (lineHeight < 0) ascent + descent + metrics.leading.roundToInt() else lineHeight * density
    return Block(lines(text, paint, maxWidth?.plus(SLACK)), height, (height - ascent - descent) / 2 + ascent)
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
  ) {
    val block =
      layout(text, paint(family, size, weight, italic, letterSpacing), lineHeight, maxWidth.takeIf { wraps && it >= 0 }?.times(density))
    out[0] = block.width / density
    out[1] = block.height / density
    out[2] = block.baseline / density
  }

  private fun lines(text: String, paint: TextPaint, maxWidth: Float?): List<Line> {
    val lines = ArrayList<Line>()
    fun width(start: Int, end: Int): Float {
      var last = end
      while (last > start && text[last - 1].isWhitespace()) last--
      return if (last > start) paint.measureText(text, start, last) else 0f
    }
    fun emit(start: Int, end: Int) {
      val last = if (end > start && text[end - 1] == '\n') end - 1 else end
      lines += Line(start, last, width(start, last))
    }
    breaker.setText(text)
    var start = 0
    var fit = -1
    var next = breaker.following(0)
    while (next != BreakIterator.DONE) {
      if (maxWidth != null && fit > start && width(start, next) > maxWidth) {
        emit(start, fit)
        start = fit
        fit = -1
        continue
      }
      fit = next
      if (text[next - 1] == '\n') {
        emit(start, next)
        start = next
        fit = -1
      }
      next = breaker.next()
    }
    if (start < text.length || lines.isEmpty()) emit(start, text.length)
    return lines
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
    const val SLACK = 0.05f
  }
}
