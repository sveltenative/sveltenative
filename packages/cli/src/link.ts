import type {
  KotlinView,
  Spec,
  SwiftView,
} from "@sveltenative/core/internal/specs";
import {
  generateKotlin,
  generateSwift,
  KOTLIN_PACKAGE,
  parseSpec,
  pascal,
} from "@sveltenative/core/internal/specs";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

type SwiftPackage = {
  url: string;
  version?: string;
  exact?: string;
  products: Array<string>;
};

type LinkedIos = {
  sources: Array<string>;
  modules: Array<string>;
  packages: Array<SwiftPackage>;
  info: Record<string, unknown>;
};

type LinkedAndroid = {
  sources: Array<string>;
  modules: Array<string>;
  dependencies: Array<string>;
  permissions: Array<string>;
  compose: boolean;
};

type Implementers = { ios: string | null; android: string | null };

export type LinkedSpec = Implementers & {
  spec: Spec;
  file: string;
  classes: Record<string, Implementers>;
  views: { ios: SwiftView | null; android: KotlinView | null };
};

export type Linked = {
  ios: LinkedIos;
  android: LinkedAndroid;
  specs: Array<LinkedSpec>;
  files: Array<string>;
};

const SKIPPED = new Set(["node_modules", "dist", "build", "test", "tests"]);

function specFiles(directory: string): Array<string> {
  if (!existsSync(directory)) return [];
  const out: Array<string> = [];
  const entries = readdirSync(directory).toSorted((a, b) => a.localeCompare(b));
  for (const entry of entries) {
    if (entry.startsWith(".") || SKIPPED.has(entry)) continue;
    const file = path.join(directory, entry);
    if (statSync(file).isDirectory()) out.push(...specFiles(file));
    else if (entry.endsWith(".native.ts")) out.push(file);
  }
  return out;
}

function implementer(
  files: Array<string>,
  extension: string,
  pattern: (type: string) => RegExp,
  type: string,
): string | null {
  const found: Array<string> = [];
  for (const file of files) {
    if (!file.endsWith(extension)) continue;
    const text = readFileSync(file, "utf8");
    const match = pattern(type).exec(text);
    if (match == null) continue;
    const owner = /^package\s+([\w.]+)/m.exec(text)?.[1];
    found.push(owner == null ? (match[1] ?? "") : `${owner}.${match[1] ?? ""}`);
  }
  if (found.length > 1)
    throw new Error(`${found.join(" and ")} both implement ${type}; keep one`);
  return found[0] ?? null;
}

const SWIFT_CLASS = (type: string): RegExp =>
  new RegExp(String.raw`class\s+(\w+)\s*:[^{]*\b${type}\b`);
const KOTLIN_CLASS = (type: string): RegExp =>
  new RegExp(String.raw`class\s+(\w+)[^:{]*:\s*${type}\s*\(\s*\)`);
const SWIFT_OBJECT = (name: string): RegExp =>
  new RegExp(String.raw`class\s+(${name})\s*:[^{]*\b${name}Spec\b`);
const KOTLIN_OBJECT = (name: string): RegExp =>
  new RegExp(String.raw`class\s+(${name})\b[^{]*:\s*${name}Spec\s*\(\s*\)`);

function viewImplementers(
  type: string,
  swift: Array<string>,
  kotlin: Array<string>,
): LinkedSpec["views"] {
  const uikit = implementer(
    swift,
    ".swift",
    (name) => new RegExp(String.raw`class\s+(\w+)\s*:[^{]*\b${name}\b`),
    `${type}ViewSpec`,
  );
  const swiftui = implementer(
    swift,
    ".swift",
    (name) => new RegExp(String.raw`struct\s+(\w+)\s*:[^{]*\b${name}\b`),
    `${type}ContentSpec`,
  );
  const view = implementer(
    kotlin,
    ".kt",
    (name) => new RegExp(String.raw`class\s+(\w+)\b[^{]*\b${name}\b`),
    `${type}ViewSpec`,
  );
  const composeObject = implementer(
    kotlin,
    ".kt",
    (name) => new RegExp(String.raw`object\s+(\w+)\s*:\s*${name}\b`),
    `${type}ContentSpec`,
  );
  const composeClass = implementer(
    kotlin,
    ".kt",
    (name) =>
      new RegExp(String.raw`class\s+(\w+)\s*(?:\(\s*\))?\s*:\s*${name}\b`),
    `${type}ContentSpec`,
  );
  if (uikit != null && swiftui != null)
    throw new Error(
      `${uikit} and ${swiftui} both implement the ${type} view; keep one`,
    );
  if (view != null && (composeObject ?? composeClass) != null)
    throw new Error(
      `${view} and ${composeObject ?? composeClass} both implement the ${type} view; keep one`,
    );
  const compose = composeObject ?? composeClass;
  return {
    ios:
      uikit == null
        ? swiftui == null
          ? null
          : { kind: "swiftui", type: swiftui }
        : { kind: "uikit", type: uikit },
    android:
      view == null
        ? compose == null
          ? null
          : { kind: "compose", type: compose, isObject: composeObject != null }
        : { kind: "view", type: view, isObject: false },
  };
}

