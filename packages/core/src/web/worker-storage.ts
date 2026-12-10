import FDBKeyRange from "fake-indexeddb/lib/FDBKeyRange";
import type {
  DatabaseSchema,
  IndexSchema,
  ObjectStoreSchema,
} from "./indexeddb.ts";
import { fromWire, toWire } from "./caches.ts";
import {
  dispatch,
  DOMException,
  Event,
  EventTarget,
  listenerFailures,
  withEventHandlers,
} from "./events.ts";
import { Request, Response } from "./fetch.ts";
import { logError, post, serveStorage, STORAGE } from "./messaging.ts";
import { settings } from "./worker-host.ts";

type Handler = ((event: Event) => unknown) | null;
type Mode = "readonly" | "readwrite" | "versionchange";
type Receiver = (type: string, rest: Array<unknown>) => void;
type KeyPath = string | Array<string> | null;
type Waiting = {
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
};
type Route = {
  worker: { storage: (message: Array<unknown>) => void };
  client: number;
};
type RequestInfo = Request | string | URL;

const TOKEN = Symbol("IndexedDB");
const DIRECTIONS = new Set(["next", "nextunique", "prev", "prevunique"]);
const IDENTIFIER = /^[$A-Z_][\w$]*$/i;
const client = { next: 1, route: 1 };
const receivers = new Map<number, Receiver>();
const replies = new Map<number, Waiting>();
const routes = new Map<number, Route>();
const routed = new WeakMap<object, Map<number, number>>();
const cursorObjects = new Map<number, object>();
const requests = new WeakMap<object, RequestCore>();
const databases = new WeakMap<object, DatabaseCore>();
const connections = new Map<number, IDBDatabase>();
const transactions = new WeakMap<object, TransactionCore>();
const stores = new WeakMap<object, StoreCore>();
const indexes = new WeakMap<object, IndexCore>();
const cursors = new WeakMap<object, CursorCore>();
const cacheNames = new WeakMap<object, string>();

function send(message: Array<unknown>, to = 0): void {
  post(settings.port, STORAGE, [to, ...message], "");
}

function allocate(): number {
  client.next += 1;
  return client.next - 1;
}

async function ask(message: (id: number) => Array<unknown>): Promise<unknown> {
  const id = allocate();
  return new Promise((resolve, reject) => {
    replies.set(id, { resolve, reject });
    try {
      send(message(id));
    } catch (error) {
      replies.delete(id);
      reject(error);
    }
  });
}

function illegal(name: string): TypeError {
  return new TypeError(`Failed to construct '${name}': Illegal constructor`);
}

function coreOf<T>(cores: WeakMap<object, T>, target: object): T {
  const core = cores.get(target);
  if (core == null) throw new TypeError("Illegal invocation");
  return core;
}

function didThrow(target: EventTarget, event: Event): boolean {
  const before = listenerFailures.count;
  dispatch(target, event);
  return listenerFailures.count !== before;
}

function stringList(names: Iterable<string>): Array<string> {
  const list = [...names].toSorted((first, second) =>
    first < second ? -1 : Number(first > second),
  );
  Object.defineProperties(list, {
    contains: { value: (name: string) => list.includes(name) },
    item: { value: (index: number) => list[index] ?? null },
  });
  return list;
}

function toKey(value: unknown, context: string): unknown {
  try {
    return FDBKeyRange.only(value).lower;
  } catch {
    throw new DOMException(
      `${context}The parameter is not a valid key.`,
      "DataError",
    );
  }
}

function toQuery(value: unknown, context: string, isRequired = false): unknown {
  if (value instanceof FDBKeyRange)
    return {
      range: [value.lower, value.upper, value.lowerOpen, value.upperOpen],
    };
  if (value != null) return toKey(value, context);
  if (isRequired)
    throw new DOMException(
      `${context}No key or key range specified.`,
      "DataError",
    );
  return undefined;
}

