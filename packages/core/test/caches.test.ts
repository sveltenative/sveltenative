import type { AddressInfo } from "node:net";
import { createServer } from "node:http";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import type { Host } from "#host";
import type { CacheStorage } from "#web/caches";
import type { StorageManager } from "#web/data-store";
import { HeadlessData } from "#headless-data";
import { HeadlessWeb, transfer } from "#headless-web";
import { createCacheStorage } from "#web/caches";
import { attachChannel } from "#web/channel";
import { createStorageManager, hostDataStore } from "#web/data-store";
import { createFetch, Headers, Request, Response } from "#web/fetch";

vi.stubGlobal("self", globalThis);
const { CacheFirst, NetworkFirst, StaleWhileRevalidate } =
  await import("workbox-strategies");
vi.unstubAllGlobals();

const counter = { hits: 0 };
const server = createServer((request, response) => {
  counter.hits += 1;
  if (request.url === "/missing") {
    response.writeHead(404);
    response.end("no");
    return;
  }
  response.writeHead(200, {
    "content-type": "text/plain",
    "x-hit": String(counter.hits),
  });
  response.end(`body of ${request.url}`);
});
await new Promise<void>((resolve) => server.listen(0, resolve));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

async function textOf(
  response: Promise<Response | undefined>,
): Promise<string | undefined> {
  const resolved = await response;
  return resolved?.text();
}

async function keysIn(
  opening: Promise<{ keys: () => Promise<ReadonlyArray<unknown>> }>,
): Promise<number> {
  const cache = await opening;
  const keys = await cache.keys();
  return keys.length;
}

function launch(data: HeadlessData): {
  caches: CacheStorage;
  storage: StorageManager;
} {
  const web = new HeadlessWeb(undefined, data);
  const requests = new Map<number, AbortController>();
  const host: Host = {
    apply: () => {},
    request: (id, method, url, headers, body, hasCredentials) => {
      const controller = new AbortController();
      requests.set(id, controller);
      void transfer(
        host,
        id,
        url,
        { method, headers, body },
        controller.signal,
        hasCredentials ? web.cookies : null,
      );
    },
    cancelRequest: (id) => {
      requests.get(id)?.abort();
    },
    web: (op, id, json, bytes) => web.call(op, id, json, bytes),
  };
  attachChannel(host);
  web.connect(host);
  const store = hostDataStore(base);
  if (store == null) throw new Error("no store");
  const caches = createCacheStorage(store);
  vi.stubGlobal("fetch", createFetch(host));
  vi.stubGlobal("caches", caches);
  vi.stubGlobal("self", globalThis);
  vi.stubGlobal("location", new URL(`${base}/`));
  return { caches, storage: createStorageManager(store) };
}

beforeAll(() => {
  vi.stubGlobal("Request", Request);
  vi.stubGlobal("Response", Response);
  vi.stubGlobal("Headers", Headers);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.stubGlobal("Request", Request);
  vi.stubGlobal("Response", Response);
  vi.stubGlobal("Headers", Headers);
});

afterAll(async () => {
  vi.unstubAllGlobals();
  await new Promise((resolve) => server.close(resolve));
});

it("keeps cached requests and responses, with bodies and headers, across a relaunch", async () => {
  const data = new HeadlessData();
  const first = launch(data);
  const cache = await first.caches.open("assets-v1");
  await cache.addAll([`${base}/app.js`, `${base}/app.css`]);
  await cache.put(
    `${base}/data.json?page=1`,
    Response.json(
      { items: [1, 2] },
      {
        status: 200,
        statusText: "Fine",
        headers: { "content-type": "application/json", "x-extra": "yes" },
      },
    ),
  );
  const empty = await first.caches.open("empty");
  await empty.put(`${base}/nothing`, new Response(null, { status: 204 }));

  const second = launch(data);
  expect(await second.caches.keys()).toEqual(["assets-v1", "empty"]);
  expect(await second.caches.has("assets-v1")).toBe(true);
  const again = await second.caches.open("assets-v1");
  const script = await again.match(`${base}/app.js`);
  expect(script?.status).toBe(200);
  expect(script?.url).toBe(`${base}/app.js`);
  expect(script?.headers.get("content-type")).toBe("text/plain");
  expect(await script?.text()).toBe("body of /app.js");
  const json = await again.match(new Request(`${base}/data.json?page=1`));
  expect(json?.statusText).toBe("Fine");
  expect(json?.headers.get("x-extra")).toBe("yes");
  expect(await json?.json()).toEqual({ items: [1, 2] });
  const keys = await again.keys();
  expect(keys.map((request) => request.url)).toEqual([
    `${base}/app.js`,
    `${base}/app.css`,
    `${base}/data.json?page=1`,
  ]);
  const nothing = await second.caches.match(`${base}/nothing`);
  expect(nothing?.status).toBe(204);
  expect(nothing?.body).toBeNull();
  expect(await second.caches.match(`${base}/elsewhere`)).toBeUndefined();
});

