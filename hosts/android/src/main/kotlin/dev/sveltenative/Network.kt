package dev.sveltenative

import android.os.Handler
import android.os.Looper
import java.io.IOException
import okhttp3.Call
import okhttp3.Callback
import okhttp3.MediaType
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response

internal class Network(private val client: OkHttpClient, private val host: () -> NativeHost) {
  private val main = Handler(Looper.getMainLooper())
  private val calls = HashMap<Int, Any>()

  fun request(id: Int, method: String, url: String, headers: Array<String>, body: ByteArray?) =
    start(id, method, url, headers) { type ->
      (body ?: if (method.uppercase() in BODY_METHODS) ByteArray(0) else null)?.toRequestBody(type)
    }

  fun start(id: Int, method: String, url: String, headers: Array<String>, body: (MediaType?) -> RequestBody?) {
    val call =
      try {
        val builder = Request.Builder().url(url)
        var type: MediaType? = null
        for (index in 0 until headers.size - 1 step 2) {
          builder.addHeader(headers[index], headers[index + 1])
          if (headers[index].equals("content-type", ignoreCase = true)) type = headers[index + 1].toMediaTypeOrNull()
        }
        client.newCall(builder.method(method, body(type)).build())
      } catch (error: IllegalArgumentException) {
        val token = Any()
        calls[id] = token
        finish(id, token, error.message ?: error.toString())
        return
      }
    calls[id] = call
    call.enqueue(
      object : Callback {
        override fun onFailure(call: Call, e: IOException) {
          finish(id, call, e.message ?: e.toString())
        }

        override fun onResponse(call: Call, response: Response) {
          response.use {
            val names = response.headers
            val flat = Array(names.size * 2) { if (it % 2 == 0) names.name(it / 2) else names.value(it / 2) }
            val status = response.code
            val message = response.message
            val finalUrl = response.request.url.toString()
            main.post { if (calls[id] === call) host().responded(id, status, message, finalUrl, flat) }
            val source = response.body.source()
            val buffer = ByteArray(CHUNK)
            try {
              while (true) {
                val read = source.read(buffer)
                if (read < 0) break
                val chunk = buffer.copyOf(read)
                main.post { if (calls[id] === call) host().received(id, chunk) }
              }
            } catch (e: IOException) {
              finish(id, call, e.message ?: e.toString())
              return
            }
          }
          finish(id, call, null)
        }
      },
    )
  }

  private fun finish(id: Int, token: Any, error: String?) {
    main.post {
      if (calls[id] !== token) return@post
      calls.remove(id)
      host().completed(id, error)
    }
  }

  fun cancel(id: Int) {
    (calls.remove(id) as? Call)?.cancel()
  }

  fun cancelAll() {
    for (call in calls.values) (call as? Call)?.cancel()
    calls.clear()
  }

  private companion object {
    const val CHUNK = 64 * 1024
    val BODY_METHODS = setOf("POST", "PUT", "PATCH", "PROPPATCH", "REPORT")
  }
}
