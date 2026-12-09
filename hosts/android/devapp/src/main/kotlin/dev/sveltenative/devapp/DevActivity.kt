package dev.sveltenative.devapp

import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.activity.ComponentActivity
import dev.sveltenative.Clients
import dev.sveltenative.SvelteNativeView
import java.io.IOException
import okhttp3.Call
import okhttp3.Callback
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener

class DevActivity : ComponentActivity() {
  private val main = Handler(Looper.getMainLooper())
  private val http by lazy { Clients.http(this) }
  private lateinit var server: HttpUrl
  private var view: SvelteNativeView? = null
  private var socket: WebSocket? = null
  private var generation = 0
  private var failures = 0

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    server = (intent.getStringExtra("server") ?: "http://localhost:5173").toHttpUrl()
    load()
  }

  override fun onDestroy() {
    generation++
    main.removeCallbacksAndMessages(null)
    socket?.cancel()
    view?.destroy()
    super.onDestroy()
  }

  private fun load() {
    val current = ++generation
    main.removeCallbacksAndMessages(null)
    socket?.cancel()
    socket = null
    val request = Request.Builder().url(server.resolve(CLIENT_PATH)!!).build()
    http.newCall(request).enqueue(
      object : Callback {
        override fun onFailure(call: Call, e: IOException) = onMain(current) { retry(e.toString()) }

        override fun onResponse(call: Call, response: Response) {
          val source = response.use { if (it.isSuccessful) it.body.string() else null }
          onMain(current) { if (source == null) retry("the dev client returned ${response.code}") else start(current, source) }
        }
      },
    )
  }

  private fun start(current: Int, source: String) {
    val previous = view
    val origin = "${server.scheme}://${server.host}:${server.port}"
    val next = SvelteNativeView(this, origin, "$origin/", previous?.url ?: server.toString())
    next.preferredDark = previous?.preferredDark
    next.preferredFontScale = previous?.preferredFontScale
    previous?.destroy()
    setContentView(next)
    view = next
    val pending = ArrayList<String>()
    var open = false
    val listener =
      object : WebSocketListener() {
        override fun onOpen(webSocket: WebSocket, response: Response) =
          onMain(current) {
            failures = 0
            open = true
            for (text in pending) webSocket.send(text)
            pending.clear()
          }

        override fun onMessage(webSocket: WebSocket, text: String) = onMain(current) { next.receive(text) }

        override fun onClosed(webSocket: WebSocket, code: Int, reason: String) = onMain(current) { retry("closed: $code") }

        override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) =
          onMain(current) { retry(t.toString()) }
      }
    val connection = http.newWebSocket(Request.Builder().url(server.resolve(HUB_PATH)!!).build(), listener)
    socket = connection
    next.onSend = { text -> if (open) connection.send(text) else pending.add(text) }
    next.onReload = ::load
    next.evaluate(source, server.resolve(CLIENT_PATH).toString())
  }

  private fun retry(reason: String) {
    val delay = (BACKOFF shl failures.coerceAtMost(4)).coerceAtMost(MAX_BACKOFF)
    failures++
    Log.w(TAG, "the dev server at $server is unreachable ($reason); retrying in $delay ms")
    socket?.cancel()
    socket = null
    generation++
    main.postDelayed(::load, delay)
  }

  private fun onMain(current: Int, body: () -> Unit) {
    main.post { if (current == generation) body() }
  }

  private companion object {
    const val TAG = "SvelteNative"
    const val CLIENT_PATH = "/__sveltenative/client.js"
    const val HUB_PATH = "/__sveltenative"
    const val BACKOFF = 250L
    const val MAX_BACKOFF = 4000L
  }
}
