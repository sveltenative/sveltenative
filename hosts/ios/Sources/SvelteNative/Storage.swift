import Foundation
import OSLog
import SQLite3

private let log = Logger(subsystem: "dev.sveltenative", category: "storage")
private let transient = unsafeBitCast(-1, to: sqlite3_destructor_type.self)

final class Storage: @unchecked Sendable {
  private let queue = DispatchQueue(label: "dev.sveltenative.storage")
  private let name: String
  private var database: OpaquePointer?

  init(origin: String) {
    name = origin.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? "default"
  }

  deinit {
    sqlite3_close(database)
  }

  func load() -> String {
    queue.sync {
      var items: Dictionary<String, String> = [:]
      run("SELECT key, value FROM items") { statement in
        while sqlite3_step(statement) == SQLITE_ROW {
          items[Self.column(statement, 0)] = Self.column(statement, 1)
        }
      }
      guard let data = try? JSONSerialization.data(withJSONObject: items) else { return "{}" }
      return String(decoding: data, as: UTF8.self)
    }
  }

  func set(_ key: String, value: String?) {
    queue.async { [self] in
      if let value {
        run("INSERT OR REPLACE INTO items (key, value) VALUES (?, ?)", key, value) { sqlite3_step($0) }
      } else {
        run("DELETE FROM items WHERE key = ?", key) { sqlite3_step($0) }
      }
    }
  }

  func clear() {
    queue.async { [self] in
      run("DELETE FROM items") { sqlite3_step($0) }
    }
  }

  func flush() {
    queue.sync {}
  }

  private func open() -> OpaquePointer? {
    if let database { return database }
    let files = FileManager.default
    guard
      let base = try? files.url(
        for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
    else { return nil }
    let folder = base.appending(path: "SvelteNative/Storage", directoryHint: .isDirectory)
    try? files.createDirectory(at: folder, withIntermediateDirectories: true)
    var handle: OpaquePointer?
    let path = folder.appending(path: "\(name).sqlite").path
    guard
      sqlite3_open_v2(path, &handle, SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE | SQLITE_OPEN_NOMUTEX, nil) == SQLITE_OK
    else {
      log.error("opening \(path, privacy: .public) failed")
      sqlite3_close(handle)
      return nil
    }
    sqlite3_exec(
      handle,
      """
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS items (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL) WITHOUT ROWID;
      """, nil, nil, nil)
    database = handle
    return handle
  }

  private func run(_ sql: String, _ values: String..., body: (OpaquePointer) -> Void) {
    guard let database = open() else { return }
    var statement: OpaquePointer?
    guard sqlite3_prepare_v2(database, sql, -1, &statement, nil) == SQLITE_OK, let statement else {
      log.error("\(String(cString: sqlite3_errmsg(database)), privacy: .public)")
      return
    }
    defer { sqlite3_finalize(statement) }
    for (index, value) in values.enumerated() {
      _ = value.withCString { sqlite3_bind_text(statement, Int32(index + 1), $0, Int32(value.utf8.count), transient) }
    }
    body(statement)
  }

  private static func column(_ statement: OpaquePointer, _ index: Int32) -> String {
    guard let text = sqlite3_column_text(statement, index) else { return "" }
    return String(
      decoding: UnsafeBufferPointer(start: text, count: Int(sqlite3_column_bytes(statement, index))), as: UTF8.self)
  }
}
