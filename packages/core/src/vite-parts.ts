import type { Plugin } from "vite";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build, normalizePath } from "vite";
import { PARTS_GLOBAL, PARTS_PATH } from "./web/part-loader.ts";

const EXT = path.extname(import.meta.filename);
const source = (file: string): string =>
  normalizePath(fileURLToPath(new URL(`${file}${EXT}`, import.meta.url)));
const PARTS_MODULE = source("web/parts");
const LOADER = source("web/part-loader");
const PART_NAMES = ["eventsource", "streams"];
const ENTRY = "\0sveltenative:part";
const STUB = `export { isPartLoaded, part, whenPartLoads } from ${JSON.stringify(LOADER)};`;

async function buildPart(
  name: string,
  target: string,
  plugins: Array<Plugin>,
): Promise<string> {
  const entry = `import * as part from ${JSON.stringify(source(`web/parts/${name}`))};\n(globalThis.${PARTS_GLOBAL} ??= {})[${JSON.stringify(name)}] = part;`;
  const output = await build({
    configFile: false,
    logLevel: "silent",
    plugins: [
      ...plugins,
      {
        name: "sveltenative:part-entry",
        resolveId: (id) => (id === ENTRY ? id : null),
        load: (id) => (id === ENTRY ? entry : null),
      },
    ],
    build: {
      write: false,
      target,
      minify: true,
      rolldownOptions: {
        input: ENTRY,
        output: { format: "iife", strict: true, codeSplitting: false },
      },
    },
  });
  const result = Array.isArray(output) ? output[0] : output;
  const chunk = result != null && "output" in result ? result.output[0] : null;
  if (chunk == null) throw new Error(`the ${name} part did not build`);
  return chunk.code;
}

export function lazyParts(target: string, plugins: Array<Plugin> = []): Plugin {
  let isLoaded = false;
  return {
    name: "sveltenative:lazy-parts",
    apply: "build",
    buildStart() {
      isLoaded = false;
    },
    load(id) {
      if (id !== PARTS_MODULE) return null;
      isLoaded = true;
      return STUB;
    },
    async generateBundle() {
      if (!isLoaded) return;
      for (const name of PART_NAMES)
        this.emitFile({
          type: "asset",
          fileName: `${PARTS_PATH.slice(1)}${name}.js`,
          source: await buildPart(name, target, plugins),
        });
    },
  };
}

export function lazyPartsModule(): Plugin {
  return {
    name: "sveltenative:lazy-parts-module",
    load: (id) => (id === PARTS_MODULE ? STUB : null),
  };
}
