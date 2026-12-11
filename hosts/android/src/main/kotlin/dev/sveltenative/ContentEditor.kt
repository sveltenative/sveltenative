package dev.sveltenative

import android.annotation.SuppressLint
import android.content.Context
import android.os.Bundle
import android.os.SystemClock
import android.text.Editable
import android.text.InputType
import android.text.Selection
import android.text.SpannableStringBuilder
import android.view.KeyEvent
import android.view.View
import android.view.inputmethod.BaseInputConnection
import android.view.inputmethod.CompletionInfo
import android.view.inputmethod.CorrectionInfo
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputConnection
import android.view.inputmethod.InputMethodManager
import org.json.JSONObject

@SuppressLint("ViewConstructor")
internal class ContentEditor(context: Context, private val emit: (String, JSONObject) -> String) : View(context) {
  private val keyboard = context.getSystemService(InputMethodManager::class.java)
  private val mirror = SpannableStringBuilder()
  private var traits = JSONObject()
  private var start = 0
  private var end = 0
  private var compositionStart = -1
  private var compositionEnd = -1
  private var batch = 0
  private var isApplying = false
  private var connection: Connection? = null
  var isEditing = false
    private set

  init {
    isFocusable = true
    isFocusableInTouchMode = true
    defaultFocusHighlightEnabled = false
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
  }

  override fun onCheckIsTextEditor(): Boolean = isEditing

  fun begin(detail: JSONObject) {
    traits = detail
    isEditing = true
    show(detail, notify = false)
    if (!isFocused) requestFocus()
    keyboard.restartInput(this)
    if (detail.optString("inputmode") == "none") keyboard.hideSoftInputFromWindow(windowToken, 0)
    else if (!keyboard.showSoftInput(this, 0)) post { if (isFocused && isEditing) keyboard.showSoftInput(this, 0) }
  }

  fun end() {
    if (!isEditing) return
    isEditing = false
    connection = null
    keyboard.hideSoftInputFromWindow(windowToken, 0)
    keyboard.restartInput(this)
    clearFocus()
  }

  fun state(detail: JSONObject) {
    if (!isEditing || isApplying) return
    val wasText = mirror.toString()
    show(detail, notify = true)
    if (wasText != mirror.toString() && compositionStart < 0) keyboard.restartInput(this)
  }

  private fun show(detail: JSONObject, notify: Boolean) {
    val text = detail.optString("text")
    if (mirror.toString() != text) mirror.replace(0, mirror.length, text)
    start = detail.optInt("start").coerceIn(0, mirror.length)
    end = detail.optInt("end").coerceIn(0, mirror.length)
    Selection.setSelection(mirror, start, end)
    val composed = detail.optJSONArray("composition")
    compositionStart = composed?.optInt(0, -1) ?: -1
    compositionEnd = composed?.optInt(1, -1) ?: -1
    if (notify && batch == 0) report()
  }

  private fun report() {
    keyboard.updateSelection(this, start, end, compositionStart, compositionEnd)
  }

  private fun call(op: String, detail: JSONObject = JSONObject()): Boolean {
    if (!isEditing) return false
    isApplying = true
    val result =
      try {
        emit(op, detail)
      } finally {
        isApplying = false
      }
    if (result.isEmpty() || result == "null") return true
    show(JSONObject(result), notify = true)
    return true
  }

  fun drive(detail: JSONObject) {
    if (!isEditing) return
    val input = connection ?: Connection()
    val pressed = when (detail.optString("key")) {
      "Backspace" -> KeyEvent.KEYCODE_DEL to 0
      "Undo" -> KeyEvent.KEYCODE_Z to KeyEvent.META_CTRL_ON
      "Redo" -> KeyEvent.KEYCODE_Z to (KeyEvent.META_CTRL_ON or KeyEvent.META_SHIFT_ON)
      else -> null
    }
    if (pressed != null) {
      val now = SystemClock.uptimeMillis()
      for (action in listOf(KeyEvent.ACTION_DOWN, KeyEvent.ACTION_UP))
        input.sendKeyEvent(KeyEvent(now, now, action, pressed.first, 0, pressed.second))
      return
    }
    val marked = detail.optJSONArray("marked")
    val steps = (0 until (marked?.length() ?: 0)).map { marked?.optString(it) ?: "" }
    val text = detail.optString("text")
    for (step in steps) input.setComposingText(step, 1)
    if (steps.isNotEmpty()) {
      input.commitText(text, 1)
      return
    }
    var at = 0
    while (at < text.length) {
      val next = text.offsetByCodePoints(at, 1)
      input.commitText(text.substring(at, next), 1)
      at = next
    }
  }

  override fun onCreateInputConnection(outAttrs: EditorInfo): InputConnection? {
    if (!isEditing) return null
    outAttrs.inputType = inputType()
    outAttrs.imeOptions = EditorInfo.IME_FLAG_NO_FULLSCREEN or EditorInfo.IME_FLAG_NO_EXTRACT_UI or action()
    outAttrs.initialSelStart = start
    outAttrs.initialSelEnd = end
    outAttrs.setInitialSurroundingText(mirror)
    return Connection().also { connection = it }
  }

