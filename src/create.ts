import type { Readable, Writable } from "node:stream";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import process from "node:process";
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";

type Manifest = {
  version: string;
  peerDependencies: Record<string, string>;
  devDependencies: Record<string, string>;
};

const root = path.resolve(import.meta.dirname, "..");

const tools = [
  "@sveltejs/mcp",
  "@sveltejs/vite-plugin-svelte",
  "eslint",
  "eslint-plugin-svelte",
  "svelte-check",
  "typescript",
  "typescript-eslint",
  "vite",
];

function manifest(): Manifest {
  return JSON.parse(
    readFileSync(path.join(root, "package.json"), "utf8"),
  ) as Manifest;
}

export function range(version: string): string {
  return /^\d/.test(version) ? `^${version}` : version;
}

const folded: Readonly<Record<string, string>> = {
  ı: "i",
  ß: "ss",
  æ: "ae",
  Æ: "Ae",
  œ: "oe",
  Œ: "Oe",
  ø: "o",
  Ø: "O",
  đ: "d",
  Đ: "D",
  ð: "d",
  Ð: "D",
  ł: "l",
  Ł: "L",
  þ: "th",
  Þ: "Th",
};

function ascii(text: string): string {
  let result = "";
  for (const character of text.normalize("NFKD"))
    result += folded[character] ?? character;
  return result.replaceAll(/\p{M}/gu, "");
}

function words(text: string): Array<string> {
  return text.split(/[^\p{L}\p{N}]+/u).filter((word) => word !== "");
}

function pascal(parts: Array<string>): string {
  const first = parts.findIndex((word) => /^\p{L}/u.test(word));
  const ordered =
    first <= 0 ? parts : [...parts.slice(first), ...parts.slice(0, first)];
  let result = "";
  for (const word of ordered) {
    const [head = "", ...rest] = word;
    result += head.toUpperCase() + rest.join("");
  }
  return result;
}

const bundlePattern = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;

function invalidBundleID(id: string): string {
  return `"${id}" isn't a valid bundle ID. Use letters, numbers, and hyphens in two or more parts separated by periods, such as com.example.myapp.`;
}

export function names(
  directory: string,
  name?: string,
): { app: string; displayName: string; packageName: string; bundleID: string } {
  const base = path.basename(path.resolve(directory));
  const source = name ?? base;
  const target = pascal(
    words(ascii(source))
      .map((word) => word.replaceAll(/[^a-z0-9]/gi, ""))
      .filter((word) => word !== ""),
  );
  const app = target === "" || /^\d/.test(target) ? `App${target}` : target;
  const title = pascal(words(base));
  const displayName = name ?? (title === "" ? app : title);
  const slug = ascii(base)
    .toLowerCase()
    .replaceAll(/[^a-z0-9._~-]+/g, "-")
    .replace(/^[._-]+/, "")
    .replace(/-+$/, "");
  const packageName = slug === "" ? app.toLowerCase() : slug;
  return {
    app,
    displayName,
    packageName,
    bundleID: `com.example.${app.toLowerCase()}`,
  };
}

const escapes: Readonly<Record<string, (text: string) => string>> = {
  ".plist": (text) =>
    text
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;"),
  ".yml": (text) => JSON.stringify(text).slice(1, -1),
  ".svelte": (text) =>
    text
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll('"', "&quot;")
      .replaceAll("{", "&#123;")
      .replaceAll("}", "&#125;"),
};

const skipped = new Set(["_layouts", "_tests", "project.yml"]);

const renamed: Readonly<Record<string, string>> = {
  _gitignore: ".gitignore",
  _github: ".github",
  "_mcp.json": ".mcp.json",
  _vscode: ".vscode",
};

function copy(
  source: string,
  target: string,
  replace: (text: string, file: string) => string,
): void {
  mkdirSync(target, { recursive: true });
  const entries = readdirSync(source, { withFileTypes: true });
  for (const entry of entries) {
    if (skipped.has(entry.name)) continue;
    const name = replace(renamed[entry.name] ?? entry.name, "");
    const from = path.join(source, entry.name);
    const to = path.join(target, name);
    if (entry.isDirectory()) copy(from, to, replace);
    else if (name.endsWith(".png")) copyFileSync(from, to);
    else writeFileSync(to, replace(readFileSync(from, "utf8"), name));
  }
}

const layouts = ["stack", "tabs", "split"] as const;

