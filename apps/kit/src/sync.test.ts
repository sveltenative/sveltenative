import { execFile } from "node:child_process";
import { statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import process from "node:process";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { appCopy } from "#test/copy.ts";

const root = appCopy("sync");
const cli = path.join(
  path.dirname(
    createRequire(path.join(root, "package.json")).resolve(
      "@sveltejs/kit/package.json",
    ),
  ),
  "svelte-kit.js",
);

async function sync(): Promise<{ ino: number; mtimeMs: number }> {
  await promisify(execFile)(process.execPath, [cli, "sync"], { cwd: root });
  const { ino, mtimeMs } = statSync(
    path.join(root, ".svelte-kit/types/src/routes/$types.d.ts"),
  );
  return { ino, mtimeMs };
}

describe("svelte-kit sync", () => {
  it("keeps the root route's types when nothing changed", async () => {
    const first = await sync();
    expect(await sync()).toEqual(first);
  }, 60_000);
});
