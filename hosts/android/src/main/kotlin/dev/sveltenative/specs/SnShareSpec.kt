// Generated from share.native.ts by Svelte Native. Edits are overwritten.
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

internal abstract class SnShareSpec : NativeModule("sn.share", "909efcd22feab8fa") {
  abstract suspend fun share(title: String, text: String, url: String, files: List<BlobRef>): Boolean

  abstract fun dismiss()

  final override val nativeSignatures: Array<String> = arrayOf("(DLjava/lang/String;Ljava/lang/String;Ljava/lang/String;)V", "()V")

  @Keep
  protected fun __sn0(call: Double, a0: String, a1: String, a2: String) {
    val r = nativeReader()
    val a3 = r.array { this.file() }
    nativeLaunch(call) {
      NativeResult.Bool(share(a0, a1, a2, a3))
    }
  }

  @Keep
  protected fun __sn1() {
    dismiss()
  }
}
