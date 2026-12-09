const CODES: Record<string, number> = {
  IndexSizeError: 1,
  HierarchyRequestError: 3,
  WrongDocumentError: 4,
  InvalidCharacterError: 5,
  NoModificationAllowedError: 7,
  NotFoundError: 8,
  NotSupportedError: 9,
  InvalidStateError: 11,
  SyntaxError: 12,
  InvalidModificationError: 13,
  NamespaceError: 14,
  InvalidAccessError: 15,
  TypeMismatchError: 17,
  SecurityError: 18,
  NetworkError: 19,
  AbortError: 20,
  URLMismatchError: 21,
  QuotaExceededError: 22,
  TimeoutError: 23,
  InvalidNodeTypeError: 24,
  DataCloneError: 25,
};

export class DOMException extends Error {
  override readonly name: string;
  readonly code: number;

  constructor(message = "", name = "Error") {
    super(message);
    this.name = name;
    this.code = CODES[name] ?? 0;
  }
}

export type EventInit = {
  bubbles?: boolean;
  cancelable?: boolean;
  composed?: boolean;
};

export class Event {
  readonly type: string;
  readonly bubbles: boolean;
  readonly cancelable: boolean;
  readonly composed: boolean;
  readonly timeStamp = performance.now();
  readonly isTrusted = false;
  target: EventTarget | null = null;
  currentTarget: EventTarget | null = null;
  defaultPrevented = false;
  isStopped = false;
  isImmediateStopped = false;

  constructor(type: string, init: EventInit = {}) {
    this.type = type;
    this.bubbles = init.bubbles ?? false;
    this.cancelable = init.cancelable ?? false;
    this.composed = init.composed ?? false;
  }

  get srcElement(): EventTarget | null {
    return this.target;
  }

  preventDefault(): void {
    if (this.cancelable) this.defaultPrevented = true;
  }

  stopPropagation(): void {
    this.isStopped = true;
  }

  stopImmediatePropagation(): void {
    this.isStopped = true;
    this.isImmediateStopped = true;
  }

  composedPath(): Array<EventTarget> {
    return this.currentTarget == null ? [] : [this.currentTarget];
  }
}

type Callback =
  | ((event: Event) => void)
  | { handleEvent: (event: Event) => void };
type ListenerOptions = {
  once?: boolean;
  signal?: AbortSignal;
  capture?: boolean;
};
type Listener = { callback: Callback; once: boolean; capture: boolean };

export class EventTarget {
  private readonly listeners = new Map<string, Array<Listener>>();

  addEventListener(
    type: string,
    callback: Callback | null,
    options: ListenerOptions | boolean = {},
  ): void {
    if (callback == null) return;
    const {
      once = false,
      signal,
      capture = false,
    } = typeof options === "boolean" ? { capture: options } : options;
    if (signal?.aborted === true) return;
    const list = this.listeners.get(type) ?? [];
    if (
      list.some(
        (listener) =>
          listener.callback === callback && listener.capture === capture,
      )
    )
      return;
    list.push({ callback, once, capture });
    this.listeners.set(type, list);
    signal?.addEventListener("abort", () => {
      this.removeEventListener(type, callback, { capture });
    });
  }

  removeEventListener(
    type: string,
    callback: Callback | null,
    options: boolean | { capture?: boolean } = {},
  ): void {
    const isCapture =
      typeof options === "boolean" ? options : (options.capture ?? false);
    const list = this.listeners.get(type);
    if (list == null) return;
    const index = list.findIndex(
      (listener) =>
        listener.callback === callback && listener.capture === isCapture,
    );
    if (index !== -1) list.splice(index, 1);
  }

  dispatchEvent(event: Event): boolean {
    event.target = this;
    event.currentTarget = this;
    const handler: unknown = Reflect.get(this, `on${event.type}`);
    const list = [...(this.listeners.get(event.type) ?? [])];
    for (const listener of list) {
      if (listener.once)
        this.removeEventListener(event.type, listener.callback, listener);
      try {
        if (typeof listener.callback === "function")
          listener.callback.call(this, event);
        else listener.callback.handleEvent(event);
      } catch (error) {
        reportError(error);
      }
      if (event.isImmediateStopped) break;
    }
    if (typeof handler === "function" && !event.isImmediateStopped) {
      try {
        (handler as (event: Event) => void).call(this, event);
      } catch (error) {
        reportError(error);
      }
    }
    event.currentTarget = null;
    return !event.defaultPrevented;
  }
}

function reportError(error: unknown): void {
  queueMicrotask(() => {
    throw error;
  });
}

export class AbortSignal extends EventTarget {
  static abort(reason?: unknown): AbortSignal {
    const controller = new AbortController();
    controller.abort(reason);
    return controller.signal;
  }

  static timeout(milliseconds: number): AbortSignal {
    const controller = new AbortController();
    setTimeout(() => {
      controller.abort(
        new DOMException("The operation timed out.", "TimeoutError"),
      );
    }, milliseconds);
    return controller.signal;
  }

  static any(signals: Iterable<AbortSignal>): AbortSignal {
    const controller = new AbortController();
    for (const signal of signals) {
      if (signal.aborted) {
        controller.abort(signal.reason);
        break;
      }
      signal.addEventListener(
        "abort",
        () => {
          controller.abort(signal.reason);
        },
        { once: true, signal: controller.signal },
      );
    }
    return controller.signal;
  }

  aborted = false;
  reason: unknown = undefined;
  onabort: ((event: Event) => void) | null = null;

  throwIfAborted(): void {
    if (this.aborted) throw this.reason;
  }
}

export class AbortController {
  readonly signal = new AbortSignal();

  abort(reason?: unknown): void {
    const { signal } = this;
    if (signal.aborted) return;
    signal.aborted = true;
    signal.reason =
      reason ??
      new DOMException("signal is aborted without reason", "AbortError");
    signal.dispatchEvent(new Event("abort"));
  }
}
