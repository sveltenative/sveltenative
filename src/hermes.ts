import type { Plugin } from "vite";
import { originalPositionFor, TraceMap } from "@jridgewell/trace-mapping";
import { execFile, execFileSync } from "node:child_process";
import {
  existsSync,
  readdirSync,
  readFileSync,
  renameSync,
  utimesSync,
} from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { promisify } from "node:util";
import { transformWithOxc } from "vite";

const folders: Readonly<Partial<Record<NodeJS.Platform, string>>> = {
  darwin: "osx-bin",
  linux: "linux64-bin",
  win32: "win64-bin",
};

const flags = [
  "-emit-binary",
  "-O",
  "-w",
  "-Xes6-block-scoping",
  "-Xasync-generators",
  "-output-source-map",
];

export function bytecodeFile(bundle: string): string {
  return `${bundle.slice(0, -".js".length)}.hbc`;
}

function hermesc(root: string): string {
  const folder = folders[process.platform];
  if (folder == null)
    throw new Error(
      `svelteNative(): hermes-compiler has no hermesc for ${process.platform}.`,
    );
  let entry: string;
  try {
    entry = createRequire(path.join(root, "package.json")).resolve(
      "hermes-compiler",
    );
  } catch {
    throw new Error(
      "svelteNative(): hermes: true needs the hermes-compiler package. Install the version that @sveltenative/core lists in its devDependencies.",
    );
  }
  const name = process.platform === "win32" ? "hermesc.exe" : "hermesc";
  return path.join(path.dirname(entry), "hermesc", folder, name);
}

const packageRoot = path.resolve(import.meta.dirname, "..");

export function intlPolyfills(): string {
  const require = createRequire(import.meta.url);
  const locale = require.resolve("@formatjs/intl-locale/polyfill.js");
  const polyfill = require.resolve("@formatjs/intl-pluralrules/polyfill.js");
  const folder = path.join(path.dirname(polyfill), "locale-data");
  const rules: Array<string> = [];
  const indices = new Map<string, number>();
  const locales: Array<string> = [];
  const files = readdirSync(folder).toSorted((a, b) => a.localeCompare(b));
  for (const file of files) {
    if (!file.endsWith(".js")) continue;
    const text = readFileSync(path.join(folder, file), "utf8");
    const data = text.slice(text.indexOf("})(") + 3, text.lastIndexOf(");"));
    const start = data.indexOf('"fn":') + '"fn":'.length;
    const ranges = data.indexOf(',"pluralRanges"', start);
    const end = ranges === -1 ? data.lastIndexOf('},"locale"') : ranges;
    const rule = data.slice(start, end);
    if (!rule.startsWith("function")) {
      throw new Error(
        `svelteNative(): @formatjs/intl-pluralrules/locale-data/${file} has a layout that the Hermes build doesn't recognize.`,
      );
    }
    const index = indices.get(rule) ?? rules.length;
    if (index === rules.length) {
      indices.set(rule, index);
      rules.push(rule);
    }
    locales.push(`${data.slice(0, start)}rules[${index}]${data.slice(end)}`);
  }
  return `import ${JSON.stringify(locale)};
import ${JSON.stringify(polyfill)};
const plural = Intl.PluralRules;
const descriptor = Object.getOwnPropertyDescriptor(Intl, "PluralRules");
if (typeof plural.__addLocaleData === "function") {
  Object.defineProperty(Intl, "PluralRules", {
    configurable: true,
    enumerable: descriptor.enumerable,
    get() {
      Object.defineProperty(Intl, "PluralRules", descriptor);
      const rules = [${rules.join(",\n")}];
      plural.__addLocaleData(${locales.join(",\n")});
      plural.__defaultLocale = new Intl.NumberFormat().resolvedOptions().locale;
      return plural;
    },
  });
}
`;
}

export function assembleHermes(): void {
  if (
    process.platform !== "darwin" ||
    existsSync(path.join(packageRoot, ".git"))
  )
    return;
  const isNew = !existsSync(
    path.join(packageRoot, "Hermes", "hermesvm.xcframework"),
  );
  execFileSync(
    "/bin/sh",
    [path.join(packageRoot, "scripts", "build-hermes.sh")],
    { stdio: ["ignore", "ignore", "inherit"] },
  );
  if (!isNew) return;
  const now = new Date();
  utimesSync(path.join(packageRoot, "Package.swift"), now, now);
}

