import type { Plugin } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { Features, transform } from "lightningcss";
import { fileURLToPath } from "node:url";

const STYLE = "\0sveltenative-style:";
const RENDERER = fileURLToPath(new URL("renderer.ts", import.meta.url));
const VIRTUAL_CSS = /import\s+"[^"]+\?svelte&type=style&lang\.css";?/;

export function lowerCss(code: string, filename: string): string {
  const result = transform({
    filename,
    code: new TextEncoder().encode(code),
    include: Features.Nesting | Features.MediaQueries,
    minify: false,
  });
  return new TextDecoder().decode(result.code);
}

function styles(): Plugin {
  return {
    name: "sveltenative:styles",
    enforce: "post",
    resolveId(id) {
      return id.startsWith(STYLE) ? id : null;
    },
    async load(id) {
      if (!id.startsWith(STYLE)) return null;
      const filename = id.slice(STYLE.length, -".js".length);
      const resolved = await this.resolve(filename);
      const meta = (
        this.getModuleInfo(filename) ?? this.getModuleInfo(resolved?.id ?? "")
      )?.meta as { svelte?: { css?: { code?: string } } } | undefined;
      const css = lowerCss(meta?.svelte?.css?.code ?? "", filename);
      return [
        `import { addStyle } from ${JSON.stringify(RENDERER)};`,
        `addStyle(${JSON.stringify(css)});`,
      ].join("\n");
    },
    transform(code, id) {
      if (!id.endsWith(".svelte")) return null;
      const match = VIRTUAL_CSS.exec(code);
      if (match == null) return null;
      const style = `import ${JSON.stringify(`${STYLE}${id.split("?", 1)[0] ?? id}.js`)};`;
      return (
        code.slice(0, match.index) +
        style +
        code.slice(match.index + match[0].length)
      );
    },
  };
}

export function sveltenative(): Array<Plugin> {
  return [
    ...svelte({
      compilerOptions: {
        experimental: { customRenderer: "@sveltenative/core/renderer" },
      },
      dynamicCompileOptions: () => ({ generate: "client" }),
    }),
    styles(),
    {
      name: "sveltenative:conditions",
      config() {
        return {
          resolve: {
            conditions: [
              "svelte-custom-renderer",
              "svelte",
              "module",
              "import",
              "default",
            ],
          },
          ssr: {
            resolve: {
              conditions: [
                "svelte-custom-renderer",
                "svelte",
                "import",
                "node",
                "default",
              ],
            },
          },
        };
      },
    },
  ];
}
