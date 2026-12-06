import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import type { DeviceList, Run } from "./ios.ts";
import { bytecodeFile } from "./hermes.ts";
import { pickSimulator, project } from "./ios.ts";
import { protocol, version } from "./protocol.ts";
import { pluginApi } from "./sync.ts";

type Check = { status: "ok" | "warn" | "fail"; title: string; fix?: string };

type Options = {
  root: string;
  run: Run;
  node: string;
  print: (line: string) => void;
};

type SwiftPackage = { folder: string; version: string | null };

const marks = { ok: "✓", warn: "!", fail: "✗" } as const;

function numbers(text: string): Array<number> {
  return text.split(".").map((part) => Math.trunc(Number(part)) || 0);
}

function nodeCheck(node: string): Check {
  const [major = 0, minor = 0] = numbers(node);
  const isSupported =
    (major === 20 && minor >= 19) ||
    (major === 22 && minor >= 12) ||
    major > 22;
  return isSupported
    ? { status: "ok", title: `Node ${node}` }
    : {
        status: "fail",
        title: `Node ${node} is older than Vite supports.`,
        fix: "install Node 22.12 or later, or 20.19 or later.",
      };
}

function xcodeCheck(run: Run): Check {
  const fix =
    "install Xcode 26 or later, then run sudo xcode-select -s /Applications/Xcode.app.";
  let output: string;
  try {
    output = run("xcodebuild", ["-version"]);
  } catch {
    return {
      status: "fail",
      title:
        "Xcode isn't installed, or xcode-select points at the Command Line Tools.",
      fix,
    };
  }
  const xcode = /Xcode ([\d.]+)/.exec(output)?.[1] ?? "";
  const [major = 0] = numbers(xcode);
  return major >= 26
    ? { status: "ok", title: `Xcode ${xcode}` }
    : {
        status: "fail",
        title: `Xcode ${xcode} is older than the Xcode 26 that Svelte Native needs.`,
        fix,
      };
}

function simulatorCheck(run: Run): Check {
  let device;
  try {
    device = pickSimulator(
      JSON.parse(
        run("xcrun", ["simctl", "list", "devices", "available", "--json"]),
      ) as DeviceList,
      undefined,
    );
  } catch {
    device = undefined;
  }
  return device == null
    ? {
        status: "fail",
        title: "There's no available iPhone simulator.",
        fix: "add one in Xcode's Devices and Simulators window.",
      }
    : { status: "ok", title: `A simulator to run on: ${device.name}` };
}

