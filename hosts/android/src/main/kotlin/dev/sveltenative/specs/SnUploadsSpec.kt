// Generated from uploads.native.ts by Svelte Native. Edits are overwritten.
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

internal abstract class SnUploadsSpec : NativeModule("sn.uploads", "acc484c4fd02a63c") {
  abstract fun start(id: Double, method: String, url: String, headers: List<List<String>>, hasCredentials: Boolean)

  abstract fun write(id: Double, data: java.nio.ByteBuffer)

  abstract fun end(id: Double)

  final override val nativeSignatures: Array<String> = arrayOf("(DLjava/lang/String;Ljava/lang/String;Z)V", "(DLjava/nio/ByteBuffer;)V", "(D)V")

  @Keep
  protected fun __sn0(a0: Double, a1: String, a2: String, a4: Boolean) {
    val r = nativeReader()
    val a3 = r.array { this.array { this.string() } }
    start(a0, a1, a2, a3, a4)
  }

  @Keep
  protected fun __sn1(a0: Double, a1: java.nio.ByteBuffer) {
    write(a0, a1)
  }

  @Keep
  protected fun __sn2(a0: Double) {
    end(a0)
  }
}
