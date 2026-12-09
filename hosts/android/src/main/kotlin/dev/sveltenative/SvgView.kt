package dev.sveltenative

import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.Shader
import android.os.Build

internal class SvgDrawing(values: FloatArray) {
  private sealed interface Command

  private class Draw(val path: Path, val transform: Matrix, val paint: Paint) : Command

  private class Push(val opacity: Float, val clip: Path?) : Command

  private data object Pop : Command

  private val commands = ArrayList<Command>()

  val isEmpty get() = commands.isEmpty()

  init {
    val reader = Reader(values)
    repeat(reader.int()) {
      when (val kind = reader.int()) {
        FILL, STROKE -> {
          val (path, transform) = reader.path()
          val paint = Paint(Paint.ANTI_ALIAS_FLAG)
          reader.paint(paint)
          if (kind == STROKE) {
            paint.style = Paint.Style.STROKE
            paint.strokeWidth = reader.float()
            paint.strokeCap = arrayOf(Paint.Cap.BUTT, Paint.Cap.ROUND, Paint.Cap.SQUARE)[reader.int().coerceIn(0, 2)]
            paint.strokeJoin = arrayOf(Paint.Join.MITER, Paint.Join.ROUND, Paint.Join.BEVEL)[reader.int().coerceIn(0, 2)]
            paint.strokeMiter = reader.float()
            val dashes = FloatArray(reader.int()) { reader.float() }
            val offset = reader.float()
            if (dashes.isNotEmpty()) paint.pathEffect = DashPathEffect(dashes, offset)
          }
          commands.add(Draw(path, transform, paint))
        }
        PUSH -> {
          val opacity = reader.float()
          var clip: Path? = null
          repeat(reader.int()) {
            val (path, transform) = reader.path()
            path.transform(transform)
            clip = clip?.apply { op(path, Path.Op.UNION) } ?: path
          }
          commands.add(Push(opacity, clip))
        }
        else -> commands.add(Pop)
      }
    }
  }

  fun draw(canvas: Canvas) {
    val stack = ArrayList<Int>()
    for (command in commands) {
      when (command) {
        is Draw -> {
          val count = canvas.save()
          canvas.concat(command.transform)
          canvas.drawPath(command.path, command.paint)
          canvas.restoreToCount(count)
        }
        is Push -> {
          val count = canvas.save()
          command.clip?.let(canvas::clipPath)
          if (command.opacity < 1f) canvas.saveLayerAlpha(null, (command.opacity * 255f).toInt().coerceIn(0, 255))
          stack.add(count)
        }
        Pop -> stack.removeLastOrNull()?.let(canvas::restoreToCount)
      }
    }
  }

  class Reader(private val values: FloatArray) {
    private var position = 0

    fun float(): Float = values.getOrElse(position++) { 0f }

    fun int(): Int = float().toInt()

    fun matrix(): Matrix {
      val a = FloatArray(6) { float() }
      return Matrix().apply { setValues(floatArrayOf(a[0], a[2], a[4], a[1], a[3], a[5], 0f, 0f, 1f)) }
    }

    fun color(): Int {
      val (r, g, b, a) = FloatArray(4) { float() }
      return Color.argb((a * 255f).toInt(), (r * 255f).toInt(), (g * 255f).toInt(), (b * 255f).toInt())
    }

    fun path(): Pair<Path, Matrix> {
      val transform = matrix()
      val path = Path()
      path.fillType = if (int() == 1) Path.FillType.EVEN_ODD else Path.FillType.WINDING
      val verbs = IntArray(int()) { int() }
      val points = FloatArray(int() * 2) { float() }
      var point = 0
      fun next(): Float = points.getOrElse(point++) { 0f }
      for (verb in verbs) {
        when (verb) {
          0 -> path.moveTo(next(), next())
          1 -> path.lineTo(next(), next())
          2 -> path.quadTo(next(), next(), next(), next())
          3 -> path.cubicTo(next(), next(), next(), next(), next(), next())
          else -> path.close()
        }
      }
      return path to transform
    }

    fun paint(paint: Paint) {
      when (val kind = int()) {
        COLOR -> paint.color = color()
        LINEAR, RADIAL -> {
          val radial = kind == RADIAL
          val start = floatArrayOf(float(), float())
          val end = floatArrayOf(float(), float())
          val radius = float()
          val startRadius = float()
          val transform = matrix()
          val tile = arrayOf(Shader.TileMode.CLAMP, Shader.TileMode.MIRROR, Shader.TileMode.REPEAT)[int().coerceIn(0, 2)]
          val count = int()
          val colors = IntArray(count)
          val offsets = FloatArray(count)
          for (index in 0 until count) {
            colors[index] = color()
            offsets[index] = float()
          }
          if (count == 1) {
            paint.color = colors[0]
            return
          }
          val shader =
            when {
              !radial -> LinearGradient(start[0], start[1], end[0], end[1], colors, offsets, tile)
              Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ->
                RadialGradient(
                  start[0], start[1], startRadius, end[0], end[1], radius,
                  LongArray(count) { Color.pack(colors[it]) }, offsets, tile,
                )
              else -> RadialGradient(end[0], end[1], radius.coerceAtLeast(1e-3f), colors, offsets, tile)
            }
          shader.setLocalMatrix(transform)
          paint.shader = shader
        }
        else -> paint.color = Color.TRANSPARENT
      }
    }
  }

  private companion object {
    const val FILL = 0
    const val STROKE = 1
    const val PUSH = 2
    const val COLOR = 1
    const val LINEAR = 2
    const val RADIAL = 3
  }
}