function bundleInfo(
  code: string,
): { version: string; protocol: number } | null {
  const match =
    /__svelteBundle\s*=\s*\{\s*version\s*:\s*(?:["'`]([^"'`]+)["'`]|([\w$]+))\s*,\s*protocol\s*:\s*(\d+)\s*\}/.exec(
      code,
    );
  if (match == null) return null;
  const [, literal, name, number = "0"] = match;
  const named =
    name == null
      ? null
      : new RegExp(
          String.raw`(?:^|[\s,;{(])${name.replaceAll("$", String.raw`\$`)}\s*=\s*["'\`]([^"'\`]+)["'\`]`,
        ).exec(code)?.[1];
  const found = literal ?? named;
  return found == null
    ? null
    : { version: found, protocol: Math.trunc(Number(number)) };
}

function bundleCheck(root: string, outFile: string): Check {
  const shown = path.relative(root, outFile);
  if (!existsSync(outFile))
    return {
      status: "fail",
      title: `There's no bundle at ${shown}.`,
      fix: "run npm run build.",
    };
  const info = bundleInfo(readFileSync(outFile, "utf8"));
  if (info == null)
    return {
      status: "fail",
      title: `The bundle at ${shown} doesn't say which @sveltenative/core release built it.`,
      fix: "run npm run build.",
    };
  if (info.version !== version || info.protocol !== protocol)
    return {
      status: "fail",
      title: `The bundle was built with @sveltenative/core ${info.version} (protocol ${String(info.protocol)}), but the installed package is ${version} (protocol ${String(protocol)}).`,
      fix: "run npm run build.",
    };
  return {
    status: "ok",
    title: `The bundle at ${shown}, built with @sveltenative/core ${version} (protocol ${String(protocol)})`,
  };
}

function bundleFolders(ios: string, outFile: string): Set<string> {
  const names = new Set<string>();
  let folder = path.dirname(outFile);
  while (folder.startsWith(`${ios}${path.sep}`)) {
    const parts = path.relative(ios, folder).split(path.sep);
    for (const index of parts.keys()) names.add(parts.slice(index).join("/"));
    folder = path.dirname(folder);
  }
  return names;
}

function isInResources(pbxproj: string, id: string): boolean {
  return new RegExp(
    String.raw`in Resources \*/ = \{isa = PBXBuildFile; fileRef = ${id}\b`,
  ).test(pbxproj);
}

function isBundled(pbxproj: string, ios: string, outFile: string): boolean {
  const folders = bundleFolders(ios, outFile);
  const file = path.basename(outFile);
  const references =
    /(\w+) \/\*[^*]*\*\/ = \{\s*isa = (PBXFileReference|PBXFileSystemSynchronizedRootGroup);([^}]*)\}/g;
  for (const [, id = "", isa, body = ""] of pbxproj.matchAll(references)) {
    const value = /\bpath = "?([^";]+)"?;/.exec(body)?.[1];
    if (value == null) continue;
    if (isa === "PBXFileSystemSynchronizedRootGroup") {
      if (folders.has(value)) return true;
      continue;
    }
    const isFolder = body.includes("lastKnownFileType = folder;");
    const isMatch = isFolder
      ? folders.has(value)
      : value === file || value.endsWith(`/${file}`);
    if (isMatch && isInResources(pbxproj, id)) return true;
  }
  return false;
}

function resourcesCheck(
  xcodeproj: string,
  outFile: string,
  root: string,
): Check {
  const pbxproj = readFileSync(path.join(xcodeproj, "project.pbxproj"), "utf8");
  const shown = path.relative(root, path.dirname(outFile));
  return isBundled(pbxproj, path.dirname(xcodeproj), outFile)
    ? { status: "ok", title: "The bundle's folder is in the app's resources" }
    : {
        status: "fail",
        title: `The Xcode project doesn't include the bundle's folder, ${shown}, so the app can't load app.js.`,
        fix: `in Xcode, add ${shown} to the app target as a folder reference, or set outFile to a folder the target already includes.`,
      };
}

function swiftVersion(folder: string): string | null {
  const file = path.join(folder, "Sources", "SvelteNative", "Version.swift");
  if (!existsSync(file)) return null;
  return /version = "([^"]+)"/.exec(readFileSync(file, "utf8"))?.[1] ?? null;
}

function swiftPackage(xcodeproj: string): SwiftPackage | null {
  const pbxproj = readFileSync(path.join(xcodeproj, "project.pbxproj"), "utf8");
  const relative =
    /isa = XCLocalSwiftPackageReference;[^}]*?relativePath = "?([^";]+)"?;/.exec(
      pbxproj,
    )?.[1];
  if (relative == null) return null;
  const folder = path.resolve(path.dirname(xcodeproj), relative);
  return { folder, version: swiftVersion(folder) };
}

const pointAtPackage =
  "point the Xcode project's local package at node_modules/@sveltenative/core, the Swift package that comes with the npm package.";

function swiftCheck(swift: SwiftPackage | null): Check {
  if (swift == null)
    return {
      status: "fail",
      title:
        "The Xcode project doesn't depend on the SvelteNative Swift package in node_modules/@sveltenative/core.",
      fix: "add node_modules/@sveltenative/core to the project with Xcode's Add Package Dependencies, Add Local.",
    };
  if (!existsSync(path.join(swift.folder, "Sources", "SvelteNative")))
    return {
      status: "fail",
      title: `There's no SvelteNative Swift package at ${swift.folder}.`,
      fix: "install the app's dependencies. If a workspace installs @sveltenative/core in another node_modules folder, point the Xcode project's local package there.",
    };
  return swift.version === version
    ? {
        status: "ok",
        title: `The Swift package at ${swift.folder} is ${version}, the same as the npm package`,
      }
    : {
        status: "fail",
        title: `The Swift package at ${swift.folder} is ${swift.version ?? "unknown"}, but the npm package is ${version}.`,
        fix: pointAtPackage,
      };
}

