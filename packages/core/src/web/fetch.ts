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

const SAFELISTED_METHODS = new Set(["GET", "HEAD", "POST"]);
const NO_CORS_HEADERS = new Set([
  "accept",
  "accept-language",
  "content-language",
  "content-type",
]);
const SIMPLE_CONTENT_TYPES = new Set([
  "application/x-www-form-urlencoded",
  "multipart/form-data",
  "text/plain",
]);
const UNSAFE_HEADER_CHARACTERS = new Set(String.raw`"():<>?@[\]{}`);
const LANGUAGE = /^[\dA-Z *,\-.;=]*$/i;
const SIMPLE_RANGE = /^bytes=\d+-\d*$/;

function hasUnsafeByte(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    if (
      code === 0x7f ||
      (code !== 0x09 && code < 0x20) ||
      UNSAFE_HEADER_CHARACTERS.has(character)
    )
      return true;
  }
  return false;
}

function isSafelistedHeader(name: string, value: string): boolean {
  if (value.length > 128) return false;
  switch (name) {
    case "accept": {
      return !hasUnsafeByte(value);
    }
    case "accept-language":
    case "content-language": {
      return LANGUAGE.test(value);
    }
    case "content-type": {
      const essence = (value.split(";", 1)[0] ?? "").trim().toLowerCase();
      return !hasUnsafeByte(value) && SIMPLE_CONTENT_TYPES.has(essence);
    }
    case "range": {
      return SIMPLE_RANGE.test(value);
    }
    default: {
      return false;
    }
  }
}

function keepNoCorsHeaders(headers: Headers): void {
  for (const [name, value] of headers)
    if (!NO_CORS_HEADERS.has(name) || !isSafelistedHeader(name, value))
      headers.delete(name);
}

function checkMode(request: Request, init: RequestInit): void {
  if (init.mode === "navigate")
    throw new TypeError(
      `${CONSTRUCT_REQUEST}Cannot construct a Request with a RequestInit whose mode member is set as 'navigate'.`,
    );
  if (request.mode !== "no-cors") return;
  if (!SAFELISTED_METHODS.has(request.method))
    throw new TypeError(
      `${CONSTRUCT_REQUEST}'${request.method}' is unsupported in no-cors mode.`,
    );
  keepNoCorsHeaders(request.headers);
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
    checkMode(this, init);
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
    Object.defineProperty(copy, "type", { value: this.type });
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

type Tainting = "basic" | "cors" | "opaque";

type Hop = {
  method: string;
  url: string;
  headers: Headers;
  body: Uint8Array<ArrayBuffer> | null;
  stream: ReadableStream<Uint8Array> | null;
  hasCredentials: boolean;
};

type Wire = {
  status: number;
  statusText: string;
  url: string;
  headers: Headers;
  body: ReadableStream<Uint8Array> | null;
  discard: () => void;
};

type Fetched = {
  wire: Wire;
  type: Tainting | "opaqueredirect";
  urlList: Array<string>;
  credentials: string;
};

type Preflight = {
  expires: number;
  methods: Array<string>;
  headers: Array<string>;
};

type Flow = {
  readonly request: Request;
  readonly client: string;
  readonly headers: Headers;
  readonly urlList: Array<string>;
  method: string;
  payload: Uint8Array<ArrayBuffer> | null;
  upload: ReadableStream<Uint8Array> | null;
  tainting: Tainting;
  isTainted: boolean;
};

const SAFELISTED_RESPONSE_HEADERS = new Set([
  "cache-control",
  "content-language",
  "content-length",
  "content-type",
  "expires",
  "last-modified",
  "pragma",
]);
const FORBIDDEN_RESPONSE_HEADERS = new Set(["set-cookie", "set-cookie2"]);
const REQUEST_BODY_HEADERS = [
  "content-encoding",
  "content-language",
  "content-location",
  "content-type",
];
const MAX_REDIRECTS = 20;
const PREFLIGHT_SECONDS = 5;
const PREFLIGHT_MAX_SECONDS = 7200;
const PREFLIGHT_CHECK =
  "Response to preflight request doesn't pass access control check: ";

function unsafeHeaderNames(headers: Headers): Array<string> {
  const names = new Set<string>();
  const safe: Array<string> = [];
  let size = 0;
  for (const [name, value] of headers) {
    if (isSafelistedHeader(name, value)) {
      safe.push(name);
      size += value.length;
    } else names.add(name);
  }
  if (size > 1024) for (const name of safe) names.add(name);
  return [...names].toSorted(byCodePoint);
}

function listOf(value: string | null): Array<string> {
  if (value == null) return [];
  return value
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item !== "");
}

