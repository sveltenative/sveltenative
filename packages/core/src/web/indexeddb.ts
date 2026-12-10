import {
  IDBCursor,
  IDBCursorWithValue,
  IDBDatabase,
  IDBFactory,
  IDBIndex,
  IDBKeyRange,
  IDBObjectStore,
  IDBOpenDBRequest,
  IDBRecord,
  IDBRequest,
  IDBTransaction,
  IDBVersionChangeEvent,
} from "fake-indexeddb";
import type { DataStore, StoreOp } from "./data-store.ts";
import type { Key } from "./keys.ts";
import { deserialize, serialize } from "./clone.ts";
import { successor } from "./data-store.ts";
import { fromCodeUnits, KeyBuilder, KeyReader } from "./keys.ts";

type RawRecord = { key: Key; value: unknown };
type RecordStore = {
  put: (record: RawRecord, isNoOverwrite?: boolean) => RawRecord | undefined;
  delete: (key: unknown) => Array<RawRecord>;
  clear: () => Array<RawRecord>;
  get: (key: unknown) => RawRecord | undefined;
};
type RawIndex = {
  name: string;
  keyPath: string | Array<string>;
  multiEntry: boolean;
  unique: boolean;
  initialized: boolean;
  storeRecord: (record: RawRecord) => void;
};
type RawStore = {
  name: string;
  keyPath: string | Array<string> | null;
  autoIncrement: boolean;
  keyGenerator: { num: number } | null;
  records: RecordStore;
  rawIndexes: Map<string, RawIndex>;
};
type RawDatabase = {
  name: string;
  version: number;
  rawObjectStores: Map<string, RawStore>;
};
type RawTransaction = {
  _state: string;
  _started: boolean;
  _requests: Array<{ request: { readyState: string } }>;
  _scope: Set<string>;
  mode: string;
  db: { _rawDatabase: RawDatabase };
  _abort: (name: string | null) => void;
  _start: () => void;
};
type RawConnection = { _rawDatabase: RawDatabase; version: number };
export type IndexSchema = {
  name: string;
  keyPath: string | Array<string>;
  unique: boolean;
  multiEntry: boolean;
};
export type ObjectStoreSchema = {
  name: string;
  keyPath: string | Array<string> | null;
  autoIncrement: boolean;
  indexes: Array<IndexSchema>;
};
export type DatabaseSchema = {
  name: string;
  version: number;
  stores: Array<ObjectStoreSchema>;
};
type RawFactory = {
  _databases: Map<string, RawDatabase>;
  _connectionQueues: Map<string, Promise<void>>;
};
type Constructors = {
  Database: new (name: string, version: number) => RawDatabase;
  Store: new (
    database: RawDatabase,
    name: string,
    keyPath: string | Array<string> | null,
    isAutoIncrement: boolean,
  ) => RawStore;
  Index: new (
    store: RawStore,
    name: string,
    keyPath: string | Array<string>,
    isMultiEntry: boolean,
    isUnique: boolean,
  ) => RawIndex;
};
type StoreSchema = {
  id: number;
  name: string;
  keyPath: string | Array<string> | null;
  autoIncrement: boolean;
  current: number;
  indexes: Array<{
    name: string;
    keyPath: string | Array<string>;
    multiEntry: boolean;
    unique: boolean;
  }>;
};
type Schema = { version: number; next: number; stores: Array<StoreSchema> };
type Tracker = { id: number; changed: Map<string, Key>; isCleared: boolean };

const META = 0x01;
const RECORDS = 0x02;
const SLICE_MS = 8;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function metaKey(name: string): Uint8Array<ArrayBuffer> {
  return new KeyBuilder().byte(META).string(name).build();
}

function recordsPrefix(name: string, store?: number): Uint8Array<ArrayBuffer> {
  const builder = new KeyBuilder().byte(RECORDS).string(name);
  return store == null ? builder.build() : builder.u32(store).build();
}