function isOptions(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function isValidKeyPath(keyPath: unknown): boolean {
  if (Array.isArray(keyPath))
    return (
      keyPath.length > 0 &&
      keyPath.every((path) => typeof path === "string" && isValidKeyPath(path))
    );
  return (
    typeof keyPath === "string" &&
    (keyPath === "" ||
      keyPath.split(".").every((part) => IDENTIFIER.test(part)))
  );
}

function checkDirection(direction: unknown, context: string): string {
  const value = String(direction ?? "next");
  if (!DIRECTIONS.has(value))
    throw new TypeError(
      `${context}The provided value '${value}' is not a valid enum value of type IDBCursorDirection.`,
    );
  return value;
}

class IDBVersionChangeEvent extends Event {
  readonly oldVersion: number;
  readonly newVersion: number | null;

  constructor(
    type: string,
    init: { oldVersion?: number; newVersion?: number | null } = {},
  ) {
    super(type);
    this.oldVersion = init.oldVersion ?? 0;
    this.newVersion = init.newVersion ?? null;
  }
}

class TransactionCore {
  state: "active" | "inactive" | "committing" | "finished" = "active";
  isAborting = false;
  pending = 0;
  generation = 0;
  error: DOMException | null = null;
  readonly stores = new Map<string, IDBObjectStore>();
  readonly handles: Array<number> = [];
  readonly handle: number;
  readonly target: IDBTransaction;
  readonly database: DatabaseCore;
  readonly scope: Array<string>;

  constructor(
    handle: number,
    target: IDBTransaction,
    database: DatabaseCore,
    scope: Array<string>,
  ) {
    this.handle = handle;
    this.target = target;
    this.database = database;
    this.scope = scope;
    this.activate();
  }

  get isActive(): boolean {
    return this.state === "active" && !this.isAborting;
  }

  get isFinished(): boolean {
    return this.state === "finished";
  }

  activate(): void {
    if (this.state === "finished" || this.state === "committing") return;
    this.state = "active";
    this.generation += 1;
    const generation = this.generation;
    setTimeout(() => {
      if (generation !== this.generation || this.state !== "active") return;
      this.state = "inactive";
      this.settle();
    }, 0);
  }

  settle(): void {
    if (this.state !== "inactive" || this.pending > 0 || this.isAborting)
      return;
    this.state = "committing";
    send(["release", this.handle]);
  }

  abort(name: string | null): void {
    if (this.isAborting || this.state === "finished") return;
    this.isAborting = true;
    send(["abort", this.handle, name]);
  }

  finish(error: DOMException | null): void {
    this.state = "finished";
    this.error = error;
    for (const handle of this.handles) {
      receivers.delete(handle);
      cursorObjects.delete(handle);
    }
    receivers.delete(this.handle);
  }

  track(handle: number, receiver: Receiver): void {
    this.handles.push(handle);
    receivers.set(handle, receiver);
  }

  check(context: string, isWrite: boolean): void {
    if (!this.isActive)
      throw new DOMException(
        `${context}The transaction is not active.`,
        "TransactionInactiveError",
      );
    if (isWrite && this.target.mode === "readonly")
      throw new DOMException(
        `${context}The transaction is read-only.`,
        "ReadOnlyError",
      );
  }
}

class RequestCore {
  result: unknown = undefined;
  error: DOMException | null = null;
  isDone = false;
  transaction: IDBTransaction | null;
  readonly source: unknown;

  constructor(source: unknown, transaction: IDBTransaction | null) {
    this.source = source;
    this.transaction = transaction;
  }
}

class IDBRequest extends EventTarget {
  onsuccess: Handler = null;
  onerror: Handler = null;

  constructor(
    token?: symbol,
    source: unknown = null,
    transaction: IDBTransaction | null = null,
  ) {
    super();
    if (token !== TOKEN) throw illegal("IDBRequest");
    requests.set(this, new RequestCore(source, transaction));
  }

  get result(): unknown {
    const core = coreOf(requests, this);
    if (!core.isDone)
      throw new DOMException(
        "Failed to read the 'result' property from 'IDBRequest': The request has not finished.",
        "InvalidStateError",
      );
    return core.result;
  }

  get error(): DOMException | null {
    const core = coreOf(requests, this);
    if (!core.isDone)
      throw new DOMException(
        "Failed to read the 'error' property from 'IDBRequest': The request has not finished.",
        "InvalidStateError",
      );
    return core.error;
  }

  get source(): unknown {
    return coreOf(requests, this).source;
  }

  get transaction(): IDBTransaction | null {
    return coreOf(requests, this).transaction;
  }

  get readyState(): string {
    return coreOf(requests, this).isDone ? "done" : "pending";
  }

  override eventParent(): EventTarget | null {
    return coreOf(requests, this).transaction;
  }

  get [Symbol.toStringTag](): string {
    return "IDBRequest";
  }
}
withEventHandlers(IDBRequest);

class IDBOpenDBRequest extends IDBRequest {
  onblocked: Handler = null;
  onupgradeneeded: Handler = null;

  override get [Symbol.toStringTag](): string {
    return "IDBOpenDBRequest";
  }
}

function settle(
  request: IDBRequest,
  result: unknown,
  error: DOMException | null,
): void {
  const core = coreOf(requests, request);
  core.isDone = true;
  core.result = result;
  core.error = error;
}

function succeed(
  transaction: TransactionCore,
  request: IDBRequest,
  result: unknown,
): void {
  transaction.pending -= 1;
  settle(request, result, null);
  transaction.activate();
  if (didThrow(request, new Event("success"))) transaction.abort("AbortError");
}

function failRequest(
  transaction: TransactionCore,
  request: IDBRequest,
  error: DOMException,
): void {
  transaction.pending -= 1;
  settle(request, undefined, error);
  transaction.activate();
  const event = new Event("error", { bubbles: true, cancelable: true });
  if (didThrow(request, event)) transaction.abort("AbortError");
  else if (!event.defaultPrevented) transaction.abort(error.name);
}

type CursorSource = { handle: number; store: StoreCore };

function makeRequest(
  transaction: TransactionCore,
  source: object,
  target: number,
  method: string,
  args: Array<unknown>,
  cursor?: { source: CursorSource; direction: string; isKeyOnly: boolean },
): IDBRequest {
  const handle = allocate();
  send(["call", target, method, args, handle]);
  const request = new IDBRequest(TOKEN, source, transaction.target);
  transaction.pending += 1;
  transaction.track(handle, (type, rest) => {
    if (type === "done" && rest[0] === true) {
      const [, payload] = rest as [boolean, Array<unknown>];
      succeed(
        transaction,
        request,
        cursor == null || payload[0] !== "cursor"
          ? payload[1]
          : cursorFor(transaction, request, cursor, payload),
      );
    } else if (type === "done" || type === "thrown")
      failRequest(
        transaction,
        request,
        (type === "done" ? rest[1] : rest[0]) as DOMException,
      );
  });
  return request;
}

class DatabaseCore {
  isClosed = false;
  upgrade: TransactionCore | null = null;
  version: number;
  schema: Map<string, ObjectStoreSchema>;
  readonly handle: number;
  readonly name: string;

  constructor(handle: number, snapshot: DatabaseSchema) {
    this.handle = handle;
    this.name = snapshot.name;
    this.version = snapshot.version;
    this.schema = new Map(
      snapshot.stores.map((store) => [store.name, store] as const),
    );
  }

  restore(snapshot: DatabaseSchema): void {
    this.version = snapshot.version;
    this.schema = new Map(
      snapshot.stores.map((store) => [store.name, store] as const),
    );
  }

  checkUpgrade(context: string): TransactionCore {
    const upgrade = this.upgrade;
    if (upgrade == null || upgrade.isFinished)
      throw new DOMException(
        `${context}The database is not running a version change transaction.`,
        "InvalidStateError",
      );
    if (!upgrade.isActive)
      throw new DOMException(
        `${context}The transaction is not active.`,
        "TransactionInactiveError",
      );
    return upgrade;
  }
}

class IDBDatabase extends EventTarget {
  onabort: Handler = null;
  onclose: Handler = null;
  onerror: Handler = null;
  onversionchange: Handler = null;

  constructor(token?: symbol, handle = 0, snapshot?: DatabaseSchema) {
    super();
    if (token !== TOKEN || snapshot == null) throw illegal("IDBDatabase");
    const core = new DatabaseCore(handle, snapshot);
    databases.set(this, core);
    connections.set(handle, this);
    receivers.set(handle, (type, rest) => {
      if (type === "versionchange") {
        const [oldVersion, newVersion] = rest as [number, number | null];
        didThrow(
          this,
          new IDBVersionChangeEvent(type, { oldVersion, newVersion }),
        );
      } else if (type === "close") {
        core.isClosed = true;
        didThrow(this, new Event("close"));
      }
    });
  }

  get name(): string {
    return coreOf(databases, this).name;
  }

  get version(): number {
    return coreOf(databases, this).version;
  }

  get objectStoreNames(): Array<string> {
    return stringList(coreOf(databases, this).schema.keys());
  }

  createObjectStore(
    name: string,
    options: { keyPath?: KeyPath; autoIncrement?: boolean } = {},
  ): IDBObjectStore {
    const context = "Failed to execute 'createObjectStore' on 'IDBDatabase': ";
    const core = coreOf(databases, this);
    const upgrade = core.checkUpgrade(context);
    const storeName = name;
    const keyPath = options.keyPath ?? null;
    if (keyPath != null && !isValidKeyPath(keyPath))
      throw new DOMException(
        `${context}The keyPath option is not a valid key path.`,
        "SyntaxError",
      );
    if (core.schema.has(storeName))
      throw new DOMException(
        `${context}An object store with the specified name already exists.`,
        "ConstraintError",
      );
    const isAutoIncrement = options.autoIncrement === true;
    if (isAutoIncrement && (keyPath === "" || Array.isArray(keyPath)))
      throw new DOMException(
        `${context}The autoIncrement option was set but the keyPath option was empty or an array.`,
        "InvalidAccessError",
      );
    const handle = allocate();
    send([
      "call",
      core.handle,
      "createObjectStore",
      [storeName, { keyPath, autoIncrement: isAutoIncrement }],
      handle,
    ]);
    const schema = {
      name: storeName,
      keyPath,
      autoIncrement: isAutoIncrement,
      indexes: [],
    };
    core.schema.set(storeName, schema);
    const store = new IDBObjectStore(TOKEN, upgrade, handle, schema);
    upgrade.stores.set(storeName, store);
    return store;
  }

  deleteObjectStore(name: string): void {
    const context = "Failed to execute 'deleteObjectStore' on 'IDBDatabase': ";
    const core = coreOf(databases, this);
    const upgrade = core.checkUpgrade(context);
    const storeName = name;
    if (!core.schema.has(storeName))
      throw new DOMException(
        `${context}The specified object store was not found.`,
        "NotFoundError",
      );
    send(["call", core.handle, "deleteObjectStore", [storeName], 0]);
    core.schema.delete(storeName);
    const store = upgrade.stores.get(storeName);
    if (store != null) coreOf(stores, store).isDeleted = true;
    upgrade.stores.delete(storeName);
  }

  transaction(
    storeNames: string | Iterable<string>,
    mode: IDBTransactionMode = "readonly",
    options: { durability?: string } = {},
  ): IDBTransaction {
    const context = "Failed to execute 'transaction' on 'IDBDatabase': ";
    const core = coreOf(databases, this);
    if (core.upgrade != null && !core.upgrade.isFinished)
      throw new DOMException(
        `${context}A version change transaction is running.`,
        "InvalidStateError",
      );
    if (core.isClosed)
      throw new DOMException(
        `${context}The database connection is closing.`,
        "InvalidStateError",
      );
    const names = [
      ...new Set(typeof storeNames === "string" ? [storeNames] : storeNames),
    ].map(String);
    if (names.some((name) => !core.schema.has(name)))
      throw new DOMException(
        `${context}One of the specified object stores was not found.`,
        "NotFoundError",
      );
    if (names.length === 0)
      throw new DOMException(
        `${context}The transaction scope may not be empty.`,
        "InvalidAccessError",
      );
    if (mode !== "readonly" && mode !== "readwrite")
      throw new TypeError(
        `${context}The provided value '${mode}' is not a valid enum value of type IDBTransactionMode.`,
      );
    const durability = options.durability ?? "default";
    const handle = allocate();
    send(["transaction", core.handle, handle, names, mode, { durability }]);
    return new IDBTransaction(TOKEN, core, handle, names, mode, durability);
  }

  close(): void {
    const core = coreOf(databases, this);
    if (core.isClosed) return;
    core.isClosed = true;
    connections.delete(core.handle);
    send(["close", core.handle]);
  }

  get [Symbol.toStringTag](): string {
    return "IDBDatabase";
  }
}
withEventHandlers(IDBDatabase);

class IDBTransaction extends EventTarget {
  readonly db: IDBDatabase;
  readonly mode: Mode;
  readonly durability: string;
  onabort: Handler = null;
  oncomplete: Handler = null;
  onerror: Handler = null;

  constructor(
    token?: symbol,
    database?: DatabaseCore,
    handle = 0,
    scope: Array<string> = [],
    mode: Mode = "readonly",
    durability = "default",
  ) {
    super();
    const db = connections.get(database?.handle ?? 0);
    if (token !== TOKEN || database == null || db == null)
      throw illegal("IDBTransaction");
    this.db = db;
    this.mode = mode;
    this.durability = durability;
    const core = new TransactionCore(handle, this, database, scope);
    transactions.set(this, core);
    receivers.set(handle, (type, rest) => {
      finished(core, this, type, rest);
    });
  }

  get error(): DOMException | null {
    return coreOf(transactions, this).error;
  }

  get objectStoreNames(): Array<string> {
    const core = coreOf(transactions, this);
    return stringList(
      this.mode === "versionchange" ? core.database.schema.keys() : core.scope,
    );
  }

  objectStore(name: string): IDBObjectStore {
    const context = "Failed to execute 'objectStore' on 'IDBTransaction': ";
    const core = coreOf(transactions, this);
    if (core.isFinished)
      throw new DOMException(
        `${context}The transaction has finished.`,
        "InvalidStateError",
      );
    const storeName = name;
    const known = core.stores.get(storeName);
    if (known != null) return known;
    const schema = core.database.schema.get(storeName);
    if (
      schema == null ||
      (this.mode !== "versionchange" && !core.scope.includes(storeName))
    )
      throw new DOMException(
        `${context}The specified object store was not found.`,
        "NotFoundError",
      );
    const handle = allocate();
    send(["call", core.handle, "objectStore", [storeName], handle]);
    const store = new IDBObjectStore(TOKEN, core, handle, schema);
    core.stores.set(storeName, store);
    return store;
  }

  abort(): void {
    const core = coreOf(transactions, this);
    if (core.isFinished || core.state === "committing")
      throw new DOMException(
        "Failed to execute 'abort' on 'IDBTransaction': The transaction has finished.",
        "InvalidStateError",
      );
    core.abort(null);
  }

  commit(): void {
    const core = coreOf(transactions, this);
    if (!core.isActive)
      throw new DOMException(
        "Failed to execute 'commit' on 'IDBTransaction': The transaction is not active.",
        "InvalidStateError",
      );
    core.state = "committing";
    send(["release", core.handle]);
  }

  override eventParent(): EventTarget | null {
    return this.db;
  }

  get [Symbol.toStringTag](): string {
    return "IDBTransaction";
  }
}
withEventHandlers(IDBTransaction);

function finished(
  core: TransactionCore,
  transaction: IDBTransaction,
  type: string,
  rest: Array<unknown>,
): void {
  if (type === "complete") {
    core.finish(null);
    didThrow(transaction, new Event("complete"));
    return;
  }
  const [error, snapshot] = rest as [
    DOMException | null,
    DatabaseSchema | null,
  ];
  if (snapshot != null) core.database.restore(snapshot);
  for (const store of core.stores.values()) {
    const storeCore = coreOf(stores, store);
    if (snapshot != null && !core.database.schema.has(storeCore.schema.name))
      storeCore.isDeleted = true;
  }
  core.finish(error);
  if (type === "thrown") logError(`Uncaught ${String(error)}`);
  didThrow(transaction, new Event("abort", { bubbles: true }));
}

function abortOnThrow(transaction: TransactionCore): Receiver {
  return (type, rest) => {
    if (type !== "thrown") return;
    const error = rest[0] as DOMException;
    logError(`Uncaught ${error.name}: ${error.message}`);
    transaction.abort(error.name);
  };
}

class StoreCore {
  isDeleted = false;
  readonly indexes = new Map<string, IDBIndex>();
  readonly transaction: TransactionCore;
  readonly handle: number;
  readonly schema: ObjectStoreSchema;

  constructor(
    transaction: TransactionCore,
    handle: number,
    schema: ObjectStoreSchema,
  ) {
    this.transaction = transaction;
    this.handle = handle;
    this.schema = schema;
    transaction.track(handle, abortOnThrow(transaction));
  }

  check(context: string, isWrite: boolean): void {
    if (this.isDeleted)
      throw new DOMException(
        `${context}The object store has been deleted.`,
        "InvalidStateError",
      );
    this.transaction.check(context, isWrite);
  }
}

function readArgs(
  method: string,
  owner: string,
  query: unknown,
  count: unknown,
): Array<unknown> {
  const context = `Failed to execute '${method}' on '${owner}': `;
  if (isOptions(query))
    return [
      {
        ...query,
        query: toQuery(query.query, context),
        direction: checkDirection(query.direction, context),
      },
    ];
  return count === undefined
    ? [toQuery(query, context)]
    : [toQuery(query, context), count];
}

function openArgs(
  method: string,
  owner: string,
  query: unknown,
  direction: unknown,
): Array<unknown> {
  const context = `Failed to execute '${method}' on '${owner}': `;
  return [toQuery(query, context), checkDirection(direction, context)];
}

class IDBObjectStore {
  constructor(
    token?: symbol,
    transaction?: TransactionCore,
    handle = 0,
    schema?: ObjectStoreSchema,
  ) {
    if (token !== TOKEN || transaction == null || schema == null)
      throw illegal("IDBObjectStore");
    stores.set(this, new StoreCore(transaction, handle, schema));
  }

  #request(method: string, args: Array<unknown>, isWrite = false): IDBRequest {
    const core = coreOf(stores, this);
    core.check(`Failed to execute '${method}' on 'IDBObjectStore': `, isWrite);
    return makeRequest(core.transaction, this, core.handle, method, args);
  }

  #write(method: string, value: unknown, key: unknown): IDBRequest {
    const context = `Failed to execute '${method}' on 'IDBObjectStore': `;
    const core = coreOf(stores, this);
    core.check(context, true);
    const { keyPath, autoIncrement } = core.schema;
    if (keyPath != null && key !== undefined)
      throw new DOMException(
        `${context}The object store uses in-line keys and the key parameter was provided.`,
        "DataError",
      );
    if (keyPath == null && !autoIncrement && key === undefined)
      throw new DOMException(
        `${context}The object store uses out-of-line keys and has no key generator and the key parameter was not provided.`,
        "DataError",
      );
    const args = key === undefined ? [value] : [value, toKey(key, context)];
    return makeRequest(core.transaction, this, core.handle, method, args);
  }

  get name(): string {
    return coreOf(stores, this).schema.name;
  }

  set name(value: string) {
    const context = "Failed to set the 'name' property on 'IDBObjectStore': ";
    const core = coreOf(stores, this);
    const database = core.transaction.database;
    database.checkUpgrade(context);
    const name = value;
    if (name === core.schema.name) return;
    if (database.schema.has(name))
      throw new DOMException(
        `${context}An object store with the specified name already exists.`,
        "ConstraintError",
      );
    send(["rename", core.handle, name]);
    database.schema.delete(core.schema.name);
    core.transaction.stores.delete(core.schema.name);
    core.schema.name = name;
    database.schema.set(name, core.schema);
    core.transaction.stores.set(name, this);
  }

  get keyPath(): KeyPath {
    return coreOf(stores, this).schema.keyPath;
  }

  get autoIncrement(): boolean {
    return coreOf(stores, this).schema.autoIncrement;
  }

  get indexNames(): Array<string> {
    return stringList(
      coreOf(stores, this).schema.indexes.map((index) => index.name),
    );
  }

  get transaction(): IDBTransaction {
    return coreOf(stores, this).transaction.target;
  }

  put(value: unknown, key?: unknown): IDBRequest {
    return this.#write("put", value, key);
  }

  add(value: unknown, key?: unknown): IDBRequest {
    return this.#write("add", value, key);
  }

  delete(query: unknown): IDBRequest {
    const context = "Failed to execute 'delete' on 'IDBObjectStore': ";
    return this.#request("delete", [toQuery(query, context, true)], true);
  }

  clear(): IDBRequest {
    return this.#request("clear", [], true);
  }

  get(query: unknown): IDBRequest {
    const context = "Failed to execute 'get' on 'IDBObjectStore': ";
    return this.#request("get", [toQuery(query, context, true)]);
  }

  getKey(query: unknown): IDBRequest {
    const context = "Failed to execute 'getKey' on 'IDBObjectStore': ";
    return this.#request("getKey", [toQuery(query, context, true)]);
  }

  getAll(query?: unknown, count?: number): IDBRequest {
    return this.#request(
      "getAll",
      readArgs("getAll", "IDBObjectStore", query, count),
    );
  }

  getAllKeys(query?: unknown, count?: number): IDBRequest {
    return this.#request(
      "getAllKeys",
      readArgs("getAllKeys", "IDBObjectStore", query, count),
    );
  }

  count(query?: unknown): IDBRequest {
    const context = "Failed to execute 'count' on 'IDBObjectStore': ";
    return this.#request("count", [toQuery(query, context)]);
  }

  openCursor(query?: unknown, direction?: IDBCursorDirection): IDBRequest {
    return openCursor(this, "openCursor", query, direction, false);
  }

  openKeyCursor(query?: unknown, direction?: IDBCursorDirection): IDBRequest {
    return openCursor(this, "openKeyCursor", query, direction, true);
  }

  index(name: string): IDBIndex {
    const context = "Failed to execute 'index' on 'IDBObjectStore': ";
    const core = coreOf(stores, this);
    if (core.isDeleted)
      throw new DOMException(
        `${context}The object store has been deleted.`,
        "InvalidStateError",
      );
    if (core.transaction.isFinished)
      throw new DOMException(
        `${context}The transaction has finished.`,
        "InvalidStateError",
      );
    const indexName = name;
    const known = core.indexes.get(indexName);
    if (known != null) return known;
    const schema = core.schema.indexes.find(
      (index) => index.name === indexName,
    );
    if (schema == null)
      throw new DOMException(
        `${context}The specified index was not found.`,
        "NotFoundError",
      );
    const handle = allocate();
    send(["call", core.handle, "index", [indexName], handle]);
    const index = new IDBIndex(TOKEN, this, core, handle, schema);
    core.indexes.set(indexName, index);
    return index;
  }

  createIndex(
    name: string,
    keyPath: string | Array<string>,
    options: { unique?: boolean; multiEntry?: boolean } = {},
  ): IDBIndex {
    const context = "Failed to execute 'createIndex' on 'IDBObjectStore': ";
    const core = coreOf(stores, this);
    core.transaction.database.checkUpgrade(context);
    if (core.isDeleted)
      throw new DOMException(
        `${context}The object store has been deleted.`,
        "InvalidStateError",
      );
    const indexName = name;
    if (core.schema.indexes.some((index) => index.name === indexName))
      throw new DOMException(
        `${context}An index with the specified name already exists.`,
        "ConstraintError",
      );
    if (!isValidKeyPath(keyPath))
      throw new DOMException(
        `${context}The keyPath argument contains an invalid key path.`,
        "SyntaxError",
      );
    const isUnique = options.unique === true;
    const isMultiEntry = options.multiEntry === true;
    if (isMultiEntry && Array.isArray(keyPath))
      throw new DOMException(
        `${context}The keyPath argument was an array and the multiEntry option is true.`,
        "InvalidAccessError",
      );
    const handle = allocate();
    send([
      "call",
      core.handle,
      "createIndex",
      [indexName, keyPath, { unique: isUnique, multiEntry: isMultiEntry }],
      handle,
    ]);
    const schema = {
      name: indexName,
      keyPath,
      unique: isUnique,
      multiEntry: isMultiEntry,
    };
    core.schema.indexes.push(schema);
    const index = new IDBIndex(TOKEN, this, core, handle, schema);
    core.indexes.set(indexName, index);
    return index;
  }

  deleteIndex(name: string): void {
    const context = "Failed to execute 'deleteIndex' on 'IDBObjectStore': ";
    const core = coreOf(stores, this);
    core.transaction.database.checkUpgrade(context);
    const indexName = name;
    const position = core.schema.indexes.findIndex(
      (index) => index.name === indexName,
    );
    if (position === -1)
      throw new DOMException(
        `${context}The specified index was not found.`,
        "NotFoundError",
      );
    send(["call", core.handle, "deleteIndex", [indexName], 0]);
    core.schema.indexes.splice(position, 1);
    const index = core.indexes.get(indexName);
    if (index != null) coreOf(indexes, index).isDeleted = true;
    core.indexes.delete(indexName);
  }

  get [Symbol.toStringTag](): string {
    return "IDBObjectStore";
  }
}