function isAllowed(
  name: string,
  list: Array<string>,
  credentials: string,
): boolean {
  return (
    list.includes(name) || (credentials !== "include" && list.includes("*"))
  );
}

function corsFailure(
  headers: Headers,
  origin: string,
  credentials: string,
): string | null {
  const allowed = headers.get("access-control-allow-origin");
  if (allowed == null)
    return "No 'Access-Control-Allow-Origin' header is present on the requested resource.";
  if (allowed === "*")
    return credentials === "include"
      ? "The value of the 'Access-Control-Allow-Origin' header in the response must not be the wildcard '*' when the request's credentials mode is 'include'."
      : null;
  if (allowed.includes(","))
    return `The 'Access-Control-Allow-Origin' header contains multiple values '${allowed}', but only one is allowed.`;
  if (allowed !== origin)
    return `The 'Access-Control-Allow-Origin' header has a value '${allowed}' that is not equal to the supplied origin. Have the server send the header with a valid value.`;
  if (credentials !== "include") return null;
  const flag = headers.get("access-control-allow-credentials") ?? "";
  return flag === "true"
    ? null
    : `The value of the 'Access-Control-Allow-Credentials' header in the response is '${flag}' which must be 'true' when the request's credentials mode is 'include'.`;
}

function failed(message: string | null = null): TypeError {
  if (message != null) console.warn(message);
  return new TypeError("Failed to fetch");
}

function blocked(flow: Flow, reason: string): TypeError {
  const [first, ...rest] = flow.urlList;
  const from = rest.length > 0 ? ` (redirected from '${first}')` : "";
  return failed(
    `Access to fetch at '${flow.urlList.at(-1)}'${from} from origin '${flow.client}' has been blocked by CORS policy: ${reason}`,
  );
}

function taint(flow: Flow, current: URL): void {
  if (current.origin === flow.client && flow.tainting === "basic") return;
  const { mode, redirect } = flow.request;
  if (mode === "same-origin")
    throw failed(
      `Fetch API cannot load ${current.href}. Request mode is "same-origin" but the URL's origin is not same as the request origin ${flow.client}.`,
    );
  if (mode !== "no-cors") {
    if (current.protocol !== "http:" && current.protocol !== "https:")
      throw failed();
    flow.tainting = "cors";
    return;
  }
  if (redirect !== "follow")
    throw failed(
      `Fetch API cannot load ${current.href}. Request mode is "no-cors" but the redirect mode is not "follow".`,
    );
  flow.tainting = "opaque";
}

function originOf(flow: Flow): string {
  return flow.isTainted ? "null" : flow.client;
}

function isCovered(
  flow: Flow,
  unsafe: Array<string>,
  cached: Preflight | undefined,
): boolean {
  const { credentials } = flow.request;
  if (cached == null || cached.expires <= Date.now()) return false;
  if (
    !SAFELISTED_METHODS.has(flow.method) &&
    !isAllowed(flow.method, cached.methods, credentials)
  )
    return false;
  return unsafe.every(
    (name) =>
      cached.headers.includes(name) ||
      (name !== "authorization" &&
        isAllowed(name, cached.headers, credentials)),
  );
}

