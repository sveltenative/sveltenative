import type { BodyInit, Response } from "./fetch.ts";
import {
  AbortController,
  DOMException,
  Event,
  EventTarget,
  ProgressEvent,
  withEventHandlers,
} from "./events.ts";
import { Request, synchronousFetch } from "./fetch.ts";
import { Blob } from "./form-data.ts";

const UNSENT = 0;
const OPENED = 1;
const HEADERS_RECEIVED = 2;
const LOADING = 3;
const DONE = 4;
const TOKEN = /^[!#$%&'*+\-.^`|~\w]+$/;
const FORBIDDEN_METHODS = new Set(["CONNECT", "TRACE", "TRACK"]);
const NORMALIZED_METHODS = new Set([
  "DELETE",
  "GET",
  "HEAD",
  "OPTIONS",
  "POST",
  "PUT",
]);
const ACTIVE_STATES = new Set([OPENED, HEADERS_RECEIVED, LOADING]);
const RESPONSE_TYPES = new Set([
  "",
  "arraybuffer",
  "blob",
  "document",
  "json",
  "text",
]);

const MAIN_THREAD_LIMIT = 5000;
const DEPRECATION =
  "[Deprecation] Synchronous XMLHttpRequest on the main thread is deprecated because of its detrimental effects to the end user's experience. For more help, check https://xhr.spec.whatwg.org/.";
const warning = { isLogged: false };

type ResponseType = "" | "arraybuffer" | "blob" | "document" | "json" | "text";
type Fetch = (request: Request) => Promise<Response>;

function fetcher(): Fetch {
  const value: unknown = Reflect.get(globalThis, "fetch");
  return value as Fetch;
}

function failure(member: string, message: string, name: string): DOMException {
  return new DOMException(
    `Failed to execute '${member}' on 'XMLHttpRequest': ${message}`,
    name,
  );
}

function baseURL(): string | undefined {
  const location = Reflect.get(globalThis, "location") as
    | { href?: string }
    | undefined;
  return location?.href;
}

function join(chunks: Array<Uint8Array>, length: number): Uint8Array {
  const out = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

type ProgressHandler = ((event: ProgressEvent) => void) | null;

export class XMLHttpRequestEventTarget extends EventTarget {
  onloadstart: ProgressHandler = null;
  onprogress: ProgressHandler = null;
  onabort: ProgressHandler = null;
  onerror: ProgressHandler = null;
  onload: ProgressHandler = null;
  ontimeout: ProgressHandler = null;
  onloadend: ProgressHandler = null;
}

withEventHandlers(XMLHttpRequestEventTarget);

export class XMLHttpRequestUpload extends XMLHttpRequestEventTarget {
  get [Symbol.toStringTag](): string {
    return "XMLHttpRequestUpload";
  }
}

export class XMLHttpRequest extends XMLHttpRequestEventTarget {
  static readonly UNSENT = UNSENT;
  static readonly OPENED = OPENED;
  static readonly HEADERS_RECEIVED = HEADERS_RECEIVED;
  static readonly LOADING = LOADING;
  static readonly DONE = DONE;
  private method = "GET";
  private target = "";
  private headers: Array<[string, string]> = [];
  private isSent = false;
  private isSync = false;
  private type: ResponseType = "";
  private mime: string | null = null;
  private controller: AbortController | null = null;
  private response_: Response | null = null;
  private chunks: Array<Uint8Array> = [];
  private received = 0;
  private bytes: Uint8Array | null = null;
  private parsed: unknown = undefined;
  private isTimedOut = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private generation = 0;
  private wait = 0;
  readonly UNSENT = UNSENT;
  readonly OPENED = OPENED;
  readonly HEADERS_RECEIVED = HEADERS_RECEIVED;
  readonly LOADING = LOADING;
  readonly DONE = DONE;
  readonly upload = new XMLHttpRequestUpload();
  readyState = UNSENT;
  withCredentials = false;
  onreadystatechange: ((event: Event) => void) | null = null;

  private reset(): void {
    this.chunks = [];
    this.received = 0;
    this.bytes = null;
    this.parsed = undefined;
    this.isTimedOut = false;
  }

  private terminate(): void {
    this.generation++;
    if (this.timer != null) clearTimeout(this.timer);
    this.timer = null;
    this.controller?.abort();
    this.controller = null;
  }

  private body(): Uint8Array {
    this.bytes ??= join(this.chunks, this.received);
    return this.bytes;
  }

  private contentType(): string {
    return this.mime ?? this.response_?.headers.get("content-type") ?? "";
  }

  private fire(type: string): void {
    this.dispatchEvent(new Event(type));
  }

  private progress(
    type: string,
    loaded: number,
    total: number,
    isComputable: boolean,
    target: EventTarget = this,
  ): void {
    target.dispatchEvent(
      new ProgressEvent(type, {
        loaded,
        total,
        lengthComputable: isComputable,
      }),
    );
  }

  private finish(type: "load" | "error" | "abort" | "timeout"): void {
    if (type !== "load") {
      this.progress(type, 0, 0, false);
      this.progress("loadend", 0, 0, false);
      return;
    }
    const total = this.total();
    if (!this.isSync)
      this.progress("progress", this.received, total, total > 0);
    this.progress("load", this.received, total, total > 0);
    this.progress("loadend", this.received, total, total > 0);
  }

  private total(): number {
    const length = Number(this.response_?.headers.get("content-length") ?? "");
    return Number.isFinite(length) ? length : 0;
  }

  private isDocument(): boolean {
    return synchronousFetch()?.isWorker !== true;
  }

  private sendSync(request: Request): void {
    const transport = synchronousFetch();
    if (transport == null) return;
    const isDocument = !transport.isWorker;
    if (isDocument && !warning.isLogged) {
      warning.isLogged = true;
      console.warn(DEPRECATION);
    }
    this.isSent = true;
    this.reset();
    const generation = ++this.generation;
    const reply = transport.send(
      request,
      isDocument ? MAIN_THREAD_LIMIT : this.wait,
    );
    this.isSent = false;
    this.readyState = DONE;
    if (typeof reply === "string") {
      this.response_ = null;
      throw failure(
        "send",
        `Failed to load '${this.target}'.`,
        reply === "timeout" && !isDocument ? "TimeoutError" : "NetworkError",
      );
    }
    this.response_ = reply.response;
    this.chunks = [reply.bytes];
    this.received = reply.bytes.byteLength;
    this.fire("readystatechange");
    if (generation !== this.generation)
      throw failure("send", `Failed to load '${this.target}'.`, "NetworkError");
    this.finish("load");
  }

  private uploaded(size: number): void {
    this.progress("loadstart", 0, size, true, this.upload);
    this.progress("progress", size, size, true, this.upload);
    this.progress("load", size, size, true, this.upload);
    this.progress("loadend", size, size, true, this.upload);
  }

  private async run(
    fetch: Fetch,
    request: Request,
    generation: number,
    hasBody: boolean,
  ): Promise<void> {
    try {
      const payload = hasBody ? await request.clone().arrayBuffer() : null;
      const size = payload?.byteLength ?? 0;
      const response = await fetch(request);
      if (generation !== this.generation) return;
      if (hasBody) this.uploaded(size);
      this.response_ = response;
      this.readyState = HEADERS_RECEIVED;
      this.fire("readystatechange");
      if (generation !== this.generation) return;
      await this.read(response, generation);
    } catch {
      if (generation !== this.generation) return;
      this.fail(this.isTimedOut ? "timeout" : "error");
    }
  }

  private chunk(value: Uint8Array): void {
    this.chunks.push(value);
    this.received += value.byteLength;
    this.bytes = null;
    this.readyState = LOADING;
    this.fire("readystatechange");
    const total = this.total();
    this.progress("progress", this.received, total, total > 0);
  }

  private async read(response: Response, generation: number): Promise<void> {
    const reader = response.body?.getReader();
    for (;;) {
      if (reader == null) break;
      const { done, value } = await reader.read();
      if (generation !== this.generation) return;
      if (done) break;
      this.chunk(value);
      if (generation !== this.generation) return;
    }
    if (this.timer != null) clearTimeout(this.timer);
    this.timer = null;
    this.readyState = DONE;
    this.isSent = false;
    this.fire("readystatechange");
    this.finish("load");
  }

  private fail(type: "error" | "timeout"): void {
    if (this.timer != null) clearTimeout(this.timer);
    this.timer = null;
    this.response_ = null;
    this.reset();
    this.readyState = DONE;
    this.isSent = false;
    this.fire("readystatechange");
    this.finish(type);
  }

  get timeout(): number {
    return this.wait;
  }

  set timeout(value: unknown) {
    if (this.isSync && this.isDocument())
      throw new DOMException(
        "Failed to set the 'timeout' property on 'XMLHttpRequest': Timeouts cannot be set for synchronous requests made from a document.",
        "InvalidAccessError",
      );
    this.wait = Math.max(0, Math.trunc(Number(value)) || 0);
  }

  get responseType(): ResponseType {
    return this.type;
  }

  set responseType(value: string) {
    if (this.readyState === LOADING || this.readyState === DONE)
      throw new DOMException(
        "Failed to set the 'responseType' property on 'XMLHttpRequest': The response type cannot be set if the object's state is LOADING or DONE.",
        "InvalidStateError",
      );
    if (this.isSync && this.isDocument())
      throw new DOMException(
        "Failed to set the 'responseType' property on 'XMLHttpRequest': The response type cannot be changed for synchronous requests made from a document.",
        "InvalidAccessError",
      );
    if (RESPONSE_TYPES.has(value)) this.type = value as ResponseType;
  }

  get status(): number {
    return this.response_?.status ?? 0;
  }

  get statusText(): string {
    return this.response_?.statusText ?? "";
  }

  get responseURL(): string {
    return this.response_?.url ?? "";
  }

  get responseXML(): null {
    return null;
  }

  get responseText(): string {
    if (this.type !== "" && this.type !== "text")
      throw new DOMException(
        `Failed to read the 'responseText' property from 'XMLHttpRequest': The value is only accessible if the object's 'responseType' is '' or 'text' (was '${this.type}').`,
        "InvalidStateError",
      );
    if (this.readyState !== LOADING && this.readyState !== DONE) return "";
    return new TextDecoder().decode(this.body());
  }

  get response(): unknown {
    if (this.type === "" || this.type === "text") return this.responseText;
    if (this.readyState !== DONE || this.response_ == null) return null;
    if (this.parsed !== undefined) return this.parsed;
    const bytes = this.body();
    switch (this.type) {
      case "arraybuffer": {
        this.parsed = new Uint8Array(bytes).buffer;
        break;
      }
      case "blob": {
        this.parsed = new Blob([bytes], { type: this.contentType() });
        break;
      }
      case "json": {
        try {
          this.parsed = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
        } catch {
          this.parsed = null;
        }
        break;
      }
      default: {
        this.parsed = null;
      }
    }
    return this.parsed;
  }

  open(
    method: unknown,
    url: unknown,
    isAsync = true,
    username: string | null = null,
    password: string | null = null,
  ): void {
    if (arguments.length < 2)
      throw new TypeError(
        `Failed to execute 'open' on 'XMLHttpRequest': 2 arguments required, but only ${arguments.length} present.`,
      );
    const name = String(method);
    if (!TOKEN.test(name))
      throw failure(
        "open",
        `'${name}' is not a valid HTTP method.`,
        "SyntaxError",
      );
    const upper = name.toUpperCase();
    if (FORBIDDEN_METHODS.has(upper))
      throw failure(
        "open",
        `'${name}' HTTP method is unsupported.`,
        "SecurityError",
      );
    let parsed: URL;
    try {
      parsed = new URL(String(url), baseURL());
    } catch {
      throw failure("open", "Invalid URL", "SyntaxError");
    }
    if (!isAsync && synchronousFetch() == null)
      throw failure(
        "open",
        "Synchronous requests are not supported.",
        "InvalidAccessError",
      );
    if (!isAsync && this.isDocument() && this.wait > 0)
      throw failure(
        "open",
        "Synchronous requests must not set a timeout.",
        "InvalidAccessError",
      );
    if (!isAsync && this.isDocument() && this.type !== "")
      throw failure(
        "open",
        "Synchronous requests from a document must not set a response type.",
        "InvalidAccessError",
      );
    if (username != null || password != null) {
      parsed.username = username ?? parsed.username;
      parsed.password = password ?? parsed.password;
    }
    this.terminate();
    this.method = NORMALIZED_METHODS.has(upper) ? upper : name;
    this.target = parsed.href;
    this.headers = [];
    this.isSent = false;
    this.isSync = !isAsync;
    this.response_ = null;
    this.reset();
    if (this.readyState === OPENED) return;
    this.readyState = OPENED;
    this.fire("readystatechange");
  }

  setRequestHeader(name: unknown, value: unknown): void {
    if (this.readyState !== OPENED || this.isSent)
      throw failure(
        "setRequestHeader",
        "The object's state must be OPENED.",
        "InvalidStateError",
      );
    const key = String(name);
    if (!TOKEN.test(key))
      throw failure(
        "setRequestHeader",
        `'${key}' is not a valid HTTP header field name.`,
        "SyntaxError",
      );
    const text = String(value).replaceAll(/^[\t\n\r ]+|[\t\n\r ]+$/g, "");
    const lower = key.toLowerCase();
    const existing = this.headers.find(
      ([header]) => header.toLowerCase() === lower,
    );
    if (existing == null) this.headers.push([key, text]);
    else existing[1] = `${existing[1]}, ${text}`;
  }

  overrideMimeType(mime: unknown): void {
    if (this.readyState === LOADING || this.readyState === DONE)
      throw failure(
        "overrideMimeType",
        "MimeType cannot be overridden when the state is LOADING or DONE.",
        "InvalidStateError",
      );
    this.mime = String(mime);
  }

  getResponseHeader(name: unknown): string | null {
    if (this.readyState < HEADERS_RECEIVED) return null;
    return this.response_?.headers.get(String(name)) ?? null;
  }

  getAllResponseHeaders(): string {
    if (this.readyState < HEADERS_RECEIVED || this.response_ == null) return "";
    const lines = Array.from(
      this.response_.headers.entries(),
      ([name, value]) => `${name}: ${value}\r\n`,
    );
    return lines.toSorted((left, right) => left.localeCompare(right)).join("");
  }

  send(body: unknown = null): void {
    if (this.readyState !== OPENED || this.isSent)
      throw failure(
        "send",
        "The object's state must be OPENED.",
        "InvalidStateError",
      );
    const hasBody =
      body != null && this.method !== "GET" && this.method !== "HEAD";
    const controller = new AbortController();
    const request = new Request(this.target, {
      method: this.method,
      headers: this.headers,
      body: hasBody ? (body as BodyInit) : null,
      signal: controller.signal,
      credentials: this.withCredentials ? "include" : "same-origin",
    });
    if (this.isSync) {
      this.sendSync(request);
      return;
    }
    this.isSent = true;
    this.controller = controller;
    this.reset();
    const generation = ++this.generation;
    this.progress("loadstart", 0, 0, false);
    const fetch = fetcher();
    if (this.wait > 0)
      this.timer = setTimeout(() => {
        if (generation !== this.generation) return;
        this.isTimedOut = true;
        controller.abort();
      }, this.wait);
    void this.run(fetch, request, generation, hasBody);
  }

  abort(): void {
    const isActive = this.isSent;
    this.terminate();
    if (isActive && ACTIVE_STATES.has(this.readyState)) {
      this.readyState = DONE;
      this.isSent = false;
      this.fire("readystatechange");
      this.finish("abort");
    }
    if (this.readyState !== DONE) return;
    this.readyState = UNSENT;
    this.response_ = null;
  }

  get [Symbol.toStringTag](): string {
    return "XMLHttpRequest";
  }
}
