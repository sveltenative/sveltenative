package dev.sveltenative

import android.content.Context
import android.view.ViewGroup

internal abstract class NodeGroup(context: Context) : ViewGroup(context) {
  fun insert(view: NodeView) {
    var low = firstNode()
    var high = childCount
    while (low < high) {
      val middle = (low + high) ushr 1
      if ((getChildAt(middle) as NodeView).index < view.index) low = middle + 1 else high = middle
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
      if ((getChildAt(position - 1) as NodeView).index > (getChildAt(position) as NodeView).index) {
        sorted = false
        break
      }
    }
    if (sorted) return
    val nodes = (start until childCount).map { getChildAt(it) as NodeView }.sortedBy { it.index }
    for (node in nodes) detachViewFromParent(node)
    for (node in nodes) attachViewToParent(node, -1, node.layoutParams ?: PARAMS)
    invalidate()
  }

  fun nodes(): List<NodeView> = (firstNode() until childCount).map { getChildAt(it) as NodeView }

  private fun firstNode(): Int {
    var position = 0
    while (position < childCount && getChildAt(position) !is NodeView) position++
    return position
  }

  private companion object {
    val PARAMS = LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT)
  }
}
