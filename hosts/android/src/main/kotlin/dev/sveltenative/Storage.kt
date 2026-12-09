package dev.sveltenative

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import java.security.MessageDigest
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import org.json.JSONObject

internal class Storage private constructor(context: Context, scope: String) {
  private class Write(val key: String?, val value: String?)

  private val helper =
    object : SQLiteOpenHelper(context.applicationContext, fileName(scope), null, 1) {
      override fun onConfigure(db: SQLiteDatabase) {
        db.enableWriteAheadLogging()
      }

      override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE entries (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)")
      }

      override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit
    }
  private val writer: ExecutorService = Executors.newSingleThreadExecutor { Thread(it, "sveltenative-storage") }
  private var pending = ArrayList<Write>()

  fun load(): String =
    writer
      .submit<String> {
        val out = JSONObject()
        helper.readableDatabase.rawQuery("SELECT key, value FROM entries", null).use { cursor ->
          while (cursor.moveToNext()) out.put(cursor.getString(0), cursor.getString(1))
        }
        out.toString()
      }
      .get()

  fun set(key: String, value: String?) = enqueue(Write(key, value))

  fun clear() = enqueue(Write(null, null))

  fun flush() {
    writer.submit {}.get()
  }

  private fun enqueue(write: Write) {
    val isFirst =
      synchronized(this) {
        pending.add(write)
        pending.size == 1
      }
    if (isFirst) writer.execute(::drain)
  }

  private fun drain() {
    val writes =
      synchronized(this) {
        val taken = pending
        pending = ArrayList()
        taken
      }
    if (writes.isEmpty()) return
    val db = helper.writableDatabase
    db.beginTransaction()
    try {
      for (write in writes) {
        when {
          write.key == null -> db.delete("entries", null, null)
          write.value == null -> db.delete("entries", "key = ?", arrayOf(write.key))
          else ->
            db.insertWithOnConflict(
              "entries",
              null,
              ContentValues().apply {
                put("key", write.key)
                put("value", write.value)
              },
              SQLiteDatabase.CONFLICT_REPLACE,
            )
        }
      }
      db.setTransactionSuccessful()
    } finally {
      db.endTransaction()
    }
  }

  companion object {
    private val stores = HashMap<String, Storage>()

    fun of(context: Context, scope: String): Storage =
      synchronized(stores) { stores.getOrPut(scope) { Storage(context, scope) } }

    private fun fileName(scope: String): String {
      val digest = MessageDigest.getInstance("SHA-256").digest(scope.toByteArray())
      return "sveltenative-${digest.take(12).joinToString("") { "%02x".format(it) }}.db"
    }
  }
}
