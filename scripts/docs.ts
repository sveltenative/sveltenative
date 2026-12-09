import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import process from "node:process";
import { COMMANDS, FLAGS } from "#cli/commands";
import { DESCRIPTORS, UNSUPPORTED_CSS } from "#core/css-support";
import { OPERATIONS } from "#core/dev/protocol";
import { BINDINGS, HEAD_NO_OPS, NO_NATIVE_EFFECT } from "#core/special";

type MdnProperty = {
  syntax: string;
  status: string;
  groups: Array<string>;
  computed: string | Array<string>;
};
type MdnEntry = { syntax: string; status: string };
type Core = {
  query: (scope: number, selector: string) => Array<number> | null;
};
type Binding = {
  supports: (name: string, value: string) => boolean;
  Core: new () => Core;
};
type Probe = { label: string; value: string };

const root = path.resolve(import.meta.dirname, "..");
const reference = path.join(root, "documentation", "docs", "98-reference");
const require = createRequire(import.meta.url);
const native = require(
  `../crates/node/npm/${process.platform}-${process.arch}${process.platform === "linux" ? "-gnu" : ""}/sveltenative.node`,
) as Binding;
const properties = require("mdn-data/css/properties.json") as Record<
  string,
  MdnProperty
>;
const syntaxes = require("mdn-data/css/syntaxes.json") as Record<
  string,
  { syntax: string }
>;
const selectors = require("mdn-data/css/selectors.json") as Record<
  string,
  MdnEntry
>;
const atRules = require("mdn-data/css/at-rules.json") as Record<
  string,
  MdnEntry
>;

const LABELS = {
  property: "Property",
  values: "Values",
  rejected: "Not supported",
  shorthand: "Shorthand for {longhands}",
  noEffect: "Accepted, with no effect",
  unsupportedProperties: "These properties are not supported:",
  matching: "These pseudo-classes are supported:",
  neverMatching: "These pseudo-classes parse, but never match:",
  rejectedPseudoClasses: "These pseudo-classes are not supported:",
  rendered: "These pseudo-elements are supported:",
  unrendered: "These pseudo-elements parse, but never render:",
  rejectedPseudoElements: "These pseudo-elements are not supported:",
  simple: "These selectors and combinators are supported:",
  rejectedSimple: "These are not supported:",
  atRules: "The core applies these at-rules:",
  skippedAtRules: "The core skips these at-rules and every rule inside them:",
  mediaFeatures: "Media queries support these media types and features:",
  containerFeatures: "Container queries support these size features:",
  display: "Elements whose default `display` is {display}:",
  textInputs:
    "An `<input>` draws a native text field unless its `type` is one of these:",
  svgSkipped: "Inline SVG skips these elements:",
  flags: "Options:",
  windowAttributes:
    "On `<svelte:window>`, `<svelte:document>`, and `<svelte:body>`, these work, and every other attribute warns:",
  eventAttributes: "event attributes such as `onresize` and `onkeydown`",
  headElements:
    "Inside `<svelte:head>`, `<title>` sets `document.title`, and these elements are ignored without a warning:",
  headWarns: "Every other element, and `{@html}`, warns.",
  descriptors: "Declarations inside these at-rules never warn:",
};

