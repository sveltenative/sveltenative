package dev.sveltenative

import android.app.Dialog
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.SurfaceTexture
import android.os.Handler
import android.os.Looper
import android.view.TextureView
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.VideoSize
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.extractor.ExtractorsFactory
import androidx.media3.extractor.flac.FlacExtractor
import androidx.media3.extractor.mkv.MatroskaExtractor
import androidx.media3.extractor.mp3.Mp3Extractor
import androidx.media3.extractor.mp4.FragmentedMp4Extractor
import androidx.media3.extractor.mp4.Mp4Extractor
import androidx.media3.extractor.ogg.OggExtractor
import androidx.media3.extractor.ts.AdtsExtractor
import androidx.media3.extractor.wav.WavExtractor
import androidx.media3.ui.PlayerControlView
import androidx.media3.ui.PlayerView
import java.nio.ByteBuffer
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min

internal class Media : Module() {
  override fun definition() =
    ModuleDefinition {
      Name("#media-views")

      View("#media", ::MediaView) {
        Events("metadata", "ready", "buffered", "time", "seeked", "ended", "error", "user", "volume", "seek", "fullscreen", "poster")
        Prop("kind") { view: MediaView, kind: String -> view.kind = kind }
        Prop("src") { view: MediaView, src: String -> view.load(src) }
        Prop("controls") { view: MediaView, isShown: Boolean -> view.showsControls = isShown }
        Prop("poster") { view: MediaView, poster: String -> view.poster = poster }
        Prop("showPoster") { view: MediaView, isShown: Boolean -> view.showsPoster = isShown }
        Prop("playing") { view: MediaView, isPlaying: Boolean -> view.wantsPlaying = isPlaying }
        Prop("muted") { view: MediaView, isMuted: Boolean -> view.isMuted = isMuted }
        Prop("volume") { view: MediaView, volume: Double -> view.volume = volume.toFloat() }
        Prop("rate") { view: MediaView, rate: Double -> view.rate = rate.toFloat() }
        Prop("fit") { view: MediaView, fit: String -> view.fit = fit }
        Prop("position") { view: MediaView, position: List<Double> -> view.position = position }
        Function("seek") { view: MediaView, time: Double -> view.seek(time) }
        Function("fullscreen") { view: MediaView, isActive: Boolean -> view.fullscreen(isActive) }
        Function("frame") { view: MediaView, id: Double -> view.frame(id.toInt()) }
        OnDestroy { view: MediaView -> view.close() }
      }
    }
}

@OptIn(UnstableApi::class)
internal class MediaView(private val events: ViewContext) : FrameLayout(events.context), Player.Listener, TextureView.SurfaceTextureListener {
  private val player =
    ExoPlayer.Builder(
      events.context,
      DefaultRenderersFactory(events.context).setEnableDecoderFallback(true),
      DefaultMediaSourceFactory(
        DataSource.Factory { BlobDataSource(DefaultDataSource.Factory(events.context).createDataSource()) },
        ExtractorsFactory {
          arrayOf(
            FragmentedMp4Extractor(),
            Mp4Extractor(),
            MatroskaExtractor(),
            OggExtractor(),
            Mp3Extractor(),
            AdtsExtractor(),
            WavExtractor(),
            FlacExtractor(),
          )
        },
      ),
    ).build()
  private val texture = TextureView(events.context)
  private val posterView = ImageView(events.context)
  private val controls = PlayerControlView(events.context)
  private val main = Handler(Looper.getMainLooper())
  private val transform = Matrix()
  private var source = ""
  private var hasMetadata = false
  private var isSeeking = false
  private var isApplying = false
  private var level = 0
  private var posterBitmap: Bitmap? = null
  private var posterLoading: Loading? = null
  private var dialog: Dialog? = null
  private val ticker = object : Runnable {
    override fun run() {
      if (hasMetadata && !isSeeking) {
        events.emit("time", mapOf("time" to player.currentPosition / 1000.0))
        buffered()
      }
      if (player.isPlaying) main.postDelayed(this, 250)
    }
  }

  var kind = "video"
    set(value) {
      field = value
      texture.visibility = if (value == "audio") GONE else VISIBLE
    }

  var showsControls = false
    set(value) {
      field = value
      controls.visibility = if (value) VISIBLE else GONE
      if (value) controls.show()
    }

  var poster = ""
    set(value) {
      if (value == field) return
      field = value
      loadPoster(value)
    }

  var showsPoster = true
    set(value) {
      field = value
      posterView.visibility = if (value && posterBitmap != null) VISIBLE else GONE
    }

  var wantsPlaying = false
    set(value) {
      if (value == field) return
      field = value
      apply()
    }