function missing(spec: LinkedSpec, platform: "ios" | "android"): Error | null {
  const label = platform === "ios" ? "iOS" : "Android";
  const language = platform === "ios" ? "Swift" : "Kotlin";
  const where = `to the package's ${platform} sources`;
  if (spec.spec.kind === "view") {
    if (spec.views[platform] != null) return null;
    const type = pascal(spec.spec.name);
    const kinds =
      platform === "ios"
        ? `a UIView subclass that implements ${type}ViewSpec, or a SwiftUI view that implements ${type}ContentSpec`
        : `a View subclass that implements ${type}ViewSpec, or a Compose object that implements ${type}ContentSpec`;
    return new Error(
      `the native view ${spec.spec.name} (${spec.file}) has no ${label} implementation; add ${kinds} ${where}`,
    );
  }
  if (spec[platform] == null)
    return new Error(
      `the native module ${spec.spec.name} (${spec.file}) has no ${label} implementation; add a ${language} class that implements ${pascal(spec.spec.name)}Spec ${where}`,
    );
  for (const [name, found] of Object.entries(spec.classes))
    if (found[platform] == null)
      return new Error(
        `the native class ${name} (${spec.file}) has no ${label} implementation; add a ${language} class named ${name} that implements ${name}Spec ${where}`,
      );
  return null;
}

export function swiftSpecs(
  linked: Linked,
): Array<{ name: string; text: string; type: string }> {
  return linked.specs.map((entry) => {
    const problem = missing(entry, "ios");
    if (problem != null) throw problem;
    return {
      name: `${pascal(entry.spec.name)}Spec.swift`,
      text: generateSwift(
        entry.spec,
        path.basename(entry.file),
        entry.views.ios ?? undefined,
      ),
      type: entry.ios ?? "",
    };
  });
}

export function kotlinSpecs(
  linked: Linked,
): Array<{ name: string; text: string; type: string; module: string }> {
  return linked.specs.map((entry) => {
    const problem = missing(entry, "android");
    if (problem != null) throw problem;
    const implementers: Record<string, string> = {};
    for (const [name, found] of Object.entries(entry.classes))
      implementers[name] = found.android ?? name;
    return {
      name: `${KOTLIN_PACKAGE.replaceAll(".", "/")}/${pascal(entry.spec.name)}Spec.kt`,
      text: generateKotlin(
        entry.spec,
        path.basename(entry.file),
        implementers,
        entry.views.android ?? undefined,
      ),
      type: entry.android ?? "",
      module: entry.spec.name,
    };
  });
}

export function hasNativeCode(
  linked: Linked,
  platform: "ios" | "android",
): boolean {
  return linked[platform].modules.length > 0 || linked.specs.length > 0;
}

type IosConfig = {
  sources?: string;
  modules?: Array<string>;
  packages?: Array<SwiftPackage>;
  info?: Record<string, unknown>;
};

type AndroidConfig = {
  sources?: string;
  modules?: Array<string>;
  dependencies?: Array<string>;
  permissions?: Array<string>;
  compose?: boolean;
};

type Manifest = {
  name?: string;
  dependencies?: Record<string, string>;
  sveltenative?: { ios?: IosConfig; android?: AndroidConfig };
};

function read(file: string): Manifest {
  return JSON.parse(readFileSync(file, "utf8")) as Manifest;
}

