import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import process from "node:process";
import { DatabaseSync } from "node:sqlite";
import vm from "node:vm";
import type { CoreStats, Host, HostEnv, HostStorage } from "#host";
import { binding } from "#binding";
import { loadFontFace } from "#headless-fonts";
import { HeadlessNatives } from "#headless-natives";
import { imageSize } from "#image-size";
import { CLIENT_PATH, HUB_PATH } from "./protocol.ts";

type NativeCore = {
  apply: (words: Uint32Array, strings: Array<string>) => void;
  rect: (id: number) => Array<number> | null;
  scrollSize: (id: number) => Array<number> | null;
  setViewport: (viewport: HostEnv & { width: number; height: number }) => void;
  computed: (id: number, property: string) => string | null;
  query: (scope: number, selector: string) => Array<number> | null;
  mediaMatches: (query: string) => boolean;
  attribute: (id: number, name: string) => string | null;
  layout: () => Array<number>;
  hitTest: (x: number, y: number) => number | null;
  hitTestSurface: (surface: number, x: number, y: number) => number | null;
  setSurface: (
    id: number,
    width?: number | null,
    insets?: Array<number> | null,
  ) => void;
  press: (id: number | null) => void;
  setScroll: (id: number, x: number, y: number) => void;
  scroll: (id: number) => Array<number> | null;
  a11yTree: () => Uint8Array<ArrayBuffer>;
  a11yFocusOrder: () => Array<number>;
  tick: (now: number) => number;
  animating: () => boolean;
  animations: (request: string) => string;
  fonts: () => string;
  fontFaces: () => Array<{ sources: Array<{ url: string; local: boolean }> }>;
  setFontStatus: (index: number, status: number) => void;
  frame: () => number;
  stats: () => CoreStats;
};

const native = binding as {
  Core: new () => NativeCore;
  a11yRoles: () => Array<string>;
};

const FRAME = 1000 / 60;
const EVENTS = 2;

function quiet(): void {}

function sqliteStorage(path: string): HostStorage {
  const database = new DatabaseSync(path);
  database.exec(
    "CREATE TABLE IF NOT EXISTS items (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
  );
  const upsert = database.prepare(
    "INSERT INTO items (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
  );
  const remove = database.prepare("DELETE FROM items WHERE key = ?");
  return {
    load: () => {
      const items: Record<string, string> = {};
      for (const row of database.prepare("SELECT key, value FROM items").all())
        items[String(row.key)] = String(row.value);
      return JSON.stringify(items);
    },
    set: (key, value) => {
      if (value == null) remove.run(key);
      else upsert.run(key, value);
    },
    clear: () => {
      database.exec("DELETE FROM items");
    },
  };
}

function hermesGlobals(
  report: (error: unknown) => void,
): Record<string, unknown> {
  const guarded =
    (callback: (...args: Array<unknown>) => void, args: Array<unknown>) =>
    (): void => {
      try {
        callback(...args);
      } catch (error) {
        report(error);
      }
    };
  return {
    console: {
      log: quiet,
      info: quiet,
      warn: quiet,
      error: quiet,
      debug: quiet,
    },
    setTimeout: (
      callback: (...args: Array<unknown>) => void,
      delay?: number,
      ...args: Array<unknown>
    ) => setTimeout(guarded(callback, args), delay),
    clearTimeout,
    queueMicrotask: (callback: () => void) => {
      queueMicrotask(guarded(callback, []));
    },
    atob,
    btoa,
    TextEncoder,
    TextDecoder,
    performance: { now: () => performance.now() },
  };
}

export class HeadlessHost {
  private readonly url: string;
  private readonly script: string | null;
  private page: string | null = null;
  private context: vm.Context | null = null;
  private readonly name: string;
  private env: HostEnv & { width: number; height: number };
  private socket: WebSocket | null = null;
  private readonly storage: HostStorage;
  private onRejection: ((reason: unknown, promise: unknown) => void) | null =
    null;
  private readonly realms = new WeakSet<object>();
  private ticker: ReturnType<typeof setInterval> | null = null;
  private generation = 0;
  private clipboard = "";

  latency = 0;

  constructor(
    url: string,
    {
      name = "headless",
      storage = ":memory:",
      script = null,
      ...env
    }: HostEnv & {
      name?: string;
      storage?: string;
      script?: string | null;
    } = {},
  ) {
    this.url = url;
    this.script = script;
    this.name = name;
    this.env = { width: 390, height: 844, ...env };
    this.storage = sqliteStorage(storage);
  }

