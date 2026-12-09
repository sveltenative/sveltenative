package dev.sveltenative

import android.util.AtomicFile
import java.io.File
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import org.json.JSONArray
import org.json.JSONObject

internal class Cookies(file: File) : CookieJar {
  private val file = AtomicFile(file)
  private val cookies = ArrayList<Cookie>()

  init {
    runCatching {
      val saved = JSONArray(String(this.file.readFully()))
      for (index in 0 until saved.length()) cookies.add(decode(saved.getJSONObject(index)))
    }
  }

  @Synchronized
  override fun loadForRequest(url: HttpUrl): List<Cookie> {
    val now = System.currentTimeMillis()
    if (cookies.removeAll { it.expiresAt <= now }) save()
    return cookies.filter { it.matches(url) }.sortedByDescending { it.path.length }
  }

  @Synchronized
  override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
    for (cookie in cookies) store(cookie, fromScript = false)
  }

  @Synchronized
  fun header(url: String): String {
    val target = url.toHttpUrlOrNull() ?: return ""
    return loadForRequest(target).filterNot { it.httpOnly }.joinToString("; ") { "${it.name}=${it.value}" }
  }

  @Synchronized
  fun set(url: String, line: String) {
    val cookie = url.toHttpUrlOrNull()?.let { Cookie.parse(it, line) } ?: return
    if (!cookie.httpOnly) store(cookie, fromScript = true)
  }

  private fun store(cookie: Cookie, fromScript: Boolean) {
    val index = cookies.indexOfFirst { it.name == cookie.name && it.domain == cookie.domain && it.path == cookie.path }
    val previous = cookies.getOrNull(index)
    if (fromScript && previous?.httpOnly == true) return
    if (previous != null) cookies.removeAt(index)
    if (cookie.expiresAt > System.currentTimeMillis()) cookies.add(cookie)
    if (cookie.persistent || previous?.persistent == true) save()
  }

  private fun save() {
    val out = JSONArray()
    for (cookie in cookies) if (cookie.persistent) out.put(encode(cookie))
    val stream = file.startWrite()
    try {
      stream.write(out.toString().toByteArray())
      file.finishWrite(stream)
    } catch (error: Exception) {
      file.failWrite(stream)
    }
  }

  private fun encode(cookie: Cookie) =
    JSONObject()
      .put("name", cookie.name)
      .put("value", cookie.value)
      .put("expiresAt", cookie.expiresAt)
      .put("domain", cookie.domain)
      .put("path", cookie.path)
      .put("secure", cookie.secure)
      .put("httpOnly", cookie.httpOnly)
      .put("hostOnly", cookie.hostOnly)
      .put("sameSite", cookie.sameSite)

  private fun decode(json: JSONObject): Cookie {
    val builder =
      Cookie.Builder()
        .name(json.getString("name"))
        .value(json.getString("value"))
        .expiresAt(json.getLong("expiresAt"))
        .path(json.getString("path"))
    val domain = json.getString("domain")
    if (json.getBoolean("hostOnly")) builder.hostOnlyDomain(domain) else builder.domain(domain)
    if (json.getBoolean("secure")) builder.secure()
    if (json.getBoolean("httpOnly")) builder.httpOnly()
    json.optString("sameSite").takeIf { it.isNotEmpty() }?.let(builder::sameSite)
    return builder.build()
  }
}
