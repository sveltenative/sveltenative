import type { ReadableStreamDefaultController } from "web-streams-polyfill";
import { ReadableStream, TransformStream } from "web-streams-polyfill";
import type { Host } from "#host";
import type { AbortSignal } from "./events.ts";
import { DOMException } from "./events.ts";
import {
  Blob,
  blobBytes,
  bytesOfView,
  encodeMultipart,
  FormData,
  isBufferSource,
  join,
} from "./form-data.ts";

type HeadersInit = Headers | Array<[string, string]> | Record<string, string>;
export type BodyInit =
  | string
  | ArrayBuffer
  | ArrayBufferView
  | URLSearchParams
  | Blob
  | FormData
  | ReadableStream<Uint8Array>
  | null;
type Transport = Pick<
  Host,
  "request" | "cancelRequest" | "baseURL" | "web" | "requestSync" | "worker"
>;

type SyncWire =
  | {
      status: number;
      statusText: string;
      url: string;
      headers: Array<[string, string]>;
    }
  | { error: string; isTimeout?: boolean };

export type SyncFetch = {
  isWorker: boolean;
  send: (
    request: Request,
    timeout: number,
  ) => "timeout" | "error" | { response: Response; bytes: Uint8Array };
};

const sync: { fetch: SyncFetch | null } = { fetch: null };

export function synchronousFetch(): SyncFetch | null {
  return sync.fetch;
}

function byCodePoint(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export class Headers {
  private readonly list = new Map<string, Array<string>>();

  constructor(init?: HeadersInit) {
    if (init == null) return;
    const entries =
      init instanceof Headers
        ? init.entries()
        : Array.isArray(init)
          ? init
          : Object.entries(init);
    for (const [name, value] of entries) this.append(name, value);
  }

  append(name: string, value: string): void {
    const key = name.toLowerCase();
    this.list.set(key, [...(this.list.get(key) ?? []), value.trim()]);
  }

  set(name: string, value: string): void {
    this.list.set(name.toLowerCase(), [value.trim()]);
  }

  get(name: string): string | null {
    return this.list.get(name.toLowerCase())?.join(", ") ?? null;
  }

  getSetCookie(): Array<string> {
    return [...(this.list.get("set-cookie") ?? [])];
  }

  has(name: string): boolean {
    return this.list.has(name.toLowerCase());
  }

  delete(name: string): void {
    this.list.delete(name.toLowerCase());
  }

  forEach(
    callback: (value: string, name: string, headers: Headers) => void,
  ): void {
    for (const [name, value] of this.entries()) callback(value, name, this);
  }

  *entries(): IterableIterator<[string, string]> {
    const names = [...this.list.keys()].toSorted(byCodePoint);
    for (const name of names) {
      const values = this.list.get(name) ?? [];
      if (name === "set-cookie") {
        for (const value of values) yield [name, value];
      } else {
        yield [name, values.join(", ")];
      }
    }
  }

  *keys(): IterableIterator<string> {
    for (const [name] of this.entries()) yield name;
  }

  *values(): IterableIterator<string> {
    for (const [, value] of this.entries()) yield value;
  }

  [Symbol.iterator](): IterableIterator<[string, string]> {
    return this.entries();
  }
}

const encoder = new TextEncoder();
const NULL_BODY_STATUS = new Set([101, 103, 204, 205, 304]);

function bytesOf(body: Exclude<BodyInit, ReadableStream | null>): {
  bytes: Uint8Array<ArrayBuffer>;
  type: string | null;
} {
  if (body instanceof URLSearchParams)
    return {
      bytes: encoder.encode(body.toString()),
      type: "application/x-www-form-urlencoded;charset=UTF-8",
    };
  if (body instanceof FormData) return encodeMultipart(body);
  if (body instanceof Blob)
    return {
      bytes: new Uint8Array(blobBytes(body)),
      type: body.type === "" ? null : body.type,
    };
  if (isBufferSource(body)) return { bytes: bytesOfView(body), type: null };
  return { bytes: encoder.encode(body), type: "text/plain;charset=UTF-8" };
}

function streamOf(bytes: Uint8Array): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      if (bytes.byteLength > 0) controller.enqueue(new Uint8Array(bytes));
      controller.close();
    },
  });
}