class IndexCore {
  isDeleted = false;
  readonly store: StoreCore;
  readonly objectStore: IDBObjectStore;
  readonly handle: number;
  readonly schema: IndexSchema;

  constructor(
    objectStore: IDBObjectStore,
    store: StoreCore,
    handle: number,
    schema: IndexSchema,
  ) {
    this.objectStore = objectStore;
    this.store = store;
    this.handle = handle;
    this.schema = schema;
    store.transaction.track(handle, abortOnThrow(store.transaction));
  }

  check(context: string): void {
    if (this.isDeleted || this.store.isDeleted)
      throw new DOMException(
        `${context}The index or its object store has been deleted.`,
        "InvalidStateError",
      );
    this.store.transaction.check(context, false);
  }
}

class IDBIndex {
  constructor(
    token?: symbol,
    objectStore?: IDBObjectStore,
    store?: StoreCore,
    handle = 0,
    schema?: IndexSchema,
  ) {
    if (
      token !== TOKEN ||
      objectStore == null ||
      store == null ||
      schema == null
    )
      throw illegal("IDBIndex");
    indexes.set(this, new IndexCore(objectStore, store, handle, schema));
  }

  #request(method: string, args: Array<unknown>): IDBRequest {
    const core = coreOf(indexes, this);
    core.check(`Failed to execute '${method}' on 'IDBIndex': `);
    return makeRequest(core.store.transaction, this, core.handle, method, args);
  }

  get name(): string {
    return coreOf(indexes, this).schema.name;
  }

  set name(value: string) {
    const context = "Failed to set the 'name' property on 'IDBIndex': ";
    const core = coreOf(indexes, this);
    core.store.transaction.database.checkUpgrade(context);
    const name = value;
    if (name === core.schema.name) return;
    if (core.store.schema.indexes.some((index) => index.name === name))
      throw new DOMException(
        `${context}An index with the specified name already exists.`,
        "ConstraintError",
      );
    send(["rename", core.handle, name]);
    core.store.indexes.delete(core.schema.name);
    core.schema.name = name;
    core.store.indexes.set(name, this);
  }

  get keyPath(): string | Array<string> {
    return coreOf(indexes, this).schema.keyPath;
  }

  get unique(): boolean {
    return coreOf(indexes, this).schema.unique;
  }

  get multiEntry(): boolean {
    return coreOf(indexes, this).schema.multiEntry;
  }

  get objectStore(): IDBObjectStore {
    return coreOf(indexes, this).objectStore;
  }

  get(query: unknown): IDBRequest {
    const context = "Failed to execute 'get' on 'IDBIndex': ";
    return this.#request("get", [toQuery(query, context, true)]);
  }

  getKey(query: unknown): IDBRequest {
    const context = "Failed to execute 'getKey' on 'IDBIndex': ";
    return this.#request("getKey", [toQuery(query, context, true)]);
  }

  getAll(query?: unknown, count?: number): IDBRequest {
    return this.#request(
      "getAll",
      readArgs("getAll", "IDBIndex", query, count),
    );
  }

  getAllKeys(query?: unknown, count?: number): IDBRequest {
    return this.#request(
      "getAllKeys",
      readArgs("getAllKeys", "IDBIndex", query, count),
    );
  }

  count(query?: unknown): IDBRequest {
    const context = "Failed to execute 'count' on 'IDBIndex': ";
    return this.#request("count", [toQuery(query, context)]);
  }

  openCursor(query?: unknown, direction?: IDBCursorDirection): IDBRequest {
    return openCursor(this, "openCursor", query, direction, false);
  }

  openKeyCursor(query?: unknown, direction?: IDBCursorDirection): IDBRequest {
    return openCursor(this, "openKeyCursor", query, direction, true);
  }

  get [Symbol.toStringTag](): string {
    return "IDBIndex";
  }
}