  private wake(core: NativeCore, host: Host): void {
    if (this.ticker != null || !core.animating()) return;
    this.ticker = setInterval(() => {
      if ((core.tick(performance.now()) & EVENTS) !== 0)
        host.animationEvents?.();
      if (core.animating() || this.ticker == null) return;
      clearInterval(this.ticker);
      this.ticker = null;
    }, FRAME);
  }

  private async connect(): Promise<{ source: string; socket: WebSocket }> {
    const response = await fetch(new URL(CLIENT_PATH, this.url));
    if (!response.ok)
      throw new Error(`the dev client failed: ${response.status}`);
    const source = await response.text();
    const socket = new WebSocket(
      new URL(HUB_PATH, this.url.replace(/^http/, "ws")),
    );
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener("open", () => resolve(), { once: true });
      socket.addEventListener(
        "error",
        () => reject(new Error("the hub refused")),
        { once: true },
      );
    });
    return { source, socket };
  }

  private async restart(): Promise<void> {
    this.close();
    const generation = this.generation;
    try {
      await this.start();
    } catch (error) {
      if (generation === this.generation) throw error;
    }
  }

  async start(): Promise<void> {
    const generation = this.generation;
    const core = new native.Core();
    core.setViewport(this.env);
    const { source, socket } =
      this.script == null
        ? await this.connect()
        : { source: readFileSync(this.script, "utf8"), socket: null };
    if (generation !== this.generation) {
      socket?.close();
      return;
    }
    this.socket = socket;
    const isCurrent = (): boolean => generation === this.generation;
    const requests = new Map<number, AbortController>();
    const images = new Map<number, string>();
    const sizeOf = async (src: string): Promise<[number, number] | null> => {
      try {
        const response = await fetch(new URL(src, this.url));
        return response.ok
          ? imageSize(new Uint8Array(await response.arrayBuffer()))
          : null;
      } catch {
        return null;
      }
    };
    const loadImages = (target: Host): void => {
      const ids = core.query(0, "img[src]") ?? [];
      for (const id of ids) {
        const src = core.attribute(id, "src") ?? "";
        if (images.get(id) === src) continue;
        images.set(id, src);
        void (async () => {
          const size = await sizeOf(src);
          if (images.get(id) !== src) return;
          if (size == null) target.failed?.(id);
          else target.loaded?.(id, size[0], size[1]);
        })();
      }
    };
    const natives = new HeadlessNatives(core, () => this.env);
    let isStepping = false;
    const step = (): void => {
      if (isStepping) return;
      isStepping = true;
      setTimeout(() => {
        isStepping = false;
        if (natives.step()) step();
      }, 0);
    };
    const host: Host = {
      platform: "headless",
      name: this.name,
      baseURL: new URL("/", this.url).href,
      ...(this.page != null && { url: this.page }),
      viewport: () => [this.env.width, this.env.height],
      apply: (words, strings) => {
        core.apply(words, strings);
        loadImages(host);
        this.wake(core, host);
        step();
      },
      native: (handle, name, method, props) => {
        const result = natives.call(handle, name, method, props);
        step();
        return result;
      },
      animations: (request) => {
        const result = core.animations(request);
        this.wake(core, host);
        return result;
      },
      fonts: () => core.fonts(),
      stats: () => {
        core.frame();
        return core.stats();
      },
      loadFont: (index) => {
        void loadFontFace(core, index, this.page ?? this.url).then(() => {
          host.fontsChanged?.();
        });
      },
      request: (id, method, url, headers, body) => {
        const controller = new AbortController();
        requests.set(id, controller);
        void (async () => {
          try {
            const response = await fetch(url, {
              method,
              headers,
              body,
              signal: controller.signal,
            });
            host.responded?.(
              id,
              response.status,
              response.statusText,
              response.url,
              [...response.headers.entries()],
            );
            const chunks = response.body ?? [];
            for await (const chunk of chunks)
              host.received?.(
                id,
                chunk.buffer.slice(
                  chunk.byteOffset,
                  chunk.byteOffset + chunk.byteLength,
                ),
              );
            host.completed?.(id, null);
          } catch (error) {
            if (!controller.signal.aborted)
              host.completed?.(
                id,
                error instanceof Error ? error.message : String(error),
              );
          } finally {
            requests.delete(id);
          }
        })();
      },
      cancelRequest: (id) => {
        requests.get(id)?.abort();
      },
      rect: (id) => core.rect(id),
      scrollSize: (id) => core.scrollSize(id),
      hitTest: (x, y) => core.hitTest(x, y),
      layout: () => core.layout(),
      a11y: () => {
        const bytes = core.a11yTree();
        return bytes.buffer.slice(
          bytes.byteOffset,
          bytes.byteOffset + bytes.byteLength,
        );
      },
      a11yRoles: () => native.a11yRoles(),
      focusOrder: () => core.a11yFocusOrder(),
      computed: (id, property) => core.computed(id, property),
      query: (scope, selector) => core.query(scope, selector),
      mediaMatches: (query) => core.mediaMatches(query),
      drag: (x, y, toX, toY, duration) => {
        const id = core.hitTest(x, y);
        if (id == null) return;
        const steps = Math.max(2, Math.trunc(duration / 16));
        core.press(id);
        host.dispatch?.(id, "pointerdown", x, y);
        for (let step = 1; step <= steps; step++) {
          const progress = step / steps;
          const type = step < steps ? "pointermove" : "pointerup";
          if (step === steps) core.press(null);
          host.dispatch?.(
            id,
            type,
            x + (toX - x) * progress,
            y + (toY - y) * progress,
          );
        }
      },
      tap: (x, y, surface) => {
        const id =
          surface == null
            ? core.hitTest(x, y)
            : core.hitTestSurface(surface, x, y);
        if (id == null) return;
        core.press(id);
        host.dispatch?.(id, "pointerdown", x, y);
        core.press(null);
        host.dispatch?.(id, "pointerup", x, y);
        host.dispatch?.(id, "click", x, y);
      },
      storage: this.storage,
      randomBytes: (length) => {
        const bytes = randomBytes(length);
        return bytes.buffer.slice(
          bytes.byteOffset,
          bytes.byteOffset + bytes.byteLength,
        );
      },
      scrollTo: (id, x, y) => {
        const [, width = 0, height = 0, frameWidth = 0, frameHeight = 0] =
          core.scroll(id) ?? [];
        const left = Math.max(0, Math.min(x, width - frameWidth));
        const top = Math.max(0, Math.min(y, height - frameHeight));
        core.setScroll(id, left, top);
        host.scrolled?.(id, left, top);
      },
      setEnv: (env) => {
        const { width, height } = this.env;
        this.env = { ...this.env, ...env };
        core.setViewport(this.env);
        if (this.env.width !== width || this.env.height !== height)
          host.resized?.();
      },
      send: (text) => socket?.send(text),
      share: (id) => {
        setTimeout(() => host.shared?.(id, true), 0);
      },
      readClipboard: () => this.clipboard,
      writeClipboard: (text) => {
        this.clipboard = text;
      },
      reload: (url) => {
        if (!isCurrent()) return;
        this.page = url ?? this.page;
        void this.restart();
      },
    };
    natives.connect(host);
    socket?.addEventListener("message", (event: MessageEvent<string>) => {
      setTimeout(() => {
        if (isCurrent()) host.receive?.(event.data);
      }, this.latency);
    });
    const globals: Record<string, unknown> = { __sveltenative: host };
    const report = (error: unknown): void => {
      (globals.console as Console).error("Uncaught", error);
    };
    const context = vm.createContext(
      Object.assign(globals, hermesGlobals(report)),
    );
    const ContextPromise = vm.runInContext(
      "Promise",
      context,
    ) as PromiseConstructor;
    this.realms.add(ContextPromise);
    this.onRejection = (reason, promise) => {
      if (promise instanceof ContextPromise) report(reason);
      else if (!this.realms.has((promise as Promise<unknown>).constructor))
        throw reason;
    };
    process.on("unhandledRejection", this.onRejection);
    this.context = context;
    vm.runInContext(source, context, {
      filename: this.script ?? "sveltenative-client.js",
    });
  }

  evaluate(code: string): unknown {
    if (this.context == null) throw new Error("the host has not started");
    return vm.runInContext(code, this.context);
  }

  close(): void {
    this.generation++;
    if (this.ticker != null) clearInterval(this.ticker);
    this.ticker = null;
    this.socket?.close();
    this.socket = null;
    if (this.onRejection != null)
      process.off("unhandledRejection", this.onRejection);
    this.onRejection = null;
  }
}
