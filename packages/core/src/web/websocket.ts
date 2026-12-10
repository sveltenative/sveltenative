import { callHost, onHostEvent } from "./channel.ts";
import {
  CloseEvent,
  DOMException,
  Event,
  EventTarget,
  MessageEvent,
  withEventHandlers,
} from "./events.ts";
import { Blob, blobBytes, bytesOfView, isBufferSource } from "./form-data.ts";

const CONNECTING = 0;
const OPEN = 1;
const CLOSING = 2;
const CLOSED = 3;
const TOKEN = /^[!#$%&'*+\-.^`|~\w]+$/;
const encoder = new TextEncoder();
const sockets = new Map<number, WebSocket>();
let nextId = 1;

function baseURL(): string | undefined {
  const location = Reflect.get(globalThis, "location") as
    | { href?: string }
    | undefined;
  return location?.href;
}

function parse(input: string): URL {
  let url: URL;
  try {
    url = new URL(input, baseURL());
  } catch {
    throw new DOMException(
      `Failed to construct 'WebSocket': The URL '${input}' is invalid.`,
      "SyntaxError",
    );
  }
  if (url.protocol === "http:") url.protocol = "ws:";
  else if (url.protocol === "https:") url.protocol = "wss:";
  if (url.protocol !== "ws:" && url.protocol !== "wss:")
    throw new DOMException(
      `Failed to construct 'WebSocket': The URL's scheme must be either 'http', 'https', 'ws', or 'wss'. '${url.protocol.slice(0, -1)}' is not allowed.`,
      "SyntaxError",
    );
  if (url.hash !== "" || input.endsWith("#"))
    throw new DOMException(
      `Failed to construct 'WebSocket': The URL contains a fragment identifier ('${url.hash.slice(1)}'). Fragment identifiers are not allowed in WebSocket URLs.`,
      "SyntaxError",
    );
  return url;
}

function subprotocols(protocols: unknown): Array<string> {
  const list =
    typeof protocols === "string"
      ? [protocols]
      : Array.from(protocols as Iterable<unknown>, String);
  const seen = new Set<string>();
  for (const protocol of list) {
    if (!TOKEN.test(protocol))
      throw new DOMException(
        `Failed to construct 'WebSocket': The subprotocol '${protocol}' is invalid.`,
        "SyntaxError",
      );
    if (seen.has(protocol))
      throw new DOMException(
        `Failed to construct 'WebSocket': The subprotocol '${protocol}' is duplicated.`,
        "SyntaxError",
      );
    seen.add(protocol);
  }
  return [...seen];
}

function payload(data: unknown): { text?: string; bytes?: Uint8Array } {
  if (data instanceof Blob) return { bytes: blobBytes(data) };
  if (isBufferSource(data)) return { bytes: bytesOfView(data) };
  return { text: String(data) };
}

export class WebSocket extends EventTarget {
  static readonly CONNECTING = CONNECTING;
  static readonly OPEN = OPEN;
  static readonly CLOSING = CLOSING;
  static readonly CLOSED = CLOSED;
  private readonly id = nextId++;
  private binary: "blob" | "arraybuffer" = "blob";
  readonly CONNECTING = CONNECTING;
  readonly OPEN = OPEN;
  readonly CLOSING = CLOSING;
  readonly CLOSED = CLOSED;
  readonly url: string;
  readyState = CONNECTING;
  bufferedAmount = 0;
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  protocol = "";
  extensions = "";

  constructor(url: unknown, protocols: unknown = []) {
    super();
    if (arguments.length === 0)
      throw new TypeError(
        "Failed to construct 'WebSocket': 1 argument required, but only 0 present.",
      );
    const parsed = parse(String(url));
    this.url = parsed.href;
    sockets.set(this.id, this);
    callHost("ws.open", this.id, {
      url: this.url,
      protocols: subprotocols(protocols),
    });
  }

  get binaryType(): "blob" | "arraybuffer" {
    return this.binary;
  }

  set binaryType(value: string) {
    if (value === "blob" || value === "arraybuffer") this.binary = value;
  }

  send(data: unknown): void {
    if (arguments.length === 0)
      throw new TypeError(
        "Failed to execute 'send' on 'WebSocket': 1 argument required, but only 0 present.",
      );
    if (this.readyState === CONNECTING)
      throw new DOMException(
        "Failed to execute 'send' on 'WebSocket': Still in CONNECTING state.",
        "InvalidStateError",
      );
    const { text, bytes } = payload(data);
    const size = bytes?.byteLength ?? encoder.encode(text).byteLength;
    this.bufferedAmount += size;
    if (this.readyState !== OPEN) return;
    callHost(
      "ws.send",
      this.id,
      text == null ? {} : { text },
      bytes == null ? null : new Uint8Array(bytes).buffer,
    );
  }

  close(code?: unknown, reason?: unknown): void {
    if (code !== undefined) {
      const value = Math.trunc(Number(code)) & 0xff_ff;
      if (value !== 1000 && (value < 3000 || value > 4999))
        throw new DOMException(
          `Failed to execute 'close' on 'WebSocket': The close code must be either 1000, or between 3000 and 4999. ${value} is neither.`,
          "InvalidAccessError",
        );
    }
    const text = reason === undefined ? "" : String(reason);
    if (encoder.encode(text).byteLength > 123)
      throw new DOMException(
        "Failed to execute 'close' on 'WebSocket': The close reason must not be greater than 123 UTF-8 bytes.",
        "SyntaxError",
      );
    if (this.readyState === CLOSING || this.readyState === CLOSED) return;
    this.readyState = CLOSING;
    callHost(
      "ws.close",
      this.id,
      code === undefined
        ? {}
        : { code: Math.trunc(Number(code)), reason: text },
    );
  }

  opened(protocol: string, extensions: string): void {
    if (this.readyState !== CONNECTING) return;
    this.readyState = OPEN;
    this.protocol = protocol;
    this.extensions = extensions;
    this.dispatchEvent(new Event("open"));
  }

  received(text: string | null, data: ArrayBuffer | null): void {
    if (this.readyState !== OPEN) return;
    const value =
      text ??
      (this.binary === "blob" ? new Blob([data ?? new ArrayBuffer(0)]) : data);
    this.dispatchEvent(
      new MessageEvent("message", {
        data: value,
        origin: new URL(this.url).origin,
      }),
    );
  }

  sent(size: number): void {
    this.bufferedAmount = Math.max(0, this.bufferedAmount - size);
  }

  failed(): void {
    this.dispatchEvent(new Event("error"));
  }

  closed(code: number, reason: string, isClean: boolean): void {
    sockets.delete(this.id);
    this.readyState = CLOSED;
    this.dispatchEvent(
      new CloseEvent("close", { code, reason, wasClean: isClean }),
    );
  }

  get [Symbol.toStringTag](): string {
    return "WebSocket";
  }
}

withEventHandlers(WebSocket);

onHostEvent("ws.open", (id, detail) => {
  sockets
    .get(id)
    ?.opened(String(detail.protocol ?? ""), String(detail.extensions ?? ""));
});
onHostEvent("ws.message", (id, detail, data) => {
  sockets
    .get(id)
    ?.received(typeof detail.text === "string" ? detail.text : null, data);
});
onHostEvent("ws.sent", (id, detail) => {
  sockets.get(id)?.sent(Number(detail.size ?? 0));
});
onHostEvent("ws.error", (id) => {
  sockets.get(id)?.failed();
});
onHostEvent("ws.close", (id, detail) => {
  sockets
    .get(id)
    ?.closed(
      Number(detail.code ?? 1006),
      String(detail.reason ?? ""),
      detail.wasClean === true,
    );
});
