package dev.sveltenative

import android.content.Context
import android.graphics.Canvas
import android.view.View
import android.view.ViewGroup

internal abstract class NodeGroup(context: Context) : ViewGroup(context) {
  fun insert(view: NodeView) {
    var low = firstNode()
    var high = childCount
    while (low < high) {
      val middle = (low + high) ushr 1
      if (precedes(getChildAt(middle) as NodeView, view)) low = middle + 1 else high = middle
    }
    addViewInLayout(view, low, view.layoutParams ?: PARAMS, true)
    invalidate()
    childrenChanged()
  }

  fun detach(view: NodeView) {
    removeViewInLayout(view)
    invalidate()
    childrenChanged()
  }

  var skipsNegative = false
  private var drawingHoisted = false

  open fun childrenChanged() {}

  fun drawHoisted(canvas: Canvas, child: NodeView) {
    drawingHoisted = true
    drawChild(canvas, child, drawingTime)
    drawingHoisted = false
  }

  fun reorder() {
    val start = firstNode()
    var sorted = true
    for (position in start + 1 until childCount) {
      if (precedes(getChildAt(position) as NodeView, getChildAt(position - 1) as NodeView)) {
        sorted = false
        break
      }
    }
    if (sorted) return
    val nodes = (start until childCount).map { getChildAt(it) as NodeView }.sortedWith(compareBy<NodeView>({ it.paintOrder }, { it.index }))
    for (node in nodes) detachViewFromParent(node)
    for (node in nodes) attachViewToParent(node, -1, node.layoutParams ?: PARAMS)
    invalidate()
    childrenChanged()
  }

  override fun drawChild(canvas: Canvas, child: View, drawingTime: Long): Boolean {
    if (skipsNegative && !drawingHoisted && child is NodeView && child.paintOrder < 0) return false
    val matrix = (child as? NodeView)?.placedTransform() ?: return super.drawChild(canvas, child, drawingTime)
    canvas.save()
    canvas.concat(matrix)
    val more = super.drawChild(canvas, child, drawingTime)
    canvas.restore()
    return more
  }

  fun nodes(): List<NodeView> = (firstNode() until childCount).map { getChildAt(it) as NodeView }

  private fun precedes(a: NodeView, b: NodeView) = if (a.paintOrder != b.paintOrder) a.paintOrder < b.paintOrder else a.index < b.index

  private fun firstNode(): Int {
    var position = 0
    while (position < childCount && getChildAt(position) !is NodeView) position++
    return position
  }

  private companion object {
    val PARAMS = LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT)
  }
}
