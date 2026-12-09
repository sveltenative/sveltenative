import { createRequire } from "node:module";
import vm from "node:vm";
import type { Host, HostEnv } from "#host";
import { CLIENT_PATH, HUB_PATH } from "./protocol.ts";

type NativeCore = {
  apply: (words: Uint32Array, strings: Array<string>) => void;
  setViewport: (viewport: HostEnv & { width: number; height: number }) => void;
  computed: (id: number, property: string) => string | null;
  layout: () => Array<number>;
  hitTest: (x: number, y: number) => number | null;
  press: (id: number | null) => void;
};

const native = createRequire(import.meta.url)(
  "../../../../crates/node/sveltenative.node",
) as { Core: new () => NativeCore };

function quiet(): void {}

function hermesGlobals(): Record<string, unknown> {
  return {
    console: {
      log: quiet,
      info: quiet,
      warn: quiet,
      error: quiet,
      debug: quiet,
    },
    setTimeout,
    clearTimeout,
    queueMicrotask,
    performance: { now: () => performance.now() },
  };
}

export class HeadlessHost {
  private readonly url: string;
  private readonly name: string;
  private env: HostEnv & { width: number; height: number };
  private socket: WebSocket | null = null;
  latency = 0;

  constructor(
    url: string,
    { name = "headless", ...env }: HostEnv & { name?: string } = {},
  ) {
    this.url = url;
    this.name = name;
    this.env = { width: 390, height: 844, ...env };
  }

  async start(): Promise<void> {
    const core = new native.Core();
    core.setViewport(this.env);
    const response = await fetch(new URL(CLIENT_PATH, this.url));
    if (!response.ok)
      throw new Error(`the dev client failed: ${response.status}`);
    const source = await response.text();
    const socket = new WebSocket(
      new URL(HUB_PATH, this.url.replace(/^http/, "ws")),
    );
    this.socket = socket;
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener("open", () => resolve(), { once: true });
      socket.addEventListener(
        "error",
        () => reject(new Error("the hub refused")),
        { once: true },
      );
    });
    const host: Host = {
      platform: "headless",
      name: this.name,
      apply: (words, strings) => core.apply(words, strings),
      layout: () => core.layout(),
      computed: (id, property) => core.computed(id, property),
      tap: (x, y) => {
        const id = core.hitTest(x, y);
        if (id == null) return;
        core.press(id);
        host.dispatch?.(id, "click");
        core.press(null);
      },
      setEnv: (env) => {
        this.env = { ...this.env, ...env };
        core.setViewport(this.env);
      },
      send: (text) => socket.send(text),
      reload: () => {
        this.close();
        void this.start();
      },
    };
    socket.addEventListener("message", (event: MessageEvent<string>) => {
      setTimeout(() => host.receive?.(event.data), this.latency);
    });
    vm.runInContext(
      source,
      vm.createContext({ ...hermesGlobals(), __sveltenative: host }),
      { filename: "sveltenative-client.js" },
    );
  }

  close(): void {
    this.socket?.close();
    this.socket = null;
  }
}
