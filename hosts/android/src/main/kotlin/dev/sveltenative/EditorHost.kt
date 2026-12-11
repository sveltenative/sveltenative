package dev.sveltenative

import dev.sveltenative.specs.EditorInput
import dev.sveltenative.specs.EditorState
import dev.sveltenative.specs.EditorTraits
import dev.sveltenative.specs.SelectionView
import dev.sveltenative.specs.SnEditorSpec

internal class EditorHost : SnEditorSpec() {
  override fun focus(traits: EditorTraits, state: EditorState?) {
    nativeView?.editor?.begin(traits, state ?: EditorState("", 0.0, 0.0))
  }

  override fun update(state: EditorState) {
    nativeView?.editor?.state(state)
  }

  override fun blur() {
    nativeView?.editor?.end()
  }

  override fun drive(input: EditorInput) {
    nativeView?.editor?.drive(input)
  }

  override fun showSelection(view: SelectionView?) {
    nativeView?.selection?.update(view)
  }
}
