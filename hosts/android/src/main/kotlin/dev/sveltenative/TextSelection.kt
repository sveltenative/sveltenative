package dev.sveltenative

import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.drawable.Drawable
import android.view.ActionMode
import android.view.Menu
import android.view.MenuItem
import android.view.MotionEvent
import android.view.View
import org.json.JSONArray
import org.json.JSONObject

private const val DEFAULT_HIGHLIGHT = 0x6633B5E5
private const val MAX_ALPHA = 0x66

private fun cssColor(value: Any?): Int {
  val css = value as? String ?: return DEFAULT_HIGHLIGHT
  val parts = Regex("[0-9.]+").findAll(css).map { it.value.toDouble() }.toList()
  if (parts.size < 3) return DEFAULT_HIGHLIGHT
  val alpha = ((if (parts.size > 3) parts[3] else 1.0) * 255).toInt().coerceAtMost(MAX_ALPHA)
  return (alpha shl 24) or (parts[0].toInt() shl 16) or (parts[1].toInt() shl 8) or parts[2].toInt()
}

@SuppressLint("ViewConstructor")
internal class TextSelectionOverlay(context: Context, private val emit: (String, JSONObject) -> String) : View(context) {
  private val density = resources.displayMetrics.density
  private val paint = Paint()
  private val drawables: List<Drawable?> =
    context.obtainStyledAttributes(intArrayOf(android.R.attr.textSelectHandleLeft, android.R.attr.textSelectHandleRight))
      .let { attributes -> listOf(attributes.getDrawable(0), attributes.getDrawable(1)).also { attributes.recycle() } }
  private var highlights: List<Pair<RectF, Int>> = emptyList()
  private var handles: List<Rect> = emptyList()
  private var area = RectF()
  private var text = ""
  private var items: List<String> = emptyList()
  private var mode: ActionMode? = null
  private var isClosing = false
  private var dragging: String? = null

  init {
    setWillNotDraw(false)
  }

  fun handleAt(x: Float, y: Float): String? {
    for ((index, bounds) in handles.withIndex().reversed()) {
      if (bounds.contains(x.toInt(), y.toInt())) return if (index == 0) "start" else "end"
    }
    return null
  }

  fun update(json: String) {
    val state = if (json.isEmpty()) JSONObject() else JSONObject(json)
    val rects = state.optJSONArray("rects") ?: JSONArray()
    area = RectF()
    highlights = (0 until rects.length()).mapNotNull { index ->
      val rect = rects.optJSONArray(index) ?: return@mapNotNull null
      val bounds = RectF(
        rect.optDouble(0).toFloat() * density,
        rect.optDouble(1).toFloat() * density,
        (rect.optDouble(0) + rect.optDouble(2)).toFloat() * density,
        (rect.optDouble(1) + rect.optDouble(3)).toFloat() * density,
      )
      area.union(bounds)
      bounds to cssColor(if (rect.isNull(4)) null else rect.opt(4))
    }
    val points = state.optJSONArray("handles")
    handles = (0 until (points?.length() ?: 0)).mapNotNull { index ->
      val point = points?.optJSONArray(index) ?: return@mapNotNull null
      val drawable = drawables[index] ?: return@mapNotNull null
      val x = point.optDouble(0).toFloat() * density
      val bottom = (point.optDouble(1) + point.optDouble(2)).toFloat() * density
      val width = drawable.intrinsicWidth
      val left = (x - if (index == 0) width * 3 / 4f else width / 4f).toInt()
      Rect(left, bottom.toInt(), left + width, bottom.toInt() + drawable.intrinsicHeight)
    }
    text = state.optString("text")
    val menu = state.optJSONArray("menu")
    val next = (0 until (menu?.length() ?: 0)).map { menu?.optString(it) ?: "" }
    when {
      next.isEmpty() -> close()
      mode == null || next != items -> {
        items = next
        close()
        mode = startActionMode(callback, ActionMode.TYPE_FLOATING)
      }
      else -> mode?.invalidateContentRect()
    }
    items = next
    invalidate()
  }

  private fun close() {
    isClosing = true
    mode?.finish()
    mode = null
    isClosing = false
  }

  override fun onDraw(canvas: Canvas) {
    for ((bounds, color) in highlights) {
      paint.color = color
      canvas.drawRect(bounds, paint)
    }
    for ((index, bounds) in handles.withIndex()) {
      val drawable = drawables[index] ?: continue
      drawable.bounds = bounds
      drawable.draw(canvas)
    }
  }

  @SuppressLint("ClickableViewAccessibility")
  override fun onTouchEvent(event: MotionEvent): Boolean {
    val handle = if (event.actionMasked == MotionEvent.ACTION_DOWN) handleAt(event.x, event.y) else dragging
    handle ?: return false
    val phase = when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> "begin"
      MotionEvent.ACTION_MOVE -> "move"
      else -> "end"
    }
    dragging = if (phase == "end") null else handle
    emit(
      "text.handle",
      JSONObject()
        .put("handle", handle)
        .put("x", (event.x / density).toDouble())
        .put("y", (event.y / density).toDouble())
        .put("phase", phase),
    )
    return true
  }

  private val callback = object : ActionMode.Callback2() {
    override fun onCreateActionMode(mode: ActionMode, menu: Menu): Boolean {
      for ((order, item) in items.withIndex()) {
        when (item) {
          "copy" -> menu.add(Menu.NONE, android.R.id.copy, order, android.R.string.copy)
          "share" -> menu.add(Menu.NONE, android.R.id.shareText, order, shareTitle())
          "selectAll" -> menu.add(Menu.NONE, android.R.id.selectAll, order, android.R.string.selectAll)
        }
      }
      return true
    }

    override fun onPrepareActionMode(mode: ActionMode, menu: Menu): Boolean = false

    override fun onActionItemClicked(mode: ActionMode, item: MenuItem): Boolean {
      when (item.itemId) {
        android.R.id.copy -> emit("text.action", JSONObject().put("action", "copy"))
        android.R.id.selectAll -> emit("text.action", JSONObject().put("action", "selectAll"))
        android.R.id.shareText -> share()
        else -> return false
      }
      return true
    }

    override fun onDestroyActionMode(mode: ActionMode) {
      if (isClosing) return
      this@TextSelectionOverlay.mode = null
      emit("text.dismiss", JSONObject())
    }

    override fun onGetContentRect(mode: ActionMode, view: View, outRect: Rect) {
      area.roundOut(outRect)
    }
  }

  private fun shareTitle(): CharSequence {
    val id = resources.getIdentifier("share", "string", "android")
    return if (id == 0) "Share" else resources.getText(id)
  }

  private fun share() {
    val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text)
    context.startActivity(Intent.createChooser(send, null).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
  }

  companion object {
    fun write(context: Context, text: String, html: String) {
      val clipboard = context.getSystemService(ClipboardManager::class.java)
      val clip = if (html.isEmpty()) ClipData.newPlainText("", text) else ClipData.newHtmlText("", text, html)
      clipboard.setPrimaryClip(clip)
    }
  }
}
