// Generated from permissions.native.ts by Svelte Native. Edits are overwritten.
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

internal abstract class SnPermissionsSpec : NativeModule("sn.permissions", "e0268493e94d329d") {
  abstract suspend fun openSettings()

  final override val nativeSignatures: Array<String> = arrayOf("(D)V")

  @Keep
  protected fun __sn0(call: Double) {
    nativeLaunch(call) {
      openSettings()
      NativeResult.Void
    }
  }
}
