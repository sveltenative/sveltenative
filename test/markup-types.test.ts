import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdtempSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "..");
const fixtures = path.join(import.meta.dirname, "markup");

function check(namespace: string | null): Array<string> {
  const directory = realpathSync(
    mkdtempSync(path.join(tmpdir(), "markup-types-")),
  );
  symlinkSync(
    path.join(root, "node_modules"),
    path.join(directory, "node_modules"),
  );
  writeFileSync(
    path.join(directory, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        noEmit: true,
        skipLibCheck: true,
        target: "es2023",
        module: "esnext",
        moduleResolution: "bundler",
        allowImportingTsExtensions: true,
        verbatimModuleSyntax: true,
        lib: ["es2024", "dom"],
        types: [],
      },
      ...(namespace != null && { svelteOptions: { namespace } }),
      include: ["*.svelte", path.join(root, "src", "elements.ts")],
    }),
  );
  writeFileSync(
    path.join(directory, "svelte.config.js"),
    `import { svelteNativePreprocess } from ${JSON.stringify(path.join(root, "src", "preprocess.ts"))};
export default {
  preprocess: [svelteNativePreprocess()],
  compilerOptions: { experimental: { customRenderer: "@sveltenative/core/renderer" } },
};
`,
  );
  for (const name of ["Supported.svelte", "Unsupported.svelte"])
    copyFileSync(path.join(fixtures, name), path.join(directory, name));
  const result = spawnSync(
    process.execPath,
    [
      path.join(root, "node_modules", "svelte-check", "bin", "svelte-check"),
      "--tsconfig",
      "./tsconfig.json",
      "--output",
      "machine",
      "--threshold",
      "error",
    ],
    { cwd: directory, encoding: "utf8" },
  );
  const errors: Array<string> = [];
  for (const line of result.stdout.split("\n")) {
    const match = /^\d+ ERROR "([^"]+)" (\d+):\d+ "(.*)"$/.exec(line);
    if (match == null) continue;
    const [, file = "", row = "", message = ""] = match;
    const name = /'\\"([^\\]+)\\"'/.exec(message)?.[1] ?? message;
    errors.push(`${file}:${row} ${name}`);
  }
  return errors;
}

describe("the markup subset", () => {
  it("types the HTML and SVG that the host draws, and fails svelte-check on the rest", () => {
    expect(check("svelteNative")).toEqual([
      "Unsupported.svelte:3 figure",
      "Unsupported.svelte:4 srcset",
      "Unsupported.svelte:5 target",
      "Unsupported.svelte:7 chartreuse-ish",
      "Unsupported.svelte:8 sn:column",
      "Unsupported.svelte:9 sn:row",
      "Unsupported.svelte:10 sn:shape",
    ]);
  }, 60_000);

  it("accepts any HTML without the namespace, and rejects the attributes the host reads", () => {
    expect(check(null)).toEqual([
      "Supported.svelte:13 font",
      "Supported.svelte:14 underline",
      "Supported.svelte:22 fit",
      "Supported.svelte:23 padding",
    ]);
  }, 60_000);
});