function protocolCheck(swift: SwiftPackage | null): Check | null {
  if (swift == null) return null;
  const file = path.join(
    swift.folder,
    "Sources",
    "SvelteNative",
    "NodeStore.swift",
  );
  if (!existsSync(file)) return null;
  const found = /protocolVersion = (\d+)/.exec(readFileSync(file, "utf8"))?.[1];
  if (found == null)
    return {
      status: "fail",
      title: `The Swift package predates bridge protocol checks, so it can't run a bundle that needs protocol ${String(protocol)}.`,
      fix: pointAtPackage,
    };
  return Math.trunc(Number(found)) === protocol
    ? {
        status: "ok",
        title: `The Swift package speaks bridge protocol ${String(protocol)}, like the bundle`,
      }
    : {
        status: "fail",
        title: `The Swift package speaks bridge protocol ${found}, but the bundle needs protocol ${String(protocol)}.`,
        fix: pointAtPackage,
      };
}

function hermesCheck(
  swift: SwiftPackage | null,
  outFile: string | null,
  root: string,
): Check | null {
  if (
    swift == null ||
    outFile == null ||
    !existsSync(bytecodeFile(path.resolve(root, outFile)))
  )
    return null;
  return ["hermesvm.xcframework", "FormatJSIntlCore.xcframework"].every(
    (framework) => existsSync(path.join(swift.folder, "Hermes", framework)),
  )
    ? {
        status: "ok",
        title:
          "The Swift package includes Hermes, which runs the bundle's bytecode",
      }
    : {
        status: "fail",
        title:
          "The bundle is Hermes bytecode, but the Swift package has no Hermes, so the app can't run it.",
        fix: "run npm run build, which adds Hermes to the Swift package, then build the app again. If Xcode has the project open, run File > Packages > Reset Package Caches first.",
      };
}

function files(folder: string, extension: string): Array<string> {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter(
      (entry) =>
        entry.isFile() &&
        entry.name.endsWith(extension) &&
        path
          .relative(folder, entry.parentPath)
          .split(path.sep)
          .every((part) => !(part === "node_modules" || part === "build")),
    )
    .map((entry) => path.join(entry.parentPath, entry.name));
}

function isDeclared(xcodeproj: string, key: string): boolean {
  const ios = path.dirname(xcodeproj);
  return [
    ...files(ios, ".plist"),
    path.join(ios, "project.yml"),
    path.join(xcodeproj, "project.pbxproj"),
  ]
    .filter((file) => existsSync(file))
    .some((file) => readFileSync(file, "utf8").includes(key));
}

const dragType = "dev.sveltenative.value";

function dragTypeCheck(root: string, xcodeproj: string): Check | null {
  const isUsesDraggable = files(path.join(root, "src"), ".svelte").some(
    (file) => /\sdraggable\b/.test(readFileSync(file, "utf8")),
  );
  if (!isUsesDraggable) return null;
  return isDeclared(xcodeproj, dragType)
    ? { status: "ok", title: `Info.plist declares ${dragType} for draggable` }
    : {
        status: "warn",
        title: `The app uses draggable, but Info.plist doesn't declare ${dragType}, the type of dragged values, so iOS doesn't know they're JSON.`,
        fix: `add a UTExportedTypeDeclarations entry with UTTypeIdentifier ${dragType} and UTTypeConformsTo public.json to Info.plist, or to info.properties in project.yml.`,
      };
}

