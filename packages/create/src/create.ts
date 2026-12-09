import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import process from "node:process";

export const OPTIONS = {
  kit: { type: "boolean", default: false },
  tailwind: { type: "boolean", default: false },
  ui: { type: "boolean", default: false },
} as const;

export const FLAGS: Record<keyof typeof OPTIONS, { summary: string }> = {
  kit: { summary: "Creates a SvelteKit app instead of a plain Svelte app." },
  tailwind: { summary: "Adds Tailwind CSS." },
  ui: {
    summary:
      "Adds `@sveltenative/ui`, which draws Bits UI components with native controls.",
  },
};

type Options = { [Flag in keyof typeof OPTIONS]: boolean };
type File = string | { from: string };

const root = path.resolve(import.meta.dirname, "..");
const template = path.join(root, "template");
const repo = path.resolve(root, "..", "..");
const isLinked = existsSync(path.join(repo, "crates", "core"));
const manifest = JSON.parse(
  readFileSync(path.join(root, "package.json"), "utf8"),
) as { version: string; devDependencies: Record<string, string> };

function installed(name: string): string | null {
  const file = path.join(root, "node_modules", name, "package.json");
  if (!isLinked || !existsSync(file)) return null;
  return (JSON.parse(readFileSync(file, "utf8")) as { version: string })
    .version;
}

function version(name: string): string {
  if (name.startsWith("@sveltenative/"))
    return isLinked
      ? `link:${path.join(repo, "packages", name.slice("@sveltenative/".length))}`
      : `^${manifest.version}`;
  const found = installed(name) ?? manifest.devDependencies[name];
  if (found == null) throw new Error(`no version for ${name}`);
  return found;
}

function dependencies(names: Array<string>): Record<string, string> {
  return Object.fromEntries(
    names
      .toSorted((a, b) => a.localeCompare(b))
      .map((name) => [name, version(name)]),
  );
}

function slug(name: string): string {
  return name.toLowerCase().replaceAll(/[^a-z0-9]/g, "");
}

function packageJson(name: string, { kit, tailwind, ui }: Options): string {
  const runtime = ["@sveltenative/core", "svelte"];
  const tools = [
    "@sveltenative/cli",
    "@types/node",
    "svelte-check",
    "typescript",
    "vite",
  ];
  if (ui) runtime.push("@sveltenative/ui", "bits-ui");
  if (kit) tools.push("@sveltejs/kit", "@sveltejs/adapter-node");
  if (tailwind) tools.push("tailwindcss", "@tailwindcss/vite");
  return `${JSON.stringify(
    {
      name,
      type: "module",
      version: "0.1.0",
      private: true,
      scripts: {
        dev: "sveltenative dev",
        "dev:ios": "sveltenative dev --ios",
        "dev:android": "sveltenative dev --android",
        build: "vite build",
        "build:ios": "sveltenative build ios",
        "build:android": "sveltenative build android",
        check: kit ? "svelte-kit sync && svelte-check" : "svelte-check",
      },
      dependencies: dependencies(runtime),
      devDependencies: dependencies(tools),
    },
    null,
    2,
  )}\n`;
}

function viteConfig(name: string, { kit, tailwind }: Options): string {
  const app = `{ name: ${JSON.stringify(name)}, id: ${JSON.stringify(`com.example.${slug(name) || "app"}`)}${kit ? `, origin: "https://example.com"` : ""} }`;
  const imports = [
    ...(kit ? ['import adapter from "@sveltejs/adapter-node";'] : []),
    kit
      ? 'import { sveltekitNative } from "@sveltenative/core/kit";'
      : 'import { sveltenative } from "@sveltenative/core/vite";',
    ...(tailwind ? ['import tailwindcss from "@tailwindcss/vite";'] : []),
    'import { defineConfig } from "vite";',
  ];
  const plugin = kit
    ? `sveltekitNative({ adapter: adapter() }, { app: ${app} })`
    : `...sveltenative({ app: ${app} })`;
  return `${imports.join("\n")}\n\nexport default defineConfig({\n  plugins: [${tailwind ? "tailwindcss(), " : ""}${plugin}],\n});\n`;
}

const TSCONFIG = {
  compilerOptions: {
    target: "ES2024",
    module: "ESNext",
    moduleResolution: "bundler",
    lib: ["ES2024", "DOM"],
    types: ["node", "vite/client"],
    strict: true,
    verbatimModuleSyntax: true,
    allowImportingTsExtensions: true,
    noEmit: true,
    skipLibCheck: true,
    isolatedModules: true,
  },
  include: ["src", "vite.config.ts"],
};

function files(name: string, options: Options): Record<string, File> {
  const page = { from: options.ui ? "page-ui.svelte" : "page.svelte" };
  const shared = {
    ".gitignore":
      "node_modules/\ndist/\nbuild/\n.svelte-kit/\n.sveltenative/\n",
    "package.json": packageJson(name, options),
    "vite.config.ts": viteConfig(name, options),
    ...(options.tailwind && { "src/app.css": { from: "app.css" } }),
  };
  if (options.kit)
    return {
      ...shared,
      "tsconfig.json": `${JSON.stringify({ extends: "$app/tsconfig", include: ["src", "*.ts"] }, null, 2)}\n`,
      "src/app.html": { from: "app.html" },
      "src/routes/+page.svelte": page,
      ...(options.tailwind && {
        "src/routes/+layout.svelte": { from: "layout.svelte" },
      }),
    };
  return {
    ...shared,
    "tsconfig.json": `${JSON.stringify(TSCONFIG, null, 2)}\n`,
    "index.html": readFileSync(
      path.join(template, "index.html"),
      "utf8",
    ).replace("%name%", () =>
      name.replaceAll("&", "&amp;").replaceAll("<", "&lt;"),
    ),
    "src/main.ts": `${options.tailwind ? 'import "./app.css";\n' : ""}import { start } from "@sveltenative/core";\nimport App from "./App.svelte";\n\nstart(App);\n`,
    "src/App.svelte": page,
  };
}

export function create(directory: string, options: Options): string {
  const target = path.resolve(directory);
  if (existsSync(target) && readdirSync(target).length > 0)
    throw new Error(`${target} is not empty`);
  const name = path.basename(target);
  const entries = Object.entries(files(name, options));
  for (const [file, content] of entries) {
    const destination = path.join(target, file);
    mkdirSync(path.dirname(destination), { recursive: true });
    if (typeof content === "string") writeFileSync(destination, content);
    else cpSync(path.join(template, content.from), destination);
  }
  const relative = path.relative(process.cwd(), target);
  return `Created ${target}\n\n  cd ${relative === "" ? "." : relative}\n  pnpm install\n  pnpm dev\n`;
}
