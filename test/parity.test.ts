import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { z } from "zod";
import { elements, modifiers } from "@sveltenative/core/known";
import changelog from "../changelogithub.config.ts";
import {
  colorAttributes,
  colorNames,
  markupAttributes,
} from "../scripts/elements.ts";
import { opcodes, protocol, wireName } from "../src/protocol.ts";

function captures(text: string, pattern: RegExp): Array<string> {
  const names: Array<string> = [];
  for (const [, name] of text.matchAll(pattern))
    if (name != null) names.push(name);
  return names;
}

const directory = path.resolve(import.meta.dirname, "../Sources/SvelteNative");
const files = readdirSync(directory)
  .filter((file) => file.endsWith(".swift"))
  .map((file) => ({
    file,
    text: readFileSync(path.join(directory, file), "utf8"),
  }));
const swift = files.map(({ text }) => text).join("\n");
const quoted = new Set(captures(swift, /"([a-z][\w:-]*)"/gi));
const wired = new Set([...modifiers].map((name) => wireName(name)));
const typed = new Set([
  ...wired,
  ...Object.values(elements).flat(),
  ...Object.values(markupAttributes()).flat(),
]);
const resolvedInJavaScript = new Set([
  "android",
  "class",
  "dialog ontoggle",
  "ios",
  "option icon",
  "sn-empty icon",
  "sn-label icon",
  "sn-menu icon",
  "sn-tab icon",
  "style",
  "web",
]);
const readInJavaScript = new Set(["href", "data-sveltekit-replacestate"]);
const readByTheParent = new Set(["completion", "id", "positionanchor", "slot"]);
const readByStateFeedback = new Set(["pressed", "hovered"]);
const qualifiesOtherAttributes = new Set(["boxsizing"]);
const dispatchedByTheStore = new Set(["onintroend", "onoutroend"]);
const dispatchedInJavaScript = new Set([
  "onfocusin",
  "onfocusout",
  "onintrostart",
  "onoutrostart",
]);
const bubbledToForms = new Set(["oninput", "onchange"]);
const htmlAndSvgReaders = new Set(["Markup.swift", "Vector.swift"]);
const internal = new Set([
  "listens",
  "signals",
  "intersection",
  "boxstyle",
  "boxqueries",
  "boxitems",
  "boxjustify",
  "loweredfrom",
  "icons",
  "vector",
]);
const stampedInDevelopment = new Set(["data-loc"]);
const loweredFromCss = new Set(["a11ysortpriority"]);

function stringEnd(text: string, start: number): number {
  if (text.startsWith('"""', start)) return text.indexOf('"""', start + 3) + 2;
  let index = start + 1;
  while (index < text.length && text[index] !== '"')
    index += text[index] === "\\" ? 2 : 1;
  return index;
}

function body(text: string, open: number): string {
  let depth = 0;
  for (let index = open; index < text.length; index++) {
    const character = text[index];
    if (character === '"') index = stringEnd(text, index);
    else if (character === "{") depth++;
    else if (character === "}" && --depth === 0)
      return text.slice(open, index + 1);
  }
  return text.slice(open);
}

