import { writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { native, root } from "#oracle/css-probe";
import { phone, PHONE_ARGS } from "#oracle/phone";

const browser = await chromium.launch({ args: PHONE_ARGS });
const page = await browser.newPage(phone());
await page.setContent('<div style="color: rgb(1, 2, 3)"></div>');
const values = await page.evaluate(() => {
  const style = getComputedStyle(
    document.body.firstElementChild ?? document.body,
  );
  return [...style].map(
    (name) => [name, style.getPropertyValue(name)] as const,
  );
});
await browser.close();

const rows = values
  .filter(([name, value]) => !native.supports(name, value))
  .toSorted(([a], [b]) => (a < b ? -1 : 1))
  .map(
    ([name, value]) =>
      `    (${JSON.stringify(name)}, ${JSON.stringify(value.replaceAll("rgb(1, 2, 3)", "currentcolor"))}),`,
  );
const source = [
  "pub fn value(name: &str) -> Option<&'static str> {",
  "    INITIAL",
  "        .binary_search_by(|(known, _)| (*known).cmp(name))",
  "        .ok()",
  "        .map(|index| INITIAL[index].1)",
  "}",
  "",
  "const INITIAL: &[(&str, &str)] = &[",
  ...rows,
  "];",
  "",
].join("\n");
writeFileSync(path.join(root, "crates/core/src/initial.rs"), source);