  private fun inputType(): Int {
    val text = InputType.TYPE_CLASS_TEXT
    val base =
      when (traits.optString("inputmode")) {
        "decimal" -> return InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
        "numeric" -> return InputType.TYPE_CLASS_NUMBER
        "tel" -> return InputType.TYPE_CLASS_PHONE
        "email" -> text or InputType.TYPE_TEXT_VARIATION_WEB_EMAIL_ADDRESS
        "url" -> text or InputType.TYPE_TEXT_VARIATION_URI
        else -> text or InputType.TYPE_TEXT_VARIATION_WEB_EDIT_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
      }
    var flags = base
    if (traits.optString("autocorrect") != "off") flags = flags or InputType.TYPE_TEXT_FLAG_AUTO_CORRECT
    flags =
      flags or
      when (traits.optString("autocapitalize")) {
        "characters" -> InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS
        "words" -> InputType.TYPE_TEXT_FLAG_CAP_WORDS
        "off", "none" -> 0
        else -> InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
      }
    return flags
  }

  private fun action(): Int =
    when (traits.optString("enterkeyhint")) {
      "done" -> EditorInfo.IME_ACTION_DONE
      "go" -> EditorInfo.IME_ACTION_GO
      "next" -> EditorInfo.IME_ACTION_NEXT
      "previous" -> EditorInfo.IME_ACTION_PREVIOUS
      "search" -> EditorInfo.IME_ACTION_SEARCH
      "send" -> EditorInfo.IME_ACTION_SEND
      else -> EditorInfo.IME_ACTION_NONE
    }

  private fun key(event: KeyEvent): Boolean {
    if (event.action != KeyEvent.ACTION_DOWN) return true
    if (event.isCtrlPressed && (event.keyCode == KeyEvent.KEYCODE_Z || event.keyCode == KeyEvent.KEYCODE_Y)) {
      val isRedo = event.keyCode == KeyEvent.KEYCODE_Y || event.isShiftPressed
      return call(if (isRedo) "editor.redo" else "editor.undo")
    }
    val name =
      when (event.keyCode) {
        KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER -> "Enter"
        KeyEvent.KEYCODE_DEL -> "Backspace"
        KeyEvent.KEYCODE_FORWARD_DEL -> "Delete"
        else -> null
      }
    if (name != null) return call("editor.key", JSONObject().put("key", name).put("shift", event.isShiftPressed))
    val character = event.unicodeChar
    if (character == 0) return false
    return call("editor.insert", JSONObject().put("text", String(Character.toChars(character))))
  }

  override fun onKeyDown(keyCode: Int, event: KeyEvent): Boolean = isEditing && key(event) || super.onKeyDown(keyCode, event)

  private inner class Connection : BaseInputConnection(this@ContentEditor, true) {
    override fun getEditable(): Editable = mirror

    override fun beginBatchEdit(): Boolean {
      batch++
      return true
    }

    override fun endBatchEdit(): Boolean {
      if (batch > 0) batch--
      if (batch == 0) report()
      return batch > 0
    }

    override fun commitText(text: CharSequence, newCursorPosition: Int): Boolean =
      call("editor.insert", JSONObject().put("text", text.toString()))

    override fun setComposingText(text: CharSequence, newCursorPosition: Int): Boolean {
      val length = text.length
      val caret = if (newCursorPosition > 0) length + newCursorPosition - 1 else newCursorPosition
      val inside = caret.coerceIn(0, length)
      return call("editor.mark", JSONObject().put("text", text.toString()).put("start", inside).put("end", inside))
    }

    override fun setComposingRegion(start: Int, end: Int): Boolean =
      call("editor.region", JSONObject().put("start", minOf(start, end)).put("end", maxOf(start, end)))

    override fun finishComposingText(): Boolean = call("editor.unmark")

    override fun deleteSurroundingText(beforeLength: Int, afterLength: Int): Boolean =
      call("editor.surrounding", JSONObject().put("before", beforeLength).put("after", afterLength))

    override fun deleteSurroundingTextInCodePoints(beforeLength: Int, afterLength: Int): Boolean {
      val text = mirror.toString()
      var before = start
      repeat(beforeLength) { if (before > 0) before = text.offsetByCodePoints(before, -1) }
      var after = end
      repeat(afterLength) { if (after < text.length) after = text.offsetByCodePoints(after, 1) }
      return deleteSurroundingText(start - before, after - end)
    }

    override fun setSelection(start: Int, end: Int): Boolean =
      call("editor.select", JSONObject().put("start", start).put("end", end))

    override fun sendKeyEvent(event: KeyEvent): Boolean = key(event)

    override fun performEditorAction(editorAction: Int): Boolean =
      when (editorAction) {
        EditorInfo.IME_ACTION_NEXT, EditorInfo.IME_ACTION_PREVIOUS -> true
        else -> call("editor.key", JSONObject().put("key", "Enter"))
      }

    override fun commitCompletion(text: CompletionInfo): Boolean = commitText(text.text ?: "", 1)

    override fun commitCorrection(correctionInfo: CorrectionInfo): Boolean = true

    override fun performPrivateCommand(action: String, data: Bundle?): Boolean = false
  }
}