const types = new Map<string, string>();
for (const { text } of files)
  for (const match of text.matchAll(
    /^[ \t]*(?:[\w@()]+[ \t]+)*(?:struct|enum|class|extension|actor)[ \t]+(\w+)(?:[^\w{\n][^{\n]*)?\{/gm,
  )) {
    const [declaration, name = ""] = match;
    const span = body(text, match.index + declaration.length - 1);
    types.set(name, `${types.get(name) ?? ""}\n${span}`);
  }

const hubs = new Set([
  "NodeView",
  "NodeShape",
  "NodeList",
  "Children",
  "CustomElement",
  "Node",
  "NodeStore",
  "SvelteRuntime",
  "ModifierSet",
]);

function closure(seeds: Iterable<string>, text: string): Set<string> {
  const pending = [...seeds];
  const seen = new Set<string>();
  const strings = new Set(captures(text, /"([a-z][\w:-]*)"/gi));
  for (let name = pending.pop(); name != null; name = pending.pop()) {
    if (seen.has(name) || hubs.has(name)) continue;
    seen.add(name);
    const span = types.get(name) ?? "";
    for (const string of captures(span, /"([a-z][\w:-]*)"/gi))
      strings.add(string);
    if (span.includes("runtime.commit(")) {
      strings.add("input");
      strings.add("change");
    }
    for (const reference of captures(span, /\b([A-Z]\w+)\b/g))
      if (types.has(reference)) pending.push(reference);
  }
  return strings;
}

const shape = types.get("NodeShape") ?? "";
const prelude = shape.slice(
  shape.indexOf("static func element(of node: Node"),
  shape.indexOf("switch node.name {"),
);
const dispatch = (() => {
  const start = shape.indexOf("switch node.name {");
  return shape.slice(
    start,
    body(shape, shape.indexOf("{", start)).length + start,
  );
})();
const formControls = new Set(["input", "select", "textarea", "button", "form"]);
const parents: Record<string, string> = {
  option: "select",
  optgroup: "select",
  "sn-stack": "sn-split",
  "sn-screen": "sn-split",
};

function readBy(element: string): Set<string> {
  const parent = parents[element];
  const own = drawnBy(element);
  return parent == null ? own : new Set([...own, ...readBy(parent)]);
}

function drawnBy(element: string): Set<string> {
  const quotedName = `"${element}"`;
  const arms = dispatch.split(/\n\s*case /).filter((arm) => {
    const head = arm.slice(0, arm.search(/"\s*:/) + 1);
    return head.split(",").some((label) => label.trim() === quotedName);
  });
  if (arms.length > 0) {
    const arm = `${prelude}\n${arms.join("\n")}`;
    const readers = captures(arm, /\b([A-Z]\w+)\b/g).filter((name) =>
      types.has(name),
    );
    if (formControls.has(element)) readers.push("Forms");
    return closure(readers, arm);
  }
  const readers: Array<string> = [];
  for (const [name, span] of types)
    if (!hubs.has(name) && span.includes(quotedName)) readers.push(name);
  return closure(readers, "");
}

const modifierSet =
  files.find(({ file }) => file === "ModifierSet.swift")?.text ?? "";

function between(start: string, end: string): Set<string> {
  const section = modifierSet.slice(
    modifierSet.indexOf(start),
    modifierSet.indexOf(end),
  );
  return new Set(captures(section, /"([a-z\d:-]+)"/g));
}

const groupedAttributes = between("byAttribute", "byEvent");
const groupedEvents = between("byEvent", "byAttachment");

const hostEvents: Readonly<Record<string, string>> = {
  click: "tap",
  dragenter: "droptargetchange",
  dragleave: "droptargetchange",
  dragover: "droptargetchange",
  gesturechange: "pinch",
  gestureend: "pinch",
  gesturestart: "pinch",
  keydown: "keypress",
  pointercancel: "pointer",
  pointerdown: "pointer",
  pointerenter: "hover",
  pointerleave: "hover",
  pointermove: "hover",
  pointerup: "pointer",
  scrollend: "scrollphase",
  snscrollphase: "scrollphase",
};

describe("the element schema and the Swift host", () => {
  it("reads every attribute and event of an element in the Swift that draws it", () => {
    const unread: Array<string> = [];
    for (const [element, attributes] of Object.entries(elements)) {
      const read = readBy(element);
      for (const name of attributes) {
        const key = name.startsWith("on") ? name.slice(2) : name;
        if (
          !read.has(key) &&
          !read.has(hostEvents[key] ?? key) &&
          !resolvedInJavaScript.has(name) &&
          !resolvedInJavaScript.has(`${element} ${name}`) &&
          !dispatchedInJavaScript.has(name) &&
          !(element === "form" && bubbledToForms.has(name))
        )
          unread.push(`${element} ${name}`);
      }
    }
    expect(unread).toEqual([]);
  });

  it("finds only the Swift that draws an element", () => {
    expect(readBy("textarea").has("srcdoc")).toBe(false);
    expect(readBy("iframe").has("enterkeyhint")).toBe(false);
    expect(readBy("img").has("novalidate")).toBe(false);
    expect(readBy("textarea").has("enterkeyhint")).toBe(true);
  });

  it("has a Swift reader for every modifier", () => {
    expect(
      [...wired].filter(
        (name) =>
          !resolvedInJavaScript.has(name) &&
          !dispatchedInJavaScript.has(name) &&
          !quoted.has(
            name.startsWith("on")
              ? (hostEvents[name.slice(2)] ?? name.slice(2))
              : name,
          ),
      ),
    ).toEqual([]);
  });

  it("types every attribute that Swift reads", () => {
    const untyped = new Set<string>();
    for (const { file, text } of files) {
      if (htmlAndSvgReaders.has(file)) continue;
      for (const name of captures(text, /attributes\[\s*"([\w:-]+)"\s*\]/g)) {
        if (
          !typed.has(name) &&
          !internal.has(name) &&
          !stampedInDevelopment.has(name) &&
          !loweredFromCss.has(name)
        )
          untyped.add(name);
      }
    }
    expect([...untyped]).toEqual([]);
  });

  it("puts every shared modifier in a ModifierSet group", () => {
    const ungrouped = [...wired].filter((name) =>
      name.startsWith("on")
        ? !groupedEvents.has(hostEvents[name.slice(2)] ?? name.slice(2)) &&
          !dispatchedByTheStore.has(name) &&
          !dispatchedInJavaScript.has(name)
        : !groupedAttributes.has(name) &&
          !resolvedInJavaScript.has(name) &&
          !readByTheParent.has(name) &&
          !readByStateFeedback.has(name) &&
          !qualifiesOtherAttributes.has(name),
    );
    expect(ungrouped).toEqual([]);
  });

  it("checks every attribute whose type takes a color", () => {
    const checks =
      files.find(({ file }) => file === "AttributeChecks.swift")?.text ?? "";
    const styles = checks.slice(
      checks.indexOf("static let styles"),
      checks.indexOf("private static let vector"),
    );
    expect(
      captures(styles, /"([a-z]+)"/g).toSorted((a, b) => a.localeCompare(b)),
    ).toEqual(
      colorAttributes()
        .filter((name) => name !== "value" && !name.startsWith("bind:"))
        .map((name) => wireName(name))
        .toSorted((a, b) => a.localeCompare(b)),
    );
    expect(checks).toContain('name == "value" && node.name == "input"');
  });

  it("tells Swift about every event that turns on a ModifierSet group", () => {
    const renderer = readFileSync(
      path.resolve(import.meta.dirname, "../src/renderer.ts"),
      "utf8",
    );
    const list = renderer.slice(
      renderer.indexOf("const observedEvents"),
      renderer.indexOf("]);", renderer.indexOf("const observedEvents")),
    );
    const observed = new Set([
      ...captures(list, /"([a-z\d]+)"/g),
      ...Object.values(hostEvents),
    ]);
    expect([...groupedEvents].filter((name) => !observed.has(name))).toEqual(
      [],
    );
  });

  it("spells each ios: modifier in Swift as the wire name it arrives under", () => {
    let count = 0;
    const misspelled: Array<string> = [];
    for (const [pair, key = "", name = ""] of swift.matchAll(
      /"([a-z]+)": "(ios:[a-z-]+)"/g,
    )) {
      count++;
      if (!modifiers.has(name) || wireName(name) !== key) misspelled.push(pair);
    }
    expect(count).toBeGreaterThan(0);
    expect(misspelled).toEqual([]);
  });

  it("groups only typed modifiers", () => {
    const unknown: Array<string> = [];
    for (const name of groupedAttributes)
      if (!wired.has(name) && !internal.has(name) && !loweredFromCss.has(name))
        unknown.push(name);
    expect(unknown).toEqual([]);
  });
});

describe("the markup subset and the Swift host", () => {
  const readers = files.filter(({ file }) => htmlAndSvgReaders.has(file));
  const read = new Set(
    readers.flatMap(({ text }) =>
      captures(text, /(?:attributes\[|value\(|first\(|offset\()\s*"([\w-]+)"/g),
    ),
  );
  const inherited = new Set(modifiers);
  const own = new Set(
    Object.values(markupAttributes())
      .flat()
      .filter((name) => !inherited.has(name)),
  );

  it("has a Swift reader for every attribute the markup types add", () => {
    expect(
      [...own].filter(
        (name) =>
          !readInJavaScript.has(name) &&
          !dispatchedInJavaScript.has(name) &&
          !quoted.has(
            name.startsWith("on")
              ? (hostEvents[name.slice(2)] ?? name.slice(2))
              : name,
          ),
      ),
    ).toEqual([]);
  });

  it("types every attribute that Markup.swift and Vector.swift read", () => {
    expect(
      [...read].filter((name) => !own.has(name) && !inherited.has(name)),
    ).toEqual([]);
  });
});

function sorted(list: Iterable<string>): Array<string> {
  return [...new Set(list)].toSorted((a, b) => a.localeCompare(b));
}

describe("the color names and the Swift host", () => {
  const palette =
    files.find(({ file }) => file === "Palette.swift")?.text ?? "";
  const section = (start: string, end: string): string =>
    palette.slice(
      palette.indexOf(start),
      palette.indexOf(end, palette.indexOf(start)),
    );
  const names = colorNames();

  it("types every SwiftUI color name that Palette reads", () => {
    const cases = section("func named(", "default: nil");
    expect(sorted(captures(cases, /"(\w+)"/g))).toEqual(sorted(names.named));
  });

  it("types every system color name that Palette reads on each platform", () => {
    const body = section("func system(", "\n    }\n");
    for (const platform of body.split("#elseif").slice(0, 2))
      expect(sorted(captures(platform, /"(\w+)"/g))).toEqual(
        sorted(names.system),
      );
  });

  it("types the CSS color names that Palette reads", () => {
    const table = section(`let table = """`, `        """`);
    expect(sorted(captures(table, /\b([a-z]+) [\da-f]{6}\b/g))).toEqual(
      sorted(names.css),
    );
  });
});

describe("the bridge globals", () => {
  const declarations = readFileSync(
    path.resolve(import.meta.dirname, "../src/globals.d.ts"),
    "utf8",
  );
  const declared = new Set(
    captures(declarations, /declare (?:function|var) (__\w+)/g),
  );
  const globals = new Set(captures(swift, /"(__\w+)"/g));
  const named = (prefix: string): Array<string> =>
    [...globals]
      .filter((name) => name.startsWith(prefix))
      .toSorted((a, b) => a.localeCompare(b));

  it("declares every global that Swift installs, and nothing else", () => {
    expect(named("__native")).toEqual(
      [...declared]
        .filter((name) => name.startsWith("__native"))
        .toSorted((a, b) => a.localeCompare(b)),
    );
  });

  it("declares every JavaScript function that Swift calls", () => {
    expect(named("__svelte").filter((name) => !declared.has(name))).toEqual([]);
  });
});

it("leaves concurrency checking on everywhere in the Swift package", () => {
  const escapes = files.flatMap(({ file, text }) =>
    captures(
      text,
      /(@unchecked Sendable|nonisolated\(unsafe\)|\bUnchecked\b|dispatchPrecondition)/g,
    ).map((escape) => `${file}: ${escape}`),
  );
  expect(escapes).toEqual([]);
});

it("keeps public value types off the main actor, and views and the runtime on it", () => {
  const mainActor = new Set([
    "NativeElement",
    "NativeHandle",
    "SvelteNotificationsDelegate",
    "SvelteRuntime",
    "SvelteView",
  ]);
  const sources = [
    ...files.map(({ text }) => text),
    ...[
      "SvelteNativeCharts",
      "SvelteNativeMaps",
      "SvelteNativeNotifications",
    ].flatMap((product) => {
      const folder = path.resolve(import.meta.dirname, "../Sources", product);
      return readdirSync(folder)
        .filter((file) => file.endsWith(".swift"))
        .map((file) => readFileSync(path.join(folder, file), "utf8"));
    }),
  ].join("\n");
  const misplaced: Array<string> = [];
  for (const [
    ,
    modifiers = "",
    kind,
    name = "",
    conformances = "",
  ] of sources.matchAll(
    /^[ \t]*((?:(?:nonisolated|public|final|@MainActor)[ \t]+)+)(struct|enum|class|protocol)[ \t]+(\w+)((?:[^\w{][^{]*)?)\{/gm,
  )) {
    if (!modifiers.includes("public")) continue;
    const isNonisolated = modifiers.includes("nonisolated");
    const isSendable = kind === "protocol" || conformances.includes("Sendable");
    if (mainActor.has(name) ? isNonisolated : !isNonisolated || !isSendable)
      misplaced.push(name);
  }
  expect(misplaced).toEqual([]);
});

it("declares dev server sources only in debug builds", () => {
  const source =
    files.find(({ file }) => file === "SvelteSource.swift")?.text ?? "";
  const debug = source.slice(
    source.indexOf("#if DEBUG"),
    source.indexOf("#endif"),
  );
  expect(captures(source, /(static func devServer)/g)).toHaveLength(2);
  expect(captures(debug, /(static func devServer)/g)).toHaveLength(2);
});

function readRepoFile(file: string): string {
  return readFileSync(path.resolve(import.meta.dirname, "..", file), "utf8");
}

const stepSchema = z.looseObject({
  name: z.string().optional(),
  uses: z.string().optional(),
  run: z.string().optional(),
  env: z.record(z.string(), z.string()).optional(),
});
const jobSchema = z.looseObject({
  needs: z.union([z.string(), z.array(z.string())]).optional(),
  "runs-on": z.string().optional(),
  permissions: z.record(z.string(), z.string()).optional(),
  environment: z.unknown().optional(),
  steps: z.array(stepSchema).default([]),
});
const workflowSchema = z.looseObject({
  on: z.record(z.string(), z.unknown()),
  jobs: z.record(z.string(), jobSchema),
});

function readWorkflow(name: string): z.infer<typeof workflowSchema> {
  return workflowSchema.parse(parse(readRepoFile(`.github/workflows/${name}`)));
}

function step(
  job: z.infer<typeof jobSchema> | undefined,
  name: string,
): z.infer<typeof stepSchema> | undefined {
  return job?.steps.find((candidate) => candidate.name === name);
}

function stepNames(job: z.infer<typeof jobSchema> | undefined): Array<string> {
  return job?.steps.map((candidate) => candidate.name ?? "") ?? [];
}

const jscLookup = "Find the JavaScriptCore shell for the benchmark";

function needs(job: z.infer<typeof jobSchema> | undefined): Array<string> {
  const value = job?.needs ?? [];
  return typeof value === "string" ? [value] : value;
}

it("runs the Swift tests without a JIT, as JavaScriptCore runs on iPhone and iPad", () => {
  const { scripts } = z
    .object({ scripts: z.record(z.string(), z.string()) })
    .parse(JSON.parse(readRepoFile("package.json")));
  const steps = Object.values(readWorkflow("ci.yml").jobs).flatMap(
    (job) => job.steps,
  );
  expect(scripts["test:swift"]).toMatch(
    /(?:^|&& )JSC_useJIT=0 xcrun swift test /,
  );
  expect(
    steps.find((entry) => entry.name === "Test the Swift package")?.run,
  ).toMatch(/^JSC_useJIT=0 xcrun swift test /);
  expect(
    steps.find((entry) => entry.name === "Run the Swift tests")?.env,
  ).toEqual(expect.objectContaining({ TEST_RUNNER_JSC_useJIT: "0" }));
});

it("requires the JavaScriptCore shell wherever CI and releases run the benchmarks", () => {
  for (const name of ["ci.yml", "release.yml"]) {
    const runners = Object.values(readWorkflow(name).jobs)
      .filter((job) => step(job, jscLookup) != null)
      .map((job) => job["runs-on"]);
    expect(runners, name).toEqual(["xcode-27"]);
  }
});

it("groups every commit type that a pull request title may use in the release notes", () => {
  const check = step(
    readWorkflow("pr-title.yml").jobs.title,
    "Check for a Conventional Commits type",
  )?.run;
  const pattern = new RegExp(
    /grep -qE '([^']+)'/.exec(check ?? "")?.[1] ?? "$^",
  );
  const types = Object.keys(changelog.types);
  expect(types.length).toBeGreaterThan(5);
  for (const type of types) {
    expect(pattern.test(`${type}: add a picker`), type).toBe(true);
    expect(pattern.test(`${type}(runtime)!: keep the sheet`), type).toBe(true);
  }
  for (const title of ["feature: add a picker", "Fix: keep the sheet", "fix:"])
    expect(pattern.test(title), title).toBe(false);
  const listed = /Allowed types: ([a-z, ]+)\./.exec(check ?? "")?.[1] ?? "";
  expect(new Set(listed.split(", "))).toEqual(new Set(types));
});

it("keeps the bridge protocol frozen at the version that 1.0 ships", () => {
  const swift = /static let protocolVersion = (\d+)/.exec(
    readRepoFile("Sources/SvelteNative/NodeStore.swift"),
  )?.[1];
  const conformance: unknown = JSON.parse(
    readRepoFile("conformance/batches.json"),
  );
  const spec = readRepoFile("contributing/protocol.md");
  expect({ protocol, opcodes }).toEqual({
    protocol: 6,
    opcodes: {
      root: 0,
      insert: 1,
      move: 2,
      remove: 3,
      attr: 4,
      unattr: 5,
      text: 6,
      name: 7,
      adopt: 8,
    },
  });
  expect(Number(swift)).toBe(protocol);
  expect(conformance).toMatchObject({ protocol });
  expect(new Set(spec.match(/protocol (?:version )?\d+/g))).toEqual(
    new Set([
      `protocol version ${String(protocol)}`,
      `protocol ${String(protocol)}`,
    ]),
  );
  expect(spec).not.toContain("__nativeProtocols");
});

it("tags a release only after npm publishes every package of that version", async () => {
  const { default: bump } = await import("../bump.config.ts");
  const packages = readdirSync(path.resolve(import.meta.dirname, "../packages"))
    .map((name) => `packages/${name}/package.json`)
    .filter((file) =>
      existsSync(path.resolve(import.meta.dirname, "..", file)),
    );
  expect(bump.tag).toBe(false);
  expect(
    new Set(bump.files?.filter((file) => file.startsWith("packages/"))),
  ).toEqual(new Set(packages));
  const { on, jobs } = readWorkflow("release.yml");
  expect(Object.keys(on)).toEqual(["workflow_dispatch"]);
  expect(needs(jobs.publish)).toEqual(["build"]);
  expect(needs(jobs.tag)).toEqual(["build", "publish"]);
  expect(needs(jobs.verify)).toEqual(["build", "tag"]);
  const build = stepNames(jobs.build);
  const order = [
    "Refuse a version that's already tagged",
    "Require green CI for this commit",
    "Install dependencies",
    "Type check",
    jscLookup,
    "Test",
    "Build",
    "Pack every package",
    "Keep the packages for publishing",
  ].map((name) => build.indexOf(name));
  expect(order).not.toContain(-1);
  expect(order.toSorted((a, b) => a - b)).toEqual(order);
  expect(stepNames(jobs.publish).slice(-3)).toEqual([
    "Stage every package on npm",
    "Wait for npm to publish every package",
    "Check each package's provenance",
  ]);
  expect(step(jobs.publish, "Stage every package on npm")?.run).toMatch(
    /pnpm stage publish "\$tarball" --access public --provenance --ignore-scripts /,
  );
  expect(stepNames(jobs.tag)).toContain("Create the tag");
  const verify = jobs.verify?.steps.map((entry) => entry.run ?? "").join("\n");
  for (const command of [
    'npx --yes "@sveltenative/cli@$VERSION" create hello-app',
    "-resolvePackageDependencies",
    "Package.resolved",
    "npm run ios",
    "npx sveltenative doctor",
  ])
    expect(verify).toContain(command);
});

it("keeps the npm publishing token away from dependency scripts", () => {
  const { jobs } = readWorkflow("release.yml");
  const withToken = Object.entries(jobs)
    .filter(([, job]) => job.permissions?.["id-token"] === "write")
    .map(([name]) => name);
  expect(withToken).toEqual(["publish"]);
  const installsWithScripts = Object.entries(jobs).flatMap(([name, job]) =>
    job.steps
      .filter(
        (entry) =>
          /\bpnpm install\b/.test(entry.run ?? "") &&
          !(entry.run ?? "").includes("--ignore-scripts"),
      )
      .map(() => name),
  );
  expect(installsWithScripts).toEqual(["build"]);
});

it("runs changelogithub from the pinned dev dependency", () => {
  const { devDependencies } = z
    .object({ devDependencies: z.record(z.string(), z.string()) })
    .parse(JSON.parse(readRepoFile("package.json")));
  const { jobs } = readWorkflow("release.yml");
  expect(devDependencies.changelogithub).toMatch(/^\d+\.\d+\.\d+$/);
  expect(step(jobs.tag, "Generate GitHub Changelog")?.run).toBe(
    "pnpm exec changelogithub",
  );
  for (const job of Object.values(jobs))
    for (const entry of job.steps)
      expect(entry.run ?? "").not.toMatch(
        /\b(?:pnpx|npx|pnpm dlx)\s+changelogithub/,
      );
});

it("states the bundle budget that the size test enforces", () => {
  const limits =
    /const budget = \{ minified: ([\d_]+), gzipped: ([\d_]+) \}/.exec(
      readRepoFile("test/vite.test.ts"),
    );
  const [minified, gzipped] = [limits?.[1], limits?.[2]].map((value) =>
    Math.floor(Number(value?.replaceAll("_", "")) / 1000),
  );
  expect(readRepoFile("CONTRIBUTING.md")).toContain(
    `about ${minified} KB minified or ${gzipped} KB gzipped`,
  );
});
