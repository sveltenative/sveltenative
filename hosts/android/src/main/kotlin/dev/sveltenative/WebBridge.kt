package dev.sveltenative

import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.LocaleList
import android.os.Handler
import android.os.Looper
import android.provider.OpenableColumns
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.MimeTypeMap
import android.webkit.WebView
import android.widget.ListPopupWindow
import android.widget.PopupWindow
import android.widget.SimpleAdapter
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContract
import androidx.activity.result.contract.ActivityResultContracts
import java.io.File
import java.util.concurrent.Executors
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import okhttp3.MediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.Buffer
import okio.BufferedSink
import okio.ByteString
import okio.ByteString.Companion.toByteString
import okio.Pipe
import okio.buffer
import org.json.JSONArray
import org.json.JSONObject

internal class WebBridge(
  private val view: SvelteNativeView,
  private val client: OkHttpClient,
  private val network: Network,
  private val host: () -> NativeHost,
) {
  private class Upload(val sink: BufferedSink)

  private val main = Handler(Looper.getMainLooper())
  private val writer = Executors.newSingleThreadExecutor()
  private val uploads = HashMap<Int, Upload>()
  private val sockets = HashMap<Double, WebSocket>()
  private var bubble: PopupWindow? = null
  private var bubbleGeneration = 0
  private var scale = 0f
  private var pickCount = 0
  private var picking: ((List<Uri>) -> Unit)? = null
  private var valuePicker: ValuePicker? = null
  private var suggestions: ListPopupWindow? = null
  private var generation = 0
  private var isOnline = true
  private var languages = LocaleList.getDefault().toLanguageTags()
  private val connectivity = view.context.getSystemService(ConnectivityManager::class.java)
  private val networkCallback =
    object : ConnectivityManager.NetworkCallback() {
      override fun onCapabilitiesChanged(network: android.net.Network, capabilities: NetworkCapabilities) {
        val next = capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
        main.post { networkChanged(next) }
      }

      override fun onLost(network: android.net.Network) {
        main.post { networkChanged(false) }
      }
    }

  fun attach() {
    val _ = runCatching { connectivity?.registerDefaultNetworkCallback(networkCallback) }
  }

  fun detach() {
    val _ = runCatching { connectivity?.unregisterNetworkCallback(networkCallback) }
  }

  fun languagesChanged() {
    val next = LocaleList.getDefault().toLanguageTags()
    if (next == languages) return
    languages = next
    emit("languages", 0.0, JSONObject().put("languages", JSONArray(next.split(","))))
  }

  private fun networkChanged(next: Boolean) {
    if (next == isOnline) return
    isOnline = next
    emit("network", 0.0, JSONObject().put("isOnline", next))
  }

  fun handle(op: String, id: Double, json: String, data: ByteArray?): String {
    val detail = if (json.isEmpty()) JSONObject() else JSONObject(json)
    when (op) {
      "network" -> {
        isOnline =
          connectivity?.getNetworkCapabilities(connectivity.activeNetwork)
            ?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
        return isOnline.toString()
      }
      "system" ->
        return JSONObject()
          .put("os", Build.VERSION.RELEASE)
          .put("model", if (Build.VERSION.CODENAME == "REL") Build.MODEL else "")
          .apply { WebView.getCurrentWebViewPackage()?.versionName?.let { put("browser", it) } }
          .toString()
      "scale" -> return (if (scale == 0f) view.resources.displayMetrics.density else scale).toDouble().toString()
      "session.load" -> return JSONObject(sessions[detail.optString("origin")] ?: emptyMap<String, String>()).toString()
      "session.set" -> storeSession(detail)
      "session.clear" -> sessions.remove(detail.optString("origin"))
      "store.read" ->
        readStore(id, data ?: ByteArray(0), if (detail.has("limit")) detail.getInt("limit") else null, detail.optBoolean("reverse"))
      "store.write" -> writeStore(id, data ?: ByteArray(0))
      "store.estimate" -> return view.data.estimate().toString()
      "selection.set" -> select(id.toInt(), detail)
      "text.selection" -> view.selection.update(json)
      "editor.focus" -> view.editor.begin(detail)
      "editor.state" -> view.editor.state(detail)
      "editor.blur" -> view.editor.end()
      "editor.drive" -> view.editor.drive(detail)
      "clipboard.write" -> Clipboard.write(view.context, Clipboard.decode(detail, data))
      "clipboard.read" -> readClipboard(id)
      "bubble.show" -> showBubble(detail)
      "bubble.hide" -> hideBubble()
      "datalist.show" -> showSuggestions(id, detail)
      "datalist.hide" -> hideSuggestions()
      "picker.open" -> openPicker(id, detail)
      "picker.complete" -> {
        val open = valuePicker ?: return "false"
        open.complete(if (detail.isNull("value")) null else detail.optString("value"))
        return "true"
      }
      "file.pick" -> pick(id, detail)
      "download.save" -> save(detail, data ?: ByteArray(0))
      "file.complete" -> return complete(detail, data ?: ByteArray(0)).toString()
      "upload.start" -> startUpload(id.toInt(), detail)
      "upload.chunk" -> uploads[id.toInt()]?.let { upload -> data?.let { bytes -> write(upload, bytes) } }
      "upload.end" -> uploads.remove(id.toInt())?.let { upload -> writer.execute { val _ = runCatching { upload.sink.close() } } }
      "ws.open" -> openSocket(id, detail)
      "ws.send" -> send(id, detail, data)
      "ws.close" -> sockets[id]?.close(detail.optInt("code", 1000), detail.optString("reason"))
    }
    return ""
  }

  fun scaleChanged(next: Float) {
    if (next == scale) return
    val isKnown = scale != 0f
    scale = next
    if (isKnown) emit("scale", 0.0, JSONObject().put("scale", next.toDouble()))
  }

  fun selectionChanged(id: Int, anchor: Int, focus: Int) =
    emit("selection", id.toDouble(), JSONObject().put("anchor", anchor).put("focus", focus))

  fun reset() {
    generation++
    picking = null
    valuePicker?.complete(null)
    valuePicker = null
    for (socket in sockets.values) socket.cancel()
    sockets.clear()
    for (upload in uploads.values) writer.execute { val _ = runCatching { upload.sink.close() } }
    uploads.clear()
    hideBubble()
    hideSuggestions()
  }

  private fun readStore(id: Double, range: ByteArray, limit: Int?, isReverse: Boolean) {
    val current = generation
    view.data.read(range, limit, isReverse) { bytes, failure ->
      main.post { if (current == generation) storeDone(id, failure, bytes) }
    }
  }

  private fun writeStore(id: Double, ops: ByteArray) {
    val current = generation
    view.data.write(ops) { failure -> main.post { if (current == generation) storeDone(id, failure, null) } }
  }

  private fun readClipboard(id: Double) {
    val current = generation
    val isFocused = view.hasWindowFocus()
    val context = view.context
    writer.execute {
      val entries = if (isFocused) Clipboard.entries(context) ?: emptyList() else null
      main.post {
        if (current != generation) return@post
        if (entries == null) emit("clipboard.read", id, JSONObject().put("denied", true))
        else Clipboard.encode(entries).let { (detail, bytes) -> emit("clipboard.read", id, detail, bytes) }
      }
    }
  }

  private fun storeDone(id: Double, failure: DataStore.Failure?, bytes: ByteArray?) {
    val detail = JSONObject()
    if (failure != null) detail.put("error", failure.message ?: "").put("quota", failure.isQuota)
    emit("store.done", id, detail, bytes)
  }

  private fun emit(op: String, id: Double, detail: JSONObject = JSONObject(), data: ByteArray? = null) {
    host().webEvent(op, id, detail.toString(), data)
  }

  private fun storeSession(detail: JSONObject) {
    val items = sessions.getOrPut(detail.optString("origin")) { HashMap() }
    val key = detail.optString("key")
    if (detail.isNull("value")) items.remove(key) else items[key] = detail.optString("value")
  }

  private fun select(id: Int, detail: JSONObject) {
    val start = detail.optInt("start")
    val end = detail.optInt("end", start)
    if (detail.optString("direction") == "backward") view.field(id)?.select(end, start) else view.field(id)?.select(start, end)
  }

  private fun showBubble(detail: JSONObject) {
    hideBubble()
    val density = view.resources.displayMetrics.density
    val label =
      TextView(view.context).apply {
        text = detail.optString("message")
        setTextColor(Color.BLACK)
        textSize = 14f
        val padding = (10 * density).roundToInt()
        setPadding(padding, (8 * density).roundToInt(), padding, (8 * density).roundToInt())
        background = GradientDrawable().apply {
          setColor(Color.WHITE)
          cornerRadius = 8 * density
          setStroke(density.roundToInt(), Color.LTGRAY)
        }
        elevation = 6 * density
        maxWidth = (320 * density).roundToInt()
      }
    label.measure(
      View.MeasureSpec.makeMeasureSpec(view.width, View.MeasureSpec.AT_MOST),
      View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED),
    )
    val origin = IntArray(2).also(view::getLocationInWindow)
    val left = (detail.optDouble("x", 0.0) * density).roundToInt()
    val top = (detail.optDouble("y", 0.0) * density).roundToInt()
    val bottom = top + (detail.optDouble("height", 0.0) * density).roundToInt()
    val gap = (6 * density).roundToInt()
    val x = min(max(gap, left), max(gap, view.width - label.measuredWidth - gap))
    val limit = if (detail.has("limit")) min(view.height, (detail.optDouble("limit") * density).roundToInt()) else view.height
    val y = if (bottom + gap + label.measuredHeight > limit) top - gap - label.measuredHeight else bottom + gap
    val popup = PopupWindow(label, ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, false)
    popup.isTouchable = false
    popup.showAtLocation(view, Gravity.NO_GRAVITY, origin[0] + x, origin[1] + y)
    bubble = popup
    val generation = ++bubbleGeneration
    main.postDelayed({ if (bubbleGeneration == generation) hideBubble() }, BUBBLE_MILLIS)
  }

  private fun hideBubble() {
    bubble?.dismiss()
    bubble = null
  }

  private fun showSuggestions(id: Double, detail: JSONObject) {
    val field = view.field(id.toInt()) ?: return
    val options = detail.optJSONArray("options") ?: JSONArray()
    val rows =
      (0 until options.length()).mapNotNull { index ->
        val option = options.optJSONObject(index) ?: return@mapNotNull null
        mapOf("value" to option.optString("value"), "label" to option.optString("label"))
      }
    val popup =
      suggestions
        ?: ListPopupWindow(view.context).apply {
          inputMethodMode = PopupWindow.INPUT_METHOD_NEEDED
          isModal = false
          suggestions = this
        }
    popup.anchorView = field
    popup.width = max(field.width, (200 * view.resources.displayMetrics.density).roundToInt())
    popup.setAdapter(
      SimpleAdapter(view.context, rows, android.R.layout.simple_list_item_2, arrayOf("value", "label"), intArrayOf(android.R.id.text1, android.R.id.text2)),
    )
    popup.setOnItemClickListener { _, _, position, _ ->
      val value = rows.getOrNull(position)?.get("value") ?: return@setOnItemClickListener
      emit("datalist.picked", id, JSONObject().put("value", value))
    }
    popup.show()
  }

  private fun hideSuggestions() {
    suggestions?.dismiss()
    suggestions = null
  }

  private fun openPicker(id: Double, detail: JSONObject) {
    valuePicker?.complete(null)
    val current = generation
    val picker =
      ValuePicker(view.context, detail.optString("type"), detail.optString("value"), detail.optString("min"), detail.optString("max")) {
        value ->
        valuePicker = null
        if (current == generation) emit("picker.picked", id, JSONObject().put("value", value ?: JSONObject.NULL))
      }
    valuePicker = picker
    picker.show()
  }

  private fun pick(id: Double, detail: JSONObject) {
    val activity = view.context as? ComponentActivity
    if (activity == null) {
      emit("file.picked", id, JSONObject().put("files", JSONObject.NULL))
      return
    }
    val accept =
      detail.optString("accept").split(",").map { it.trim().lowercase() }.filter { it.isNotEmpty() }
    val isMultiple = detail.optBoolean("multiple")
    val isMedia = accept.isNotEmpty() && accept.all { it.startsWith("image/") || it.startsWith("video/") }
    val key = "sveltenative.file.${pickCount++}"
    var launcher: ActivityResultLauncher<*>? = null
    val done = { uris: List<Uri> ->
      picking = null
      launcher?.unregister()
      deliver(id, uris)
    }
    picking = done
    if (isMedia) {
      val hasImages = accept.any { it.startsWith("image/") }
      val hasVideos = accept.any { it.startsWith("video/") }
      val type =
        when {
          hasImages && hasVideos -> ActivityResultContracts.PickVisualMedia.ImageAndVideo
          hasVideos -> ActivityResultContracts.PickVisualMedia.VideoOnly
          else -> ActivityResultContracts.PickVisualMedia.ImageOnly
        }
      val request = PickVisualMediaRequest.Builder().setMediaType(type).build()
      if (isMultiple) {
        val registered = activity.activityResultRegistry.register(key, ActivityResultContracts.PickMultipleVisualMedia(), done)
        launcher = registered
        registered.launch(request)
      } else {
        val registered =
          activity.activityResultRegistry.register(key, ActivityResultContracts.PickVisualMedia()) { done(listOfNotNull(it)) }
        launcher = registered
        registered.launch(request)
      }
      return
    }
    val types = mimeTypes(accept)
    if (isMultiple) {
      val registered = activity.activityResultRegistry.register(key, ActivityResultContracts.OpenMultipleDocuments(), done)
      launcher = registered
      registered.launch(types)
    } else {
      val contract: ActivityResultContract<Array<String>, Uri?> = ActivityResultContracts.OpenDocument()
      val registered = activity.activityResultRegistry.register(key, contract) { done(listOfNotNull(it)) }
      launcher = registered
      registered.launch(types)
    }
  }

  private fun save(detail: JSONObject, data: ByteArray) {
    val activity = view.context as? ComponentActivity ?: return
    val type = detail.optString("type").substringBefore(';').trim().ifEmpty { "application/octet-stream" }
    var launcher: ActivityResultLauncher<String>? = null
    launcher =
      activity.activityResultRegistry.register("sveltenative.download.${pickCount++}", ActivityResultContracts.CreateDocument(type)) { uri ->
        launcher?.unregister()
        if (uri != null) writer.execute { val _ = runCatching { activity.contentResolver.openOutputStream(uri)?.use { it.write(data) } } }
      }
    launcher.launch(detail.optString("name").ifEmpty { "download" })
  }

  private fun complete(detail: JSONObject, data: ByteArray): Boolean {
    val done = picking ?: return false
    val activity = view.context as? ComponentActivity ?: return false
    val directory = File(activity.cacheDir, "sveltenative-pick-${System.nanoTime()}").apply { mkdirs() }
    val files = detail.optJSONArray("files") ?: JSONArray()
    val uris = ArrayList<Uri>()
    var offset = 0
    for (index in 0 until files.length()) {
      val file = files.optJSONObject(index) ?: continue
      val size = file.optInt("size")
      val target = File(directory, file.optString("name", "file"))
      target.writeBytes(data.copyOfRange(offset, offset + size))
      uris.add(Uri.fromFile(target))
      offset += size
    }
    activity.startActivity(
      Intent(activity, activity.javaClass).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP),
    )
    done(uris)
    return true
  }

  private fun mimeTypes(accept: List<String>): Array<String> {
    val types =
      accept.mapNotNull { token ->
        if (token.startsWith(".")) {
          MimeTypeMap.getSingleton().getMimeTypeFromExtension(token.drop(1))
        } else {
          token
        }
      }
    return if (types.isEmpty()) arrayOf("*/*") else types.toTypedArray()
  }

  private fun deliver(id: Double, uris: List<Uri>) {
    if (uris.isEmpty()) {
      emit("file.picked", id, JSONObject().put("files", JSONObject.NULL))
      return
    }
    val resolver = view.context.contentResolver
    val list = JSONArray()
    val data = Buffer()
    for (uri in uris) {
      val bytes = resolver.openInputStream(uri)?.use { it.readBytes() } ?: continue
      var name = uri.lastPathSegment ?: "file"
      resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
        if (cursor.moveToFirst()) name = cursor.getString(0) ?: name
      }
      list.put(
        JSONObject()
          .put("name", name)
          .put(
            "type",
            resolver.getType(uri)
              ?: MimeTypeMap.getSingleton().getMimeTypeFromExtension(MimeTypeMap.getFileExtensionFromUrl(uri.toString()))
              ?: "",
          )
          .put("size", bytes.size)
          .put("lastModified", System.currentTimeMillis()),
      )
      data.write(bytes)
    }
    emit("file.picked", id, JSONObject().put("files", list), data.readByteArray())
  }

  private fun startUpload(id: Int, detail: JSONObject) {
    val pairs = detail.optJSONArray("headers") ?: JSONArray()
    val headers = ArrayList<String>()
    for (index in 0 until pairs.length()) {
      val pair = pairs.optJSONArray(index) ?: continue
      headers.add(pair.optString(0))
      headers.add(pair.optString(1))
    }
    val pipe = Pipe(PIPE_BYTES)
    uploads[id] = Upload(pipe.sink.buffer())
    network.start(
      id,
      detail.optString("method", "POST"),
      detail.optString("url"),
      headers.toTypedArray(),
      detail.optBoolean("credentials", true),
    ) { type ->
      object : RequestBody() {
        override fun contentType(): MediaType? = type

        override fun contentLength(): Long = -1

        override fun isOneShot(): Boolean = true

        override fun writeTo(sink: BufferedSink) {
          val chunk = Buffer()
          pipe.source.use { source ->
            while (source.read(chunk, PIPE_BYTES) != -1L) {
              sink.write(chunk, chunk.size)
              sink.flush()
            }
          }
        }
      }
    }
  }

  private fun write(upload: Upload, bytes: ByteArray) {
    writer.execute {
      val _ = runCatching {
        upload.sink.write(bytes)
        upload.sink.flush()
      }
    }
  }

  private fun openSocket(id: Double, detail: JSONObject) {
    val request =
      try {
        val builder = Request.Builder().url(detail.optString("url"))
        val protocols = detail.optJSONArray("protocols")
        if (protocols != null && protocols.length() > 0) {
          builder.header("Sec-WebSocket-Protocol", (0 until protocols.length()).joinToString(", ") { protocols.optString(it) })
        }
        builder.build()
      } catch (_: IllegalArgumentException) {
        emit("ws.error", id)
        emit("ws.close", id, JSONObject().put("code", 1006).put("reason", "").put("wasClean", false))
        return
      }
    sockets[id] = client.newWebSocket(request, listener(id))
  }

  private fun listener(id: Double) =
    object : WebSocketListener() {
      private fun post(action: () -> Unit) = main.post { if (sockets.containsKey(id)) action() }

      override fun onOpen(webSocket: WebSocket, response: Response) {
        val protocol = response.header("Sec-WebSocket-Protocol") ?: ""
        val extensions = response.header("Sec-WebSocket-Extensions") ?: ""
        post { emit("ws.open", id, JSONObject().put("protocol", protocol).put("extensions", extensions)) }
      }

      override fun onMessage(webSocket: WebSocket, text: String) {
        post { emit("ws.message", id, JSONObject().put("text", text)) }
      }

      override fun onMessage(webSocket: WebSocket, bytes: ByteString) {
        val data = bytes.toByteArray()
        post { emit("ws.message", id, JSONObject(), data) }
      }

      override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
        webSocket.close(code, reason)
      }

      override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
        post {
          sockets.remove(id)
          emit("ws.close", id, JSONObject().put("code", code).put("reason", reason).put("wasClean", true))
        }
      }

      override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
        post {
          sockets.remove(id)
          emit("ws.error", id)
          emit("ws.close", id, JSONObject().put("code", 1006).put("reason", "").put("wasClean", false))
        }
      }
    }

  private fun send(id: Double, detail: JSONObject, data: ByteArray?) {
    val socket = sockets[id] ?: return
    val size: Int
    if (data != null) {
      size = data.size
      socket.send(data.toByteString())
    } else {
      val text = detail.optString("text")
      size = text.toByteArray().size
      socket.send(text)
    }
    main.post { emit("ws.sent", id, JSONObject().put("size", size)) }
  }

  private companion object {
    const val BUBBLE_MILLIS = 5000L
    const val PIPE_BYTES = 64L * 1024
    val sessions = HashMap<String, HashMap<String, String>>()
  }
}
