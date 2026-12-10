import type { EntityTable } from "dexie";
import { afterEach, expect, it, vi } from "vitest";
import { HeadlessData } from "#headless-data";
import { launch } from "./storage-host.ts";

async function relaunch<T>(
  data: HeadlessData,
  load: () => Promise<T>,
): Promise<T> {
  launch(data);
  vi.resetModules();
  return load();
}

afterEach(() => {
  vi.unstubAllGlobals();
});

it("runs idb's basic usage across a relaunch", async () => {
  const data = new HeadlessData();
  type Schema = {
    articles: {
      key: number;
      value: { title: string; date: Date; body: string };
      indexes: { date: Date };
    };
  };
  const first = await relaunch(data, async () => import("idb"));
  const db = await first.openDB<Schema>("articles", 1, {
    upgrade(database) {
      const store = database.createObjectStore("articles", {
        keyPath: "id",
        autoIncrement: true,
      });
      store.createIndex("date", "date");
    },
  });
  const transaction = db.transaction("articles", "readwrite");
  await Promise.all([
    transaction.store.add({
      title: "Article 1",
      date: new Date("2019-01-01"),
      body: "…",
    }),
    transaction.store.add({
      title: "Article 2",
      date: new Date("2019-01-01"),
      body: "…",
    }),
    transaction.store.add({
      title: "Article 3",
      date: new Date("2019-01-02"),
      body: "…",
    }),
    transaction.done,
  ]);
  db.close();

  const second = await relaunch(data, async () => import("idb"));
  const again = await second.openDB<Schema>("articles", 1);
  const byDate = await again.getAllFromIndex(
    "articles",
    "date",
    new Date("2019-01-01"),
  );
  expect(byDate.map(({ title }) => title)).toEqual(["Article 1", "Article 2"]);
  let cursor = await again
    .transaction("articles")
    .store.index("date")
    .openCursor(null, "prev");
  const titles: Array<string> = [];
  while (cursor != null) {
    titles.push(cursor.value.title);
    cursor = await cursor.continue();
  }
  expect(titles).toEqual(["Article 3", "Article 2", "Article 1"]);
});

it("runs Dexie's basic usage, live queries, and upgrades across relaunches", async () => {
  const data = new HeadlessData();
  type Friend = { id?: number; name: string; age: number; tags: Array<string> };
  const first = await relaunch(data, async () => import("dexie"));
  const db = new first.Dexie("FriendDatabase") as InstanceType<
    typeof first.Dexie
  > & { friends: EntityTable<Friend, "id"> };
  db.version(1).stores({ friends: "++id, name, age, *tags" });
  await db.friends.bulkAdd([
    { name: "Josephine", age: 21, tags: ["a"] },
    { name: "Per", age: 75, tags: ["a", "b"] },
    { name: "Kenneth", age: 17, tags: ["b"] },
  ]);
  const seen: Array<number> = [];
  const subscription = first
    .liveQuery(async () => db.friends.where("age").above(18).count())
    .subscribe((count) => {
      seen.push(count);
    });
  await vi.waitFor(() => {
    expect(seen.at(-1)).toBe(2);
  });
  await db.friends.add({ name: "Ada", age: 36, tags: [] });
  await vi.waitFor(() => {
    expect(seen.at(-1)).toBe(3);
  });
  subscription.unsubscribe();
  await db.transaction("rw", db.friends, async () => {
    await db.friends.where("name").equals("Kenneth").modify({ age: 18 });
    await db.friends.delete(2);
  });
  db.close();

  const second = await relaunch(data, async () => import("dexie"));
  const again = new second.Dexie("FriendDatabase") as InstanceType<
    typeof second.Dexie
  > & { friends: EntityTable<Friend, "id"> };
  again.version(1).stores({ friends: "++id, name, age, *tags" });
  again.version(2).stores({ friends: "++id, name, age, *tags, [name+age]" });
  const byAge = await again.friends.orderBy("age").toArray();
  expect(byAge.map(({ name }) => name)).toEqual([
    "Kenneth",
    "Josephine",
    "Ada",
  ]);
  expect(await again.friends.where("tags").equals("b").count()).toBe(1);
  expect(
    await again.friends.where("[name+age]").equals(["Ada", 36]).first(),
  ).toMatchObject({ name: "Ada" });
  expect(await again.friends.add({ name: "Next", age: 1, tags: [] })).toBe(5);
  again.close();

  const third = await relaunch(data, async () => import("dexie"));
  expect(await third.Dexie.getDatabaseNames()).toEqual(["FriendDatabase"]);
  const verno = new third.Dexie("FriendDatabase");
  await verno.open();
  expect(verno.verno).toBe(2);
  verno.close();
  await third.Dexie.delete("FriendDatabase");
  expect(await third.Dexie.getDatabaseNames()).toEqual([]);
});