function isBytes(value: unknown): value is Uint8Array {
  return (
    ArrayBuffer.isView(value) &&
    Object.prototype.toString.call(value) === "[object Uint8Array]"
  );
}

class Body {
  readonly headers: Headers;
  protected stream: ReadableStream<Uint8Array> | null;

  constructor(stream: ReadableStream<Uint8Array> | null, headers: Headers) {
    this.stream = stream;
    this.headers = headers;
  }

  get body(): ReadableStream<Uint8Array> | null {
    return this.stream;
  }

  get bodyUsed(): boolean {
    return (
      this.stream != null && Reflect.get(this.stream, "_disturbed") === true
    );
  }

  protected unusable(): boolean {
    return this.bodyUsed || this.stream?.locked === true;
  }

  protected tee(): ReadableStream<Uint8Array> | null {
    if (this.unusable()) throw new TypeError("Body has already been used.");
    if (this.stream == null) return null;
    const [own, copy] = this.stream.tee();
    this.stream = own;
    return copy;
  }

  async bytes(): Promise<Uint8Array<ArrayBuffer>> {
    if (this.unusable())
      throw new TypeError("Body is unusable: Body has already been read.");
    if (this.stream == null) return new Uint8Array(0);
    const reader = this.stream.getReader();
    const chunks: Array<Uint8Array> = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return join(chunks);
      if (!isBytes(value))
        throw new TypeError("Body stream chunks must be Uint8Array.");
      chunks.push(value);
    }
  }

  async arrayBuffer(): Promise<ArrayBuffer> {
    const bytes = await this.bytes();
    return bytes.buffer;
  }

  async blob(): Promise<Blob> {
    const bytes = await this.bytes();
    return new Blob([bytes], { type: this.headers.get("content-type") ?? "" });
  }

  async text(): Promise<string> {
    return new TextDecoder().decode(await this.bytes());
  }

  async json(): Promise<unknown> {
    return JSON.parse(await this.text()) as unknown;
  }
}

type RequestInit = {
  method?: string;
  headers?: HeadersInit;
  body?: BodyInit;
  signal?: AbortSignal | null;
  credentials?: string;
  mode?: string;
  cache?: string;
  redirect?: string;
  referrer?: string;
  keepalive?: boolean;
  duplex?: "half";
};

const NORMALIZED = new Set(["DELETE", "GET", "HEAD", "OPTIONS", "POST", "PUT"]);
const payloads = new WeakMap<Request, Uint8Array<ArrayBuffer>>();

function baseURL(): string | undefined {
  return (globalThis as { location?: { href: string } }).location?.href;
}

export class Request extends Body {
  readonly url: string;
  readonly method: string;
  readonly signal: AbortSignal | null;
  readonly credentials: string;
  readonly mode: string;
  readonly cache: string;
  readonly redirect: string;

  constructor(input: string | URL | Request, init: RequestInit = {}) {
    const from = input instanceof Request ? input : null;
    let stream: ReadableStream<Uint8Array> | null = null;
    let payload: Uint8Array<ArrayBuffer> | null = null;
    let type: string | null = null;
    if (init.body instanceof ReadableStream) {
      if (init.duplex !== "half")
        throw new TypeError(
          "The duplex member must be specified for a request with a streaming body.",
        );
      stream = init.body;
    } else if (init.body != null) {
      ({ bytes: payload, type } = bytesOf(init.body));
      stream = streamOf(payload);
    } else if (from?.stream != null) {
      if (from.unusable())
        throw new TypeError("Request body has already been used.");
      stream = from.stream.pipeThrough(new TransformStream());
      payload = payloads.get(from) ?? null;
    }
    super(stream, new Headers(init.headers ?? from?.headers));
    if (payload != null) payloads.set(this, payload);
    this.url = from?.url ?? new URL(String(input), baseURL()).href;
    const method = init.method ?? from?.method ?? "GET";
    this.method = NORMALIZED.has(method.toUpperCase())
      ? method.toUpperCase()
      : method;
    if (type != null && !this.headers.has("content-type"))
      this.headers.set("content-type", type);
    this.signal = init.signal ?? from?.signal ?? null;
    this.credentials = init.credentials ?? from?.credentials ?? "same-origin";
    this.mode = init.mode ?? from?.mode ?? "cors";
    this.cache = init.cache ?? from?.cache ?? "default";
    this.redirect = init.redirect ?? from?.redirect ?? "follow";
    if (stream != null && (this.method === "GET" || this.method === "HEAD"))
      throw new TypeError("Request with GET/HEAD method cannot have body.");
  }

