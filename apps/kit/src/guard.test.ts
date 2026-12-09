import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { beforeAll, describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const script = fileURLToPath(new URL("../test/build.ts", import.meta.url));
const imports = [
  'import { items } from "#lib/server/items.ts"; console.log(items);',
  'import * as env from "$env/static/private"; console.log(env);',
  'import * as env from "$app/env/private"; console.log(env);',
];
const results: Array<string> = [];

beforeAll(async () => {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [script, ...imports],
    { cwd: root, maxBuffer: 1 << 24 },
  );
  const last = stdout.trim().split("\n").at(-1) ?? "[]";
  results.push(...(JSON.parse(last) as Array<string>));
}, 60_000);

describe("the native build", () => {
  it("builds the app", () => {
    expect(results[0]).toBe("built");
  });

  it.each(imports)("rejects a server-only import: %s", (line) => {
    expect(results[imports.indexOf(line) + 1]).toContain("server_only_import");
  });
});