const TYPES: Record<string, Array<string>> = {
  length: ["10px"],
  percentage: ["10%"],
  "length-percentage": ["10px", "10%"],
  number: ["1.5"],
  integer: ["2"],
  color: ["red"],
  time: ["1s"],
  angle: ["45deg"],
  string: ['"a"'],
  url: ['url("a.png")'],
  image: ["linear-gradient(red, blue)"],
  "custom-ident": ["name"],
  "dashed-ident": ["--name"],
  ratio: ["16 / 9"],
  flex: ["1fr"],
  resolution: ["2x"],
  "transform-list": ["rotate(45deg)"],
  "easing-function": ["ease-in", "cubic-bezier(0.1, 0.7, 1, 0.1)"],
  "family-name": ["Inter"],
  "generic-family": ["sans-serif"],
  shadow: ["0 1px 2px red"],
  "filter-function-list": ["blur(2px)"],
  "basic-shape": ["circle(50%)"],
  position: ["center"],
  "bg-position": ["center"],
  "counter-style-name": ["decimal"],
  "track-list": ["1fr 2fr"],
  "auto-track-list": ["repeat(auto-fill, 100px)"],
  "track-size": ["100px"],
  "line-names": ["[a]"],
  "grid-line": ["2"],
  "single-animation-name": ["spin"],
  "single-transition-property": ["opacity"],
};
const SAMPLES: Record<string, Array<string>> = {
  font: ["16px sans-serif"],
  "grid-template-areas": ['"a b"'],
  "grid-template": ['"a" 100px / 1fr'],
  grid: ["100px / 1fr"],
  "grid-area": ["1 / 2"],
  "grid-row": ["1 / 3"],
  "grid-column": ["1 / 3"],
  "border-radius": ["4px"],
  transition: ["opacity 1s"],
  animation: ["spin 1s"],
  "list-style": ["square inside"],
  "text-decoration": ["underline"],
  border: ["1px solid red"],
  outline: ["1px solid red"],
  background: ["red"],
  "font-family": ["Inter, sans-serif"],
  quotes: ['"a" "b"'],
  content: ['"a"'],
};

function rustStrings(file: string, start: string, end: string): Array<string> {
  const source = readFileSync(path.join(root, file), "utf8");
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  if (from === -1 || to === -1)
    throw new Error(`${file}: cannot find ${start} … ${end}`);
  const found = [...source.slice(from, to).matchAll(/"([^"\\]+)"/g)].map(
    ([, value = ""]) => value,
  );
  if (found.length === 0) throw new Error(`${file}: no strings after ${start}`);
  return found;
}

function code(values: Iterable<string>): string {
  return [...values].map((value) => `\`${value}\``).join(", ");
}

function cell(text: string): string {
  return text.replaceAll("|", String.raw`\|`);
}

function isVendor(name: string): boolean {
  return /^:{0,2}-/.test(name) || name.startsWith("@-");
}

const CSS_WIDE_KEYWORDS = new Set([
  "inherit",
  "initial",
  "unset",
  "revert",
  "revert-layer",
]);

function byName(a: string, b: string): number {
  return a.localeCompare(b);
}

function tokens(syntax: string): Array<string> {
  return (syntax.match(/<'[^']+'>|<[^>]+>|[a-z][a-z0-9-]*\(?/gi) ?? []).filter(
    (token) => !token.endsWith("(") && !token.endsWith("()>"),
  );
}

