package dev.sveltenative

import android.content.Context
import android.graphics.Typeface
import android.os.Handler
import android.os.Looper
import java.io.File
import java.io.IOException
import java.nio.ByteBuffer
import java.security.MessageDigest
import okhttp3.Call
import okhttp3.Callback
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import kotlin.math.max
import kotlin.math.roundToInt

internal class WebFace(
  val family: String,
  val weight: ClosedFloatingPointRange<Float>,
  val stretch: ClosedFloatingPointRange<Float>,
  val style: Int,
  val ranges: List<IntRange>,
  val sources: List<Source>,
) {
  class Source(val url: String, val format: String, val local: Boolean)

  sealed interface State {
    data object Idle : State

    data object Loading : State

    data object Failed : State

    class Loaded(val file: File?, val local: Typeface?, val glyphs: List<IntRange>? = null) : State
  }

  var state: State = State.Idle
  var index = 0
  val status: Int
    get() = when (state) {
      State.Idle -> 0
      State.Loading -> 1
      is State.Loaded -> 2
      State.Failed -> 3
    }
  private val typefaces = HashMap<String, Typeface>()

  val identity = "$family|${sources.joinToString { it.url }}|$weight|$stretch|$style|$ranges"

  fun covers(point: Int): Boolean {
    if (ranges.none { point in it }) return false
    val glyphs = (state as? State.Loaded)?.glyphs ?: return true
    var low = 0
    var high = glyphs.size - 1
    while (low <= high) {
      val middle = (low + high) ushr 1
      val range = glyphs[middle]
      when {
        point < range.first -> high = middle - 1
        point > range.last -> low = middle + 1
        else -> return true
      }
    }
    return false
  }

  fun rank(desired: Int, italic: Boolean, width: Float): Triple<Float, Int, Float> {
    val narrower = width - stretch.endInclusive
    val wider = stretch.start - width
    val stretchRank =
      when {
        width in stretch -> 0f
        width <= 100 -> if (narrower > 0) narrower else 1000 + wider
        else -> if (wider > 0) wider else 1000 + narrower
      }
    val styleRank = if (italic) intArrayOf(2, 0, 1)[style.coerceIn(0, 2)] else intArrayOf(0, 2, 1)[style.coerceIn(0, 2)]
    val wanted = desired.toFloat()
    if (wanted in weight) return Triple(stretchRank, styleRank, 0f)
    val below = wanted - weight.endInclusive
    val above = weight.start - wanted
    val distance =
      when {
        wanted < 400 -> if (below > 0) below else 1000 + above
        wanted > 500 -> if (above > 0) above else 1000 + below
        above > 0 && weight.start <= 500 -> above
        below > 0 -> 500 + below
        else -> 1000 + above
      }
    return Triple(stretchRank, styleRank, distance)
  }

  fun typeface(desired: Int, axes: List<Pair<String, Float>>): Typeface? {
    val loaded = state as? State.Loaded ?: return null
    loaded.local?.let { return it }
    val file = loaded.file ?: return null
    val clamped = desired.toFloat().coerceIn(weight.start, weight.endInclusive).roundToInt()
    val settings = LinkedHashMap<String, Float>()
    settings["wght"] = clamped.toFloat()
    for ((tag, value) in axes) settings[tag] = if (tag == "wdth") value.coerceIn(stretch.start, stretch.endInclusive) else value
    val key = settings.entries.joinToString { "'${it.key}' ${it.value}" }
    return typefaces.getOrPut(key) {
      Typeface.Builder(file)
        .setFontVariationSettings(key)
        .setWeight(clamped.coerceIn(1, 1000))
        .setItalic(style != 0)
        .build()
    }
  }

  companion object {
    fun parse(encoded: String): WebFace {
      val parts = encoded.split('\u0001')
      val ranges =
        parts[4].split(',').filter { it.isNotEmpty() }.map { range ->
          val (start, end) = range.split('-').map { it.toLong().coerceAtMost(Int.MAX_VALUE.toLong()).toInt() }
          start..max(start, end)
        }
      val sources =
        parts[5].split('\u0002').filter { it.isNotEmpty() }.map { source ->
          val (url, format, local) = source.split('\u0003')
          Source(url, format.lowercase(), local == "1")
        }
      val low = parts[1].toFloat()
      val narrow = parts[6].toFloat()
      return WebFace(
        parts[0].lowercase(),
        low..max(low, parts[2].toFloat()),
        narrow..max(narrow, parts[7].toFloat()),
        parts[3].toFloat().toInt(),
        ranges,
        sources,
      )
    }
  }
}