function preflightFailure(
  flow: Flow,
  answer: Wire,
  unsafe: Array<string>,
): string | null {
  const { credentials } = flow.request;
  if (REDIRECT_STATUS.has(answer.status))
    return "Redirect is not allowed for a preflight request.";
  const reason = corsFailure(answer.headers, originOf(flow), credentials);
  if (reason != null) return `${PREFLIGHT_CHECK}${reason}`;
  if (answer.status < 200 || answer.status > 299)
    return `${PREFLIGHT_CHECK}It does not have HTTP ok status.`;
  const methods = listOf(answer.headers.get("access-control-allow-methods"));
  if (
    !SAFELISTED_METHODS.has(flow.method) &&
    !isAllowed(flow.method, methods, credentials)
  )
    return `Method ${flow.method} is not allowed by Access-Control-Allow-Methods in preflight response.`;
  const names = allowedHeaders(answer);
  const refused = unsafe.find(
    (name) =>
      !names.includes(name) &&
      (name === "authorization" || !isAllowed(name, names, credentials)),
  );
  return refused == null
    ? null
    : `Request header field ${refused} is not allowed by Access-Control-Allow-Headers in preflight response.`;
}

function allowedHeaders(answer: Wire): Array<string> {
  return listOf(answer.headers.get("access-control-allow-headers")).map(
    (name) => name.toLowerCase(),
  );
}

function remembered(answer: Wire): Preflight | null {
  const header = answer.headers.get("access-control-max-age");
  const age = header == null ? NaN : Number(header);
  const seconds = Math.min(
    Number.isSafeInteger(age) && age >= 0 ? age : PREFLIGHT_SECONDS,
    PREFLIGHT_MAX_SECONDS,
  );
  if (seconds === 0) return null;
  return {
    expires: Date.now() + seconds * 1000,
    methods: listOf(answer.headers.get("access-control-allow-methods")),
    headers: allowedHeaders(answer),
  };
}

function* preflight(
  flow: Flow,
  current: URL,
  preflights: Map<string, Preflight>,
): Generator<Hop, void, Wire> {
  const unsafe = unsafeHeaderNames(flow.headers);
  if (SAFELISTED_METHODS.has(flow.method) && unsafe.length === 0) return;
  const key = `${originOf(flow)} ${flow.request.credentials} ${current.href}`;
  if (isCovered(flow, unsafe, preflights.get(key))) return;
  const asked = new Headers({
    accept: "*/*",
    "access-control-request-method": flow.method,
    origin: originOf(flow),
  });
  if (unsafe.length > 0)
    asked.set("access-control-request-headers", unsafe.join(","));
  const answer = yield {
    method: "OPTIONS",
    url: current.href,
    headers: asked,
    body: null,
    stream: null,
    hasCredentials: false,
  };
  answer.discard();
  const reason = preflightFailure(flow, answer, unsafe);
  if (reason != null) throw blocked(flow, reason);
  const entry = remembered(answer);
  if (entry == null) preflights.delete(key);
  else preflights.set(key, entry);
}

function follow(
  flow: Flow,
  current: URL,
  wire: Wire,
  location: string,
  wasStreamed: boolean,
): void {
  if (flow.request.redirect === "error") throw failed();
  let next: URL;
  try {
    next = new URL(location, current);
  } catch {
    throw failed();
  }
  if (next.hash === "") next.hash = current.hash;
  const hasCredentials = next.username !== "" || next.password !== "";
  if (
    flow.urlList.length > MAX_REDIRECTS ||
    (wasStreamed && wire.status !== 303) ||
    (next.protocol !== "http:" && next.protocol !== "https:") ||
    (hasCredentials &&
      (flow.tainting === "cors" || next.origin !== flow.client))
  )
    throw failed();
  const isPost = flow.method === "POST";
  const isRead = flow.method === "GET" || flow.method === "HEAD";
  if (
    (isPost && (wire.status === 301 || wire.status === 302)) ||
    (!isRead && wire.status === 303)
  ) {
    flow.method = "GET";
    flow.payload = null;
    for (const name of REQUEST_BODY_HEADERS) flow.headers.delete(name);
  }
  if (next.origin !== current.origin) {
    flow.headers.delete("authorization");
    if (current.origin !== flow.client) flow.isTainted = true;
  }
  flow.urlList.push(next.href);
}

