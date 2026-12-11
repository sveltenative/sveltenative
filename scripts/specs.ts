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
const folders = ["native", "web"].map((folder) =>
  path.join(root, "packages/core/src", folder),
);
const swift = path.join(out, "hosts/ios/Sources/SvelteNative/Specs");
const kotlin = path.join(
  out,
  "hosts/android/src/main/kotlin/dev/sveltenative/specs",
);

mkdirSync(swift, { recursive: true });
mkdirSync(kotlin, { recursive: true });
const files = folders
  .flatMap((folder) =>
    readdirSync(folder)
      .filter((name) => name.endsWith(".native.ts"))
      .map((name) => path.join(folder, name)),
  )
  .toSorted((a, b) => a.localeCompare(b));
for (const file of files) {
  const name = path.basename(file);
  const spec = parseSpec(file, readFileSync(file, "utf8"));
  if (spec == null) continue;
  const type = `${pascal(spec.name)}Spec`;
  writeFileSync(
    path.join(swift, `${type}.swift`),
    generateSwift(spec, name).replace("import SvelteNative\n", ""),
  );
  writeFileSync(
    path.join(kotlin, `${type}.kt`),
    generateKotlin(spec, name)
      .replaceAll(
        /^(?=(?:abstract |enum |data |sealed |value )?(?:class|interface|object) )/gm,
        "internal ",
      )
      .replace("package dev.sveltenative.specs\n", (line) =>
        spec.view == null
          ? line
          : `${line}\nimport dev.sveltenative.${type.replace(/Spec$/, "View")}`,
      ),
  );
}
