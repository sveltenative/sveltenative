package dev.sveltenative

import android.content.Context
import android.os.Handler
import android.view.Surface
import androidx.annotation.OptIn
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.decoder.VideoDecoderOutputBuffer
import androidx.media3.decoder.av1.Libdav1dVideoRenderer
import androidx.media3.decoder.vp9.LibvpxVideoRenderer
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.Renderer
import androidx.media3.exoplayer.mediacodec.MediaCodecInfo
import androidx.media3.exoplayer.mediacodec.MediaCodecSelector
import androidx.media3.exoplayer.mediacodec.MediaCodecUtil
import androidx.media3.exoplayer.video.VideoDecoderOutputBufferRenderer
import androidx.media3.exoplayer.video.VideoRendererEventListener

private val BUNDLED_DECODERS = setOf(MimeTypes.VIDEO_VP9, MimeTypes.VIDEO_AV1)
private const val MAX_DROPPED_FRAMES = 50

@OptIn(UnstableApi::class)
private fun isSoftwareCodec(info: MediaCodecInfo): Boolean {
  val name = info.name.lowercase()
  return !info.hardwareAccelerated || info.softwareOnly || name.startsWith("omx.google.") || name.startsWith("c2.android.") || name.contains(".sw.dec")
}

@OptIn(UnstableApi::class)
internal class ChromiumRenderers(context: Context, failed: Set<String>) : DefaultRenderersFactory(context) {
  init {
    setEnableDecoderFallback(true)
    setMediaCodecSelector { mimeType, requiresSecureDecoder, requiresTunnelingDecoder ->
      val infos = MediaCodecUtil.getDecoderInfos(mimeType, requiresSecureDecoder, requiresTunnelingDecoder).filter { it.name !in failed }
      val isBundled = mimeType in BUNDLED_DECODERS && !requiresSecureDecoder
      infos.filter { !isBundled || !isSoftwareCodec(it) }.sortedBy { if (isSoftwareCodec(it)) 1 else 0 }
    }
  }

  override fun buildVideoRenderers(
    context: Context,
    extensionRendererMode: Int,
    mediaCodecSelector: MediaCodecSelector,
    enableDecoderFallback: Boolean,
    eventHandler: Handler,
    eventListener: VideoRendererEventListener,
    allowedVideoJoiningTimeMs: Long,
    out: ArrayList<Renderer>,
  ) {
    super.buildVideoRenderers(context, extensionRendererMode, mediaCodecSelector, enableDecoderFallback, eventHandler, eventListener, allowedVideoJoiningTimeMs, out)
    out += VpxRenderer(allowedVideoJoiningTimeMs, eventHandler, eventListener)
    out += Dav1dRenderer(allowedVideoJoiningTimeMs, eventHandler, eventListener)
  }
}

@OptIn(UnstableApi::class)
private class SurfaceFrames(val surface: Surface) : VideoDecoderOutputBufferRenderer {
  override fun setOutputBuffer(outputBuffer: VideoDecoderOutputBuffer) {
    val planes = outputBuffer.yuvPlanes
    val strides = outputBuffer.yuvStrides
    if (planes != null && strides != null && surface.isValid) {
      drawFrame(surface, planes[0], planes[1], planes[2], strides[0], strides[1], outputBuffer.width, outputBuffer.height, outputBuffer.colorspace)
    }
    outputBuffer.release()
  }
}

private class FrameOutputs {
  private var last: SurfaceFrames? = null

  fun wrap(output: Any?): Any? {
    if (output !is Surface) return output
    val current = last
    if (current != null && current.surface === output) return current
    return SurfaceFrames(output).also { last = it }
  }
}

@OptIn(UnstableApi::class)
private class VpxRenderer(joining: Long, handler: Handler, listener: VideoRendererEventListener) :
  LibvpxVideoRenderer(joining, handler, listener, MAX_DROPPED_FRAMES) {
  private val outputs = FrameOutputs()

  override fun handleMessage(messageType: Int, message: Any?) {
    super.handleMessage(messageType, if (messageType == Renderer.MSG_SET_VIDEO_OUTPUT) outputs.wrap(message) else message)
  }
}

@OptIn(UnstableApi::class)
private class Dav1dRenderer(joining: Long, handler: Handler, listener: VideoRendererEventListener) :
  Libdav1dVideoRenderer(joining, handler, listener, MAX_DROPPED_FRAMES) {
  private val outputs = FrameOutputs()

  override fun handleMessage(messageType: Int, message: Any?) {
    super.handleMessage(messageType, if (messageType == Renderer.MSG_SET_VIDEO_OUTPUT) outputs.wrap(message) else message)
  }
}

@Suppress("LongParameterList")
private external fun drawFrame(
  surface: Surface,
  y: java.nio.ByteBuffer,
  u: java.nio.ByteBuffer,
  v: java.nio.ByteBuffer,
  yStride: Int,
  uvStride: Int,
  width: Int,
  height: Int,
  colorspace: Int,
)
