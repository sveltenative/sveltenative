import type { ReadableStreamDefaultController } from "web-streams-polyfill";
import { ReadableStream, TransformStream } from "web-streams-polyfill";
import type { Host } from "#host";
import type { AbortSignal } from "./events.ts";
import { resolveBlobURL } from "./blob-url.ts";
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

const TOKEN = /^[!#$%&'*+\-.^`|~\w]+$/;
const EDGE_WHITESPACE = /^[\t\n\r ]+|[\t\n\r ]+$/g;
const FORBIDDEN_IN_VALUE = /[\0\n\r]/;

function headerName(name: string, context: string): string {
  if (!TOKEN.test(name)) throw new TypeError(`${context}Invalid name`);
  return name.toLowerCase();
}

function headerValue(value: string, context: string): string {
  const normalized = value.replaceAll(EDGE_WHITESPACE, "");
  if (FORBIDDEN_IN_VALUE.test(normalized))
    throw new TypeError(`${context}Invalid value`);
  return normalized;
}

function executing(method: string, owner: string): string {
  return `Failed to execute '${method}' on '${owner}': `;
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
    for (const [name, value] of entries)
      this.add(name, value, "Failed to construct 'Headers': ");
  }

  private add(name: string, value: string, context: string): void {
    const key = headerName(name, context);
    const normalized = headerValue(value, context);
    this.list.set(key, [...(this.list.get(key) ?? []), normalized]);
  }

  append(name: string, value: string): void {
    this.add(name, value, executing("append", "Headers"));
  }

  set(name: string, value: string): void {
    const context = executing("set", "Headers");
    this.list.set(headerName(name, context), [headerValue(value, context)]);
  }

  get(name: string): string | null {
    const key = headerName(name, executing("get", "Headers"));
    return this.list.get(key)?.join(", ") ?? null;
  }

  getSetCookie(): Array<string> {
    return [...(this.list.get("set-cookie") ?? [])];
  }

  has(name: string): boolean {
    return this.list.has(headerName(name, executing("has", "Headers")));
  }

  delete(name: string): void {
    this.list.delete(headerName(name, executing("delete", "Headers")));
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
  private readonly owner: "Request" | "Response";
  readonly headers: Headers;
  protected stream: ReadableStream<Uint8Array> | null;

  constructor(
    stream: ReadableStream<Uint8Array> | null,
    headers: Headers,
    owner: "Request" | "Response",
  ) {
    this.stream = stream;
    this.headers = headers;
    this.owner = owner;
  }

  private async consume(method: string): Promise<Uint8Array<ArrayBuffer>> {
    if (this.unusable())
      throw new TypeError(
        `${executing(method, this.owner)}body stream ${this.bodyUsed ? "already read" : "is locked"}`,
      );
    if (this.stream == null) return new Uint8Array(0);
    const reader = this.stream.getReader();
    const chunks: Array<Uint8Array> = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return join(chunks);
      if (!isBytes(value)) throw new TypeError("Failed to fetch");
      chunks.push(value);
    }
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
    if (this.unusable())
      throw new TypeError(
        `${executing("clone", this.owner)}${this.owner} body is already used`,
      );
    if (this.stream == null) return null;
    const [own, copy] = this.stream.tee();
    this.stream = own;
    return copy;
  }

  async bytes(): Promise<Uint8Array<ArrayBuffer>> {
    return this.consume("bytes");
  }

  async arrayBuffer(): Promise<ArrayBuffer> {
    const bytes = await this.consume("arrayBuffer");
    return bytes.buffer;
  }

  async blob(): Promise<Blob> {
    const bytes = await this.consume("blob");
    return new Blob([bytes], { type: this.headers.get("content-type") ?? "" });
  }

  async text(): Promise<string> {
    return new TextDecoder().decode(await this.consume("text"));
  }

  async json(): Promise<unknown> {
    const text = new TextDecoder().decode(await this.consume("json"));
    return JSON.parse(text) as unknown;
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
const blobs = new WeakMap<Request, Blob | null>();

function baseURL(): string | undefined {
  return (globalThis as { location?: { href: string } }).location?.href;
}

const CONSTRUCT_REQUEST = "Failed to construct 'Request': ";
const CONSTRUCT_RESPONSE = "Failed to construct 'Response': ";
const REDIRECT_STATUS = new Set([301, 302, 303, 307, 308]);

function requestURL(input: string): string {
  try {
    return new URL(input, baseURL()).href;
  } catch {
    throw new TypeError(
      `${CONSTRUCT_REQUEST}Failed to parse URL from ${input}`,
    );
  }
}

function captureBlob(request: Request, from: Request | null): void {
  if (!request.url.startsWith("blob:")) return;
  blobs.set(
    request,
    from != null && blobs.has(from)
      ? (blobs.get(from) ?? null)
      : resolveBlobURL(request.url),
  );
}

function withStatus(response: Response, status: number): Response {
  Object.defineProperty(response, "status", { value: status });
  return response;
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
          `${CONSTRUCT_REQUEST}The \`duplex\` member must be specified for a request with a streaming body`,
        );
      stream = init.body;
    } else if (init.body != null) {
      ({ bytes: payload, type } = bytesOf(init.body));
      stream = streamOf(payload);
    } else if (from?.stream != null) {
      if (from.unusable())
        throw new TypeError(
          `${CONSTRUCT_REQUEST}Cannot construct a Request with a Request object that has already been used.`,
        );
      stream = from.stream.pipeThrough(new TransformStream());
      payload = payloads.get(from) ?? null;
    }
    super(stream, new Headers(init.headers ?? from?.headers), "Request");
    if (payload != null) payloads.set(this, payload);
    this.url = from?.url ?? requestURL(String(input));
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
    captureBlob(this, from);
    if (stream != null && (this.method === "GET" || this.method === "HEAD"))
      throw new TypeError(
        `${CONSTRUCT_REQUEST}Request with GET/HEAD method cannot have body.`,
      );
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
    if (blobs.has(this)) blobs.set(copy, blobs.get(this) ?? null);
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
    const response = withStatus(new this(null), 0);
    Object.defineProperty(response, "type", { value: "error" });
    return response;
  }

  static redirect(url: string, status = 302): Response {
    if (!REDIRECT_STATUS.has(status))
      throw new RangeError(
        `${executing("redirect", "Response")}Invalid status code`,
      );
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
    super(stream, new Headers(init.headers), "Response");
    this.status = init.status ?? 200;
    this.statusText = init.statusText ?? "";
    if (this.status < 200 || this.status > 599)
      throw new RangeError(
        `${CONSTRUCT_RESPONSE}The status provided (${this.status}) is outside the range [200, 599].`,
      );
    if (stream != null && NULL_BODY_STATUS.has(this.status))
      throw new TypeError(
        `${CONSTRUCT_RESPONSE}Response with null body status cannot have body`,
      );
    if (type != null && !this.headers.has("content-type"))
      this.headers.set("content-type", type);
    this.type = "default";
  }

  get ok(): boolean {
    return this.status >= 200 && this.status < 300;
  }

  clone(): Response {
    const copy = withStatus(
      new Response(this.tee(), {
        headers: this.headers,
        statusText: this.statusText,
      }),
      this.status,
    );
    copy.url = this.url;
    copy.redirected = this.redirected;
    return copy;
  }
}