internal class Fonts(
  context: Context,
  private val http: OkHttpClient,
  private val resolve: (String) -> String,
  private val host: () -> NativeHost,
) {
  var faces: Map<String, List<WebFace>> = emptyMap()
    private set
  var onChange: () -> Unit = {}
  private val handler = Handler(Looper.getMainLooper())
  private val directory = context.cacheDir.resolve("sveltenative-fonts")
  private var scheduled = false

  private var all: List<WebFace> = emptyList()

  fun show(list: List<WebFace>) {
    val previous = all.associateBy { it.identity }
    all = list.mapIndexed { index, face -> (previous[face.identity] ?: face).also { it.index = index } }
    faces = all.groupBy { it.family }
    onChange()
  }

  fun load(index: Int) {
    all.getOrNull(index)?.let(::load)
  }

  fun load(face: WebFace) {
    if (face.state != WebFace.State.Idle) return
    face.state = WebFace.State.Loading
    host().fontStatus(face.index, face.status)
    handler.post { host().fontsChanged() }
    attempt(face, 0)
  }

  private fun attempt(face: WebFace, index: Int) {
    val source = face.sources.getOrNull(index)
    if (source == null) {
      face.state = WebFace.State.Failed
      loaded(face)
      return
    }
    if (source.local) {
      val typeface = Typeface.create(source.url, Typeface.NORMAL).takeIf { it !== Typeface.DEFAULT }
      if (typeface == null) return attempt(face, index + 1)
      face.state = WebFace.State.Loaded(null, typeface)
      loaded(face)
      return
    }
    if (source.format !in FORMATS) return attempt(face, index + 1)
    val url = resolve(source.url)
    val request = runCatching { Request.Builder().url(url).build() }.getOrNull() ?: return attempt(face, index + 1)
    http.newCall(request).enqueue(
      object : Callback {
        override fun onFailure(call: Call, e: IOException) {
          handler.post { attempt(face, index + 1) }
        }

        override fun onResponse(call: Call, response: Response) {
          val body = response.use { if (it.isSuccessful) it.body.bytes() else null }
          handler.post { register(face, index, url, body) }
        }
      },
    )
  }

  private fun register(face: WebFace, index: Int, url: String, body: ByteArray?) {
    val decoded = body?.let { host().decodeFont(it) }
    if (decoded == null || decoded.isEmpty()) return attempt(face, index + 1)
    val file = directory.resolve(digest(url) + ".ttf")
    val written = runCatching {
      directory.mkdirs()
      file.writeBytes(decoded)
      Typeface.Builder(file).build()
    }.getOrNull()
    if (written == null) return attempt(face, index + 1)
    face.state = WebFace.State.Loaded(file, null, runCatching { coverage(decoded) }.getOrNull())
    loaded(face)
  }

  private fun loaded(face: WebFace) {
    host().fontStatus(face.index, face.status)
    if (scheduled) return
    scheduled = true
    handler.post {
      scheduled = false
      onChange()
      host().invalidateFonts()
    }
  }

  private fun coverage(data: ByteArray): List<IntRange>? {
    val bytes = ByteBuffer.wrap(data)
    fun u16(at: Int) = bytes.getShort(at).toInt() and 0xffff
    val cmap = (0 until u16(4)).map { 12 + it * 16 }.firstOrNull { bytes.getInt(it) == CMAP }?.let { bytes.getInt(it + 8) } ?: return null
    var table = -1
    var format = 0
    for (record in (0 until u16(cmap + 2)).map { cmap + 4 + it * 8 }) {
      val platform = u16(record)
      val encoding = u16(record + 2)
      val offset = cmap + bytes.getInt(record + 4)
      val kind = u16(offset)
      val unicode = platform == 0 || platform == 3 && (encoding == 1 || encoding == 10)
      if (unicode && kind == 12 || unicode && kind == 4 && format != 12) {
        table = offset
        format = kind
      }
    }
    val out = ArrayList<IntRange>()
    when (format) {
      12 -> for (group in 0 until bytes.getInt(table + 12)) {
        val at = table + 16 + group * 12
        out += bytes.getInt(at)..bytes.getInt(at + 4)
      }
      4 -> {
        val segments = u16(table + 6) / 2
        for (segment in 0 until segments) {
          val end = u16(table + 14 + segment * 2)
          val start = u16(table + 16 + segments * 2 + segment * 2)
          if (start != 0xffff) out += start..end
        }
      }
      else -> return null
    }
    return out.sortedBy { it.first }
  }

  private fun digest(text: String): String =
    MessageDigest.getInstance("SHA-1").digest(text.toByteArray()).joinToString("") { "%02x".format(it) }

  private companion object {
    const val CMAP = 0x636d6170
    val FORMATS =
      setOf(
        "", "woff", "woff2", "truetype", "opentype", "woff-variations", "woff2-variations", "truetype-variations",
        "opentype-variations",
      )
  }
}
