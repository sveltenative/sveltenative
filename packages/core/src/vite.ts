import type { Plugin } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { Features, transform } from "lightningcss";
import { fileURLToPath } from "node:url";

export type Target = "web" | "native";

const RENDERER = fileURLToPath(new URL("renderer.ts", import.meta.url));
const VIRTUAL_CSS = /import\s+"[^"]+\?svelte&type=style&lang\.css";?/;
const NATIVE_CONDITIONS = [
  "sveltenative",
  "svelte-custom-renderer",
  "svelte",
  "module",
  "import",
  "default",
];

export function lowerCss(code: string, filename: string): string {
  const result = transform({
    filename,
    code: new TextEncoder().encode(code),
    include: Features.Nesting | Features.MediaQueries,
    minify: false,
  });
  return new TextDecoder().decode(result.code);
}

type Compiled = {
  code: string;
  meta?: { svelte?: { css?: { code?: string } | null } };
};
type Handler = (this: unknown, ...args: Array<unknown>) => unknown;

function inlineStyles(plugin: Plugin): void {
  const hook = plugin.transform;
  if (
    hook == null ||
    typeof hook === "function" ||
    plugin.name !== "vite-plugin-svelte:compile"
  )
    return;
  const original = hook.handler as Handler;
  const handler: Handler = async function handler(
    this: unknown,
    ...args: Array<unknown>
  ) {
    const result = (await original.apply(this, args)) as
      | Compiled
      | null
      | undefined;
    const match = result == null ? null : VIRTUAL_CSS.exec(result.code);
    if (result == null || match == null) return result;
    const css = lowerCss(result.meta?.svelte?.css?.code ?? "", String(args[1]));
    const style = `import { addStyle as __sveltenative_addStyle } from ${JSON.stringify(RENDERER)}; __sveltenative_addStyle(${JSON.stringify(css)});`;
    return {
      ...result,
      code:
        result.code.slice(0, match.index) +
        style +
        result.code.slice(match.index + match[0].length),
    };
  };
  hook.handler = handler as typeof hook.handler;
}

function nativeTarget(): Plugin {
  return {
    name: "sveltenative:native",
    config(_, env) {
      return {
        resolve: { conditions: NATIVE_CONDITIONS },
        ssr: { resolve: { conditions: [...NATIVE_CONDITIONS, "node"] } },
        ...(env.command === "build" && {
          build: {
            outDir: "dist/native",
            target: "es2019",
            emptyOutDir: true,
            copyPublicDir: false,
            rolldownOptions: {
              input: "src/main.ts",
              output: {
                format: "iife",
                entryFileNames: "main.js",
                codeSplitting: false,
              },
            },
          },
        }),
      };
    },
  };
}

const NATIVE_MODES = new Set(["native", "test"]);

function only(plugins: Array<Plugin>, target: Target): Array<Plugin> {
  return plugins.map((plugin) => ({
    ...plugin,
    apply(config, env) {
      if (NATIVE_MODES.has(env.mode) !== (target === "native")) return false;
      const own = plugin.apply;
      if (own == null) return true;
      return typeof own === "string" ? own === env.command : own(config, env);
    },
  }));
}

export function sveltenative(): Array<Plugin> {
  const native = svelte({
    compilerOptions: {
      experimental: { customRenderer: "@sveltenative/core/renderer" },
    },
    dynamicCompileOptions: () => ({ generate: "client" }),
  });
  for (const plugin of native) inlineStyles(plugin);
  return [
    ...only(
      [
        ...svelte(),
        {
          name: "sveltenative:web",
          config: () => ({ build: { outDir: "dist/web" } }),
        },
      ],
      "web",
    ),
    ...only([...native, nativeTarget()], "native"),
  ];
}
