package dev.sveltenative

import android.annotation.SuppressLint
import android.content.pm.ApplicationInfo
import android.graphics.Color
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient

private const val HANDLER = "sveltenative"
private val FRAMED_SCHEMES = setOf("http", "https", "about", "data", "blob", "javascript")

internal class Frames : Module() {
  override fun definition() =
    ModuleDefinition {
      Name("#frames")

      View("#iframe", ::FrameView) {
        Events("message", "open", "navigate")
        Prop("page") { view: FrameView, page: List<String> -> view.load(page) }
        Function("run") { view: FrameView, script: String -> view.run(script) }
        OnDestroy { view: FrameView -> view.close() }
      }
    }
}

@SuppressLint("SetJavaScriptEnabled", "ViewConstructor", "JavascriptInterface")
internal class FrameView(private val events: ViewContext) : WebView(events.context) {
  private val main = Handler(Looper.getMainLooper())

  init {
    layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
    setBackgroundColor(Color.TRANSPARENT)
    isVerticalScrollBarEnabled = false
    isHorizontalScrollBarEnabled = false
    overScrollMode = OVER_SCROLL_NEVER
    settings.javaScriptEnabled = true
    settings.domStorageEnabled = true
    settings.mediaPlaybackRequiresUserGesture = true
    settings.setSupportMultipleWindows(true)
    CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
    if (context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0) setWebContentsDebuggingEnabled(true)
    addJavascriptInterface(Relay(), HANDLER)
    webViewClient = Navigation()
    webChromeClient = Windows()
  }

  private inner class Relay {
    @JavascriptInterface
    fun postMessage(text: String) {
      main.post { events.emit("message", mapOf("data" to text)) }
    }
  }

  private inner class Navigation : WebViewClient() {
    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
      val url = request.url
      if (request.isForMainFrame) {
        events.emit("navigate", mapOf("url" to url.toString()))
        return true
      }
      if (url.scheme?.lowercase() in FRAMED_SCHEMES) return false
      events.emit("open", mapOf("url" to url.toString()))
      return true
    }

    override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean = true
  }

  private inner class Windows : WebChromeClient() {
    override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, resultMsg: Message): Boolean {
      val probe = WebView(view.context)
      probe.webViewClient =
        object : WebViewClient() {
          override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            events.emit("open", mapOf("url" to request.url.toString()))
            main.post { probe.destroy() }
            return true
          }
        }
      (resultMsg.obj as WebViewTransport).webView = probe
      resultMsg.sendToTarget()
      return true
    }
  }

  fun load(page: List<String>) {
    if (page.size != 2) return
    loadDataWithBaseURL(page[0], page[1], "text/html", "utf-8", null)
  }

  fun run(script: String) {
    evaluateJavascript(script, null)
  }

  fun close() {
    stopLoading()
    removeJavascriptInterface(HANDLER)
    destroy()
  }
}
