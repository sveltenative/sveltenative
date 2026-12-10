import "./event-globals.ts";
import "core-js/modules/es.array.from-async.js";
import "core-js/modules/es.array.to-sorted.js";
import "core-js/modules/es.typed-array.to-reversed.js";
import "core-js/modules/es.typed-array.to-sorted.js";
import "core-js/modules/es.typed-array.with.js";
import { EventSource } from "eventsource";
import {
  ByteLengthQueuingStrategy,
  CountQueuingStrategy,
  ReadableByteStreamController,
  ReadableStream,
  ReadableStreamDefaultReader,
  TransformStream,
  WritableStream,
} from "web-streams-polyfill";
import { URL, URLSearchParams } from "whatwg-url-minimum";
import type { Host } from "#host";
import { Cache, CacheStorage } from "./caches.ts";
import { attachChannel } from "./channel.ts";
import { structuredClone } from "./clone.ts";
import { createCrypto } from "./crypto.ts";
import { hostDataStore } from "./data-store.ts";
import { createFetch, Headers, Request, Response } from "./fetch.ts";
import { Blob, File, FormData } from "./form-data.ts";
import { createIndexedDB } from "./indexeddb.ts";
import { sessionBackend, SNStorage, withPropertyAccess } from "./storage.ts";
import { TextDecoderStream, TextEncoderStream } from "./streams.ts";
import { WebSocket } from "./websocket.ts";
import {
  XMLHttpRequest,
  XMLHttpRequestEventTarget,
  XMLHttpRequestUpload,
} from "./xhr.ts";

const native = (globalThis as typeof globalThis & { __sveltenative?: Host })
  .__sveltenative;

function define(name: string, value: unknown): void {
  if (Reflect.has(globalThis, name)) return;
  Object.defineProperty(globalThis, name, {
    value,
    writable: true,
    configurable: true,
  });
}

if (native != null) attachChannel(native);

const origin = new URL(native?.url ?? native?.baseURL ?? "about:blank").origin;

define(
  "localStorage",
  withPropertyAccess(new SNStorage(native?.storage ?? null)),
);
define(
  "sessionStorage",
  withPropertyAccess(new SNStorage(sessionBackend(origin))),
);

const randomBytes = native?.randomBytes;
if (randomBytes != null)
  define(
    "crypto",
    createCrypto((length) => randomBytes(length)),
  );

define("URL", URL);
define("URLSearchParams", URLSearchParams);
define("structuredClone", structuredClone);
define("Headers", Headers);
define("Request", Request);
define("Response", Response);
define("ReadableStream", ReadableStream);
define("ReadableStreamDefaultReader", ReadableStreamDefaultReader);
define("ReadableByteStreamController", ReadableByteStreamController);
define("WritableStream", WritableStream);
define("TransformStream", TransformStream);
define("ByteLengthQueuingStrategy", ByteLengthQueuingStrategy);
define("CountQueuingStrategy", CountQueuingStrategy);
define("TextDecoderStream", TextDecoderStream);
define("TextEncoderStream", TextEncoderStream);
define("Blob", Blob);
define("File", File);
define("FormData", FormData);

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

if (native?.request != null) {
  define("fetch", createFetch(native));
  define("EventSource", EventSource);
  define("XMLHttpRequestEventTarget", XMLHttpRequestEventTarget);
  define("XMLHttpRequestUpload", XMLHttpRequestUpload);
  define("XMLHttpRequest", XMLHttpRequest);
}
if (native?.web != null) define("WebSocket", WebSocket);

const dataStore = hostDataStore(origin);
if (dataStore != null) {
  const indexedDB = createIndexedDB(dataStore);
  for (const [name, value] of Object.entries(indexedDB)) define(name, value);
  define("caches", new CacheStorage(dataStore));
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
