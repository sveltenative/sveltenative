import { afterEach, expect, it, vi } from "vitest";
import { dataStore, HeadlessData } from "#headless-data";
import { launch } from "./storage-host.ts";

type Item = {
  id: number;
  group: number;
  slug: string;
  tags: Array<number>;
  body: string;
};

const COUNT = 3000;
const CACHE = 64 * 1024;

async function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.addEventListener("success", () => resolve(request.result));
    request.addEventListener("error", () =>
      reject(request.error ?? new Error("failed")),
    );
  });
}

async function failure(request: IDBRequest): Promise<string> {
  return new Promise((resolve) => {
    request.addEventListener("success", () => resolve("success"));
    request.addEventListener("error", (event) => {
      event.preventDefault();
      event.stopPropagation();
      resolve(request.error?.name ?? "error");
    });
  });
}

async function finished(transaction: IDBTransaction): Promise<string> {
  return new Promise((resolve) => {
    transaction.addEventListener("complete", () => resolve("complete"));
    transaction.addEventListener("abort", () =>
      resolve(transaction.error?.name ?? "abort"),
    );
  });
}

async function walk<C extends IDBCursor>(
  request: IDBRequest<C | null>,
  shouldContinue: (cursor: C, log: Array<unknown>) => boolean,
): Promise<Array<unknown>> {
  const log: Array<unknown> = [];
  return new Promise((resolve, reject) => {
    request.addEventListener("success", () => {
      const cursor = request.result;
      if (cursor == null || !shouldContinue(cursor, log)) resolve(log);
    });
    request.addEventListener("error", () =>
      reject(request.error ?? new Error("failed")),
    );
  });
}

function item(id: number): Item {
  return {
    id,
    group: id % 50,
    slug: `s${id}`,
    tags: [id % 3, id % 5],
    body: String(id).padEnd(200, "."),
  };
}

function ids(values: Array<unknown>): Array<number> {
  return values.map((value) => (value as Item).id);
}

async function open(factory: IDBFactory): Promise<IDBDatabase> {
  const request = factory.open("big", 1);
  request.onupgradeneeded = () => {
    const items = request.result.createObjectStore("items", { keyPath: "id" });
    items.createIndex("by_group", "group");
    items.createIndex("by_slug", "slug", { unique: true });
    items.createIndex("by_tags", "tags", { multiEntry: true });
    request.result.createObjectStore("log", { autoIncrement: true });
  };
  return done(request);
}

async function populate(factory: IDBFactory): Promise<void> {
  const db = await open(factory);
  const transaction = db.transaction(["items", "log"], "readwrite");
  const items = transaction.objectStore("items");
  for (let id = 0; id < COUNT; id++) items.put(item(id));
  for (let index = 0; index < 20; index++)
    transaction.objectStore("log").add(`entry ${index}`);
  await finished(transaction);
  db.close();
}

async function reads(db: IDBDatabase): Promise<Array<unknown>> {
  const transaction = db.transaction(["items", "log"]);
  const items = transaction.objectStore("items");
  const byGroup = items.index("by_group");
  const byTags = items.index("by_tags");
  const keys = await done(items.getAllKeys());
  const tagged = await done(byTags.getAll(IDBKeyRange.only(4)));
  const out: Array<unknown> = [
    await done(items.get(1234)),
    await done(items.get(99_999)),
    await done(items.getKey(IDBKeyRange.bound(500.5, 600))),
    ids(await done(items.getAll(IDBKeyRange.bound(100, 400), 50))),
    keys.length,
    await done(items.getAllKeys(IDBKeyRange.lowerBound(COUNT - 5))),
    await done(items.count()),
    await done(items.count(IDBKeyRange.bound(10, 2000, true, false))),
    ids([await done(byGroup.get(7))]),
    ids(await done(byGroup.getAll(7))),
    await done(byGroup.getAllKeys(13, 10)),
    await done(byGroup.count(3)),
    await done(items.index("by_slug").getKey("s2999")),
    await done(byTags.count(2)),
    tagged.length,
    await walk(
      items.openCursor(IDBKeyRange.bound(1000, 1100), "prev"),
      (cursor, log) => {
        log.push(cursor.key);
        cursor.continue();
        return true;
      },
    ),
    await walk(
      byGroup.openKeyCursor(IDBKeyRange.bound(10, 12), "nextunique"),
      (cursor, log) => {
        log.push([cursor.key, cursor.primaryKey]);
        cursor.continue();
        return true;
      },
    ),
    await walk(
      byGroup.openCursor(IDBKeyRange.bound(40, 45), "prevunique"),
      (cursor, log) => {
        log.push([cursor.key, cursor.primaryKey]);
        cursor.continue();
        return true;
      },
    ),
    await walk(byGroup.openCursor(null, "next"), (cursor, log) => {
      log.push([cursor.key, cursor.primaryKey]);
      if (log.length === 1) cursor.continue(30);
      else if (log.length === 2)
        cursor.continuePrimaryKey(30, Number(cursor.primaryKey) + 1000);
      else if (log.length < 5) cursor.continue();
      else return false;
      return true;
    }),
    await walk(byTags.openCursor(null, "prev"), (cursor, log) => {
      log.push([cursor.key, cursor.value]);
      if (log.length < 6) cursor.advance(337);
      return log.length < 6;
    }),
    await walk(items.openCursor(), (cursor, log) => {
      log.push(cursor.value);
      if (log.length < 8) cursor.advance(401);
      return log.length < 8;
    }),
    await done(transaction.objectStore("log").getAll()),
  ];
  return out;
}

