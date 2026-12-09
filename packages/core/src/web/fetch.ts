import type { Host } from "#host";
import type { AbortSignal } from "./events.ts";
import { DOMException } from "./events.ts";

type HeadersInit = Headers | Array<[string, string]> | Record<string, string>;
type BodyInit = string | ArrayBuffer | ArrayBufferView | URLSearchParams | null;
type Transport = Pick<Host, "request" | "cancelRequest" | "baseURL">;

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

function bytesOf(body: BodyInit | undefined): {
  bytes: Uint8Array | null;
  type: string | null;
} {
  if (body == null) return { bytes: null, type: null };
  if (typeof body === "string")
    return { bytes: encoder.encode(body), type: "text/plain;charset=UTF-8" };
  if (body instanceof URLSearchParams)
    return {
      bytes: encoder.encode(body.toString()),
      type: "application/x-www-form-urlencoded;charset=UTF-8",
    };
  if (body instanceof ArrayBuffer)
    return { bytes: new Uint8Array(body).slice(), type: null };
  return {
    bytes: new Uint8Array(
      body.buffer,
      body.byteOffset,
      body.byteLength,
    ).slice(),
    type: null,
  };
}

class Body {
  bodyUsed = false;
  protected source: Promise<Uint8Array | null>;

  constructor(source: Promise<Uint8Array | null>) {
    this.source = source;
  }

  get body(): null {
    return null;
  }

  protected async consume(): Promise<Uint8Array> {
    if (this.bodyUsed) throw new TypeError("Body has already been consumed.");
    this.bodyUsed = true;
    return (await this.source) ?? new Uint8Array(0);
  }

  async arrayBuffer(): Promise<ArrayBuffer> {
    const bytes = await this.consume();
    return bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    ) as ArrayBuffer;
  }

  async bytes(): Promise<Uint8Array> {
    return new Uint8Array(await this.arrayBuffer());
  }

  async text(): Promise<string> {
    return new TextDecoder().decode(await this.consume());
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
};

const NORMALIZED = new Set(["DELETE", "GET", "HEAD", "OPTIONS", "POST", "PUT"]);

function baseURL(): string | undefined {
  return (globalThis as { location?: { href: string } }).location?.href;
}

export class Request extends Body {
  readonly url: string;
  readonly method: string;
  readonly headers: Headers;
  readonly signal: AbortSignal | null;
  readonly credentials: string;
  readonly mode: string;
  readonly cache: string;
  readonly redirect: string;
  readonly payload: Uint8Array | null;

  constructor(input: string | URL | Request, init: RequestInit = {}) {
    const from = input instanceof Request ? input : null;
    const { bytes, type } = bytesOf(init.body);
    const own = bytes ?? from?.payload ?? null;
    super(Promise.resolve(own));
    this.payload = own;
    this.url = from?.url ?? new URL(String(input), baseURL()).href;
    const method = init.method ?? from?.method ?? "GET";
    this.method = NORMALIZED.has(method.toUpperCase())
      ? method.toUpperCase()
      : method;
    this.headers = new Headers(init.headers ?? from?.headers);
    if (type != null && !this.headers.has("content-type"))
      this.headers.set("content-type", type);
    this.signal = init.signal ?? from?.signal ?? null;
    this.credentials = init.credentials ?? from?.credentials ?? "same-origin";
    this.mode = init.mode ?? from?.mode ?? "cors";
    this.cache = init.cache ?? from?.cache ?? "default";
    this.redirect = init.redirect ?? from?.redirect ?? "follow";
    if (own != null && (this.method === "GET" || this.method === "HEAD"))
      throw new TypeError("Request with GET/HEAD method cannot have body.");
  }

  clone(): Request {
    if (this.bodyUsed) throw new TypeError("Request body is already used.");
    return new Request(this);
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

  static streamed(
    source: Promise<Uint8Array | null>,
    init: ResponseInit,
  ): Response {
    const response = new this(null, init);
    response.source = source;
    return response;
  }

  readonly status: number;
  readonly statusText: string;
  readonly headers: Headers;
  readonly type: string;

  url = "";
  redirected = false;

  constructor(body?: BodyInit, init: ResponseInit = {}) {
    const { bytes, type } = bytesOf(body);
    super(Promise.resolve(bytes));
    this.status = init.status ?? 200;
    this.statusText = init.statusText ?? "";
    this.headers = new Headers(init.headers);
    if (type != null && !this.headers.has("content-type"))
      this.headers.set("content-type", type);
    this.type = "default";
  }

  get ok(): boolean {
    return this.status >= 200 && this.status < 300;
  }

  clone(): Response {
    if (this.bodyUsed) throw new TypeError("Response body is already used.");
    const copy = Response.streamed(this.source, this);
    copy.url = this.url;
    copy.redirected = this.redirected;
    return copy;
  }
}

type Pending = {
  resolve: (response: Response) => void;
  reject: (error: unknown) => void;
  chunks: Array<Uint8Array>;
  finish: ((bytes: Uint8Array) => void) | null;
  fail: ((error: unknown) => void) | null;
  url: string;
};

function join(chunks: Array<Uint8Array>): Uint8Array {
  let length = 0;
  for (const chunk of chunks) length += chunk.byteLength;
  const out = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export function createFetch(
  native: Transport & Pick<Host, "responded" | "received" | "completed">,
) {
  const pending = new Map<number, Pending>();
  let nextId = 0;
  native.responded = (id, status, statusText, url, headers) => {
    const entry = pending.get(id);
    if (entry == null) return;
    const body = new Promise<Uint8Array | null>((resolve, reject) => {
      entry.finish = resolve;
      entry.fail = reject;
    });
    const response = Response.streamed(body, { status, statusText, headers });
    response.url = url;
    response.redirected = url !== entry.url;
    entry.resolve(response);
  };
  native.received = (id, chunk) => {
    pending.get(id)?.chunks.push(new Uint8Array(chunk));
  };
  native.completed = (id, error) => {
    const entry = pending.get(id);
    if (entry == null) return;
    pending.delete(id);
    if (error == null) {
      entry.finish?.(join(entry.chunks));
      return;
    }
    const failure = new TypeError(`Network request failed: ${error}`);
    if (entry.fail == null) entry.reject(failure);
    else entry.fail(failure);
  };
  return async function fetch(
    input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> {
    const request = new Request(input, init);
    const { signal } = request;
    signal?.throwIfAborted();
    const body = request.payload;
    const id = ++nextId;
    return new Promise<Response>((resolve, reject) => {
      const entry: Pending = {
        resolve,
        reject,
        chunks: [],
        finish: null,
        fail: null,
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
          if (entry.fail == null) reject(reason);
          else entry.fail(reason);
        },
        { once: true },
      );
      native.request?.(
        id,
        request.method,
        request.url,
        [...request.headers.entries()],
        body == null
          ? null
          : (body.buffer.slice(
              body.byteOffset,
              body.byteOffset + body.byteLength,
            ) as ArrayBuffer),
      );
    });
  };
}