  var isMuted = false
    set(value) {
      field = value
      player.volume = if (value) 0f else volume
    }

  var volume = 1f
    set(value) {
      field = value
      player.volume = if (isMuted) 0f else value
    }

  var rate = 1f
    set(value) {
      field = value
      if (value > 0) player.setPlaybackSpeed(value)
    }

  var fit = "contain"
    set(value) {
      field = value
      fitVideo()
    }

  var position = listOf(0.5, 0.5)
    set(value) {
      field = value
      fitVideo()
    }

  init {
    setBackgroundColor(Color.TRANSPARENT)
    player.setAudioAttributes(AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MOVIE).build(), true)
    player.addListener(this)
    texture.surfaceTextureListener = this
    player.setVideoTextureView(texture)
    addView(texture, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    posterView.scaleType = ImageView.ScaleType.FIT_CENTER
    posterView.visibility = GONE
    addView(posterView, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    controls.player = player
    controls.showTimeoutMs = 3000
    controls.visibility = GONE
    controls.setOnFullScreenModeChangedListener { isFull -> fullscreen(isFull) }
    addView(controls, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    setOnClickListener { if (showsControls) controls.show() }
  }

  fun load(src: String) {
    if (src == source) return
    source = src
    hasMetadata = false
    level = 0
    if (src.isEmpty()) {
      player.clearMediaItems()
      return
    }
    player.setMediaItem(MediaItem.fromUri(events.root.appFiles.uri(src)))
    player.prepare()
  }

  private fun apply() {
    isApplying = true
    player.playWhenReady = wantsPlaying && hasMetadata
    isApplying = false
    if (player.playWhenReady) main.post(ticker)
  }

  override fun onPlaybackStateChanged(playbackState: Int) {
    when (playbackState) {
      Player.STATE_READY -> {
        if (!hasMetadata) {
          hasMetadata = true
          val duration = player.duration
          val size = player.videoSize
          events.emit(
            "metadata",
            mapOf(
              "duration" to if (duration == C.TIME_UNSET) 0.0 else duration / 1000.0,
              "live" to (duration == C.TIME_UNSET),
              "width" to size.width,
              "height" to size.height,
            ),
          )
          buffered()
          apply()
        }
        if (isSeeking) {
          isSeeking = false
          events.emit("seeked", mapOf("time" to player.currentPosition / 1000.0))
          level = 0
          apply()
        }
        ready(4)
      }
      Player.STATE_BUFFERING -> if (hasMetadata) ready(2)
      Player.STATE_ENDED -> events.emit("ended")
      else -> Unit
    }
  }

  private fun ready(next: Int) {
    if (next == level) return
    level = next
    events.emit("ready", mapOf("level" to next))
  }

  private fun buffered() {
    val duration = player.duration.takeIf { it != C.TIME_UNSET }?.div(1000.0) ?: 0.0
    val end = player.bufferedPosition / 1000.0
    events.emit(
      "buffered",
      mapOf(
        "buffered" to listOf(listOf(0.0, end)),
        "seekable" to listOf(listOf(0.0, duration)),
        "done" to (duration > 0 && end >= duration - 0.05),
      ),
    )
  }

  override fun onPlayerError(error: PlaybackException) {
    val code = when {
      !hasMetadata -> 4
      error.errorCode in 2000..2999 -> 2
      else -> 3
    }
    events.emit("error", mapOf("code" to code, "message" to (error.message ?: "MEDIA_ELEMENT_ERROR: Format error")))
  }

  override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) {
    if (isApplying || !hasMetadata || reason != Player.PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST) return
    if (playWhenReady == wantsPlaying) return
    wantsPlaying = playWhenReady
    events.emit("user", mapOf("action" to if (playWhenReady) "play" else "pause"))
  }

  override fun onIsPlayingChanged(isPlaying: Boolean) {
    if (isPlaying) main.post(ticker)
  }

  override fun onPositionDiscontinuity(oldPosition: Player.PositionInfo, newPosition: Player.PositionInfo, reason: Int) {
    if (reason != Player.DISCONTINUITY_REASON_SEEK || isSeeking || !hasMetadata) return
    val time = newPosition.positionMs / 1000.0
    events.emit("seek", mapOf("time" to time))
    events.emit("seeked", mapOf("time" to time))
  }

  override fun onVideoSizeChanged(videoSize: VideoSize) {
    fitVideo()
  }

  fun seek(time: Double) {
    isSeeking = true
    player.seekTo((time * 1000).toLong())
  }

  fun fullscreen(isActive: Boolean) {
    if (!isActive) {
      dialog?.dismiss()
      return
    }
    if (dialog != null || kind != "video") return
    val activity = (context as? android.app.Activity) ?: return
    val full = PlayerView(activity)
    full.setBackgroundColor(Color.BLACK)
    full.player = player
    full.setFullscreenButtonState(true)
    full.setFullscreenButtonClickListener { dialog?.dismiss() }
    val opened = Dialog(activity, android.R.style.Theme_Black_NoTitleBar_Fullscreen)
    opened.setContentView(full, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
    opened.setOnDismissListener {
      full.player = null
      player.setVideoTextureView(texture)
      dialog = null
      events.emit("fullscreen", mapOf("active" to false))
    }
    dialog = opened
    opened.show()
    events.emit("fullscreen", mapOf("active" to true))
  }

  fun frame(id: Int): Map<String, Int>? {
    val size = player.videoSize
    if (size.width <= 0 || size.height <= 0 || !texture.isAvailable) return null
    val bitmap = texture.getBitmap(size.width, size.height) ?: return null
    val buffer = ByteBuffer.allocateDirect(bitmap.byteCount)
    bitmap.copyPixelsToBuffer(buffer)
    bitmap.recycle()
    val stored = CanvasBridge.putImage(id, size.width, size.height, buffer)
    return if (stored == 0) null else mapOf("id" to stored, "width" to size.width, "height" to size.height)
  }

  private fun fitVideo() {
    val size = player.videoSize
    val boxWidth = width.toFloat()
    val boxHeight = height.toFloat()
    if (size.width <= 0 || size.height <= 0 || boxWidth <= 0 || boxHeight <= 0) return
    val videoWidth = size.width * size.pixelWidthHeightRatio
    val videoHeight = size.height.toFloat()
    val contain = min(boxWidth / videoWidth, boxHeight / videoHeight)
    val density = resources.displayMetrics.density
    val scale = when (fit) {
      "fill" -> 0f
      "cover" -> max(boxWidth / videoWidth, boxHeight / videoHeight)
      "none" -> density
      "scale-down" -> min(contain, density)
      else -> contain
    }
    val drawnWidth = if (scale == 0f) boxWidth else videoWidth * scale
    val drawnHeight = if (scale == 0f) boxHeight else videoHeight * scale
    val left = (boxWidth - drawnWidth) * (position.getOrNull(0) ?: 0.5).toFloat()
    val top = (boxHeight - drawnHeight) * (position.getOrNull(1) ?: 0.5).toFloat()
    transform.setScale(drawnWidth / boxWidth, drawnHeight / boxHeight)
    transform.postTranslate(left, top)
    texture.setTransform(transform)
    posterView.scaleType = when (fit) {
      "fill" -> ImageView.ScaleType.FIT_XY
      "cover" -> ImageView.ScaleType.CENTER_CROP
      else -> ImageView.ScaleType.FIT_CENTER
    }
  }

  override fun onSizeChanged(width: Int, height: Int, oldWidth: Int, oldHeight: Int) {
    super.onSizeChanged(width, height, oldWidth, oldHeight)
    fitVideo()
  }

  private fun loadPoster(url: String) {
    posterLoading?.dispose()
    posterBitmap = null
    posterView.setImageDrawable(null)
    posterView.visibility = GONE
    if (url.isEmpty()) return
    val density = resources.displayMetrics.density
    posterLoading = events.root.images.picture(
      url,
      {},
      { vector ->
        val bitmap = vector.render(
          vector.naturalWidth,
          vector.naturalHeight,
          ceil(vector.naturalWidth * density).toInt(),
          ceil(vector.naturalHeight * density).toInt(),
        )
        showPoster(url, bitmap, vector.naturalWidth, vector.naturalHeight)
      },
    ) { bitmap -> showPoster(url, bitmap, bitmap.width.toFloat(), bitmap.height.toFloat()) }
  }

  private fun showPoster(url: String, bitmap: Bitmap?, width: Float, height: Float) {
    if (poster != url || bitmap == null) return
    posterBitmap = bitmap
    posterView.setImageBitmap(bitmap)
    posterView.visibility = if (showsPoster) VISIBLE else GONE
    events.emit("poster", mapOf("width" to width, "height" to height))
  }

  override fun onSurfaceTextureAvailable(surface: SurfaceTexture, width: Int, height: Int) = fitVideo()

  override fun onSurfaceTextureSizeChanged(surface: SurfaceTexture, width: Int, height: Int) = fitVideo()

  override fun onSurfaceTextureDestroyed(surface: SurfaceTexture) = true

  override fun onSurfaceTextureUpdated(surface: SurfaceTexture) = Unit

  fun close() {
    posterLoading?.dispose()
    main.removeCallbacks(ticker)
    dialog?.dismiss()
    controls.player = null
    player.removeListener(this)
    player.release()
  }
}
