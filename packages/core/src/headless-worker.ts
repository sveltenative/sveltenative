import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import process from "node:process";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { workerData } from "node:worker_threads";
import type { Host } from "./host.ts";
import { canvasRun } from "./headless-canvas.ts";
import { hermesGlobals } from "./headless-globals.ts";
import { HeadlessWorkers } from "./headless-workers.ts";

const FETCH = `fetch(process.argv[1]).then(async (response) => {
  if (!response.ok) process.exit(2);
  process.stdout.write(Buffer.from(await response.arrayBuffer()));
}, () => process.exit(3));`;

const { runtime, options, source } = workerData as {
  runtime: number;
  options: string;
  source: string;
};
const settings = JSON.parse(options) as { runtime: string };
const keepAlive = setInterval(() => {}, 1 << 30);
const state = { isClosed: false };

process.on("unhandledRejection", () => {});

function text(url: string): string | null {
  try {
    if (url.startsWith("file:"))
      return readFileSync(fileURLToPath(url), "utf8");
    return execFileSync(process.execPath, ["-e", FETCH, url], {
      maxBuffer: 1 << 28,
      stdio: ["ignore", "pipe", "ignore"],
    }).toString("utf8");
  } catch {
    return null;
  }
}

const host: Host = {
  apply: () => {},
  worker: options,
  platform: "headless",
  canvas: canvasRun,
};
const report = (error: unknown): void => {
  host.uncaught?.(error);
};
const workers = new HeadlessWorkers({
  target: () => host,
  report,
  source: async () => source,
  runtime,
});
const context = vm.createContext({
  __sveltenative: host,
  ...hermesGlobals(report, () => state.isClosed),
});

Object.assign(host, workers.host(), {
  randomBytes: (length: number) => {
    const bytes = randomBytes(length);
    return bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    );
  },
  load: (url: string) => {
    const code = text(url);
    if (code == null) return false;
    vm.runInContext(code, context, { filename: url });
    return true;
  },
  close: () => {
    state.isClosed = true;
    setImmediate(() => {
      clearInterval(keepAlive);
      workers.close();
      process.exit(0);
    });
  },
} satisfies Partial<Host>);

vm.runInContext(source, context, { filename: settings.runtime });