function openCursor(
  source: IDBObjectStore | IDBIndex,
  method: string,
  query: unknown,
  direction: unknown,
  isKeyOnly: boolean,
): IDBRequest {
  const isIndex = source instanceof IDBIndex;
  const owner = isIndex ? "IDBIndex" : "IDBObjectStore";
  const context = `Failed to execute '${method}' on '${owner}': `;
  const store = isIndex
    ? coreOf(indexes, source).store
    : coreOf(stores, source);
  const handle = isIndex ? coreOf(indexes, source).handle : store.handle;
  if (isIndex) coreOf(indexes, source).check(context);
  else store.check(context, false);
  const args = openArgs(method, owner, query, direction);
  return makeRequest(store.transaction, source, handle, method, args, {
    source: { handle, store },
    direction: String(args[1]),
    isKeyOnly,
  });
}

class CursorCore {
  key: unknown = undefined;
  primaryKey: unknown = undefined;
  value: unknown = undefined;
  hasValue = false;
  readonly request: IDBRequest;
  readonly transaction: TransactionCore;
  readonly store: StoreCore;
  readonly handle: number;
  readonly direction: string;
  readonly isKeyOnly: boolean;

  constructor(
    request: IDBRequest,
    transaction: TransactionCore,
    store: StoreCore,
    handle: number,
    options: { direction: string; isKeyOnly: boolean },
  ) {
    this.request = request;
    this.transaction = transaction;
    this.store = store;
    this.handle = handle;
    this.direction = options.direction;
    this.isKeyOnly = options.isKeyOnly;
  }