  clone(): Request {
    const stream = this.tee();
    const copy = new Request(this.url, {
      method: this.method,
      headers: this.headers,
      signal: this.signal,
      credentials: this.credentials,
      mode: this.mode,
      cache: this.cache,
      redirect: this.redirect,
    });
    copy.stream = stream;
    const payload = payloads.get(this);
    if (payload != null) payloads.set(copy, payload);
    return copy;
  }
}

type ResponseInit = {
  status?: number;
  statusText?: string;
  headers?: HeadersInit;
};

export class Response extends Body {
  static json(data: unknown, init: ResponseInit = {}): Response {
    const headers = new Headers(init.headers);
    if (!headers.has("content-type"))
      headers.set("content-type", "application/json");
    return new this(JSON.stringify(data), { ...init, headers });
  }

  static error(): Response {
    const response = new this(null, { status: 0 });
    Object.defineProperty(response, "type", { value: "error" });
    return response;
  }

  static redirect(url: string, status = 302): Response {
    return new this(null, {
      status,
      headers: { location: new URL(url, baseURL()).href },
    });
  }

  readonly status: number;
  readonly statusText: string;
  readonly type: string;

  url = "";
  redirected = false;

  constructor(body?: BodyInit, init: ResponseInit = {}) {
    let stream: ReadableStream<Uint8Array> | null = null;
    let type: string | null = null;
    if (body instanceof ReadableStream) stream = body;
    else if (body != null) {
      const extracted = bytesOf(body);
      type = extracted.type;
      stream = streamOf(extracted.bytes);
    }
    super(stream, new Headers(init.headers));
    this.status = init.status ?? 200;
    this.statusText = init.statusText ?? "";
    if (stream != null && NULL_BODY_STATUS.has(this.status))
      throw new TypeError("Response with null body status cannot have body.");
    if (type != null && !this.headers.has("content-type"))
      this.headers.set("content-type", type);
    this.type = "default";
  }

  get ok(): boolean {
    return this.status >= 200 && this.status < 300;
  }

  clone(): Response {
    const copy = new Response(this.tee(), this);
    copy.url = this.url;
    copy.redirected = this.redirected;
    return copy;
  }
}

type Pending = {
  resolve: (response: Response) => void;
  reject: (error: unknown) => void;
  controller: ReadableStreamDefaultController<Uint8Array> | null;
  url: string;
};

