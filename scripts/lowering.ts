import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { buildClassTable } from "../src/tailwind/build.ts";
import { explainMarkup, globalSubjects } from "../src/tailwind/lower.ts";

const root = path.resolve(import.meta.dirname, "..");
const [source = "example/src", css = `${source}/app.css`] = process.argv
  .slice(2)
  .filter((argument) => argument !== "--dump");
const isDumped = process.argv.includes("--dump");
const { table } = await buildClassTable({
  root,
  css,
  sources: [source],
  fonts: {},
  tokens: true,
});
const files = globSync(`${source}/**/*.svelte`, { cwd: root }).toSorted(
  (a, b) => a.localeCompare(b),
);
const globals = files.flatMap((file) =>
  globalSubjects(readFileSync(path.join(root, file), "utf8")),
);
const reasons = new Map<string, number>();
let lowered = 0;
let boxes = 0;
for (const file of files) {
  const code = readFileSync(path.join(root, file), "utf8");
  for (const verdict of explainMarkup(code, table, file, globals)) {
    boxes += 1;
    if (verdict.reason == null) lowered += 1;
    else reasons.set(verdict.reason, (reasons.get(verdict.reason) ?? 0) + 1);
    if (!isDumped) continue;
    const line = code.slice(0, verdict.start).split("\n").length;
    const style = verdict.style == null ? "" : ` style="${verdict.style}"`;
    process.stdout.write(
      `${file}:${String(line)} <${verdict.name} class="${verdict.classes ?? ""}"${style}> ${verdict.reason ?? "lowered"}\n`,
    );
  }
}
const share = boxes === 0 ? 0 : (lowered / boxes) * 100;
process.stdout.write(
  `Lowered ${String(lowered)} of ${String(boxes)} boxes in ${source} (${share.toFixed(1)}%).\n`,
);
const ranked = [...reasons].toSorted((a, b) => b[1] - a[1]);
for (const [reason, count] of ranked)
  process.stdout.write(`${String(count).padStart(5)}  ${reason}\n`);
