package dev.sveltenative

import android.content.pm.PackageManager
import android.os.Bundle
import androidx.activity.ComponentActivity

open class SvelteNativeActivity : ComponentActivity() {
  private var view: SvelteNativeView? = null
  private val origin by lazy {
    packageManager.getApplicationInfo(packageName, PackageManager.GET_META_DATA)
      .metaData
      ?.getString(ORIGIN)
      ?.trimEnd('/') ?: DEFAULT_ORIGIN
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    load(null)
  }

  override fun onDestroy() {
    view?.destroy()
    view = null
    super.onDestroy()
  }

  private fun load(url: String?) {
    val base = "$origin/"
    val previous = view
    val next = SvelteNativeView(this, origin, base, url ?: base, FILES)
    next.preferredDark = previous?.preferredDark
    next.preferredFontScale = previous?.preferredFontScale
    previous?.destroy()
    setContentView(next)
    view = next
    next.onReload = { load(next.url) }
    next.run()
  }

  private companion object {
    const val ORIGIN = "dev.sveltenative.origin"
    const val DEFAULT_ORIGIN = "https://localhost"
    const val FILES = "app"
  }
}
