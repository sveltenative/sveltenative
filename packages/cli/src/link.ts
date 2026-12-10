import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

export type SwiftPackage = {
  url: string;
  version?: string;
  exact?: string;
  products: Array<string>;
};

export type LinkedIos = {
  sources: Array<string>;
  modules: Array<string>;
  packages: Array<SwiftPackage>;
  info: Record<string, unknown>;
};

export type LinkedAndroid = {
  sources: Array<string>;
  modules: Array<string>;
  dependencies: Array<string>;
  permissions: Array<string>;
  compose: boolean;
};

export type Linked = {
  ios: LinkedIos;
  android: LinkedAndroid;
  files: Array<string>;
};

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
    if (config == null) continue;
    linked.files.push(path.join(directory, "package.json"));
    const { ios, android } = config;
    if (ios?.modules != null && ios.modules.length > 0) {
      const sources = sourcesOf(directory, ios.sources, "ios");
      linked.ios.sources.push(sources);
      linked.ios.modules.push(...ios.modules);
      linked.ios.packages.push(...(ios.packages ?? []));
      Object.assign(linked.ios.info, ios.info);
      linked.files.push(...filesIn(sources));
    }
    if (android?.modules == null || android.modules.length === 0) continue;
    const sources = sourcesOf(directory, android.sources, "android");
    linked.android.sources.push(sources);
    linked.android.modules.push(...android.modules);
    linked.android.dependencies.push(...(android.dependencies ?? []));
    linked.android.permissions.push(...(android.permissions ?? []));
    linked.android.compose ||= android.compose === true;
    linked.files.push(...filesIn(sources));
  }
  linked.android.permissions = [...new Set(linked.android.permissions)];
  linked.android.dependencies = [...new Set(linked.android.dependencies)];
  return linked;
}
