import "core-js/modules/es.array.from-async.js";
import "core-js/modules/es.array.to-sorted.js";
import "core-js/modules/es.typed-array.to-reversed.js";
import "core-js/modules/es.typed-array.to-sorted.js";
import "core-js/modules/es.typed-array.with.js";
import structuredClone from "@ungap/structured-clone";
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
import { SNStorage, withPropertyAccess } from "./storage.ts";

class Utf8Decoder {
  decode(input?: ArrayBufferView | ArrayBuffer): string {
    if (input == null) return "";
    const bytes =
      input instanceof ArrayBuffer
        ? new Uint8Array(input)
        : new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    let out = "";
    let index = 0;
    while (index < bytes.length) {
      const first = bytes[index++] ?? 0;
      let code = first;
      let extra = 0;
      if (first >= 0xf0) {
        code = first & 0x07;
        extra = 3;
      } else if (first >= 0xe0) {
        code = first & 0x0f;
        extra = 2;
      } else if (first >= 0xc0) {
        code = first & 0x1f;
        extra = 1;
      }
      for (; extra > 0; extra--)
        code = (code << 6) | ((bytes[index++] ?? 0) & 0x3f);
      out += String.fromCodePoint(code);
    }
    return out;
  }
}

if (!("TextDecoder" in globalThis))
  Object.assign(globalThis, { TextDecoder: Utf8Decoder });

class Utf8Encoder {
  encode(input = ""): Uint8Array {
    const out: Array<number> = [];
    for (const character of input) {
      const code = character.codePointAt(0) ?? 0;
      if (code < 0x80) out.push(code);
      else if (code < 0x8_00)
        out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
      else if (code < 0x1_00_00)
        out.push(
          0xe0 | (code >> 12),
          0x80 | ((code >> 6) & 0x3f),
          0x80 | (code & 0x3f),
        );
      else
        out.push(
          0xf0 | (code >> 18),
          0x80 | ((code >> 12) & 0x3f),
          0x80 | ((code >> 6) & 0x3f),
          0x80 | (code & 0x3f),
        );
    }
    return new Uint8Array(out);
  }
}

if (!("TextEncoder" in globalThis))
  Object.assign(globalThis, { TextEncoder: Utf8Encoder });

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