function schemeCheck(root: string, xcodeproj: string): Check | null {
  const isUsesRouter = files(path.join(root, "src"), ".svelte").some((file) =>
    readFileSync(file, "utf8").includes("<Router"),
  );
  if (!isUsesRouter) return null;
  const isRegistered = isDeclared(xcodeproj, "CFBundleURLSchemes");
  const scheme = path.basename(xcodeproj, ".xcodeproj").toLowerCase();
  return isRegistered
    ? { status: "ok", title: "Info.plist registers a URL scheme for <Router>" }
    : {
        status: "warn",
        title: `The app uses <Router>, but Info.plist registers no URL scheme, so links that start with ${scheme}:// don't open it.`,
        fix: "add CFBundleURLTypes with a CFBundleURLSchemes entry to Info.plist, or to info.properties in project.yml.",
      };
}

const scriptIdiom =
  /\bidiom\s*[!=]==?\s*["'](?:phone|pad)["']|["'](?:phone|pad)["']\s*[!=]==?\s*[\w.]*\bidiom\b/;
const swiftIdiom =
  /\buserInterfaceIdiom\s*[!=]=\s*\.(?:phone|pad)\b|\.(?:phone|pad)\s*[!=]=\s*[\w.]*\buserInterfaceIdiom\b/;

function idiomCheck(root: string, xcodeproj: string): Check | null {
  const scripts = [".svelte", ".ts", ".js"].flatMap((extension) =>
    files(path.join(root, "src"), extension),
  );
  const matches = [
    ...scripts.filter((file) => scriptIdiom.test(readFileSync(file, "utf8"))),
    ...files(path.dirname(xcodeproj), ".swift").filter((file) =>
      swiftIdiom.test(readFileSync(file, "utf8")),
    ),
  ]
    .map((file) => path.relative(root, file))
    .toSorted((a, b) => a.localeCompare(b));
  const [first] = matches;
  if (first == null) return null;
  const consequence =
    "the device idiom with phone or pad to pick a layout, so the layout can be wrong on an iPhone Duo, in Split View, or in a resized iPad window.";
  return {
    status: "warn",
    title:
      matches.length === 1
        ? `${first} compares ${consequence}`
        : `${new Intl.ListFormat("en", { type: "conjunction" }).format(matches)} compare ${consequence}`,
    fix: "pick the layout from `env.horizontalSizeClass` or `env.viewportWidth`, which follow the space available to the app, or from the size class in Swift.",
  };
}

async function appChecks(root: string): Promise<Array<Check | null>> {
  let xcodeproj: string;
  try {
    xcodeproj = project(root);
  } catch {
    return [
      {
        status: "fail",
        title: "There's no Xcode project in ios/.",
        fix: "run doctor from the app's folder, the one with package.json and ios/.",
      },
    ];
  }
  let outFile: string | null;
  try {
    const api = await pluginApi(root, "doctor");
    outFile = api.outFile();
  } catch {
    outFile = null;
  }
  const swift = swiftPackage(xcodeproj);
  return [
    outFile == null
      ? {
          status: "fail",
          title:
            "The Vite config doesn't use the svelteNative() plugin, so doctor can't find the bundle.",
          fix: "add svelteNative({ outFile }) to the plugins in vite.config.ts.",
        }
      : bundleCheck(root, outFile),
    outFile == null ? null : resourcesCheck(xcodeproj, outFile, root),
    swiftCheck(swift),
    protocolCheck(swift),
    hermesCheck(swift, outFile, root),
    schemeCheck(root, xcodeproj),
    dragTypeCheck(root, xcodeproj),
    idiomCheck(root, xcodeproj),
  ];
}

function system(): Options {
  return {
    root: process.cwd(),
    run: (command, args) =>
      execFileSync(command, args, {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }),
    node: process.versions.node,
    print: (line) => process.stdout.write(`${line}\n`),
  };
}

export async function doctor(
  { root, run, node, print }: Options = system(),
): Promise<{ isHealthy: boolean }> {
  const checks = [
    nodeCheck(node),
    xcodeCheck(run),
    simulatorCheck(run),
    ...(await appChecks(root)),
  ];
  let isHealthy = true;
  for (const check of checks) {
    if (check == null) continue;
    print(`${marks[check.status]} ${check.title}`);
    if (check.fix != null) print(`  Fix: ${check.fix}`);
    if (check.status === "fail") isHealthy = false;
  }
  return { isHealthy };
}
