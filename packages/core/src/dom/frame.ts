import { Calls, NativeView, SETTLE } from "#native-bridge";
import {
  document,
  hostFocused,
  nativeHost,
  onFlush,
  SNElement,
  watchElements,
} from "#renderer";
import { deserialize, serializeMessage, transferList } from "#web/clone";
import { dispatch, DOMException, Event, MessageEvent } from "#web/events";
import { IntersectionObserver } from "#web/intersection";
import { decode, encode, FRAME_VIEW, shell } from "./frame-wire.ts";
import { DOMTokenList, SANDBOX_FLAGS } from "./token-list.ts";
import { windowTarget } from "./window-target.ts";

const FORWARDED = [
  "src",
  "srcdoc",
  "name",
  "sandbox",
  "allow",
  "allowfullscreen",
  "referrerpolicy",
  "credentialless",
  "title",
];
const LAZY_MARGIN = "4000px";
const POST_PREFIX = "Failed to execute 'postMessage' on 'Window': ";

type Shell =
  | { type: "ready" | "load" | "focus"; key: string }
  | { type: "message"; key: string; data: string; origin: string };

const frames = new Map<SNElement, Frame>();
const elements = watchElements("iframe");
const installed = { isDone: false };

function appOrigin(): string {
  try {
    return new URL(document.URL).origin;
  } catch {
    return "null";
  }
}

function securityError(action: string, property: string): DOMException {
  return new DOMException(
    `Failed to ${action} a named property '${property}' from 'Window': Blocked a frame with origin "${appOrigin()}" from accessing a cross-origin frame.`,
    "SecurityError",
  );
}

function targetOriginOf(options: unknown): string {
  const raw: unknown =
    typeof options === "object" && options != null
      ? Reflect.get(options, "targetOrigin")
      : options;
  const text = String(raw ?? "/");
  if (text === "*") return text;
  if (text === "/") return appOrigin();
  try {
    return new URL(text).origin;
  } catch {
    throw new DOMException(
      `${POST_PREFIX}Invalid target origin '${text}' in a call to 'postMessage'.`,
      "SyntaxError",
    );
  }
}

function isLocal(attributes: Map<string, string>): boolean {
  if (attributes.has("srcdoc")) return true;
  const src = attributes.get("src");
  if (src == null) return false;
  try {
    return new URL(src).origin === appOrigin();
  } catch {
    return false;
  }
}

function attributesOf(element: SNElement): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const name of FORWARDED) {
    const value = element.getAttribute(name);
    if (value == null) continue;
    out.push([name, name === "src" ? element.src : value]);
  }
  return out;
}

class Frame {
  private view: NativeView | null = null;
  private readonly calls = new Calls();
  private observer: IntersectionObserver | null = null;
  private sent = new Map<string, string>();
  private queue: Array<string> = [];
  private key = "";
  private isReady = false;
  private isNear = false;
  readonly element: SNElement;
  readonly window: object;

  constructor(element: SNElement) {
    this.element = element;
    this.window = this.crossOriginWindow();
  }

  private crossOriginWindow(): object {
    const location = {
      replace: (url: string) => {
        this.navigate(url);
      },
      get href(): string {
        throw securityError("read", "href");
      },
      set href(url: string) {
        location.replace(url);
      },
    };
    const methods = {
      postMessage: (
        message: unknown,
        options?: unknown,
        transfer?: unknown,
      ) => {
        this.post(message, options, transfer);
      },
      focus: () => {},
      blur: () => {},
      close: () => {},
    };
    const proxy: object = new Proxy(methods, {
      get: (target, key) => {
        if (typeof key === "symbol" || key === "then") return;
        switch (key) {
          case "window":
          case "self":
          case "frames": {
            return proxy;
          }
          case "parent":
          case "top": {
            return globalThis;
          }
          case "opener": {
            return null;
          }
          case "closed": {
            return !this.element.isConnected;
          }
          case "length": {
            return 0;
          }
          case "location": {
            return location;
          }
          case "postMessage":
          case "focus":
          case "blur":
          case "close": {
            return target[key];
          }
          default: {
            throw securityError("read", key);
          }
        }
      },
      set: (_, key, value) => {
        if (key !== "location") throw securityError("set", String(key));
        this.navigate(String(value));
        return true;
      },
    });
    return proxy;
  }

  private post(message: unknown, options: unknown, transfer: unknown): void {
    const targetOrigin = targetOriginOf(options);
    const list =
      transfer === undefined
        ? transferList(
            typeof options === "object" ? options : null,
            POST_PREFIX,
          )
        : transferList(transfer, POST_PREFIX);
    const cloned = serializeMessage(message, list, POST_PREFIX);
    if (cloned.ports.length > 0)
      throw new DOMException(
        `${POST_PREFIX}A MessagePort cannot be transferred to a frame on this platform.`,
        "DataCloneError",
      );
    if (this.view == null) return;
    this.run(
      `__sveltenative.post(${JSON.stringify(encode(deserialize(cloned.bytes)))}, ${JSON.stringify(targetOrigin)})`,
    );
  }

  private navigate(url: string): void {
    const next = new URL(url, document.URL).href;
    this.run(`__sveltenative.navigate(${JSON.stringify(next)})`);
  }

  private run(script: string): void {
    if (this.view == null) return;
    if (!this.isReady) {
      this.queue.push(script);
      return;
    }
    this.view.call("call", { fn: "run", args: [script], id: 0 });
  }

  private isLazy(): boolean {
    return this.element.getAttribute("loading")?.toLowerCase() === "lazy";
  }