  check(context: string, isWrite: boolean): void {
    this.transaction.check(context, isWrite);
    if (this.store.isDeleted)
      throw new DOMException(
        `${context}The cursor's source or effective object store has been deleted.`,
        "InvalidStateError",
      );
    if (!this.hasValue)
      throw new DOMException(
        `${context}The cursor is being iterated or has iterated past its end.`,
        "InvalidStateError",
      );
  }

  move(method: string, args: Array<unknown>): void {
    send(["call", this.handle, method, args, 0]);
    this.hasValue = false;
    coreOf(requests, this.request).isDone = false;
    this.transaction.pending += 1;
  }
}

function cursorFor(
  transaction: TransactionCore,
  request: IDBRequest,
  options: { source: CursorSource; direction: string; isKeyOnly: boolean },
  payload: Array<unknown>,
): IDBCursor {
  const [, handle, key, primaryKey, value] = payload as [
    string,
    number,
    unknown,
    unknown,
    unknown,
  ];
  let cursor = cursorObjects.get(handle) as IDBCursor | undefined;
  if (cursor == null) {
    const core = new CursorCore(
      request,
      transaction,
      options.source.store,
      handle,
      options,
    );
    cursor = options.isKeyOnly
      ? new IDBCursor(TOKEN, core)
      : new IDBCursorWithValue(TOKEN, core);
    cursorObjects.set(handle, cursor);
    transaction.track(handle, (type, rest) => {
      if (type === "thrown")
        failRequest(transaction, request, rest[0] as DOMException);
    });
  }
  const core = coreOf(cursors, cursor);
  core.key = key;
  core.primaryKey = primaryKey;
  core.value = value;
  core.hasValue = true;
  return cursor;
}