type Layout = (typeof layouts)[number];

const managers = {
  npm: { run: "npm run", test: "npm test", setup: "" },
  pnpm: { run: "pnpm", test: "pnpm test", setup: "pnpm/action-setup@v6" },
  yarn: { run: "yarn", test: "yarn test", setup: "" },
  bun: { run: "bun run", test: "bun run test", setup: "oven-sh/setup-bun@v2" },
} as const;

type PackageManager = { name: keyof typeof managers; version?: string };

export function packageManager(agent = ""): PackageManager {
  const [name = "", version] = (agent.split(" ", 1)[0] ?? "").split("/", 2);
  const found = (["pnpm", "yarn", "bun"] as const).find(
    (candidate) => candidate === name,
  );
  if (found == null) return { name: "npm" };
  return {
    name: found,
    version: version != null && /^\d/.test(version) ? version : undefined,
  };
}

export function commands({ name, version }: PackageManager): {
  install: string;
  frozen: string;
  run: string;
  test: string;
  setup: string;
} {
  const frozen = {
    npm: "npm ci",
    pnpm: "pnpm install --frozen-lockfile",
    yarn:
      version?.startsWith("1.") === true
        ? "yarn install --frozen-lockfile"
        : "yarn install --immutable",
    bun: "bun install --frozen-lockfile",
  }[name];
  const { setup, ...rest } = managers[name];
  return {
    install: `${name} install`,
    frozen,
    ...rest,
    setup:
      name === "yarn"
        ? "      - run: corepack enable\n"
        : setup === ""
          ? ""
          : `      - uses: ${setup}\n`,
  };
}

export function placeholders({
  app,
  displayName,
  bundleID,
  manager,
}: {
  app: string;
  displayName: string;
  bundleID: string;
  manager: PackageManager;
}): (text: string, file: string) => string {
  const { install, frozen, run, setup } = commands(manager);
  const replacements: Array<[string, string]> = [
    ["      - __SETUP__\n", setup],
    ["__APP_NAME__", app],
    ["__URL_SCHEME__", app.toLowerCase()],
    ["__BUNDLE_ID__", bundleID],
    ["__INSTALL__", install],
    ["__FROZEN_INSTALL__", frozen],
    ["__RUN__", run],
  ];
  return (text, file) => {
    const escape = escapes[path.extname(file)] ?? ((value: string) => value);
    let result = text.split("__DISPLAY_NAME__").join(escape(displayName));
    for (const [placeholder, value] of replacements)
      result = result.split(placeholder).join(value);
    return result;
  };
}

export function create(
  directory: string,
  {
    name,
    bundleID: requestedBundleID,
    layout = "stack",
    hasTests = false,
    manager = { name: "npm" },
  }: {
    name?: string;
    bundleID?: string;
    layout?: Layout;
    hasTests?: boolean;
    manager?: PackageManager;
  } = {},
): { app: string; displayName: string; target: string } {
  const target = path.resolve(directory);
  if (existsSync(target) && readdirSync(target).length > 0) {
    throw new Error(`${directory} isn't empty. Pick a new folder for the app.`);
  }
  if (requestedBundleID != null && !bundlePattern.test(requestedBundleID)) {
    throw new Error(invalidBundleID(requestedBundleID));
  }
  const { version, peerDependencies, devDependencies } = manifest();
  const names_ = names(directory, name);
  const { app, displayName, packageName } = names_;
  const bundleID = requestedBundleID ?? names_.bundleID;
  const replace = placeholders({ app, displayName, bundleID, manager });
  const template = path.join(root, "template");
  copy(template, target, replace);
  const override = (from: string, to: string): void => {
    const file = path.join(template, "_layouts", from);
    if (existsSync(file))
      writeFileSync(
        path.join(target, "src", to),
        replace(readFileSync(file, "utf8"), to),
      );
  };
  override(`${layout}.svelte`, "App.svelte");
  if (hasTests) {
    copy(path.join(template, "_tests"), target, replace);
    override(`${layout}.test.ts`, "App.test.ts");
  }
  const dependencies: Record<string, string> = {
    "@sveltenative/cli": `^${version}`,
    "@sveltenative/core": `^${version}`,
    svelte: peerDependencies.svelte ?? "~5.60.0",
  };
  const toolNames = hasTests ? [...tools, "vitest"] : tools;
  for (const tool of toolNames) {
    const toolVersion = devDependencies[tool];
    if (toolVersion != null) dependencies[tool] = range(toolVersion);
  }
  const sorted = Object.fromEntries(
    Object.entries(dependencies).toSorted(([a], [b]) => a.localeCompare(b)),
  );
  const pkg = {
    name: packageName,
    private: true,
    type: "module",
    scripts: {
      dev: "vite",
      serve: "vite --host",
      build: "vite build",
      check: "sveltenative sync && svelte-check",
      lint: "eslint .",
      ...(hasTests && { test: "vitest run" }),
      verify: `sveltenative sync && svelte-check && eslint .${hasTests ? " && vitest run" : ""}`,
      ios: "sveltenative ios",
    },
    engines: { node: ">=22.12" },
    ...(manager.name !== "npm" &&
      manager.version != null && {
        packageManager: `${manager.name}@${manager.version}`,
      }),
    devDependencies: sorted,
  };
  writeFileSync(
    path.join(target, "package.json"),
    `${JSON.stringify(pkg, null, 2)}\n`,
  );
  return { app, displayName, target };
}

