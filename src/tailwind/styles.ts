import type { SourceMap } from "magic-string";
import type { Plugin } from "vite";
import MagicString from "magic-string";
import type { Rule } from "./runtime.ts";
import { parseDeclarations } from "./css-declarations.ts";
import { styleRules } from "./css-rules.ts";
import { hasNativeStyle } from "./native-style.ts";
import { styleKey } from "./runtime.ts";
import { compileStylesheet } from "./stylesheet.ts";

const CSS_IMPORT = /import\s*["']([^"']+\?svelte&type=style&lang\.css)["'];?/;
const TAG =
  /<([a-z][\w:.-]*)((?:\s(?:[^>"'{]|"[^"]*"|'[^']*'|\{(?:[^{}]|\{[^{}]*\})*\})*)?)>/gi;
const ATTRIBUTE =
  /\s(?:style(?::[\w-]+|\s*=\s*(?:"([^"]*)"|'([^']*)'|\{))|\{\s*style\s*\})/g;

export function styleUsage(source: string): {
  fixed: Array<string>;
  dynamic: boolean;
} {
  const markup = source.replaceAll(
    /<(script|style)\b[^>]*>[\s\S]*?<\/\1>/g,
    "",
  );
  const fixed: Array<string> = [];
  let isDynamic = false;
  for (const [, tag = "", attributes = ""] of markup.matchAll(TAG)) {
    if (hasNativeStyle(tag)) continue;
    for (const [, double, single] of attributes.matchAll(ATTRIBUTE)) {
      const value = double ?? single;
      if (value != null && !value.includes("{")) fixed.push(value);
      else isDynamic = true;
    }
  }
  return { fixed, dynamic: isDynamic };
}

function isComponent(id: string): boolean {
  return id.endsWith(".svelte") && !id.includes("\0");
}

function isDependency(file: string): boolean {
  return file.includes("/node_modules/");
}

function cssOf(meta: unknown): string {
  if (typeof meta !== "object" || meta == null || !("svelte" in meta))
    return "";
  const { svelte } = meta;
  if (typeof svelte !== "object" || svelte == null || !("css" in svelte))
    return "";
  const { css } = svelte;
  return typeof css === "object" &&
    css != null &&
    "code" in css &&
    typeof css.code === "string"
    ? css.code
    : "";
}

export function fixedStyle(text: string): ReturnType<typeof styleRules> {
  return styleRules(parseDeclarations(text), { order: 0 });
}

function inlineRules(
  fixed: Array<string>,
  warn: (message: string) => void,
): Record<string, Array<Rule>> {
  const compiled: Record<string, Array<Rule>> = {};
  for (const text of fixed) {
    const { rules, problems } = fixedStyle(text);
    compiled[styleKey(text)] = rules;
    for (const { declaration, reason } of problems)
      warn(`"${declaration}" isn't supported by Svelte Native: ${reason}.`);
  }
  return compiled;
}

export function compileComponent({
  code,
  id,
  usage,
  css,
  warn: report,
}: {
  code: string;
  id: string;
  usage: ReturnType<typeof styleUsage> | undefined;
  css: string;
  warn: (message: string) => void;
}): { code: string; map: SourceMap } | undefined {
  const warn = (message: string): void => {
    if (!isDependency(id)) report(message);
  };
  const output = new MagicString(code);
  const lines: Array<string> = [];
  const imported = CSS_IMPORT.exec(code);
  if (imported != null) {
    output.remove(imported.index, imported.index + imported[0].length);
    const { tokens, warnings } = compileStylesheet(css, id);
    for (const warning of warnings) warn(warning);
    lines.push(
      `registerStyles(${JSON.stringify(id)}, ${JSON.stringify(tokens)});`,
    );
  }
  if (usage != null && usage.fixed.length > 0)
    lines.push(
      `registerInlineStyles(${JSON.stringify(inlineRules(usage.fixed, (message) => warn(`${message} (${id})`)))});`,
    );
  if (lines.length > 0)
    lines.unshift(
      `import { registerInlineStyles, registerStyles } from "@sveltenative/core/renderer";`,
    );
  if (usage?.dynamic === true) lines.push(`import "@sveltenative/core/style";`);
  if (lines.length === 0) return;
  output.prepend(`${lines.join("\n")}\n`);
  return {
    code: output.toString(),
    map: output.generateMap({ hires: "boundary" }),
  };
}

export function styles(): Array<Plugin> {
  const usages = new Map<string, ReturnType<typeof styleUsage>>();
  return [
    {
      name: "sveltenative:styles",
      enforce: "pre",
      transform(code, id) {
        if (isComponent(id)) usages.set(id, styleUsage(code));
      },
    },
    {
      name: "sveltenative:styles-post",
      enforce: "post",
      transform(code, id) {
        if (!isComponent(id)) return;
        return compileComponent({
          code,
          id,
          usage: usages.get(id),
          css: cssOf(this.getModuleInfo(id)?.meta),
          warn: (message) => {
            this.warn(message);
          },
        });
      },
    },
  ];
}
