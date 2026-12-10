import { errorProbes } from "../error-probes.ts";

type Scope = {
  onmessage:
    | ((event: MessageEvent<{ op: string; value?: unknown }>) => void)
    | null;
  postMessage: (message: unknown) => void;
};

const scope = globalThis as unknown as Scope;

async function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("failed"));
  });
}

async function finished(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () =>
      reject(transaction.error ?? new Error("aborted"));
  });
}

async function open(): Promise<IDBDatabase> {
  const request = indexedDB.open("shared", 1);
  request.onupgradeneeded = () => {
    const store = request.result.createObjectStore("notes", { keyPath: "id" });
    store.createIndex("by_tag", "tag");
  };
  return done(request);
}

async function write(notes: Array<unknown>): Promise<unknown> {
  const db = await open();
  const transaction = db.transaction("notes", "readwrite");
  const store = transaction.objectStore("notes");
  for (const note of notes) await done(store.put(note));
  const count = await done(store.count());
  await finished(transaction);
  db.close();
  return count;
}

async function read(): Promise<unknown> {
  const db = await open();
  const transaction = db.transaction("notes");
  const store = transaction.objectStore("notes");
  const titles: Array<unknown> = [];
  await new Promise<void>((resolve, reject) => {
    const request = store.openCursor(IDBKeyRange.lowerBound(1));
    request.onerror = () => reject(request.error ?? new Error("failed"));
    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor == null) {
        resolve();
        return;
      }
      titles.push((cursor.value as { title: string }).title);
      cursor.continue();
    };
  });
  const tagged = await done(store.index("by_tag").getAll("film"));
  await finished(transaction);
  db.close();
  return { titles, tagged };
}

async function conflict(): Promise<unknown> {
  const db = await open();
  const transaction = db.transaction("notes", "readwrite");
  const store = transaction.objectStore("notes");
  const first = store.add({ id: 1, title: "Duplicate" });
  first.onerror = (event) => {
    event.preventDefault();
  };
  const outcome = await new Promise<string>((resolve) => {
    first.addEventListener("error", () => resolve(first.error?.name ?? ""));
    first.addEventListener("success", () => resolve("added"));
  });
  store.put({ id: 99, title: "After the conflict" });
  await finished(transaction);
  const second = db.transaction("notes", "readwrite");
  second.objectStore("notes").put({ id: 50, title: "Rolled back" });
  second.objectStore("notes").add({ id: 1, title: "Duplicate again" });
  let aborted = "completed";
  try {
    await finished(second);
  } catch {
    aborted = second.error?.name ?? "";
  }
  const rejected: Array<string> = [];
  for (const attempt of [
    () => db.transaction("missing"),
    () => store.put({ id: 100 }),
    () => db.transaction("notes").objectStore("notes").put({ id: 101 }),
  ]) {
    try {
      attempt();
    } catch (error) {
      rejected.push((error as DOMException).name);
    }
  }
  db.close();
  return { outcome, aborted, rejected };
}

async function late(): Promise<unknown> {
  const db = await open();
  const transaction = db.transaction("notes", "readwrite");
  const events: Array<string> = [];
  const request = transaction
    .objectStore("notes")
    .put({ id: 7, title: "Late" });
  request.onsuccess = () => {
    events.push("success");
  };
  request.onerror = () => {
    events.push(
      `error ${String(request.error?.name)}: ${String(request.error?.message)}`,
    );
  };
  for (const end = performance.now() + 200; performance.now() < end;);
  transaction.abort();
  await new Promise<void>((resolve) => {
    transaction.onabort = () => {
      events.push("abort");
      resolve();
    };
  });
  const count = await done(
    db.transaction("notes").objectStore("notes").count(7),
  );
  db.close();
  return { events, count };
}

async function keep(): Promise<unknown> {
  const db = await open();
  db.addEventListener("versionchange", (event) => {
    db.close();
    scope.postMessage({
      result: `closed for version ${String(event.newVersion)}`,
    });
  });
  return db.version;
}

async function remove(): Promise<unknown> {
  const request = indexedDB.deleteDatabase("shared");
  await done(request);
  return indexedDB.databases();
}

async function cache(value: unknown): Promise<unknown> {
  const notes = await caches.open("notes");
  if (typeof value === "string")
    await notes.put(
      "https://example.com/note",
      new Response(value, { headers: { "content-type": "text/plain" } }),
    );
  const response = await caches.match("https://example.com/note");
  return {
    names: await caches.keys(),
    text: await response?.text(),
    type: response?.headers.get("content-type"),
  };
}

async function run(op: string, value: unknown): Promise<unknown> {
  const tasks: Record<string, () => Promise<unknown>> = {
    write: async () => write(value as Array<unknown>),
    read,
    conflict,
    late,
    keep,
    remove,
    cache: async () => cache(value),
    databases: async () => indexedDB.databases(),
    errors: async () => errorProbes.indexedDBErrors?.(globalThis),
  };
  return tasks[op]?.();
}

async function respond(op: string, value: unknown): Promise<void> {
  try {
    scope.postMessage({ result: await run(op, value) });
  } catch (error) {
    scope.postMessage({ error: String(error) });
  }
}

scope.onmessage = (event) => {
  void respond(event.data.op, event.data.value);
};
