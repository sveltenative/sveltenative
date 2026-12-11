import "./event-globals.ts";
import "core-js/modules/es.array.from-async.js";
import "core-js/modules/es.array.to-sorted.js";
import "core-js/modules/es.typed-array.to-reversed.js";
import "core-js/modules/es.typed-array.to-sorted.js";
import "core-js/modules/es.typed-array.with.js";
import type { Host } from "#host";
import type { Parts } from "./parts.ts";
import { installObjectURLs } from "./blob-url.ts";
import { canvasGlobals } from "./canvas.ts";
import { attachChannel } from "./channel.ts";
import { installTransfer, markPlatform, structuredClone } from "./clone.ts";
import { createCrypto, Crypto, subtlePart } from "./crypto.ts";
import { createFetch, Headers, Request, Response } from "./fetch.ts";
import { FileReader } from "./file-reader.ts";
import { Blob, File, FormData } from "./form-data.ts";
import { registerLazyHostType } from "./host-types.ts";
import { exposeInterfaces } from "./idl.ts";
import { connectMessaging, messagingGlobals } from "./messaging.ts";
import { isPartLoaded, part, whenPartLoads } from "./parts.ts";
import { TextDecoderStream, TextEncoderStream } from "./streams.ts";
import { URL, URLSearchParams } from "./url/url.ts";
import { WebSocket } from "./websocket.ts";
import {
  XMLHttpRequest,
  XMLHttpRequestEventTarget,
  XMLHttpRequestUpload,
} from "./xhr.ts";

export const native = (
  globalThis as typeof globalThis & { __sveltenative?: Host }
).__sveltenative;

export function define(name: string, value: unknown): void {
  markPlatform(name, value);
  if (Reflect.has(globalThis, name)) return;
  Object.defineProperty(globalThis, name, {
    value,
    writable: true,
    configurable: true,
  });
}

function defineFrom<Name extends keyof Parts>(
  name: Name,
  globals: Array<keyof Parts[Name]>,
): void {
  const names = globals.filter((key) => !Reflect.has(globalThis, key));
  const install = (): void => {
    const exports = part(name);
    for (const key of globals) {
      if (names.includes(key)) Reflect.deleteProperty(globalThis, key);
      define(String(key), exports[key]);
    }
    exposeInterfaces();
  };
  if (isPartLoaded(name)) {
    install();
    return;
  }
  whenPartLoads(name, install);
  for (const key of names)
    Object.defineProperty(globalThis, key, {
      get: () => {
        part(name);
        return Reflect.get(globalThis, key);
      },
      set: (value: unknown) => {
        Object.defineProperty(globalThis, key, {
          value,
          writable: true,
          configurable: true,
        });
      },
      configurable: true,
    });
}

installTransfer();
if (native != null) attachChannel(native);

const randomBytes = native?.randomBytes;
if (randomBytes != null) {
  define(
    "crypto",
    createCrypto((length) => randomBytes(length), native?.subtle),
  );
  define("Crypto", Crypto);
  defineFrom("subtle", ["SubtleCrypto", "CryptoKey"]);
  registerLazyHostType("CryptoKey", subtlePart);
}

installObjectURLs(URL);
define("URL", URL);
define("URLSearchParams", URLSearchParams);
define("structuredClone", structuredClone);
define("Headers", Headers);
define("Request", Request);
define("Response", Response);
defineFrom("streams", [
  "ReadableStream",
  "ReadableStreamDefaultReader",
  "ReadableByteStreamController",
  "WritableStream",
  "TransformStream",
  "ByteLengthQueuingStrategy",
  "CountQueuingStrategy",
]);
define("TextDecoderStream", TextDecoderStream);
define("TextEncoderStream", TextEncoderStream);
define("Blob", Blob);
define("File", File);
define("FormData", FormData);
define("FileReader", FileReader);
for (const [name, value] of Object.entries(canvasGlobals)) define(name, value);

if (native?.request != null) {
  define("fetch", createFetch(native));
  defineFrom("eventsource", ["EventSource"]);
  define("XMLHttpRequestEventTarget", XMLHttpRequestEventTarget);
  define("XMLHttpRequestUpload", XMLHttpRequestUpload);
  define("XMLHttpRequest", XMLHttpRequest);
}
if (native?.web != null) define("WebSocket", WebSocket);

if (native?.portChannel != null) {
  connectMessaging(native);
  for (const [name, value] of Object.entries(messagingGlobals))
    define(name, value);
}
