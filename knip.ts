import type { KnipConfig } from "knip";
import { parse } from "svelte/compiler";

type Span = { start: number; end: number };

function span(node: object): Span {
  return node as Span;
}

function scripts(source: string): string {
  const { module, instance } = parse(source, { modern: true });
  const parts: Array<string> = [];
  if (module != null) {
    const { start, end } = span(module.content);
    parts.push(source.slice(start, end));
  }
  if (instance != null) {
    let { start } = span(instance.content);
    let code = "";
    for (const node of instance.content.body)
      if (node.type === "ExportNamedDeclaration" && node.declaration != null) {
        code += source.slice(start, span(node).start);
        start = span(node.declaration).start;
      }
    parts.push(code + source.slice(start, span(instance.content).end));
  }
  return parts.join("\n");
}

export default {
  workspaces: {
    ".": {
      entry: ["scripts/*.ts", "documentation/docs/**/examples/*.svelte"],
      ignoreDependencies: ["@sveltejs/package", "@sveltenative/ui"],
    },
    "apps/kit": {
      entry: [
        "src/routes/**/+*.{ts,svelte}",
        "src/hooks.{client,server}.ts",
        "src/params.ts",
      ],
      ignoreUnresolved: [/^\$app\//],
    },
    "apps/lab": {
      ignoreDependencies: ["@sveltenative/ui"],
      ignoreIssues: { "src/lib/components/ui/**": ["exports"] },
    },
    "packages/cli": {
      entry: ["test/fixtures/**/main.js"],
      ignoreDependencies: ["@sveltenative/android", "@sveltenative/ios"],
    },
    "packages/core": {
      entry: [
        "test/fixtures/**/main.ts",
        "test/fixtures/{configured,inline}/**/*.{js,svelte}",
        "src/dev/{client,device,driver,remote}.ts",
        "src/kit/{start,svelte,vite-client}.ts",
        "src/web/globals.ts",
        "src/web/worker-runtime.ts",
        "src/headless-worker.ts",
        "src/headless-runtime.ts",
        "src/intl.ts",
        "test/fixtures/workers/*",
      ],
      ignoreDependencies: [/^@formatjs\//, "@sveltejs/kit"],
    },
    "tools/oracle": {
      ignoreDependencies: [/^@webref\//, "@mdn/browser-compat-data"],
    },
    "packages/create": {
      ignore: ["template/**"],
      ignoreDependencies: [
        "@sveltejs/adapter-node",
        "@sveltejs/kit",
        "@tailwindcss/vite",
        "bits-ui",
        "svelte",
        "svelte-check",
        "tailwindcss",
        "vite",
      ],
    },
  },
  ignoreBinaries: ["cbindgen", "rustc", "rustfmt", "rustup", "sips"],
  compilers: { svelte: scripts },
} satisfies KnipConfig;