function packageDirectory(root: string, name: string): string | null {
  let current = root;
  for (;;) {
    const candidate = path.join(current, "node_modules", name);
    if (existsSync(path.join(candidate, "package.json"))) return candidate;
    const parent = path.dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

function filesIn(directory: string): Array<string> {
  if (!existsSync(directory)) return [];
  const out: Array<string> = [];
  const entries = readdirSync(directory).toSorted((a, b) => a.localeCompare(b));
  for (const entry of entries) {
    const file = path.join(directory, entry);
    if (statSync(file).isDirectory()) out.push(...filesIn(file));
    else out.push(file);
  }
  return out;
}

function sourcesOf(
  directory: string,
  configured: string | undefined,
  fallback: string,
): string {
  const sources = path.resolve(directory, configured ?? fallback);
  if (!existsSync(sources))
    throw new Error(
      `${path.join(directory, "package.json")} links native sources from ${sources}, which doesn't exist`,
    );
  return sources;
}

function moduleSpecs(directory: string): Array<{ file: string; spec: Spec }> {
  const out: Array<{ file: string; spec: Spec }> = [];
  const files = specFiles(path.join(directory, "src"));
  for (const file of files) {
    const spec = parseSpec(file, readFileSync(file, "utf8"));
    if (spec != null) out.push({ file, spec });
  }
  return out;
}

function linkIos(
  linked: Linked,
  directory: string,
  ios: IosConfig | undefined,
): Array<string> {
  const sources = sourcesOf(directory, ios?.sources, "ios");
  const swift = filesIn(sources);
  linked.ios.sources.push(sources);
  linked.ios.modules.push(...(ios?.modules ?? []));
  linked.ios.packages.push(...(ios?.packages ?? []));
  Object.assign(linked.ios.info, ios?.info);
  linked.files.push(...swift);
  return swift;
}

function linkAndroid(
  linked: Linked,
  directory: string,
  android: AndroidConfig | undefined,
): Array<string> {
  const sources = sourcesOf(directory, android?.sources, "android");
  const kotlin = filesIn(sources);
  linked.android.sources.push(sources);
  linked.android.modules.push(...(android?.modules ?? []));
  linked.android.dependencies.push(...(android?.dependencies ?? []));
  linked.android.permissions.push(...(android?.permissions ?? []));
  linked.android.compose ||= android?.compose === true;
  linked.files.push(...kotlin);
  return kotlin;
}

function addSpecs(
  linked: Linked,
  specs: Array<{ file: string; spec: Spec }>,
  swift: Array<string>,
  kotlin: Array<string>,
): void {
  for (const { file, spec } of specs) {
    const type = `${pascal(spec.name)}Spec`;
    if (linked.specs.some((entry) => entry.spec.name === spec.name))
      throw new Error(
        `two native modules are named ${spec.name}; ${file} is the second`,
      );
    const classes: Record<string, Implementers> = {};
    for (const owner of spec.classes)
      if (owner.isView !== true)
        classes[owner.name] = {
          ios: implementer(swift, ".swift", SWIFT_OBJECT, owner.name),
          android: implementer(kotlin, ".kt", KOTLIN_OBJECT, owner.name),
        };
    if (spec.kind === "view") {
      const views = viewImplementers(pascal(spec.name), swift, kotlin);
      if (views.android?.kind === "compose") linked.android.compose = true;
      linked.specs.push({
        spec,
        file,
        ios: `${pascal(spec.name)}ViewModule`,
        android: `${KOTLIN_PACKAGE}.${pascal(spec.name)}ViewModule`,
        classes,
        views,
      });
      continue;
    }
    linked.specs.push({
      spec,
      file,
      ios: implementer(swift, ".swift", SWIFT_CLASS, type),
      android: implementer(kotlin, ".kt", KOTLIN_CLASS, type),
      classes,
      views: { ios: null, android: null },
    });
  }
}

export function link(root: string): Linked {
  const linked: Linked = {
    ios: { sources: [], modules: [], packages: [], info: {} },
    android: {
      sources: [],
      modules: [],
      dependencies: [],
      permissions: [],
      compose: false,
    },
    specs: [],
    files: [],
  };
  const manifest = read(path.join(root, "package.json"));
  const directories = [
    root,
    ...Object.keys(manifest.dependencies ?? {})
      .map((name) => packageDirectory(root, name))
      .filter((directory) => directory != null),
  ];
  const unique = new Set(directories);
  for (const directory of unique) {
    const config = read(path.join(directory, "package.json")).sveltenative;
    if (config == null && directory !== root) continue;
    const specs = moduleSpecs(directory);
    if (config == null && specs.length === 0) continue;
    linked.files.push(
      path.join(directory, "package.json"),
      ...specs.map((entry) => entry.file),
    );
    const hasSpecs = specs.length > 0;
    const swift =
      hasSpecs || (config?.ios?.modules?.length ?? 0) > 0
        ? linkIos(linked, directory, config?.ios)
        : [];
    const kotlin =
      hasSpecs || (config?.android?.modules?.length ?? 0) > 0
        ? linkAndroid(linked, directory, config?.android)
        : [];
    addSpecs(linked, specs, swift, kotlin);
  }
  linked.android.permissions = [...new Set(linked.android.permissions)];
  linked.android.dependencies = [...new Set(linked.android.dependencies)];
  return linked;
}