it("matches with ignoreSearch, ignoreMethod, ignoreVary, and the Vary header", async () => {
  const data = new HeadlessData();
  const { caches } = launch(data);
  const cache = await caches.open("vary");
  await cache.put(
    new Request(`${base}/page?x=1`, { headers: { "accept-language": "en" } }),
    new Response("english", { headers: { vary: "Accept-Language" } }),
  );
  await cache.put(
    new Request(`${base}/page?x=1`, { headers: { "accept-language": "tr" } }),
    new Response("turkish", { headers: { vary: "Accept-Language" } }),
  );
  await cache.put(`${base}/page?x=2#top`, new Response("second"));

  const english = new Request(`${base}/page?x=1`, {
    headers: { "accept-language": "en" },
  });
  expect(await textOf(cache.match(english))).toBe("english");
  expect(await cache.match(`${base}/page?x=1`)).toBeUndefined();
  expect(
    await textOf(cache.match(`${base}/page?x=1`, { ignoreVary: true })),
  ).toBe("english");
  const all = await cache.matchAll(`${base}/page`, {
    ignoreSearch: true,
    ignoreVary: true,
  });
  expect(
    await Promise.all(all.map(async (response) => response.text())),
  ).toEqual(["english", "turkish", "second"]);
  const post = new Request(`${base}/page?x=2`, { method: "POST" });
  expect(await cache.match(post)).toBeUndefined();
  expect(await textOf(cache.match(post, { ignoreMethod: true }))).toBe(
    "second",
  );
  expect(await cache.delete(`${base}/page`, { ignoreSearch: true })).toBe(true);
  expect(await cache.keys()).toHaveLength(2);

  const relaunched = await launch(data).caches.open("vary");
  expect(
    await textOf(
      relaunched.match(
        new Request(`${base}/page?x=1`, {
          headers: { "accept-language": "tr" },
        }),
      ),
    ),
  ).toBe("turkish");
  expect(await relaunched.keys()).toHaveLength(2);
});

it("replaces an entry on put, consumes the body, and rejects what the spec rejects", async () => {
  const { caches } = launch(new HeadlessData());
  const cache = await caches.open("rules");
  const response = new Response("one");
  await cache.put(`${base}/item`, response);
  expect(response.bodyUsed).toBe(true);
  await cache.put(`${base}/item`, new Response("two"));
  expect(await cache.keys()).toHaveLength(1);
  expect(await textOf(cache.match(`${base}/item`))).toBe("two");
  await expect(
    cache.put(`${base}/partial`, new Response("x", { status: 206 })),
  ).rejects.toThrow(TypeError);
  await expect(
    cache.put(`${base}/star`, new Response("x", { headers: { vary: "*" } })),
  ).rejects.toThrow(TypeError);
  await expect(
    cache.put(
      new Request(`${base}/post`, { method: "POST" }),
      new Response("x"),
    ),
  ).rejects.toThrow(TypeError);
  await expect(
    cache.put("data:text/plain,x", new Response("x")),
  ).rejects.toThrow(TypeError);
  await expect(cache.put(`${base}/used`, response)).rejects.toThrow(TypeError);
  await expect(cache.add(`${base}/missing`)).rejects.toThrow(TypeError);
  expect(await cache.match(`${base}/missing`)).toBeUndefined();
  expect(await caches.delete("rules")).toBe(true);
  expect(await caches.delete("rules")).toBe(false);
  expect(await caches.keys()).toEqual([]);
});

it("serves Workbox's strategies from the cache", async () => {
  const data = new HeadlessData();
  launch(data);
  class ExtendableEvent {
    waitUntil(): void {}
  }
  vi.stubGlobal("ExtendableEvent", ExtendableEvent);
  vi.stubGlobal("FetchEvent", class FetchEvent extends ExtendableEvent {});
  const event = new ExtendableEvent();
  const cacheFirst = new CacheFirst({ cacheName: "images" });
  const before = counter.hits;
  const fetched = await cacheFirst.handle({
    request: new Request(`${base}/logo.png`),
    event,
  } as never);
  expect(await fetched.text()).toBe("body of /logo.png");
  await vi.waitFor(async () => {
    expect(await keysIn(caches.open("images"))).toBe(1);
  });
  const cached = await cacheFirst.handle({
    request: new Request(`${base}/logo.png`),
    event,
  } as never);
  expect(await cached.text()).toBe("body of /logo.png");
  expect(counter.hits - before).toBe(1);

  const stale = new StaleWhileRevalidate({ cacheName: "api" });
  await stale.handle({ request: new Request(`${base}/feed`), event } as never);
  await vi.waitFor(async () => {
    expect(await keysIn(caches.open("api"))).toBe(1);
  });
  const network = new NetworkFirst({ cacheName: "api" });
  const fresh = await network.handle({
    request: new Request(`${base}/feed`),
    event,
  } as never);
  expect(await fresh.text()).toBe("body of /feed");

  const relaunched = launch(data);
  expect(await relaunched.caches.keys()).toEqual(["images", "api"]);
});

it("estimates usage and reports persistence", async () => {
  const { caches, storage } = launch(new HeadlessData());
  const empty = await storage.estimate();
  const big = await caches.open("big");
  await big.put(`${base}/big`, new Response(new Uint8Array(100_000)));
  const used = await storage.estimate();
  expect(used.usage - empty.usage).toBeGreaterThan(100_000);
  expect(used.quota).toBeGreaterThan(used.usage);
  expect(await storage.persist()).toBe(true);
  expect(await storage.persisted()).toBe(true);
});
