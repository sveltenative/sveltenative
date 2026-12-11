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
import type { Host } from "#host";
import { installObjectURLs } from "./blob-url.ts";
import { canvasGlobals } from "./canvas.ts";
import { attachChannel } from "./channel.ts";
import { installTransfer, markPlatform, structuredClone } from "./clone.ts";
import { createCrypto, Crypto, CryptoKey, SubtleCrypto } from "./crypto.ts";
import { createFetch, Headers, Request, Response } from "./fetch.ts";
import { FileReader } from "./file-reader.ts";
import { Blob, File, FormData } from "./form-data.ts";
import { connectMessaging, messagingGlobals } from "./messaging.ts";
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

installTransfer();
if (native != null) attachChannel(native);

const randomBytes = native?.randomBytes;
if (randomBytes != null) {
  define(
    "crypto",
    createCrypto((length) => randomBytes(length), native?.subtle),
  );
  define("Crypto", Crypto);
  define("SubtleCrypto", SubtleCrypto);
  define("CryptoKey", CryptoKey);
}

installObjectURLs(URL);
define("URL", URL);
define("URLSearchParams", URLSearchParams);
define("structuredClone", structuredClone);
define("Headers", Headers);
define("Request", Request);
define("Response", Response);
Reflect.deleteProperty(ReadableStream, "from");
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
define("FileReader", FileReader);
for (const [name, value] of Object.entries(canvasGlobals)) define(name, value);

if (native?.request != null) {
  define("fetch", createFetch(native));
  define("EventSource", EventSource);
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
