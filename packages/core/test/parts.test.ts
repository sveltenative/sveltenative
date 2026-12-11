import type { Plugin } from "vite";
import { fileURLToPath } from "node:url";
import { createContext, runInContext } from "node:vm";
import { expect, it } from "vitest";
import { lazyParts } from "#vite-parts";
import { emitWorkers } from "#vite-workers";

type Hooks = {
  load: (id: string) => unknown;
  generateBundle: (this: { emitFile: (file: Asset) => void }) => Promise<void>;
};
type Asset = { fileName: string; source: string | Uint8Array };

const WORKER = "https://localhost/assets/worker.js";
const PARTS = fileURLToPath(new URL("../src/web/parts.ts", import.meta.url));

async function emitted(): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  const emitFile = (file: Asset): string => {
    files.set(file.fileName, String(file.source));
    return file.fileName;
  };
  const plugin = lazyParts("es2024") as Plugin & Hooks;
  plugin.load(PARTS);
  await plugin.generateBundle.call({ emitFile });
  await emitWorkers(
    { emitFile },
    {
      workers: new Set(),
      assets: new Map(),
      isRuntimeNeeded: true,
      serve: (file) => file,
    },
  );
  return files;
}

it("loads the web streams and EventSource polyfills in a worker on first use", async () => {
  const files = await emitted();
  const runtime = files.get("__sveltenative/worker-runtime.js") ?? "";
  expect(runtime).not.toContain("can only be used on a ReadableStream");
  const loads: Array<string> = [];
  const context = createContext({ TextEncoder, TextDecoder });
  Reflect.set(context, "__sveltenative", {
    load: (url: string) => {
      if (url === WORKER) return true;
      loads.push(url);
      const source = files.get(new URL(url).pathname.slice(1));
      if (source == null) return false;
      runInContext(source, context);
      return true;
    },
    request: () => ["{}", new ArrayBuffer(0)],
    portChannel: () => [2, 3],
    portStart: () => {},
    worker: JSON.stringify({
      url: WORKER,
      name: "",
      type: "classic",
      runtime: "https://localhost/__sveltenative/worker-runtime.js",
      port: 1,
      languages: ["en-US"],
      intl: false,
      identity: null,
      platform: "ios",
    }),
  });
  runInContext(runtime, context);
  expect(loads).toEqual([]);
  expect(
    await (runInContext(
      `new Response("streamed").text()`,
      context,
    ) as Promise<string>),
  ).toBe("streamed");
  expect(loads).toEqual(["https://localhost/__sveltenative/streams.js"]);
  expect(
    runInContext(
      `[typeof Object.getOwnPropertyDescriptor(globalThis, "ReadableStream").value, new Response("x").body instanceof ReadableStream, "from" in ReadableStream]`,
      context,
    ),
  ).toEqual(["function", true, false]);
  expect(runInContext(`typeof EventSource`, context)).toBe("function");
  expect(loads).toEqual([
    "https://localhost/__sveltenative/streams.js",
    "https://localhost/__sveltenative/eventsource.js",
  ]);
}, 120_000);