function hopOf(flow: Flow, current: URL): Hop {
  const headers = new Headers(flow.headers);
  if (
    flow.tainting === "cors" ||
    (flow.method !== "GET" && flow.method !== "HEAD")
  )
    headers.set("origin", originOf(flow));
  const { credentials } = flow.request;
  return {
    method: flow.method,
    url: current.href,
    headers,
    body: flow.payload,
    stream: flow.upload,
    hasCredentials:
      credentials === "include" ||
      (credentials === "same-origin" && flow.tainting === "basic"),
  };
}

function check(flow: Flow, wire: Wire): void {
  if (flow.tainting !== "cors") return;
  const reason = corsFailure(
    wire.headers,
    originOf(flow),
    flow.request.credentials,
  );
  if (reason == null) return;
  wire.discard();
  throw blocked(flow, reason);
}

function* fetching(
  request: Request,
  client: string,
  body: Uint8Array<ArrayBuffer> | null,
  stream: ReadableStream<Uint8Array> | null,
  preflights: Map<string, Preflight>,
): Generator<Hop, Fetched, Wire> {
  const flow: Flow = {
    request,
    client,
    headers: new Headers(request.headers),
    urlList: [request.url],
    method: request.method,
    payload: body,
    upload: stream,
    tainting: "basic",
    isTainted: false,
  };
  if (request.mode === "no-cors") keepNoCorsHeaders(flow.headers);
  for (;;) {
    const current = new URL(flow.urlList.at(-1) ?? request.url);
    taint(flow, current);
    if (flow.tainting === "cors") yield* preflight(flow, current, preflights);
    const wasStreamed = flow.upload != null;
    const wire = yield hopOf(flow, current);
    flow.upload = null;
    check(flow, wire);
    const location = REDIRECT_STATUS.has(wire.status)
      ? wire.headers.get("location")
      : null;
    const { credentials, redirect } = request;
    if (location == null)
      return { wire, type: flow.tainting, urlList: flow.urlList, credentials };
    wire.discard();
    if (redirect === "manual")
      return {
        wire,
        type: "opaqueredirect",
        urlList: flow.urlList,
        credentials,
      };
    follow(flow, current, wire, location, wasStreamed);
  }
}

function filtered(fetched: Fetched): Headers {
  const { wire, type, credentials } = fetched;
  const kept = new Headers();
  if (type === "opaque" || type === "opaqueredirect") return kept;
  const exposed = listOf(wire.headers.get("access-control-expose-headers")).map(
    (name) => name.toLowerCase(),
  );
  for (const [name, value] of wire.headers) {
    if (FORBIDDEN_RESPONSE_HEADERS.has(name)) continue;
    if (
      type === "cors" &&
      !SAFELISTED_RESPONSE_HEADERS.has(name) &&
      !isAllowed(name, exposed, credentials)
    )
      continue;
    kept.append(name, value);
  }
  return kept;
}

function responseOf(fetched: Fetched): Response {
  const { wire, type, urlList } = fetched;
  const isOpaque = type === "opaque" || type === "opaqueredirect";
  const response = withStatus(
    new Response(isOpaque ? null : wire.body, {
      statusText: isOpaque ? "" : wire.statusText,
      headers: filtered(fetched),
    }),
    isOpaque ? 0 : wire.status,
  );
  Object.defineProperty(response, "type", { value: type });
  if (type !== "opaque") {
    const url = new URL(urlList.at(-1) ?? "");
    url.hash = "";
    response.url = url.href;
  }
  response.redirected = !isOpaque && urlList.length > 1;
  return response;
}

function outgoing(headers: Headers): Array<[string, string]> {
  const userAgent = (globalThis.navigator as Navigator | undefined)?.userAgent;
  if (userAgent != null && !headers.has("user-agent"))
    headers.set("user-agent", userAgent);
  return [...headers.entries()];
}