const createUsage = `Usage: sveltenative create [folder] [options]

Creates a Svelte app with an Xcode project in the folder, my-app by default.

Options:
  --name <name>       The app's name on the home screen. Defaults to a name made from the folder's.
  --bundle-id <id>    The bundle ID, such as com.example.myapp. Defaults to com.example followed by the app name in lowercase.
  --layout <layout>   The root layout: stack, tabs, or split. Defaults to stack.
  --tests             Adds Vitest and an example test.
  -h, --help          Shows these options.`;

const usage = `Usage: sveltenative create [folder] [options]
       sveltenative sync
       sveltenative ios [--simulator <name or UDID>] [--route <path>] [--release]
       sveltenative doctor
       sveltenative fix <file>...
       sveltenative mcp
       sveltenative --version

Run sveltenative create --help or sveltenative ios --help to see their options.`;

function parseCreate(args: Array<string>): {
  directory?: string;
  name?: string;
  bundleID?: string;
  layout?: Layout;
  hasTests?: boolean;
  isHelp: boolean;
} {
  let parsed;
  try {
    parsed = parseArgs({
      args,
      allowPositionals: true,
      strict: true,
      options: {
        name: { type: "string" },
        "bundle-id": { type: "string" },
        layout: { type: "string" },
        tests: { type: "boolean" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const unknown = /^Unknown option '([^']+)'/.exec(message);
    throw new Error(
      unknown == null
        ? `${message} Run sveltenative create --help to see its options.`
        : `sveltenative create doesn't have a ${unknown[1] ?? ""} option. Run sveltenative create --help to see its options.`,
      { cause: error },
    );
  }
  const { values, positionals } = parsed;
  if (positionals.length > 1)
    throw new Error(
      `sveltenative create takes one folder, but got ${String(positionals.length)}: ${positionals.join(", ")}.`,
    );
  const layout = layouts.find((candidate) => candidate === values.layout);
  if (layout == null && values.layout != null)
    throw new Error(
      `The layout must be stack, tabs, or split, not "${values.layout}".`,
    );
  return {
    directory: positionals[0],
    name: values.name,
    bundleID: values["bundle-id"],
    layout,
    hasTests: values.tests,
    isHelp: values.help === true,
  };
}

function report(
  output: Writable,
  { displayName }: { displayName: string },
  directory: string,
  {
    hasTests = false,
    manager,
  }: { hasTests?: boolean; manager: PackageManager },
): void {
  const { install, run, test } = commands(manager);
  const lines = [
    `Created ${displayName} in ${directory}.`,
    "",
    "Next steps:",
    `  cd ${directory}`,
    `  ${install}`,
    `  ${run} ios`,
    "",
    `Run ${run} dev while you work, and the simulator reloads when you save.`,
    ...(hasTests ? [`Run ${test} to run the tests.`] : []),
  ];
  output.write(`${lines.join("\n")}\n`);
}

async function ask(
  lines: AsyncIterator<string, undefined>,
  output: Writable,
  question: string,
  answer: (text: string) => string | undefined,
  retry: (text: string) => string = () => "",
): Promise<string> {
  output.write(question);
  for (;;) {
    const line = await lines.next();
    if (line.done === true)
      throw new Error("The terminal closed before the app was created.");
    const text = line.value.trim();
    const result = answer(text);
    if (result != null) return result;
    output.write(`${retry(text)}\n${question}`);
  }
}

type Terminal = {
  input: Readable;
  output: Writable;
  isInteractive: boolean;
  agent?: string;
};

function processTerminal(): Terminal {
  return {
    input: process.stdin,
    output: process.stdout,
    isInteractive: process.stdin.isTTY,
    agent: process.env.npm_config_user_agent,
  };
}

async function start(
  args: Array<string>,
  { input, output, isInteractive, agent }: Terminal,
): Promise<void> {
  const manager = packageManager(agent);
  await attempt(async () => {
    const options = parseCreate(args);
    if (options.isHelp) {
      output.write(`${createUsage}\n`);
      return;
    }
    if (!isInteractive) {
      const directory = options.directory ?? "my-app";
      report(output, create(directory, { ...options, manager }), directory, {
        ...options,
        manager,
      });
      return;
    }
    const reader = createInterface({ input, terminal: false });
    const lines: AsyncIterator<string, undefined> =
      reader[Symbol.asyncIterator]();
    try {
      const directory =
        options.directory ??
        (await ask(lines, output, "Folder for the app (my-app): ", (text) =>
          text === "" ? "my-app" : text,
        ));
      const derived = names(directory);
      const name =
        options.name ??
        (await ask(
          lines,
          output,
          `App name (${derived.displayName}): `,
          (text) => (text === "" ? derived.displayName : text),
        ));
      const fallback = names(directory, name).bundleID;
      const bundleID =
        options.bundleID ??
        (await ask(
          lines,
          output,
          `Bundle ID (${fallback}): `,
          (text) => {
            const id = text === "" ? fallback : text;
            return bundlePattern.test(id) ? id : undefined;
          },
          (text) => invalidBundleID(text),
        ));
      const layout =
        options.layout ??
        layouts[
          Number(
            await ask(
              lines,
              output,
              "Root layout\n  1. Navigation stack\n  2. Tabs\n  3. Split view\nChoose one (1): ",
              (text) =>
                ["", "1", "2", "3"].includes(text)
                  ? String(Math.max(Number(text) - 1, 0))
                  : undefined,
              () => "Enter 1, 2, or 3.",
            ),
          )
        ];
      const hasTests =
        options.hasTests ??
        (await ask(
          lines,
          output,
          "Add Vitest with an example test? (y/N): ",
          (text) => {
            const reply = text.toLowerCase();
            if (["", "n", "no"].includes(reply)) return "n";
            return ["y", "yes"].includes(reply) ? "y" : undefined;
          },
          () => "Enter y or n.",
        )) === "y";
      report(
        output,
        create(directory, { name, bundleID, layout, hasTests, manager }),
        directory,
        { hasTests, manager },
      );
    } finally {
      reader.close();
    }
  });
}

async function attempt(work: () => Promise<void> | void): Promise<void> {
  try {
    await work();
  } catch (error) {
    console.warn(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

export async function run(
  args: Array<string>,
  terminal: Terminal = processTerminal(),
): Promise<void> {
  const { output } = terminal;
  const [command] = args;
  if (command === "--version" || command === "-v") {
    output.write(`${manifest().version}\n`);
    return;
  }
  if (command === "--help" || command === "-h") {
    output.write(`${usage}\n`);
    return;
  }
  if (command === "sync") {
    await attempt(async () => {
      const { sync } = await import("./sync.ts");
      await sync();
    });
    return;
  }
  if (command === "ios") {
    await attempt(async () => {
      const { ios } = await import("./ios.ts");
      await ios(args.slice(1));
    });
    return;
  }
  if (command === "doctor") {
    await attempt(async () => {
      const { doctor } = await import("./doctor.ts");
      const { isHealthy } = await doctor();
      if (!isHealthy) process.exitCode = 1;
    });
    return;
  }
  if (command === "fix") {
    await attempt(async () => {
      const { fix } = await import("./autofix.ts");
      if ((await fix(args.slice(1), output)) > 0) process.exitCode = 1;
    });
    return;
  }
  if (command === "mcp") {
    const { serve } = await import("./mcp.ts");
    await serve({ version: manifest().version, output });
    return;
  }
  if (command !== "create") {
    console.warn(usage);
    process.exitCode = 1;
    return;
  }
  await start(args.slice(1), terminal);
}