function tokenProbes(token: string, seen: Set<string>): Array<Probe> {
  if (token.startsWith("<'")) {
    const referenced = properties[token.slice(2, -2)];
    if (referenced == null || seen.has(token)) return [];
    return probes(referenced.syntax, new Set([...seen, token]));
  }
  if (!token.startsWith("<"))
    return CSS_WIDE_KEYWORDS.has(token) ? [] : [{ label: token, value: token }];
  const name = token.slice(1, -1).replace(/\s*\[.*$/, "");
  const samples = TYPES[name];
  if (samples != null)
    return samples.map((value) => ({ label: `<${name}>`, value }));
  const nested = syntaxes[name];
  if (nested == null || seen.has(name) || seen.size > 6) return [];
  return probes(nested.syntax, new Set([...seen, name]));
}

function probes(syntax: string, seen = new Set<string>()): Array<Probe> {
  return tokens(syntax).flatMap((token) => tokenProbes(token, seen));
}

type Support = { accepted: Set<string>; refused: Set<string> };

function support(name: string, property: MdnProperty): Support | null {
  const accepted = new Set<string>();
  const refused = new Set<string>();
  for (const { label, value } of probes(property.syntax)) {
    if (native.supports(name, value)) {
      accepted.add(label);
      refused.delete(label);
    } else if (!accepted.has(label)) refused.add(label);
  }
  const samples = SAMPLES[name] ?? [];
  const passing = samples.filter((value) => native.supports(name, value));
  if (accepted.size === 0 && passing.length === 0) return null;
  if (accepted.size === 0) for (const value of passing) accepted.add(value);
  return { accepted, refused };
}

function propertyRows(): Map<
  string,
  { rows: Array<string>; rejected: Array<string> }
> {
  const noEffect = new Set(
    rustStrings("crates/core/src/style.rs", "const NO_EFFECT", "];"),
  );
  const supported = new Map<string, Support>();
  const names = Object.keys(properties)
    .filter((name) => properties[name]?.status !== "obsolete")
    .toSorted(byName);
  for (const name of names) {
    const property = properties[name];
    const found = property == null ? null : support(name, property);
    if (found != null) supported.set(name, found);
  }
  const row = (name: string, property: MdnProperty, found: Support): string => {
    let values = code(found.accepted);
    let rejected = code(found.refused);
    const longhands = Array.isArray(property.computed)
      ? property.computed.filter((longhand) => supported.has(longhand))
      : [];
    if (noEffect.has(name)) {
      values = LABELS.noEffect;
      rejected = "";
    } else if (longhands.length > 0) {
      values = LABELS.shorthand.replaceAll("{longhands}", () =>
        code(longhands),
      );
      rejected = "";
    }
    return `| \`${name}\` | ${cell(values)} | ${cell(rejected)} |`;
  };
  const groups = new Map<
    string,
    { rows: Array<string>; rejected: Array<string> }
  >();
  for (const name of names) {
    const property = properties[name];
    if (property == null) continue;
    const group = property.groups.at(-1) ?? "Other";
    const entry = groups.get(group) ?? { rows: [], rejected: [] };
    groups.set(group, entry);
    const found = supported.get(name);
    if (found != null) entry.rows.push(row(name, property, found));
    else if (!isVendor(name)) entry.rejected.push(name);
  }
  return groups;
}

function cssProperties(): string {
  const lines = [];
  const groups = propertyRows();
  for (const group of [...groups.keys()].toSorted(byName)) {
    const { rows, rejected } = groups.get(group) ?? { rows: [], rejected: [] };
    if (rows.length === 0 && rejected.length === 0) continue;
    lines.push("", `## ${group}`);
    if (rows.length > 0)
      lines.push(
        "",
        `| ${LABELS.property} | ${LABELS.values} | ${LABELS.rejected} |`,
        "| --- | --- | --- |",
        ...rows,
      );
    if (rejected.length > 0)
      lines.push("", LABELS.unsupportedProperties, "", code(rejected));
  }
  return lines.join("\n");
}

function argument(syntax: string): string {
  if (syntax.includes("an+b")) return "2";
  if (syntax.includes("ltr")) return "ltr";
  if (syntax.includes("language")) return "en";
  if (syntax.includes("selector")) return "p";
  if (syntax.includes("form-control")) return "select";
  return "name";
}

function cssSelectors(): string {
  const core = new native.Core();
  const canParse = (selector: string): boolean =>
    core.query(0, selector) != null;
  const never = new Set(
    rustStrings(
      "crates/core/src/select.rs",
      "const NEVER_PSEUDO_CLASSES",
      "];",
    ),
  );
  const unrendered = new Set(
    rustStrings(
      "crates/core/src/select.rs",
      "const UNRENDERED_PSEUDO_ELEMENTS",
      "];",
    ),
  );
  const classes = { supported: [], inert: [], rejected: [] } as Record<
    "supported" | "inert" | "rejected",
    Array<string>
  >;
  const elements = { supported: [], inert: [], rejected: [] } as Record<
    "supported" | "inert" | "rejected",
    Array<string>
  >;
  for (const [name, entry] of Object.entries(selectors)) {
    if (!name.startsWith(":") || isVendor(name)) continue;
    const bare = name.replace(/\(\)$/, "");
    const isFunction = name.endsWith("()");
    const key = bare.replace(/^:+/, "");
    const isElement = name.startsWith("::");
    const target = isElement ? elements : classes;
    const inert = isElement ? unrendered : never;
    const label = isFunction ? `${bare}()` : bare;
    if (!canParse(isFunction ? `${bare}(${argument(entry.syntax)})` : bare))
      target.rejected.push(label);
    else if (inert.has(key)) target.inert.push(label);
    else target.supported.push(label);
  }
  const simple = [
    "*",
    "p",
    ".a",
    "#a",
    "[a]",
    "[a=b]",
    "[a~=b]",
    "[a|=b]",
    "[a^=b]",
    "[a$=b]",
    "[a*=b]",
    "[a=b i]",
    "[a=b s]",
    "p q",
    "p > q",
    "p + q",
    "p ~ q",
    "p || q",
    "p, q",
  ];
  const supported = simple.filter((selector) => canParse(selector));
  const rejected = simple.filter((selector) => !canParse(selector));
  const section = (
    title: string,
    parts: Array<[string, Array<string>]>,
  ): Array<string> => [
    "",
    `## ${title}`,
    ...parts.flatMap(([label, items]) =>
      items.length === 0 ? [] : ["", label, "", code(items)],
    ),
  ];
  return [
    ...section("Selectors and combinators", [
      [LABELS.simple, supported],
      [LABELS.rejectedSimple, rejected],
    ]),
    ...section("Pseudo-classes", [
      [LABELS.matching, classes.supported],
      [LABELS.neverMatching, classes.inert],
      [LABELS.rejectedPseudoClasses, classes.rejected],
    ]),
    ...section("Pseudo-elements", [
      [LABELS.rendered, elements.supported],
      [LABELS.unrendered, elements.inert],
      [LABELS.rejectedPseudoElements, elements.rejected],
    ]),
  ].join("\n");
}

function cssAtRules(): string {
  const applied = rustStrings(
    "crates/core/src/css.rs",
    "impl<'i> AtRuleParser<'i> for SheetParser",
    "fn rule_without_block",
  ).filter((name) => /^[a-z-]+$/.test(name));
  const known = new Set(applied.map((name) => `@${name}`));
  const skipped = Object.keys(atRules).filter(
    (name) => !known.has(name) && !isVendor(name),
  );
  const media = rustStrings(
    "crates/core/src/style.rs",
    "fn media_feature",
    "fn media_op",
  ).filter(
    (name) =>
      /^[a-z-]+$/.test(name) &&
      !["portrait", "dark", "reduce", "coarse", "fine"].includes(name),
  );
  const types = rustStrings(
    "crates/core/src/style.rs",
    "fn media_query",
    "pub fn media_matches",
  ).filter((name) => name === "all" || name === "screen");
  const container = rustStrings(
    "crates/core/src/container.rs",
    "fn feature(",
    "fn value(",
  ).filter((name) => name !== "min" && name !== "max");
  return [
    "",
    "## At-rules",
    "",
    LABELS.atRules,
    "",
    code(applied.map((name) => `@${name}`)),
    "",
    LABELS.skippedAtRules,
    "",
    code(skipped),
    "",
    "## Media queries",
    "",
    LABELS.mediaFeatures,
    "",
    code([...new Set([...types, ...media])]),
    "",
    "## Container queries",
    "",
    LABELS.containerFeatures,
    "",
    code(new Set(container)),
  ].join("\n");
}

function htmlElements(): string {
  const css = readFileSync(
    path.join(root, "crates/core/src/ua.css"),
    "utf8",
  ).replaceAll(/\/\*[\s\S]*?\*\//g, "");
  const displays = new Map<string, string>();
  for (const block of css.split("}")) {
    const [selectorText = "", body = ""] = block.split("{", 2);
    const display = /(?:^|;)\s*display:([^;!]*)/.exec(body)?.[1]?.trim();
    if (display == null) continue;
    for (const selector of selectorText.split(",")) {
      const tag = selector.trim();
      if (/^[a-z][a-z0-9]*$/.test(tag) && !displays.has(tag))
        displays.set(tag, display);
    }
  }
  const byDisplay = new Map<string, Array<string>>();
  for (const [tag, display] of displays)
    byDisplay.set(display, [...(byDisplay.get(display) ?? []), tag]);
  const notText = rustStrings(
    "crates/core/src/layout/mod.rs",
    '"checkbox" => Some(Self::Checkbox)',
    "=> {",
  ).filter((type) => type !== "checkbox" && type !== "radio");
  const skipped = rustStrings(
    "crates/core/src/vector.rs",
    "const SKIPPED",
    "];",
  );
  const lines = ["## Default display"];
  for (const display of [...byDisplay.keys()].toSorted(byName))
    lines.push(
      "",
      LABELS.display.replaceAll("{display}", () => `\`${display}\``),
      "",
      code(
        (byDisplay.get(display) ?? [])
          .toSorted(byName)
          .map((tag) => `<${tag}>`),
      ),
    );
  lines.push(
    "",
    "## Form controls",
    "",
    LABELS.textInputs,
    "",
    code(["checkbox", "radio", ...notText]),
    "",
    "## SVG",
    "",
    LABELS.svgSkipped,
    "",
    code(skipped.map((tag) => `<${tag}>`)),
  );
  return lines.join("\n");
}

function cli(): string {
  const lines = [];
  for (const [name, command] of Object.entries(COMMANDS)) {
    const usage = ["sveltenative", name, command.args]
      .filter((part) => part !== "")
      .join(" ");
    lines.push(
      "",
      `## sveltenative ${name}`,
      "",
      command.summary,
      "",
      "```sh",
      usage,
      "```",
    );
    if (command.flags.length === 0) continue;
    lines.push("", LABELS.flags, "");
    for (const flag of command.flags) {
      const { value, summary } = FLAGS[flag];
      lines.push(
        `- \`--${flag}${value == null ? "" : ` ${value}`}\`: ${summary}`,
      );
    }
  }
  return lines.join("\n");
}

function driver(): string {
  const lines = [];
  for (const [name, operation] of Object.entries(OPERATIONS)) {
    const usage = ["sveltenative drive", name, operation.args]
      .filter((part) => part !== "")
      .join(" ");
    lines.push(
      "",
      `## ${name}`,
      "",
      operation.summary,
      "",
      "```sh",
      usage,
      "```",
    );
  }
  return lines.join("\n");
}

function warnings(): Record<string, string> {
  return {
    "warning-unsupported-css": [
      "",
      "```",
      UNSUPPORTED_CSS,
      "```",
      "",
      LABELS.descriptors,
      "",
      code([...DESCRIPTORS].map((name) => `@${name}`)),
    ].join("\n"),
    "warning-no-native-effect": [
      "",
      "```",
      NO_NATIVE_EFFECT,
      "```",
      "",
      LABELS.windowAttributes,
      "",
      `- ${LABELS.eventAttributes}`,
      ...[...BINDINGS.keys()].map((name) => `- \`bind:${name}\``),
      "",
      LABELS.headElements,
      "",
      code([...HEAD_NO_OPS].map((name) => `<${name}>`)),
      "",
      LABELS.headWarns,
    ].join("\n"),
  };
}

const sections: Record<string, string> = {
  "css-properties": cssProperties(),
  "css-selectors": cssSelectors(),
  "css-at-rules": cssAtRules(),
  "html-elements": htmlElements(),
  cli: cli(),
  driver: driver(),
  ...warnings(),
};
const unplaced = new Set(Object.keys(sections));
for (const name of readdirSync(reference)) {
  if (!name.endsWith(".md")) continue;
  const file = path.join(reference, name);
  const text = readFileSync(file, "utf8");
  const filled = text.replaceAll(
    /(<!-- generated: ([\w-]+) -->\n)[\s\S]*?(<!-- end generated -->)/g,
    (_, start: string, key: string, end: string) => {
      const section = sections[key];
      if (section == null) throw new Error(`${name} names no section ${key}`);
      unplaced.delete(key);
      return `${start}\n${section.trim()}\n\n${end}`;
    },
  );
  if (filled === text) continue;
  writeFileSync(file, filled);
  process.stdout.write(`${path.relative(root, file)}\n`);
}
if (unplaced.size > 0)
  throw new Error(`No page has a place for ${[...unplaced].join(", ")}`);