function recordKey(name: string, store: number, key: Key): Uint8Array {
  return new KeyBuilder()
    .byte(RECORDS)
    .string(name)
    .u32(store)
    .key(key)
    .build();
}

function keyText(name: string, key: Key): string {
  return fromCodeUnits(recordKey(name, 0, key));
}

async function yieldTask(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

class Persistence {
  private readonly trackers = new WeakMap<RawStore, Tracker>();
  private readonly databases = new WeakMap<
    RawDatabase,
    { next: number; persisted: Set<number> }
  >();

  readonly store: DataStore;
  readonly constructors: Promise<Constructors>;

  constructor(store: DataStore, constructors: Promise<Constructors>) {
    this.store = store;
    this.constructors = constructors;
  }

  private scope(transaction: RawTransaction): Array<RawStore> {
    const database = transaction.db._rawDatabase;
    const stores: Array<RawStore> = [];
    for (const [name, store] of database.rawObjectStores)
      if (transaction.mode === "versionchange" || transaction._scope.has(name))
        stores.push(store);
    return stores;
  }

  private describe(store: RawStore, id: number): StoreSchema {
    return {
      id,
      name: store.name,
      keyPath: store.keyPath,
      autoIncrement: store.autoIncrement,
      current: store.keyGenerator?.num ?? 0,
      indexes: Array.from(store.rawIndexes.values(), (index) => ({
        name: index.name,
        keyPath: index.keyPath,
        multiEntry: index.multiEntry,
        unique: index.unique,
      })),
    };
  }

  private changes(
    name: string,
    store: RawStore,
    tracker: Tracker,
  ): Array<StoreOp> {
    const ops: Array<StoreOp> = [];
    if (tracker.isCleared) {
      const prefix = recordsPrefix(name, tracker.id);
      ops.push({ type: "range", lower: prefix, upper: successor(prefix) });
    }
    for (const key of tracker.changed.values()) {
      const record = store.records.get(key);
      const stored = recordKey(name, tracker.id, key);
      ops.push(
        record == null
          ? { type: "delete", key: stored }
          : { type: "put", key: stored, value: serialize(record.value) },
      );
    }
    tracker.changed.clear();
    tracker.isCleared = false;
    return ops;
  }

  private async restore(
    name: string,
    byId: Map<number, RawStore>,
  ): Promise<void> {
    const prefix = recordsPrefix(name);
    const entries = await this.store.read(prefix, successor(prefix));
    let started = performance.now();
    for (const [stored, bytes] of entries) {
      const reader = new KeyReader(stored);
      reader.byte();
      reader.string();
      const store = byId.get(reader.u32());
      if (store == null) continue;
      const record = { key: reader.key(), value: deserialize(bytes) };
      store.records.put(record);
      for (const index of store.rawIndexes.values()) index.storeRecord(record);
      if (performance.now() - started <= SLICE_MS) continue;
      await yieldTask();
      started = performance.now();
    }
  }

  owns(database: RawDatabase): boolean {
    return this.databases.has(database);
  }

  adopt(database: RawDatabase, next = 1, persisted = new Set<number>()): void {
    this.databases.set(database, { next, persisted });
  }

  track(database: RawDatabase, store: RawStore, id?: number): void {
    const state = this.databases.get(database);
    if (state == null || this.trackers.has(store)) return;
    const tracker: Tracker = {
      id: id ?? state.next++,
      changed: new Map(),
      isCleared: false,
    };
    this.trackers.set(store, tracker);
    const records = store.records;
    const { put, delete: remove, clear } = records;
    records.put = (record, isNoOverwrite) => {
      const replaced = put.call(records, record, isNoOverwrite);
      tracker.changed.set(keyText(database.name, record.key), record.key);
      return replaced;
    };
    records.delete = (key) => {
      const removed = remove.call(records, key);
      for (const record of removed)
        tracker.changed.set(keyText(database.name, record.key), record.key);
      return removed;
    };
    records.clear = () => {
      const removed = clear.call(records);
      tracker.changed.clear();
      tracker.isCleared = true;
      return removed;
    };
  }

  forget(transaction: RawTransaction): void {
    for (const store of this.scope(transaction)) {
      const tracker = this.trackers.get(store);
      if (tracker == null) continue;
      tracker.changed.clear();
      tracker.isCleared = false;
    }
  }

  hasChanges(transaction: RawTransaction): boolean {
    if (transaction.mode === "versionchange") return true;
    for (const store of this.scope(transaction)) {
      const tracker = this.trackers.get(store);
      if (tracker != null && (tracker.isCleared || tracker.changed.size > 0))
        return true;
    }
    return false;
  }

  async commit(transaction: RawTransaction): Promise<void> {
    const database = transaction.db._rawDatabase;
    const state = this.databases.get(database);
    if (state == null) return;
    const name = database.name;
    const ops: Array<StoreOp> = [];
    const live = new Set<number>();
    const stores: Array<StoreSchema> = [];
    for (const store of database.rawObjectStores.values()) {
      this.track(database, store);
      const tracker = this.trackers.get(store);
      if (tracker == null) continue;
      live.add(tracker.id);
      stores.push(this.describe(store, tracker.id));
    }
    for (const id of state.persisted)
      if (!live.has(id)) {
        const prefix = recordsPrefix(name, id);
        ops.push({ type: "range", lower: prefix, upper: successor(prefix) });
      }
    for (const store of this.scope(transaction)) {
      const tracker = this.trackers.get(store);
      if (tracker != null) ops.push(...this.changes(name, store, tracker));
    }
    const schema: Schema = {
      version: database.version,
      next: state.next,
      stores,
    };
    ops.push({
      type: "put",
      key: metaKey(name),
      value: encoder.encode(JSON.stringify(schema)),
    });
    state.persisted = live;
    return this.store.write(ops);
  }

  remove(name: string): void {
    const prefix = recordsPrefix(name);
    void this.store
      .write([
        { type: "delete", key: metaKey(name) },
        { type: "range", lower: prefix, upper: successor(prefix) },
      ])
      .catch(() => {});
  }

  async list(): Promise<Map<string, number>> {
    const prefix = Uint8Array.of(META);
    const entries = await this.store.read(prefix, successor(prefix));
    const out = new Map<string, number>();
    for (const [key, value] of entries) {
      const reader = new KeyReader(key);
      reader.byte();
      const schema = JSON.parse(decoder.decode(value)) as Schema;
      out.set(reader.string(), schema.version);
    }
    return out;
  }

  async load(name: string, isShell: boolean): Promise<RawDatabase | null> {
    const key = metaKey(name);
    const [meta] = await this.store.read(key, successor(key));
    if (meta == null) return null;
    const schema = JSON.parse(decoder.decode(meta[1])) as Schema;
    const { Database, Store, Index } = await this.constructors;
    const database = new Database(name, schema.version);
    const byId = new Map<number, RawStore>();
    for (const description of schema.stores) {
      const store = new Store(
        database,
        description.name,
        description.keyPath,
        description.autoIncrement,
      );
      if (store.keyGenerator != null)
        store.keyGenerator.num = description.current;
      for (const index of description.indexes) {
        const raw = new Index(
          store,
          index.name,
          index.keyPath,
          index.multiEntry,
          index.unique,
        );
        raw.initialized = true;
        store.rawIndexes.set(index.name, raw);
      }
      database.rawObjectStores.set(description.name, store);
      byId.set(description.id, store);
    }
    if (!isShell) await this.restore(name, byId);
    this.adopt(database, schema.next, new Set(byId.keys()));
    for (const [id, store] of byId) this.track(database, store, id);
    return database;
  }
}

const owners = new WeakMap<RawDatabase, Persistence>();
const factories = new WeakMap<object, Persistence>();
const committing = new WeakSet<object>();
const held = new WeakSet<object>();
const parked = new WeakSet<object>();

export function schemaOf(connection: object): DatabaseSchema {
  const { _rawDatabase: database, version } = connection as RawConnection;
  return {
    name: database.name,
    version,
    stores: Array.from(database.rawObjectStores.values(), (store) => ({
      name: store.name,
      keyPath: store.keyPath,
      autoIncrement: store.autoIncrement,
      indexes: Array.from(store.rawIndexes.values(), (index) => ({
        name: index.name,
        keyPath: index.keyPath,
        unique: index.unique,
        multiEntry: index.multiEntry,
      })),
    })),
  };
}

export function hold(transaction: object): void {
  held.add(transaction);
}

export function activate(transaction: object): void {
  const raw = transaction as RawTransaction;
  if (raw._state === "inactive") raw._state = "active";
}

export function wake(transaction: object): void {
  if (!parked.delete(transaction)) return;
  setTimeout(() => {
    (transaction as RawTransaction)._start();
  }, 0);
}

export function release(transaction: object): void {
  held.delete(transaction);
  wake(transaction);
}

function method(prototype: object, name: string): unknown {
  return Reflect.get(prototype, name);
}

const start = method(IDBTransaction.prototype, "_start") as (
  this: RawTransaction,
) => void;
const abort = method(IDBTransaction.prototype, "_abort") as (
  this: RawTransaction,
  name: string | null,
) => void;
const createObjectStore = method(
  IDBDatabase.prototype,
  "createObjectStore",
) as (
  this: RawConnection,
  ...args: Array<unknown>
) => { _rawObjectStore: RawStore };
const open = method(IDBFactory.prototype, "open") as (
  this: RawFactory,
  ...args: Array<unknown>
) => unknown;
const deleteDatabase = method(IDBFactory.prototype, "deleteDatabase") as (
  this: RawFactory,
  ...args: Array<unknown>
) => unknown;
const databases = method(IDBFactory.prototype, "databases") as (
  this: RawFactory,
) => Promise<Array<{ name: string; version: number }>>;

async function finish(
  persistence: Persistence,
  transaction: RawTransaction,
): Promise<void> {
  try {
    await persistence.commit(transaction);
  } catch (error) {
    transaction._abort(
      error instanceof Error && error.name === "QuotaExceededError"
        ? "QuotaExceededError"
        : "UnknownError",
    );
    return;
  }
  start.call(transaction);
}

async function hydrate(
  previous: Promise<void>,
  factory: RawFactory,
  persistence: Persistence,
  name: string,
  isShell: boolean,
): Promise<void> {
  await previous;
  if (factory._databases.has(name)) return;
  try {
    const database = await persistence.load(name, isShell);
    if (database == null || factory._databases.has(name)) return;
    owners.set(database, persistence);
    Map.prototype.set.call(factory._databases, name, database);
  } catch {}
}

function ensure(factory: RawFactory, name: string, isShell: boolean): void {
  const persistence = factories.get(factory);
  if (persistence == null || factory._databases.has(name)) return;
  const queues = factory._connectionQueues;
  const previous = queues.get(name) ?? Promise.resolve();
  queues.set(name, hydrate(previous, factory, persistence, name, isShell));
}

Object.assign(IDBTransaction.prototype, {
  _start(this: RawTransaction): void {
    if (
      held.has(this) &&
      this._state !== "finished" &&
      this._requests.every(({ request }) => request.readyState === "done")
    ) {
      this._started = true;
      parked.add(this);
      return;
    }
    const persistence = owners.get(this.db._rawDatabase);
    if (
      persistence == null ||
      this.mode === "readonly" ||
      this._state === "finished" ||
      committing.has(this) ||
      this._requests.some(({ request }) => request.readyState !== "done") ||
      !persistence.hasChanges(this)
    ) {
      start.call(this);
      return;
    }
    committing.add(this);
    this._state = "committing";
    void finish(persistence, this);
  },
  _abort(this: RawTransaction, name: string | null): void {
    abort.call(this, name);
    owners.get(this.db._rawDatabase)?.forget(this);
  },
});

Object.assign(IDBDatabase.prototype, {
  createObjectStore(this: RawConnection, ...args: Array<unknown>) {
    const store = createObjectStore.apply(this, args);
    owners
      .get(this._rawDatabase)
      ?.track(this._rawDatabase, store._rawObjectStore);
    return store;
  },
});

Object.assign(IDBFactory.prototype, {
  open(this: RawFactory, ...args: Array<unknown>): unknown {
    if (args.length > 0) ensure(this, String(args[0]), false);
    return open.apply(this, args);
  },
  deleteDatabase(this: RawFactory, ...args: Array<unknown>): unknown {
    if (args.length > 0) ensure(this, String(args[0]), true);
    return deleteDatabase.apply(this, args);
  },
  async databases(
    this: RawFactory,
  ): Promise<Array<{ name: string; version: number }>> {
    const persistence = factories.get(this);
    const memory = await databases.call(this);
    if (persistence == null) return memory;
    const listed = await persistence.list();
    for (const { name, version } of memory) listed.set(name, version);
    for (const [name, database] of this._databases)
      if (database.version === 0) listed.delete(name);
    return Array.from(listed, ([name, version]) => ({ name, version }));
  },
});

async function capture(): Promise<Constructors> {
  const request = new IDBFactory().open("capture", 1);
  const found = await new Promise<Constructors>((resolve, reject) => {
    request.addEventListener("upgradeneeded", () => {
      const connection = request.result;
      connection.createObjectStore("store").createIndex("index", "key");
      const database = Reflect.get(connection, "_rawDatabase") as RawDatabase;
      const store = database.rawObjectStores.get("store");
      const index = store?.rawIndexes.get("index");
      if (store == null || index == null) {
        reject(new Error("fake-indexeddb changed its internals"));
        return;
      }
      resolve({
        Database: database.constructor as Constructors["Database"],
        Store: store.constructor as Constructors["Store"],
        Index: index.constructor as Constructors["Index"],
      });
    });
    request.addEventListener("error", () => {
      reject(request.error ?? new Error("capture failed"));
    });
  });
  request.addEventListener("success", () => {
    request.result.close();
  });
  return found;
}

class Databases extends Map<string, RawDatabase> {
  private readonly persistence: Persistence;

  constructor(persistence: Persistence) {
    super();
    this.persistence = persistence;
  }

  override set(name: string, database: RawDatabase): this {
    if (!this.persistence.owns(database)) {
      this.persistence.adopt(database);
      owners.set(database, this.persistence);
    }
    return super.set(name, database);
  }

  override delete(name: string): boolean {
    this.persistence.remove(name);
    return super.delete(name);
  }
}

export type IndexedDBGlobals = {
  indexedDB: IDBFactory;
  IDBCursor: typeof IDBCursor;
  IDBCursorWithValue: typeof IDBCursorWithValue;
  IDBDatabase: typeof IDBDatabase;
  IDBFactory: typeof IDBFactory;
  IDBIndex: typeof IDBIndex;
  IDBKeyRange: typeof IDBKeyRange;
  IDBObjectStore: typeof IDBObjectStore;
  IDBOpenDBRequest: typeof IDBOpenDBRequest;
  IDBRecord: unknown;
  IDBRequest: typeof IDBRequest;
  IDBTransaction: typeof IDBTransaction;
  IDBVersionChangeEvent: typeof IDBVersionChangeEvent;
};

export function createIndexedDB(store: DataStore): IndexedDBGlobals {
  const persistence = new Persistence(store, capture());
  const indexedDB = new IDBFactory();
  Reflect.set(indexedDB, "_databases", new Databases(persistence));
  factories.set(indexedDB, persistence);
  return {
    indexedDB,
    IDBCursor,
    IDBCursorWithValue,
    IDBDatabase,
    IDBFactory,
    IDBIndex,
    IDBKeyRange,
    IDBObjectStore,
    IDBOpenDBRequest,
    IDBRecord,
    IDBRequest,
    IDBTransaction,
    IDBVersionChangeEvent,
  };
}
