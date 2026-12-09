import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));

const script = fileURLToPath(new URL("../test/build.ts", import.meta.url));

async function buildNative(line: string): Promise<string> {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [script, line],
    { cwd: root, maxBuffer: 1 << 24 },
  );
  return stdout;
}

describe("the native build", () => {
  it("builds the app", async () => {
    expect(await buildNative("")).toContain("built");
  });

  it.each([
    'import { items } from "#lib/server/items.ts"; console.log(items);',
    'import * as env from "$env/static/private"; console.log(env);',
    'import * as env from "$app/env/private"; console.log(env);',
  ])("rejects a server-only import: %s", async (line) => {
    expect(await buildNative(line)).toContain("server_only_import");
  });
});