export function compileBytecode(root: string, bundle: string): void {
  const output = bytecodeFile(bundle);
  const partial = `${output}.partial`;
  execFileSync(hermesc(root), [...flags, `-out=${partial}`, bundle], {
    stdio: "inherit",
  });
  renameSync(`${partial}.map`, `${output}.map`);
  renameSync(partial, output);
}

export async function compileModule(
  root: string,
  source: string,
): Promise<{ bytecode: string; map: string }> {
  const folder = await mkdtemp(path.join(tmpdir(), "sveltenative-hermes-"));
  try {
    const input = path.join(folder, "module.js");
    const output = path.join(folder, "module.hbc");
    await writeFile(input, source.replaceAll(/^\/\/# sourceURL=.*$/gm, ""));
    await promisify(execFile)(hermesc(root), [
      ...flags,
      `-out=${output}`,
      input,
    ]);
    const bytecode = await readFile(output);
    return {
      bytecode: bytecode.toString("base64"),
      map: await readFile(`${output}.map`, "utf8"),
    };
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

const asyncGenerator = /\basync\s*(?:function\s*)?\*|\bfor\s+await\b/;

export async function lowerAsyncGenerators(
  code: string,
  id: string,
): ReturnType<typeof transformWithOxc> {
  const file = id.split("?", 1)[0] ?? id;
  return transformWithOxc(code, file, {
    lang: file.endsWith(".svelte") ? "js" : undefined,
    target: "es2017",
    sourcemap: true,
  });
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === "object";
}

function hasVFlag(node: Record<string, unknown>): boolean {
  if (node.type === "Literal")
    return (
      isObject(node.regex) &&
      typeof node.regex.flags === "string" &&
      node.regex.flags.includes("v")
    );
  if (node.type !== "NewExpression" && node.type !== "CallExpression")
    return false;
  const { callee } = node;
  const flagsArgument = Array.isArray(node.arguments)
    ? (node.arguments as Array<unknown>)[1]
    : undefined;
  return (
    isObject(callee) &&
    callee.type === "Identifier" &&
    callee.name === "RegExp" &&
    isObject(flagsArgument) &&
    flagsArgument.type === "Literal" &&
    typeof flagsArgument.value === "string" &&
    flagsArgument.value.includes("v")
  );
}

function vFlagOffsets(
  value: unknown,
  offsets: Array<number> = [],
): Array<number> {
  if (!isObject(value)) return offsets;
  if (hasVFlag(value) && typeof value.start === "number")
    offsets.push(value.start);
  for (const child of Object.values(value)) vFlagOffsets(child, offsets);
  return offsets;
}

const vFlagCandidate = /\/[dgimsuy]*v[dgimsuy]*(?![\w$])|\bRegExp\s*\(/;

export function vFlagCheck(): Plugin {
  return {
    name: "sveltenative:hermes-v-flag",
    transform: {
      order: "post",
      filter: { code: vFlagCandidate },
      handler(code, id) {
        let offsets: Array<number>;
        try {
          offsets = vFlagOffsets(this.parse(code)).toSorted((a, b) => a - b);
        } catch {
          return;
        }
        if (offsets.length === 0) return;
        const file = id.split("?", 1)[0] ?? id;
        const { names, sources, mappings } = this.getCombinedSourcemap();
        const map = new TraceMap(
          { version: 3, file, names, sources, mappings },
          file,
        );
        const locations = offsets.map((offset) => {
          const before = code.slice(0, offset).split("\n");
          const original = originalPositionFor(map, {
            line: before.length,
            column: before.at(-1)?.length ?? 0,
          });
          return original.source == null
            ? { file, line: before.length, column: before.at(-1)?.length ?? 0 }
            : {
                file: original.source,
                line: original.line,
                column: original.column,
              };
        });
        this.error({
          message: `svelteNative(): Hermes doesn't support the RegExp v flag. Rewrite these regular expressions without it:\n${locations
            .map(
              (location) =>
                `  ${location.file}:${String(location.line)}:${String(location.column + 1)}`,
            )
            .join("\n")}`,
          loc: locations[0],
        });
      },
    },
  };
}

export function asyncGeneratorLowering(): Plugin {
  return {
    name: "sveltenative:hermes-async-generators",
    transform: {
      filter: { code: asyncGenerator },
      handler: lowerAsyncGenerators,
    },
  };
}