class IDBCursor {
  constructor(token?: symbol, core?: CursorCore) {
    if (token !== TOKEN || core == null) throw illegal("IDBCursor");
    cursors.set(this, core);
  }

  #write(method: string, args: Array<unknown>): IDBRequest {
    const context = `Failed to execute '${method}' on 'IDBCursor': `;
    const core = coreOf(cursors, this);
    core.check(context, true);
    if (core.isKeyOnly)
      throw new DOMException(
        `${context}The cursor is a key cursor.`,
        "InvalidStateError",
      );
    return makeRequest(core.transaction, this, core.handle, method, args);
  }

  get source(): unknown {
    return coreOf(cursors, this).request.source;
  }

  get direction(): string {
    return coreOf(cursors, this).direction;
  }

  get key(): unknown {
    return coreOf(cursors, this).key;
  }

  get primaryKey(): unknown {
    return coreOf(cursors, this).primaryKey;
  }

  get request(): IDBRequest {
    return coreOf(cursors, this).request;
  }

  advance(count: number): void {
    const context = "Failed to execute 'advance' on 'IDBCursor': ";
    const steps = Math.trunc(count);
    if (!Number.isFinite(steps) || steps <= 0)
      throw new TypeError(
        `${context}A count argument with value ${String(count)} was supplied, must be greater than 0.`,
      );
    const core = coreOf(cursors, this);
    core.check(context, false);
    core.move("advance", [steps]);
  }

  continue(key?: unknown): void {
    const context = "Failed to execute 'continue' on 'IDBCursor': ";
    const core = coreOf(cursors, this);
    core.check(context, false);
    core.move("continue", key === undefined ? [] : [toKey(key, context)]);
  }

  continuePrimaryKey(key: unknown, primaryKey: unknown): void {
    const context = "Failed to execute 'continuePrimaryKey' on 'IDBCursor': ";
    const core = coreOf(cursors, this);
    core.check(context, false);
    core.move("continuePrimaryKey", [
      toKey(key, context),
      toKey(primaryKey, context),
    ]);
  }

  update(value: unknown): IDBRequest {
    return this.#write("update", [value]);
  }

  delete(): IDBRequest {
    return this.#write("delete", []);
  }

  get [Symbol.toStringTag](): string {
    return "IDBCursor";
  }
}

