// Generated from deck.native.ts by Svelte Native. Edits are overwritten.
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

data class Shelf(
  val sessions: List<SessionSpec>,
) : NativeRecord {
  override fun write(w: NativeWriter) {
    w.array(this.sessions) { x1 -> this.obj(x1) }
  }

  companion object {
    fun read(r: NativeReader): Shelf = Shelf(sessions = r.array { this.obj<SessionSpec>() })
  }
}

/** Holds sessions that another spec declares. */
abstract class DeckSpec : NativeModule("Deck", "f2d0db79933241fe") {
  abstract fun hold(session: SessionSpec): Int

  abstract fun shelf(): Shelf

  abstract suspend fun first(): SessionSpec?

  final override val nativeSignatures: Array<String> = arrayOf("(D)I", "()[B", "(D)V")

  @Keep
  protected fun __sn0(a0: Double): Int {
    val b0 = nativeRequire<SessionSpec>(a0)
    return hold(b0)
  }

  @Keep
  protected fun __sn1(): ByteArray {
    val value = shelf()
    val w = nativeWriter()
    value.write(w)
    return w.bytes()
  }

  @Keep
  protected fun __sn2(call: Double) {
    nativeLaunch(call) {
      NativeResult.Number(nativeSend(first()))
    }
  }
}