it("runs localForage with its IndexedDB driver across a relaunch", async () => {
  const data = new HeadlessData();
  const { default: first } = await relaunch(
    data,
    async () => import("localforage"),
  );
  await first.ready();
  expect(first.driver()).toBe(first.INDEXEDDB);
  await first.setItem("profile", { name: "Ada", visits: 3 });
  await first.setItem("bytes", new Uint8Array([1, 2, 3]));
  await first.setItem("photo", new Blob(["pixels"], { type: "image/png" }));
  const notes = first.createInstance({ name: "notes", storeName: "drafts" });
  await notes.setItem("draft", "hello");

  const { default: second } = await relaunch(
    data,
    async () => import("localforage"),
  );
  await second.ready();
  expect(second.driver()).toBe(second.INDEXEDDB);
  expect(await second.getItem("profile")).toEqual({ name: "Ada", visits: 3 });
  const bytes = await second.getItem<Uint8Array>("bytes");
  expect([...(bytes ?? [])]).toEqual([1, 2, 3]);
  const photo = await second.getItem<Blob>("photo");
  if (photo == null) throw new Error("the photo is missing");
  expect(photo.type).toBe("image/png");
  expect(await photo.text()).toBe("pixels");
  expect(await second.keys()).toEqual(["bytes", "photo", "profile"]);
  const drafts = second.createInstance({ name: "notes", storeName: "drafts" });
  expect(await drafts.getItem("draft")).toBe("hello");
  await second.removeItem("profile");
  expect(await second.length()).toBe(2);
});

async function loadQuery() {
  return {
    core: await import("@tanstack/query-core"),
    persist: await import("@tanstack/query-persist-client-core"),
    async: await import("@tanstack/query-async-storage-persister"),
    keyval: await import("idb-keyval"),
  };
}

it("restores TanStack Query's cache through its IndexedDB persisters", async () => {
  const data = new HeadlessData();
  const first = await relaunch(data, loadQuery);
  const storage = {
    getItem: first.keyval.get,
    setItem: first.keyval.set,
    removeItem: first.keyval.del,
  };
  const client = new first.core.QueryClient({
    defaultOptions: { queries: { gcTime: Infinity } },
  });
  const persister = first.async.createAsyncStoragePersister({
    storage,
    throttleTime: 0,
  });
  const [unsubscribe, restoring] = first.persist.persistQueryClient({
    queryClient: client,
    persister,
  });
  await restoring;
  await client.query({
    queryKey: ["todos"],
    queryFn: async () => [{ id: 1, title: "Write tests" }],
  });
  await vi.waitFor(async () => {
    expect(await first.keyval.get("REACT_QUERY_OFFLINE_CACHE")).toBeTypeOf(
      "string",
    );
  });
  unsubscribe();
  const queryPersister = first.persist.experimental_createQueryPersister({
    storage: {
      getItem: first.keyval.get,
      setItem: first.keyval.set,
      removeItem: first.keyval.del,
    },
    serialize: (value) => value,
    deserialize: (value) => value,
  });
  const perQuery = new first.core.QueryClient({
    defaultOptions: { queries: { persister: queryPersister.persisterFn } },
  });
  await perQuery.query({
    queryKey: ["user"],
    queryFn: async () => ({ name: "Ada", joined: new Date(5) }),
  });
  await vi.waitFor(async () => {
    expect(await first.keyval.keys()).toHaveLength(2);
  });

  const second = await relaunch(data, loadQuery);
  const restored = new second.core.QueryClient();
  await second.persist.persistQueryClientRestore({
    queryClient: restored,
    persister: second.async.createAsyncStoragePersister({
      storage: {
        getItem: second.keyval.get,
        setItem: second.keyval.set,
        removeItem: second.keyval.del,
      },
    }),
  });
  expect(restored.getQueryData(["todos"])).toEqual([
    { id: 1, title: "Write tests" },
  ]);
  const restoredQueries = second.persist.experimental_createQueryPersister({
    storage: {
      getItem: second.keyval.get,
      setItem: second.keyval.set,
      removeItem: second.keyval.del,
    },
    serialize: (value) => value,
    deserialize: (value) => value,
  });
  const fresh = new second.core.QueryClient({
    defaultOptions: { queries: { persister: restoredQueries.persisterFn } },
  });
  let didFetch = false;
  const user = await fresh.query({
    queryKey: ["user"],
    queryFn: async () => {
      didFetch = true;
      return { name: "Other", joined: new Date(0) };
    },
    staleTime: Infinity,
  });
  expect(didFetch).toBe(false);
  expect(user).toEqual({ name: "Ada", joined: new Date(5) });
});