export function createFetch(
  native: Transport & Pick<Host, "responded" | "received" | "completed">,
) {
  const pending = new Map<number, Pending>();
  const origin = native.baseURL == null ? null : new URL(native.baseURL).origin;
  let nextId = 0;
  native.responded = (id, status, statusText, url, headers) => {
    const entry = pending.get(id);
    if (entry == null) return;
    const body = NULL_BODY_STATUS.has(status)
      ? null
      : new ReadableStream<Uint8Array>({
          start(controller) {
            entry.controller = controller;
          },
          cancel() {
            if (pending.delete(id)) native.cancelRequest?.(id);
          },
        });
    const response = new Response(body, { status, statusText, headers });
    response.url = url;
    response.redirected = url !== entry.url;
    entry.resolve(response);
  };
  native.received = (id, chunk) => {
    pending.get(id)?.controller?.enqueue(new Uint8Array(chunk));
  };
  native.completed = (id, error) => {
    const entry = pending.get(id);
    if (entry == null) return;
    pending.delete(id);
    if (error == null) {
      entry.controller?.close();
      return;
    }
    if (entry.controller == null)
      entry.reject(new TypeError("Failed to fetch", { cause: error }));
    else
      entry.controller.error(new TypeError("network error", { cause: error }));
  };
  const outgoing = (request: Request): Headers => {
    const headers = new Headers(request.headers);
    const userAgent = (globalThis.navigator as Navigator | undefined)
      ?.userAgent;
    if (userAgent != null && !headers.has("user-agent"))
      headers.set("user-agent", userAgent);
    if (
      origin != null &&
      request.method !== "GET" &&
      request.method !== "HEAD" &&
      new URL(request.url).origin === origin
    )
      headers.set("origin", origin);
    return headers;
  };
  const { requestSync } = native;
  if (requestSync != null)
    sync.fetch = {
      isWorker: native.worker != null,
      send(request, timeout) {
        const body = payloads.get(request) ?? null;
        const [json, data] = requestSync(
          request.method,
          request.url,
          [...outgoing(request).entries()],
          body == null
            ? null
            : body.buffer.slice(
                body.byteOffset,
                body.byteOffset + body.byteLength,
              ),
          timeout,
        );
        const reply = JSON.parse(json) as SyncWire;
        if ("error" in reply)
          return reply.isTimeout === true ? "timeout" : "error";
        const response = new Response(null, {
          status: reply.status,
          statusText: reply.statusText,
          headers: reply.headers,
        });
        response.url = reply.url;
        response.redirected = reply.url !== request.url;
        return { response, bytes: new Uint8Array(data) };
      },
    };
  return async function fetch(
    input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> {
    const request = new Request(input, init);
    const { signal } = request;
    signal?.throwIfAborted();
    const stream =
      native.web != null && !payloads.has(request) ? request.body : null;
    const body =
      stream != null
        ? null
        : (payloads.get(request) ??
          (request.body == null ? null : await request.bytes()));
    signal?.throwIfAborted();
    const headers = outgoing(request);
    const id = ++nextId;
    return new Promise<Response>((resolve, reject) => {
      const entry: Pending = {
        resolve,
        reject,
        controller: null,
        url: request.url,
      };
      pending.set(id, entry);
      signal?.addEventListener(
        "abort",
        () => {
          if (!pending.has(id)) return;
          pending.delete(id);
          native.cancelRequest?.(id);
          const reason =
            signal.reason ??
            new DOMException("The operation was aborted.", "AbortError");
          if (entry.controller == null) reject(reason);
          else entry.controller.error(reason);
        },
        { once: true },
      );
      if (stream != null) {
        upload(id, request, [...headers.entries()], stream);
        return;
      }
      native.request?.(
        id,
        request.method,
        request.url,
        [...headers.entries()],
        body == null
          ? null
          : body.buffer.slice(
              body.byteOffset,
              body.byteOffset + body.byteLength,
            ),
      );
    });
  };

  function fail(id: number, error: unknown): void {
    if (!pending.has(id)) return;
    native.cancelRequest?.(id);
    native.completed?.(
      id,
      error instanceof Error ? error.message : String(error),
    );
  }

  function upload(
    id: number,
    request: Request,
    headers: Array<[string, string]>,
    stream: ReadableStream<Uint8Array>,
  ): void {
    const send = (op: string, data: ArrayBuffer | null = null): void => {
      native.web?.(
        op,
        id,
        op === "upload.start"
          ? JSON.stringify({
              method: request.method,
              url: request.url,
              headers,
            })
          : "{}",
        data,
      );
    };
    send("upload.start");
    const reader = stream.getReader();
    void (async () => {
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (!pending.has(id)) {
            await reader.cancel();
            return;
          }
          if (done) break;
          if (!isBytes(value))
            throw new TypeError("Body stream chunks must be Uint8Array.");
          send("upload.chunk", new Uint8Array(value).buffer);
        }
        send("upload.end");
      } catch (error) {
        fail(id, error);
      }
    })();
  }
}