class IDBCursorWithValue extends IDBCursor {
  get value(): unknown {
    return coreOf(cursors, this).value;
  }

  override get [Symbol.toStringTag](): string {
    return "IDBCursorWithValue";
  }
}

function checkVersion(version: unknown, context: string): number {
  const number = Math.trunc(Number(version));
  if (!Number.isFinite(number))
    throw new TypeError(`${context}Value is not of type 'unsigned long long'.`);
  if (number < 0 || number > Number.MAX_SAFE_INTEGER)
    throw new TypeError(
      `${context}Value is outside the 'unsigned long long' value range.`,
    );
  if (number === 0)
    throw new TypeError(`${context}The version provided must not be 0.`);
  return number;
}

function opening(request: IDBOpenDBRequest): Receiver {
  const core = coreOf(requests, request);
  return (type, rest) => {
    switch (type) {
      case "upgrade": {
        const [handle, transactionHandle, snapshot, oldVersion, newVersion] =
          rest as [number, number, DatabaseSchema, number, number];
        const db = new IDBDatabase(TOKEN, handle, snapshot);
        const database = coreOf(databases, db);
        const transaction = new IDBTransaction(
          TOKEN,
          database,
          transactionHandle,
          [...database.schema.keys()],
          "versionchange",
        );
        const upgrade = coreOf(transactions, transaction);
        database.upgrade = upgrade;
        settle(request, db, null);
        core.transaction = transaction;
        const event = new IDBVersionChangeEvent("upgradeneeded", {
          oldVersion,
          newVersion,
        });
        if (didThrow(request, event)) upgrade.abort("AbortError");
        return;
      }
      case "opened": {
        const [handle, snapshot] = rest as [number, DatabaseSchema];
        const db =
          connections.get(handle) ?? new IDBDatabase(TOKEN, handle, snapshot);
        coreOf(databases, db).restore(snapshot);
        core.transaction = null;
        settle(request, db, null);
        didThrow(request, new Event("success"));
        return;
      }
      case "deleted": {
        settle(request, undefined, null);
        didThrow(
          request,
          new IDBVersionChangeEvent("success", {
            oldVersion: Number(rest[0]),
            newVersion: null,
          }),
        );
        return;
      }
      case "blocked": {
        const [oldVersion, newVersion] = rest as [number, number | null];
        didThrow(
          request,
          new IDBVersionChangeEvent(type, { oldVersion, newVersion }),
        );
        return;
      }
      case "failed":
      case "thrown": {
        core.transaction = null;
        settle(request, undefined, rest[0] as DOMException);
        didThrow(
          request,
          new Event("error", { bubbles: true, cancelable: true }),
        );
      }
    }
  };
}

class IDBFactory {
  constructor(token?: symbol) {
    if (token !== TOKEN) throw illegal("IDBFactory");
  }

  open(name: string, version?: number): IDBOpenDBRequest {
    const context = "Failed to execute 'open' on 'IDBFactory': ";
    if (arguments.length === 0)
      throw new TypeError(`${context}1 argument required, but only 0 present.`);
    const checked =
      version === undefined ? undefined : checkVersion(version, context);
    const request = new IDBOpenDBRequest(TOKEN);
    const handle = allocate();
    receivers.set(handle, opening(request));
    send(["open", handle, name, checked]);
    return request;
  }

