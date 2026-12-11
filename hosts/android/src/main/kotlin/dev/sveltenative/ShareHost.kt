package dev.sveltenative

import android.content.Intent
import android.net.Uri
import androidx.core.content.FileProvider
import dev.sveltenative.specs.SnShareSpec
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

internal class ShareHost : SnShareSpec() {
  override suspend fun share(title: String, text: String, url: String, files: List<BlobRef>): Boolean {
    val context = context
    val uris = ArrayList<Uri>()
    if (files.isNotEmpty()) {
      val folder = File(context.cacheDir, "sveltenative-share/${System.nanoTime()}").apply { mkdirs() }
      for ((index, file) in files.withIndex()) {
        val target = File(File(folder, "$index").apply { mkdirs() }, file.name ?: "file")
        target.writeBytes(file.data)
        uris.add(FileProvider.getUriForFile(context, Clipboard.authority(context), target))
      }
    }
    val body = listOf(text, url).filter { it.isNotEmpty() }.joinToString(" ").ifEmpty { if (uris.isEmpty()) title else "" }
    val type = files.map { it.type.substringBefore(';').trim() }.distinct().singleOrNull()?.ifEmpty { null } ?: "*/*"
    val intent =
      when (uris.size) {
        0 -> Intent(Intent.ACTION_SEND).setType("text/plain")
        1 -> Intent(Intent.ACTION_SEND).setType(type).putExtra(Intent.EXTRA_STREAM, uris[0])
        else -> Intent(Intent.ACTION_SEND_MULTIPLE).setType(type).putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris)
      }
    if (body.isNotEmpty()) intent.putExtra(Intent.EXTRA_TEXT, body)
    if (title.isNotEmpty()) intent.putExtra(Intent.EXTRA_TITLE, title).putExtra(Intent.EXTRA_SUBJECT, title)
    if (uris.isNotEmpty()) intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    val chooser = Intent.createChooser(intent, title.ifEmpty { null }).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    if (uris.isNotEmpty()) chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    return withContext(Dispatchers.Main) { runCatching { context.startActivity(chooser) }.isSuccess }
  }
}
