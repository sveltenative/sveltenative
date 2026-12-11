import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import {
  generateKotlin,
  generateSwift,
  parseSpec,
  pascal,
} from "#core/native/codegen";

const root = fileURLToPath(new URL("..", import.meta.url));
const out = process.argv[2] ?? root;
const sources = path.join(root, "packages/core/src/native");
const swift = path.join(out, "hosts/ios/Sources/SvelteNative/Specs");
const kotlin = path.join(
  out,
  "hosts/android/src/main/kotlin/dev/sveltenative/specs",
);

mkdirSync(swift, { recursive: true });
mkdirSync(kotlin, { recursive: true });
const names = readdirSync(sources).toSorted((a, b) => a.localeCompare(b));
for (const name of names) {
  if (!name.endsWith(".native.ts")) continue;
  const spec = parseSpec(
    path.join(sources, name),
    readFileSync(path.join(sources, name), "utf8"),
  );
  if (spec == null) continue;
  const type = `${pascal(spec.name)}Spec`;
  writeFileSync(
    path.join(swift, `${type}.swift`),
    generateSwift(spec, name).replace("import SvelteNative\n", ""),
  );
  writeFileSync(
    path.join(kotlin, `${type}.kt`),
    generateKotlin(spec, name).replaceAll(
      /^(?=(?:abstract |enum |data |sealed )?(?:class|interface|object) )/gm,
      "internal ",
    ),
  );
}
