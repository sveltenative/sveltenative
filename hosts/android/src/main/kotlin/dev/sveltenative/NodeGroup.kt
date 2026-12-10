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
  }

  fun detach(view: NodeView) {
    removeViewInLayout(view)
    invalidate()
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
  }

  override fun drawChild(canvas: Canvas, child: View, drawingTime: Long): Boolean {
    val node = child as? NodeView ?: return super.drawChild(canvas, child, drawingTime)
    val matrix = node.placedTransform()
    val cuts = node.cuts
    if (matrix == null && node.proxies == 0 && cuts == null) return super.drawChild(canvas, child, drawingTime)
    val count = canvas.save()
    if (node.proxies > 0 && !node.clipProxies(canvas, this)) {
      canvas.restoreToCount(count)
      return false
    }
    matrix?.let(canvas::concat)
    if (cuts != null) {
      canvas.translate(node.left.toFloat(), node.top.toFloat())
      canvas.clipOutPath(cuts)
      canvas.translate(-node.left.toFloat(), -node.top.toFloat())
    }
    val more = super.drawChild(canvas, child, drawingTime)
    canvas.restoreToCount(count)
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
