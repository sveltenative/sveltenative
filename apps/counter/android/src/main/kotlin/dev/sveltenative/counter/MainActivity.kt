package dev.sveltenative.counter

import android.app.Activity
import android.os.Bundle
import dev.sveltenative.SvelteNativeView

class MainActivity : Activity() {
  private lateinit var view: SvelteNativeView

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    view = SvelteNativeView(this)
    setContentView(view)
    view.run()
  }

  override fun onDestroy() {
    view.destroy()
    super.onDestroy()
  }
}