function bufferOf(bytes: Uint8Array<ArrayBuffer> | null): ArrayBuffer | null {
  return bytes == null
    ? null
    : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

type SyncTransport = NonNullable<Host["requestSync"]>;

function fetchSync(
  requestSync: SyncTransport,
  steps: Generator<Hop, Fetched, Wire>,
  timeout: number,
): ReturnType<SyncFetch["send"]> {
  const started = Date.now();
  let step = steps.next();
  let bytes: Uint8Array | null = null;
  while (step.done !== true) {
    const hop = step.value;
    const remaining =
      bytes != null && timeout > 0 ? timeout - (Date.now() - started) : timeout;
    if (timeout > 0 && remaining <= 0) return "timeout";
    const [json, data] = requestSync(
      hop.method,
      hop.url,
      outgoing(hop.headers),
      bufferOf(hop.body),
      remaining,
      hop.hasCredentials,
    );
    const reply = JSON.parse(json) as SyncWire;
    if ("error" in reply) return reply.isTimeout === true ? "timeout" : "error";
    bytes = new Uint8Array(data);
    step = steps.next({
      status: reply.status,
      statusText: reply.statusText,
      url: reply.url,
      headers: new Headers(reply.headers),
      body: null,
      discard: () => {},
    });
  }
  const response = responseOf(step.value);
  return {
    response,
    bytes: bytes == null || response.status === 0 ? new Uint8Array(0) : bytes,
  };
}

type Pending = {
  resolve: (wire: Wire) => void;
  reject: (error: unknown) => void;
  controller: ReadableStreamDefaultController<Uint8Array> | null;
};

export function createFetch(
  native: Transport & Pick<Host, "responded" | "received" | "completed">,
) {
  const pending = new Map<number, Pending>();
  const preflights = new Map<string, Preflight>();
  let nextId = 0;
  const clientOrigin = (): string => {
    const href =
      (globalThis as { location?: { href?: string } }).location?.href ??
      native.baseURL;
    if (href == null) return "null";
    try {
      return new URL(href).origin;
    } catch {
      return "null";
    }
  };
  const discard = (id: number): void => {
    if (pending.delete(id)) native.cancelRequest?.(id);
  };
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
            discard(id);
          },
        });
    entry.resolve({
      status,
      statusText,
      url,
      headers: new Headers(headers),
      body,
      discard: () => {
        discard(id);
      },
    });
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
        try {
          return fetchSync(
            requestSync,
            fetching(
              request,
              clientOrigin(),
              payloads.get(request) ?? null,
              null,
              preflights,
            ),
            timeout,
          );
        } catch {
          return "error";
        }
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
    const current = { id: 0 };
    signal?.addEventListener(
      "abort",
      () => {
        const entry = pending.get(current.id);
        if (entry == null) return;
        discard(current.id);
        const reason: unknown = signal.reason;
        if (entry.controller == null) entry.reject(reason);
        else entry.controller.error(reason);
      },
      { once: true },
    );
    const send = async (hop: Hop): Promise<Wire> => {
      signal?.throwIfAborted();
      const id = ++nextId;
      current.id = id;
      const headers = outgoing(hop.headers);
      return new Promise<Wire>((resolve, reject) => {
        pending.set(id, { resolve, reject, controller: null });
        if (hop.stream != null) {
          upload(id, hop, headers, hop.stream);
          return;
        }
        native.request?.(
          id,
          hop.method,
          hop.url,
          headers,
          bufferOf(hop.body),
          hop.hasCredentials,
        );
      });
    };
    const steps = fetching(request, clientOrigin(), body, stream, preflights);
    let step = steps.next();
    while (step.done !== true) step = steps.next(await send(step.value));
    const response = responseOf(step.value);
    if (response.status === 0) step.value.wire.discard();
    return response;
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
    request: Hop,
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
              credentials: request.hasCredentials,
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