  deleteDatabase(name: string): IDBOpenDBRequest {
    if (arguments.length === 0)
      throw new TypeError(
        "Failed to execute 'deleteDatabase' on 'IDBFactory': 1 argument required, but only 0 present.",
      );
    const request = new IDBOpenDBRequest(TOKEN);
    const handle = allocate();
    receivers.set(handle, opening(request));
    send(["delete", handle, name]);
    return request;
  }

  async databases(): Promise<Array<{ name: string; version: number }>> {
    return ask((id) => ["databases", id]) as Promise<
      Array<{ name: string; version: number }>
    >;
  }

  cmp(first: unknown, second: unknown): number {
    const context = "Failed to execute 'cmp' on 'IDBFactory': ";
    const lower = toKey(first, context);
    toKey(second, context);
    if (FDBKeyRange.only(lower).includes(second)) return 0;
    return FDBKeyRange.lowerBound(lower, true).includes(second) ? -1 : 1;
  }

  get [Symbol.toStringTag](): string {
    return "IDBFactory";
  }
}

async function cacheCall(
  cacheName: string | null,
  method: string,
  args: Array<unknown>,
): Promise<unknown> {
  const wire = await Promise.all(args.map(async (arg) => toWire(arg)));
  return fromWire(
    await ask((id) => ["caches", id, cacheName, method, ...wire]),
  );
}

function toRequest(input: RequestInfo): Request {
  return input instanceof Request ? input : new Request(input);
}

class Cache {
  constructor(token?: symbol, name = "") {
    if (token !== TOKEN) throw illegal("Cache");
    cacheNames.set(this, name);
  }

  async #call(method: string, args: Array<unknown>): Promise<unknown> {
    return cacheCall(coreOf(cacheNames, this), method, args);
  }

  async match(request: RequestInfo, options?: object): Promise<unknown> {
    return this.#call("match", [toRequest(request), options]);
  }

  async matchAll(request?: RequestInfo, options?: object): Promise<unknown> {
    return this.#call("matchAll", [
      request == null ? undefined : toRequest(request),
      options,
    ]);
  }

  async add(request: RequestInfo): Promise<unknown> {
    return this.#call("add", [toRequest(request)]);
  }

  async addAll(requests: Iterable<RequestInfo>): Promise<unknown> {
    return this.#call("addAll", [
      Array.from(requests, (request) => toRequest(request)),
    ]);
  }

  async put(request: RequestInfo, response: Response): Promise<unknown> {
    if (!(response instanceof Response))
      throw new TypeError(
        "Failed to execute 'put' on 'Cache': parameter 2 is not of type 'Response'.",
      );
    if (response.bodyUsed)
      throw new TypeError(
        "Failed to execute 'put' on 'Cache': Response body is already used",
      );
    return this.#call("put", [toRequest(request), response]);
  }

  async delete(request: RequestInfo, options?: object): Promise<unknown> {
    return this.#call("delete", [toRequest(request), options]);
  }

  async keys(request?: RequestInfo, options?: object): Promise<unknown> {
    return this.#call("keys", [
      request == null ? undefined : toRequest(request),
      options,
    ]);
  }

  get [Symbol.toStringTag](): string {
    return "Cache";
  }
}

class CacheStorage {
  constructor(token?: symbol) {
    if (token !== TOKEN) throw illegal("CacheStorage");
  }

  async open(cacheName: string): Promise<Cache> {
    const name = cacheName;
    await cacheCall(null, "open", [name]);
    return new Cache(TOKEN, name);
  }

  async has(cacheName: string): Promise<unknown> {
    return cacheCall(null, "has", [cacheName]);
  }

  async delete(cacheName: string): Promise<unknown> {
    return cacheCall(null, "delete", [cacheName]);
  }

  async keys(): Promise<unknown> {
    return cacheCall(null, "keys", []);
  }

  async match(request: RequestInfo, options?: object): Promise<unknown> {
    return cacheCall(null, "match", [toRequest(request), options]);
  }

  get [Symbol.toStringTag](): string {
    return "CacheStorage";
  }
}

export function receiveStorage(message: Array<unknown>): void {
  const [to, type, handle, ...rest] = message as [
    number,
    string,
    number,
    ...Array<unknown>,
  ];
  if (to !== 0) {
    const route = routes.get(to);
    route?.worker.storage([route.client, type, handle, ...rest]);
    return;
  }
  if (type === "reply") {
    const waiting = replies.get(handle);
    replies.delete(handle);
    if (rest[0] === true) waiting?.resolve(rest[1]);
    else waiting?.reject(rest[1]);
    return;
  }
  receivers.get(handle)?.(type, rest);
}

export function shutdownStorage(): void {
  send(["shutdown"]);
  for (const route of routes.keys()) send(["shutdown"], route);
}

serveStorage({
  receive: (worker, message) => {
    const [from, ...rest] = message as [number, ...Array<unknown>];
    let known = routed.get(worker);
    if (known == null) {
      known = new Map();
      routed.set(worker, known);
    }
    let route = known.get(from);
    if (route == null) {
      route = client.route;
      client.route += 1;
      known.set(from, route);
      routes.set(route, { worker, client: from });
    }
    send(rest, route);
  },
  drop: (worker) => {
    const known = routed.get(worker)?.values() ?? [];
    for (const route of known) {
      send(["shutdown"], route);
      routes.delete(route);
    }
    routed.delete(worker);
  },
});

export const storageGlobals = {
  indexedDB: new IDBFactory(TOKEN),
  IDBFactory,
  IDBDatabase,
  IDBTransaction,
  IDBObjectStore,
  IDBIndex,
  IDBCursor,
  IDBCursorWithValue,
  IDBKeyRange: FDBKeyRange,
  IDBRequest,
  IDBOpenDBRequest,
  IDBVersionChangeEvent,
  caches: new CacheStorage(TOKEN),
  CacheStorage,
  Cache,
};
