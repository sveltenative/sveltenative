package dev.sveltenative

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.util.Base64
import androidx.exifinterface.media.ExifInterface
import coil3.Extras
import coil3.Image
import coil3.ImageLoader
import coil3.decode.DecodeResult
import coil3.decode.Decoder
import coil3.fetch.SourceFetchResult
import coil3.getExtra
import coil3.request.CachePolicy
import coil3.request.Disposable
import coil3.request.ImageRequest
import coil3.request.Options
import coil3.request.allowHardware
import coil3.size.Precision
import coil3.size.Size
import coil3.toBitmap
import java.net.URI
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

internal class Images(
  private val context: Context,
  private val baseURL: String,
  private val local: (String) -> String,
  private val host: () -> NativeHost,
) {
  private val loader = Clients.images(context)
  private val probes = HashMap<Int, Disposable>()
  private val waiting = LinkedHashMap<Int, String>()
  private val urgent = LinkedHashSet<Int>()
  private val flying = HashSet<Int>()

  fun resolve(source: String): String {
    val trimmed = source.trim()
    return baseURL.toHttpUrlOrNull()?.resolve(trimmed)?.toString()
      ?: runCatching { URI(baseURL).resolve(trimmed).toString() }.getOrDefault(trimmed)
  }

  fun load(id: Int, source: String, urgent: Boolean) {
    cancel(id)
    waiting[id] = source
    if (urgent) this.urgent.add(id)
    pump()
  }

  fun promote(id: Int) {
    if (waiting.containsKey(id)) urgent.add(id)
  }

  fun cancel(id: Int) {
    waiting.remove(id)
    urgent.remove(id)
    flying.remove(id)
    probes.remove(id)?.dispose()
  }

  fun cancelAll() {
    waiting.clear()
    urgent.clear()
    flying.clear()
    for (probe in probes.values) probe.dispose()
    probes.clear()
  }

  private fun pump() {
    while (flying.size < CONCURRENCY && waiting.isNotEmpty()) {
      val id = urgent.firstOrNull()?.also { urgent.remove(it) } ?: waiting.keys.first()
      val source = waiting.remove(id) ?: continue
      probe(id, source)
    }
  }

  private fun probe(id: Int, source: String) {
    val request =
      ImageRequest.Builder(context)
        .data(local(resolve(source)))
        .memoryCachePolicy(CachePolicy.DISABLED)
        .apply { extras[PROBE] = true }
        .listener(
          onSuccess = { _, result -> settle(id) { host().loaded(id, result.image.width, result.image.height) } },
          onError = { _, _ -> settle(id) { host().failed(id) } },
        )
        .build()
    flying.add(id)
    val disposable = loader.enqueue(request)
    if (id in flying) probes[id] = disposable
  }

  private fun settle(id: Int, report: () -> Unit) {
    if (!flying.remove(id)) return
    probes.remove(id)
    report()
    pump()
  }

  fun fetch(url: String, width: Int, height: Int, onBitmap: (Bitmap) -> Unit): Disposable =
    loader.enqueue(
      ImageRequest.Builder(context)
        .data(local(url))
        .size(width, height)
        .precision(Precision.INEXACT)
        .allowHardware(false)
        .target(onSuccess = { onBitmap(it.toBitmap()) })
        .build(),
    )

  val broken: Bitmap? by lazy {
    val bytes = Base64.decode(host().brokenImage().substringAfter(','), Base64.DEFAULT)
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
  }

  fun background(url: String, onError: () -> Unit = {}, onBitmap: (Bitmap) -> Unit): Disposable =
    loader.enqueue(
      ImageRequest.Builder(context)
        .data(local(resolve(url)))
        .size(Size.ORIGINAL)
        .allowHardware(false)
        .target(onError = { onError() }, onSuccess = { onBitmap(it.toBitmap()) })
        .build(),
    )

  private class Natural(override val width: Int, override val height: Int) : Image {
    override val size = 0L
    override val shareable = false

    override fun draw(canvas: Canvas) = Unit
  }

  object Probe : Decoder.Factory {
    override fun create(result: SourceFetchResult, options: Options, imageLoader: ImageLoader): Decoder? {
      if (!options.getExtra(PROBE)) return null
      return Decoder {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        result.source.source().peek().inputStream().use { BitmapFactory.decodeStream(it, null, bounds) }
        check(bounds.outWidth > 0 && bounds.outHeight > 0) { "the image could not be decoded" }
        val turned =
          runCatching {
            result.source.source().peek().inputStream().use { ExifInterface(it).rotationDegrees % 180 != 0 }
          }.getOrDefault(false)
        DecodeResult(
          image = if (turned) Natural(bounds.outHeight, bounds.outWidth) else Natural(bounds.outWidth, bounds.outHeight),
          isSampled = false,
        )
      }
    }
  }

  private companion object {
    const val CONCURRENCY = 8
    val PROBE = Extras.Key(default = false)
  }
}