function byteRange(
  header: string | null,
  size: number,
): [start: number, end: number] | null | undefined {
  if (header == null) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (match == null) return undefined;
  const [, first = "", last = ""] = match;
  if (first === "" && last === "") return undefined;
  if (first === "") {
    const length = Number(last);
    if (length === 0 || size === 0) return undefined;
    return [Math.max(0, size - length), size - 1];
  }
  const start = Number(first);
  const end = last === "" ? size - 1 : Math.min(Number(last), size - 1);
  if (start >= size || start > end) return undefined;
  return [start, end];
}

function blobResponse(
  request: Request,
  hasBody: boolean,
): { response: Response; bytes: Uint8Array<ArrayBuffer> } {
  const blob = blobs.get(request) ?? null;
  if (blob == null || request.method !== "GET")
    throw new TypeError("Failed to fetch");
  const whole = blobBytes(blob);
  const range = byteRange(request.headers.get("range"), whole.byteLength);
  if (range === undefined) throw new TypeError("Failed to fetch");
  const bytes = range == null ? whole : whole.slice(range[0], range[1] + 1);
  const headers = new Headers({
    "content-length": String(bytes.byteLength),
    "content-type": blob.type,
  });
  if (range != null)
    headers.set(
      "content-range",
      `bytes ${range[0]}-${range[1]}/${whole.byteLength}`,
    );
  const response = new Response(hasBody ? streamOf(bytes) : null, {
    status: range == null ? 200 : 206,
    statusText: "OK",
    headers,
  });
  Object.defineProperty(response, "type", { value: "basic" });
  response.url = request.url.split("#", 1)[0] ?? request.url;
  return { response, bytes };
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
    const response = withStatus(
      new Response(body, { statusText, headers }),
      status,
    );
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
        if (blobs.has(request)) {
          try {
            return blobResponse(request, false);
          } catch {
            return "error";
          }
        }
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
    if (blobs.has(request)) return blobResponse(request, true).response;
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
          const reason: unknown = signal.reason;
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
          if (!isBytes(value)) throw new TypeError("Failed to fetch");
          send("upload.chunk", new Uint8Array(value).buffer);
        }
        send("upload.end");
      } catch (error) {
        fail(id, error);
      }
    })();
  }
}
