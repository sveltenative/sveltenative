// Generated from clipboard.native.ts by Svelte Native. Edits are overwritten.
package dev.sveltenative.specs

import androidx.annotation.Keep
import dev.sveltenative.BlobRef
import dev.sveltenative.DOMException
import dev.sveltenative.JSFunction
import dev.sveltenative.JSONValue
import dev.sveltenative.NativeModule
import dev.sveltenative.NativeObject
import dev.sveltenative.NativeReader
import dev.sveltenative.NativeRecord
import dev.sveltenative.NativeResult
import dev.sveltenative.NativeWriter
import dev.sveltenative.nativeEnum
import kotlinx.coroutines.flow.Flow

internal data class ClipboardItem(
  val type: String,
  val data: ByteArray,
) : NativeRecord {
  override fun write(w: NativeWriter) {
    w.string(this.type)
    w.buffer(this.data)
  }

  companion object {
    fun read(r: NativeReader): ClipboardItem = ClipboardItem(type = r.string(), data = r.buffer())
  }
}

internal abstract class SnClipboardSpec : NativeModule("sn.clipboard", "b563a0ab68ce1167") {
  abstract fun write(items: List<ClipboardItem>)

  abstract suspend fun read(): List<ClipboardItem>?

  final override val nativeSignatures: Array<String> = arrayOf("()V", "(D)V")

  @Keep
  protected fun __sn0() {
    val r = nativeReader()
    val a0 = r.array { ClipboardItem.read(this) }
    write(a0)
  }

  @Keep
  protected fun __sn1(call: Double) {
    nativeLaunch(call) {
      val value = read()
      val w = nativeWriter()
      w.optional(value) { x1 -> this.array(x1) { x2 -> x2.write(this) } }
      NativeResult.Bytes(w.bytes())
    }
  }
}
