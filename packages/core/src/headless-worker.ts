import { Buffer } from "node:buffer";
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
import { blobSource, HeadlessWorkers } from "./headless-workers.ts";

const FETCH = `fetch(process.argv[1]).then(async (response) => {
  if (!response.ok) process.exit(2);
  process.stdout.write(Buffer.from(await response.arrayBuffer()));
}, () => process.exit(3));`;

const SYNC = `let input = "";
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const request = JSON.parse(input);
  try {
    const response = await fetch(request.url, {
      method: request.method,
      headers: request.headers,
      body: request.body == null ? undefined : Buffer.from(request.body, "base64"),
      redirect: "manual",
      signal: request.timeout > 0 ? AbortSignal.timeout(request.timeout) : undefined,
    });
    const body = Buffer.from(await response.arrayBuffer()).toString("base64");
    process.stdout.write(JSON.stringify({ status: response.status, statusText: response.statusText, url: response.url, headers: [...response.headers], body }));
  } catch (error) {
    process.stdout.write(JSON.stringify({ error: String(error), isTimeout: error?.name === "TimeoutError" }));
  }
});`;

function requestSync(
  method: string,
  url: string,
  headers: Array<[string, string]>,
  body: ArrayBuffer | null,
  timeout: number,
): [string, ArrayBuffer] {
  const input = JSON.stringify({
    method,
    url,
    headers,
    body: body == null ? null : Buffer.from(body).toString("base64"),
    timeout,
  });
  let output: string;
  try {
    output = execFileSync(process.execPath, ["-e", SYNC], {
      input,
      maxBuffer: 1 << 28,
      stdio: ["pipe", "pipe", "ignore"],
    }).toString("utf8");
  } catch (error) {
    return [JSON.stringify({ error: String(error) }), new ArrayBuffer(0)];
  }
  const { body: data, ...reply } = JSON.parse(output) as { body?: string };
  return [
    JSON.stringify(reply),
    data == null ? new ArrayBuffer(0) : bufferOf(Buffer.from(data, "base64")),
  ];
}

function bufferOf(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
}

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
  if (url.startsWith("blob:")) return blobSource(url);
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
  requestSync,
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
  randomBytes: (length: number) => bufferOf(randomBytes(length)),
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
