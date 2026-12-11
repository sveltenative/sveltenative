import type { BrowserContextOptions } from "playwright-core";
import type { TestProject } from "vitest/node";
import { spawn } from "node:child_process";
import { once } from "node:events";
import process from "node:process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { phone, PHONE_ARGS, PHONE_META } from "#oracle/phone";

if (import.meta.main) {
  const server = await chromium.launchServer({ args: PHONE_ARGS });
  process.stdout.write(`${server.wsEndpoint()}\n`);
  process.stdin.resume();
  process.stdin.on("close", () => {
    void server.close();
  });
}

export default async function setup({
  provide,
}: TestProject): Promise<() => Promise<void>> {
  const server = spawn(process.execPath, [fileURLToPath(import.meta.url)], {
    stdio: ["pipe", "pipe", "inherit"],
  });
  const exited = new Promise<number | null>((resolve) => {
    server.once("exit", resolve);
  });
  const endpoint = await Promise.race([
    once(createInterface({ input: server.stdout }), "line"),
    (async () => {
      const code = await exited;
      throw new Error(`the shared Chromium server exited with ${String(code)}`);
    })(),
  ]);
  provide("chromium", String(endpoint[0]));
  provide("phone", { args: PHONE_ARGS, meta: PHONE_META, context: phone() });
  return async () => {
    server.stdin.end();
    await exited;
  };
}

declare module "vitest" {
  export interface ProvidedContext {
    chromium: string;
    phone: {
      args: Array<string>;
      meta: string;
      context: BrowserContextOptions;
    };
  }
}
