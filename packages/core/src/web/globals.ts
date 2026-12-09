import "core-js/modules/es.array.from-async.js";
import "core-js/modules/es.array.to-sorted.js";
import "core-js/modules/es.typed-array.to-reversed.js";
import "core-js/modules/es.typed-array.to-sorted.js";
import "core-js/modules/es.typed-array.with.js";
import structuredClone from "@ungap/structured-clone";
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
import { createCrypto } from "./crypto.ts";
import {
  AbortController,
  AbortSignal,
  DOMException,
  Event,
  EventTarget,
} from "./events.ts";
import { createFetch, Headers, Request, Response } from "./fetch.ts";
import { Blob, File, FormData } from "./form-data.ts";
import { SNStorage, withPropertyAccess } from "./storage.ts";
import { TextDecoderStream, TextEncoderStream } from "./streams.ts";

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

define(
  "localStorage",
  withPropertyAccess(new SNStorage(native?.storage ?? null)),
);
define("sessionStorage", withPropertyAccess(new SNStorage(null)));

const randomBytes = native?.randomBytes;
if (randomBytes != null)
  define(
    "crypto",
    createCrypto((length) => randomBytes(length)),
  );

define("URL", URL);
define("URLSearchParams", URLSearchParams);
define("structuredClone", structuredClone);
define("DOMException", DOMException);
define("Event", Event);
define("EventTarget", EventTarget);
define("AbortController", AbortController);
define("AbortSignal", AbortSignal);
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

if (native?.request != null) define("fetch", createFetch(native));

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