async function scenario(factory: IDBFactory): Promise<Array<unknown>> {
  const db = await open(factory);
  const log: Array<unknown> = [await reads(db)];

  const write = db.transaction(["items", "log"], "readwrite");
  const items = write.objectStore("items");
  items.put({ ...item(1500), body: "changed" });
  items.put(item(5000));
  items.delete(IDBKeyRange.bound(2000, 2100));
  log.push(
    await failure(items.add(item(10))),
    await failure(items.put({ ...item(6000), slug: "s20" })),
    await done(items.get(1500)),
    await done(items.count()),
    ids(await done(items.index("by_group").getAll(0))).length,
    await walk(
      items.openKeyCursor(IDBKeyRange.bound(1990, 2110)),
      (cursor, keys) => {
        keys.push(cursor.key);
        cursor.continue();
        return true;
      },
    ),
    await done(write.objectStore("log").add("generated")),
    await done(write.objectStore("log").add("generated again")),
    await finished(write),
  );

  const aborted = db.transaction(["items", "log"], "readwrite");
  aborted.objectStore("items").delete(IDBKeyRange.bound(0, 1000));
  aborted.objectStore("items").put({ ...item(1), body: "aborted" });
  aborted.objectStore("log").clear();
  const pending = await done(aborted.objectStore("items").count());
  aborted.abort();
  log.push(pending, await finished(aborted));

  const cleared = db.transaction(["log", "items"], "readwrite");
  const entries = cleared.objectStore("log");
  entries.clear();
  entries.add("after clear");
  log.push(
    await done(entries.getAll()),
    await walk(
      cleared.objectStore("items").openCursor(IDBKeyRange.bound(2900, 2950)),
      (cursor) => {
        const value = cursor.value as Item;
        if (value.id % 2 === 0) cursor.update({ ...value, group: 99 });
        else cursor.delete();
        cursor.continue();
        return true;
      },
    ),
    await done(cleared.objectStore("items").index("by_group").count(99)),
    await finished(cleared),
    await reads(db),
  );
  db.close();
  return log;
}

async function verify(factory: IDBFactory): Promise<Array<unknown>> {
  const db = await open(factory);
  const result: Array<unknown> = [await reads(db)];
  const transaction = db.transaction(["items", "log"]);
  const items = transaction.objectStore("items");
  result.push(
    await done(items.get(1500)),
    await done(items.get(5000)),
    await done(items.count()),
    await done(items.index("by_group").getAllKeys(99)),
    await done(items.index("by_slug").count()),
    await done(transaction.objectStore("log").getAllKeys()),
  );
  db.close();
  return result;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("opens a large database without reading its records", async () => {
  const data = new HeadlessData();
  await populate(launch(data).indexedDB);

  const { indexedDB } = launch(data);
  const store = dataStore(data);
  const read = store.read.bind(store);
  let rows = 0;
  vi.spyOn(store, "read").mockImplementation((...args) => {
    const entries = read(...args);
    rows += entries.length;
    return entries;
  });
  const db = await open(indexedDB);
  expect(rows).toBeLessThan(10);
  const items = db.transaction("items").objectStore("items");
  expect(await done(items.count())).toBe(COUNT);
  expect(await done(items.get(1234))).toEqual(item(1234));
  expect(rows).toBeLessThan(300);
}, 30_000);

it("answers reads, writes, aborts, and a reopen across cache misses as an in-memory engine does", async () => {
  const reference = launch(new HeadlessData());
  const memory = new reference.IDBFactory();
  await populate(memory);
  const expected = [await scenario(memory), await verify(memory)];

  const data = new HeadlessData();
  await populate(launch(data, 0, CACHE).indexedDB);
  const actual = [
    await scenario(launch(data, 0, CACHE).indexedDB),
    await verify(launch(data, 0, CACHE).indexedDB),
  ];
  expect(actual).toEqual(expected);
}, 60_000);

it("fails every request still waiting on a cache miss when its transaction aborts", async () => {
  const data = new HeadlessData();
  await populate(launch(data, 0, CACHE).indexedDB);
  const db = await open(launch(data, 0, CACHE).indexedDB);
  const aborted: Array<number> = [];
  for (let wait = 0; wait < 8; wait++) {
    const late = db.transaction("items", "readwrite");
    const items = late.objectStore("items");
    const settled: Array<string> = [];
    const requests = [
      items.get(2700 + wait),
      items.put({ ...item(2800 + wait), body: "lost" }),
      items.count(IDBKeyRange.bound(2300, 2600)),
    ];
    const outcomes = requests.map(async (request) => {
      const outcome = await failure(request);
      settled.push(outcome);
      return outcome;
    });
    const ended = finished(late);
    for (let tick = 0; tick < wait; tick++)
      await (wait < 4
        ? Promise.resolve()
        : new Promise((resolve) => setTimeout(resolve, 0)));
    const before = settled.length;
    if (before === 3) continue;
    late.abort();
    aborted.push(2800 + wait);
    const after = await Promise.all(outcomes);
    expect(after.slice(before)).toEqual(
      ["AbortError", "AbortError", "AbortError"].slice(before),
    );
    expect(await ended).toBe("abort");
  }
  const check = db.transaction("items").objectStore("items");
  const bodies = await Promise.all(
    aborted.map(async (id) => ((await done(check.get(id))) as Item).body),
  );
  expect(aborted.length).toBeGreaterThanOrEqual(4);
  expect(bodies.every((body) => body !== "lost")).toBe(true);
  db.close();
}, 30_000);
