import { URL } from "whatwg-url-minimum";
import { Cache, CacheStorage } from "./caches.ts";
import { define, native } from "./common.ts";
import { hostDataStore } from "./data-store.ts";
import { createIndexedDB } from "./indexeddb.ts";
import { serveEngine } from "./storage-server.ts";
import { sessionBackend, SNStorage, withPropertyAccess } from "./storage.ts";

const origin = new URL(native?.url ?? native?.baseURL ?? "about:blank").origin;

define(
  "localStorage",
  withPropertyAccess(new SNStorage(native?.storage ?? null)),
);
define(
  "sessionStorage",
  withPropertyAccess(new SNStorage(sessionBackend(origin))),
);

if (native?.baseURL != null) {
  const base = new URL(native.baseURL);
  define(
    "location",
    Object.freeze({
      href: base.href,
      origin: base.origin,
      protocol: base.protocol,
      host: base.host,
      hostname: base.hostname,
      port: base.port,
      pathname: base.pathname,
      search: base.search,
      hash: base.hash,
      toString: () => base.href,
    }),
  );
}

const dataStore = hostDataStore(origin);
if (dataStore != null) {
  const indexedDB = createIndexedDB(dataStore);
  const caches = new CacheStorage(dataStore);
  for (const [name, value] of Object.entries(indexedDB)) define(name, value);
  define("caches", caches);
  serveEngine({ indexedDB, caches });
  define("CacheStorage", CacheStorage);
  define("Cache", Cache);
}

const viewport = native?.viewport;
if (viewport != null) {
  for (const [name, index] of [
    ["innerWidth", 0],
    ["innerHeight", 1],
  ] as const) {
    if (!Reflect.has(globalThis, name))
      Object.defineProperty(globalThis, name, {
        get: () => viewport()[index] ?? 0,
        configurable: true,
      });
  }
}
