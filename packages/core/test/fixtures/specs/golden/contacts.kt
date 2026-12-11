// Generated from contacts.native.ts by Svelte Native. Edits are overwritten.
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

enum class ContactsPermission(val value: String) {
  Contacts("contacts"),
}

enum class ContactsPermissionState(val value: String) {
  Granted("granted"),
  Denied("denied"),
  Prompt("prompt"),
}

/** The user's contacts. */
abstract class ContactsSpec : NativeModule("Contacts", "d11855b9794c3413") {
  /** How many contacts the address book holds. */
  abstract suspend fun count(): Double

  /** The current state of one of the spec's permissions. */
  abstract suspend fun permissionState(name: ContactsPermission): ContactsPermissionState

  /** Asks the user for one of the spec's permissions and returns the new state. */
  abstract suspend fun requestPermission(name: ContactsPermission): ContactsPermissionState

  final override val nativeSignatures: Array<String> = arrayOf("(D)V", "(DI)V", "(DI)V")

  @Keep
  protected fun __sn0(call: Double) {
    nativeLaunch(call) {
      NativeResult.Number(count())
    }
  }

  @Keep
  protected fun __sn1(call: Double, a0: Int) {
    nativeLaunch(call) {
      NativeResult.Number(permissionState(nativeEnum(ContactsPermission.entries, a0)).ordinal.toDouble())
    }
  }

  @Keep
  protected fun __sn2(call: Double, a0: Int) {
    nativeLaunch(call) {
      NativeResult.Number(requestPermission(nativeEnum(ContactsPermission.entries, a0)).ordinal.toDouble())
    }
  }
}