  private observe(): void {
    if (this.observer != null) return;
    this.observer = new IntersectionObserver(
      (entries) => {
        if (entries.every((entry) => !entry.isIntersecting)) return;
        this.isNear = true;
        this.observer?.disconnect();
        this.observer = null;
        this.sync();
      },
      { rootMargin: LAZY_MARGIN },
    );
    this.observer.observe(this.element);
  }

  private create(): void {
    const attributes = attributesOf(this.element);
    this.sent = new Map(attributes);
    this.key = crypto.randomUUID();
    this.isReady = false;
    this.queue = [];
    const page = [
      document.URL,
      shell(attributes, this.key, appOrigin()),
      isLocal(this.sent) ? "local" : "",
    ];
    this.view = new NativeView(
      FRAME_VIEW,
      { node: this.element.nodeId, props: { page } },
      (type, detail) => {
        if (type === SETTLE) return this.calls.settle(detail);
        this.receive(type, detail);
        return null;
      },
    );
  }

  private receive(type: string, detail: Record<string, unknown>): void {
    if (type === "open") {
      open(String(detail.url ?? ""));
      return;
    }
    if (type === "navigate") {
      location.assign(String(detail.url ?? ""));
      return;
    }
    if (type !== "message" || typeof detail.data !== "string") return;
    const shellEvent = JSON.parse(detail.data) as Shell;
    if (shellEvent.key !== this.key) return;
    switch (shellEvent.type) {
      case "ready": {
        this.isReady = true;
        const queued = this.queue;
        this.queue = [];
        for (const script of queued) this.run(script);
        break;
      }
      case "load": {
        const event = new Event("load");
        event.isTrusted = true;
        dispatch(this.element, event);
        break;
      }
      case "focus": {
        hostFocused(this.element.nodeId);
        break;
      }
      case "message": {
        const event = new MessageEvent("message", {
          data: decode(shellEvent.data),
          origin: shellEvent.origin,
          source: this.window,
        });
        event.isTrusted = true;
        dispatch(windowTarget, event);
        break;
      }
    }
  }

  async read(): Promise<unknown> {
    const { view } = this;
    if (view == null || !this.isReady) return null;
    const text: unknown = await this.calls.start(
      (detail) => view.call("call", detail),
      "evaluate",
      ["__sveltenative.read()"],
    );
    return typeof text === "string" && text !== ""
      ? (JSON.parse(text) as unknown)
      : null;
  }

  sync(): void {
    const { element } = this;
    if (
      element.isDestroyed ||
      !element.isConnected ||
      nativeHost()?.native == null
    ) {
      this.destroy();
      return;
    }
    if (this.view == null) {
      if (this.isLazy() && !this.isNear) {
        this.observe();
        return;
      }
      this.create();
      return;
    }
    const next = new Map(attributesOf(element));
    if (isLocal(next) !== isLocal(this.sent)) {
      this.view.destroy();
      this.create();
      return;
    }
    for (const name of FORWARDED) {
      const value = next.get(name);
      if (value === this.sent.get(name)) continue;
      this.run(
        `__sveltenative.set(${JSON.stringify(name)}, ${JSON.stringify(value ?? null)})`,
      );
    }
    this.sent = next;
  }

  destroy(): void {
    this.observer?.disconnect();
    this.observer = null;
    this.isNear = false;
    this.view?.destroy();
    this.view = null;
    this.isReady = false;
    this.queue = [];
  }
}

function frameOf(element: SNElement): Frame {
  const found = frames.get(element);
  if (found != null) return found;
  const created = new Frame(element);
  frames.set(element, created);
  return created;
}

export function loadedFrame(element: SNElement): Frame | null {
  return element.tag === "iframe" ? (frames.get(element) ?? null) : null;
}

function syncFrames(): void {
  for (const element of elements) frameOf(element).sync();
  for (const [element, frame] of frames) {
    if (elements.has(element)) continue;
    frame.destroy();
    frames.delete(element);
  }
}

function reflectString(name: string, attribute: string): void {
  Object.defineProperty(SNElement.prototype, name, {
    configurable: true,
    get(this: SNElement) {
      return this.getAttribute(attribute) ?? "";
    },
    set(this: SNElement, value: unknown) {
      this.setAttribute(attribute, String(value));
    },
  });
}

export function installFrames(): void {
  if (installed.isDone) return;
  installed.isDone = true;
  for (const [name, attribute] of [
    ["srcdoc", "srcdoc"],
    ["allow", "allow"],
    ["referrerPolicy", "referrerpolicy"],
    ["loading", "loading"],
  ] as const)
    reflectString(name, attribute);
  const tokens = new WeakMap<SNElement, DOMTokenList>();
  Object.defineProperties(SNElement.prototype, {
    allowFullscreen: {
      configurable: true,
      get(this: SNElement) {
        return this.hasAttribute("allowfullscreen");
      },
      set(this: SNElement, value: unknown) {
        this.toggleAttribute("allowfullscreen", value === true);
      },
    },
    sandbox: {
      configurable: true,
      get(this: SNElement) {
        const found =
          tokens.get(this) ?? new DOMTokenList(this, "sandbox", SANDBOX_FLAGS);
        tokens.set(this, found);
        return found;
      },
      set(this: SNElement, value: unknown) {
        this.setAttribute("sandbox", String(value));
      },
    },
    contentWindow: {
      configurable: true,
      get(this: SNElement) {
        if (this.tag !== "iframe") return;
        return this.isConnected ? frameOf(this).window : null;
      },
    },
    contentDocument: {
      configurable: true,
      get(this: SNElement) {
        return this.tag === "iframe" ? null : undefined;
      },
    },
  });
  onFlush(syncFrames);
}
