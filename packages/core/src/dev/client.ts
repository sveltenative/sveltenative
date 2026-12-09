import "#web/globals";
import type { HotPayload } from "vite";
import type { ModuleRunnerTransport } from "vite/module-runner";
import { ESModulesEvaluator, ModuleRunner } from "vite/module-runner";
import { host } from "#host";
import type { Log, Message, Platform } from "./protocol.ts";
import type { Clock, DevState } from "./state.ts";
import { Prefetcher } from "./prefetch.ts";
import { setDevState } from "./state.ts";

type Timer = { due: number; callback: () => void; handle?: unknown };
type Payload = { type?: string; err?: { message?: string; stack?: string } };

const native = host();
const realSetTimeout = setTimeout;
const realClearTimeout = clearTimeout;
const realNow = performance.now.bind(performance);

function send(message: Message): void {
  native.send?.(JSON.stringify(message));
}

function format(value: unknown): string {
  if (typeof value === "string") return value;
  if (value instanceof Error) return value.stack ?? value.message;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

const logs: Array<Log> = [];

function record(level: string, values: Array<unknown>): void {
  const log = {
    level,
    text: values.map((value) => format(value)).join(" "),
    time: Date.now(),
  };
  logs.push(log);
  if (logs.length > 500) logs.shift();
  send({ channel: "log", log });
}

for (const level of ["log", "info", "warn", "error", "debug"]) {
  const original = Reflect.get(console, level) as
    | ((...values: Array<unknown>) => void)
    | undefined;
  Reflect.set(console, level, (...values: Array<unknown>) => {
    original?.(...values);
    record(level, values);
  });
}

class VirtualClock implements Clock {
  private pausedAt = 0;
  private nextId = 0;
  private readonly timers = new Map<number, Timer>();
  isPaused = false;
  offset = 0;

  private arm(id: number): void {
    const timer = this.timers.get(id);
    if (timer == null) return;
    timer.handle = realSetTimeout(
      () => {
        this.timers.delete(id);
        timer.callback();
      },
      Math.max(0, timer.due - this.now()),
    );
  }

  now(): number {
    return this.isPaused ? this.pausedAt : realNow() + this.offset;
  }

  schedule(callback: () => void, delay: number): number {
    const id = ++this.nextId;
    this.timers.set(id, { due: this.now() + Math.max(0, delay), callback });
    if (!this.isPaused) this.arm(id);
    return id;
  }

  cancel(id: number): void {
    const timer = this.timers.get(id);
    if (timer == null) return;
    realClearTimeout(timer.handle as number);
    this.timers.delete(id);
  }

  pause(): void {
    if (this.isPaused) return;
    this.pausedAt = this.now();
    this.isPaused = true;
    for (const timer of this.timers.values())
      realClearTimeout(timer.handle as number);
  }

  resume(): void {
    if (!this.isPaused) return;
    this.offset = this.pausedAt - realNow();
    this.isPaused = false;
    for (const id of this.timers.keys()) this.arm(id);
  }

  advance(milliseconds: number): void {
    this.pause();
    const target = this.pausedAt + milliseconds;
    for (;;) {
      let next: [number, Timer] | null = null;
      for (const entry of this.timers) {
        if (
          entry[1].due <= target &&
          (next == null || entry[1].due < next[1].due)
        )
          next = entry;
      }
      if (next == null) break;
      this.pausedAt = next[1].due;
      this.timers.delete(next[0]);
      next[1].callback();
    }
    this.pausedAt = target;
  }
}

const clock = new VirtualClock();
const intervals = new Map<number, number>();
const state: DevState = { logs, clock };
setDevState(state);
performance.now = () => clock.now();
Object.assign(globalThis, {
  setTimeout: (callback: () => void, delay = 0) =>
    clock.schedule(callback, delay),
  clearTimeout: (id: number) => {
    clock.cancel(id);
  },
  setInterval: (callback: () => void, delay = 0) => {
    const id = clock.schedule(function tick() {
      intervals.set(id, clock.schedule(tick, delay));
      callback();
    }, delay);
    intervals.set(id, id);
    return id;
  },
  clearInterval: (id: number) => {
    clock.cancel(intervals.get(id) ?? id);
    intervals.delete(id);
  },
});

const vite: { deliver?: (payload: HotPayload) => void; runner?: ModuleRunner } =
  {};

const prefetcher = new Prefetcher(
  (payload) => send({ channel: "vite", payload }),
  (payload) => vite.deliver?.(payload),
  (url) => vite.runner?.evaluatedModules.getModuleByUrl(url)?.meta != null,
);

const transport: ModuleRunnerTransport = {
  connect({ onMessage }) {
    vite.deliver = onMessage;
  },
  send(payload) {
    prefetcher.send(payload);
  },
};

function receiveVite(payload: Payload): void {
  if (payload.type === "full-reload" && native.reload != null) {
    native.reload("location" in globalThis ? location.href : undefined);
    return;
  }
  if (payload.type === "error")
    record("error", [payload.err?.stack ?? payload.err?.message]);
  if (prefetcher.receive(payload as HotPayload)) return;
  vite.deliver?.(payload as HotPayload);
}

async function boot(entry: string, driver: string): Promise<void> {
  const runner = new ModuleRunner(
    {
      transport,
      sourcemapInterceptor: false,
      hmr: { logger: false },
      createImportMeta: (path) => ({
        filename: path,
        dirname: path.slice(0, path.lastIndexOf("/")),
        url: `file://${encodeURI(path)}`,
        env: {
          MODE: "development",
          DEV: true,
          PROD: false,
          SSR: false,
          BASE_URL: "/",
        },
        resolve: () => {
          throw new Error("import.meta.resolve is not supported");
        },
        glob: () => {
          throw new Error("import.meta.glob is replaced at build time");
        },
      }),
    },
    new ESModulesEvaluator(),
  );
  vite.runner = runner;
  state.hotContext = (url) => {
    const ensure: unknown = Reflect.get(runner, "ensureModuleHotContext");
    return typeof ensure === "function"
      ? (Reflect.apply(ensure, runner, [url]) as unknown)
      : undefined;
  };
  try {
    await runner.import(driver);
    await runner.import(entry);
  } catch (error) {
    record("error", [error]);
  }
}

async function run(
  message: Extract<Message, { channel: "drive" }>,
): Promise<void> {
  try {
    if (state.drive == null) throw new Error("the app has not started");
    const value = await state.drive(message.op, message.args);
    send({ channel: "result", id: message.id, value });
  } catch (error) {
    send({
      channel: "result",
      id: message.id,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

native.receive = (text) => {
  const message = JSON.parse(text) as Message;
  switch (message.channel) {
    case "vite": {
      receiveVite(message.payload as Payload);
      break;
    }
    case "start": {
      void boot(message.entry, message.driver);
      break;
    }
    case "drive": {
      void run(message);
      break;
    }
    default: {
      break;
    }
  }
};

const platform = (native.platform ?? "headless") as Platform;
send({
  channel: "hello",
  role: "device",
  device: { platform, name: native.name ?? platform },
});
