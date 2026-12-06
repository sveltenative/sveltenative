import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { DeviceList } from "@sveltenative/core/ios";
import { doctor } from "@sveltenative/core/doctor";
import { protocol, version } from "@sveltenative/core/protocol";

const devices: DeviceList = {
  devices: {
    "com.apple.CoreSimulator.SimRuntime.iOS-27-2": [
      {
        udid: "PRO",
        name: "iPhone 18 Pro",
        state: "Shutdown",
        isAvailable: true,
      },
    ],
  },
};

const pbxproj = `
		10 /* JavaScript in Resources */ = {isa = PBXBuildFile; fileRef = 11 /* JavaScript */; };
		11 /* JavaScript */ = {isa = PBXFileReference; lastKnownFileType = folder; name = JavaScript; path = HelloApp/JavaScript; sourceTree = SOURCE_ROOT; };
		22 /* XCLocalSwiftPackageReference "../node_modules/@sveltenative/core" */ = {isa = XCLocalSwiftPackageReference; relativePath = "../node_modules/@sveltenative/core"; };
`;

function packageFolder(root: string): string {
  return path.join(root, "node_modules", "@sveltenative", "core");
}

function app({
  bundle = `globalThis.__svelteBundle={version:jg,protocol:${String(protocol)}};var a=1,jg=\`${version}\`,Mg=2;`,
  swift = {
    version,
    store: `nonisolated static let protocolVersion = ${String(protocol)}`,
  },
  project = pbxproj,
  router = false,
  scheme = false,
  draggable = false,
  dragType = false,
}: {
  bundle?: string | null;
  swift?: { version: string; store: string } | null;
  project?: string;
  router?: boolean;
  scheme?: boolean;
  draggable?: boolean;
  dragType?: boolean;
} = {}): string {
  const cache = path.resolve(import.meta.dirname, "../node_modules/.cache");
  mkdirSync(cache, { recursive: true });
  const root = mkdtempSync(path.join(cache, "doctor-"));
  const plugin = JSON.stringify(
    path.resolve(import.meta.dirname, "../src/vite.ts"),
  );
  writeFileSync(
    path.join(root, "vite.config.ts"),
    `import { svelteNative } from ${plugin};\nexport default { plugins: [svelteNative({ outFile: "ios/HelloApp/JavaScript/app.js" })] };\n`,
  );
  mkdirSync(path.join(root, "src"));
  writeFileSync(
    path.join(root, "src", "App.svelte"),
    [
      router ? "<Router />" : "<p>Hi</p>",
      ...(draggable ? ["<p draggable={{ id: 1 }}>Card</p>"] : []),
    ].join("\n"),
  );
  mkdirSync(path.join(root, "ios", "HelloApp", "JavaScript"), {
    recursive: true,
  });
  if (bundle != null)
    writeFileSync(
      path.join(root, "ios", "HelloApp", "JavaScript", "app.js"),
      bundle,
    );
  mkdirSync(path.join(root, "ios", "HelloApp.xcodeproj"));
  writeFileSync(
    path.join(root, "ios", "HelloApp.xcodeproj", "project.pbxproj"),
    project,
  );
  if (swift != null) {
    const sources = path.join(packageFolder(root), "Sources", "SvelteNative");
    mkdirSync(sources, { recursive: true });
    writeFileSync(
      path.join(sources, "Version.swift"),
      `public nonisolated static let version = "${swift.version}"`,
    );
    writeFileSync(path.join(sources, "NodeStore.swift"), swift.store);
  }
  writeFileSync(
    path.join(root, "ios", "HelloApp", "Info.plist"),
    [
      "<dict>",
      ...(scheme
        ? [
            "<key>CFBundleURLSchemes</key><array><string>helloapp</string></array>",
          ]
        : []),
      ...(dragType
        ? ["<key>UTTypeIdentifier</key><string>dev.sveltenative.value</string>"]
        : []),
      "</dict>",
    ].join(""),
  );
  return root;
}

function machine({
  xcode = "Xcode 27.2\nBuild version 27C5\n",
  list = devices,
} = {}): (command: string, args: Array<string>) => string {
  return (command, args) => {
    if (command === "xcodebuild" && args[0] === "-version") {
      if (xcode === "")
        throw new Error(
          "xcode-select: error: tool 'xcodebuild' requires Xcode",
        );
      return xcode;
    }
    if (command === "xcrun") return JSON.stringify(list);
    throw new Error(`unexpected ${command} ${args.join(" ")}`);
  };
}

async function report(
  root: string,
  options: { run?: ReturnType<typeof machine>; node?: string } = {},
) {
  const lines: Array<string> = [];
  const { isHealthy } = await doctor({
    root,
    run: options.run ?? machine(),
    node: options.node ?? "24.1.0",
    print: (line: string) => {
      lines.push(line);
    },
  });
  return { isHealthy, lines };
}

describe("sveltenative doctor", () => {
  it("passes a healthy app and prints one line per check", async () => {
    const root = app();
    const { isHealthy, lines } = await report(root);
    expect(lines).toEqual([
      "✓ Node 24.1.0",
      "✓ Xcode 27.2",
      "✓ A simulator to run on: iPhone 18 Pro",
      `✓ The bundle at ios/HelloApp/JavaScript/app.js, built with @sveltenative/core ${version} (protocol ${String(protocol)})`,
      "✓ The bundle's folder is in the app's resources",
      `✓ The Swift package at ${packageFolder(root)} is ${version}, the same as the npm package`,
      `✓ The Swift package speaks bridge protocol ${String(protocol)}, like the bundle`,
    ]);
    expect(isHealthy).toBe(true);
  }, 60_000);

  it("names a Swift package that doesn't match the npm package", async () => {
    const root = app({
      swift: { version: "0.1.0", store: "final class NodeStore {}" },
    });
    const { isHealthy, lines } = await report(root);
    expect(isHealthy).toBe(false);
    expect(lines).toContain(
      `✗ The Swift package at ${packageFolder(root)} is 0.1.0, but the npm package is ${version}.`,
    );
    expect(lines).toContain(
      `✗ The Swift package predates bridge protocol checks, so it can't run a bundle that needs protocol ${String(protocol)}.`,
    );
    expect(lines.at(-1)).toBe(
      "  Fix: point the Xcode project's local package at node_modules/@sveltenative/core, the Swift package that comes with the npm package.",
    );
    const missing = app({ swift: null });
    const unresolved = await report(missing);
    expect(unresolved.lines).toContain(
      `✗ There's no SvelteNative Swift package at ${packageFolder(missing)}.`,
    );
  }, 60_000);

  it("reports a missing or stale bundle, and a bundle outside the app's resources", async () => {
    const missing = await report(app({ bundle: null }));
    expect(missing.lines).toContain(
      "✗ There's no bundle at ios/HelloApp/JavaScript/app.js.",
    );
    expect(missing.lines).toContain("  Fix: run npm run build.");
    const stale = await report(
      app({
        bundle: 'globalThis.__svelteBundle={version:"0.0.9",protocol:1};',
      }),
    );
    expect(stale.lines).toContain(
      `✗ The bundle was built with @sveltenative/core 0.0.9 (protocol 1), but the installed package is ${version} (protocol ${String(protocol)}).`,
    );
    const file = await report(
      app({
        project:
          '\t\t12 /* app.js in Resources */ = {isa = PBXBuildFile; fileRef = 13 /* app.js */; };\n\t\t13 /* app.js */ = {isa = PBXFileReference; lastKnownFileType = sourcecode.javascript; path = app.js; sourceTree = "<group>"; };\n',
      }),
    );
    expect(file.lines).toContain(
      "✓ The bundle's folder is in the app's resources",
    );
    const outside = await report(app({ project: "" }));
    expect(outside.lines).toContain(
      "✗ The Xcode project doesn't include the bundle's folder, ios/HelloApp/JavaScript, so the app can't load app.js.",
    );
    expect(outside.lines).toContain(
      "✗ The Xcode project doesn't depend on the SvelteNative Swift package in node_modules/@sveltenative/core.",
    );
  }, 60_000);

  it("reports old Node, missing Xcode, and no simulator, each with a fix", async () => {
    const { isHealthy, lines } = await report(app(), {
      node: "20.11.0",
      run: machine({ xcode: "", list: { devices: {} } }),
    });
    expect(isHealthy).toBe(false);
    expect(lines.slice(0, 6)).toEqual([
      "✗ Node 20.11.0 is older than Vite supports.",
      "  Fix: install Node 22.12 or later, or 20.19 or later.",
      "✗ Xcode isn't installed, or xcode-select points at the Command Line Tools.",
      "  Fix: install Xcode 26 or later, then run sudo xcode-select -s /Applications/Xcode.app.",
      "✗ There's no available iPhone simulator.",
      "  Fix: add one in Xcode's Devices and Simulators window.",
    ]);
  }, 60_000);

  it("compares the bridge protocol of the Swift package", async () => {
    const root = app({
      swift: { version, store: "nonisolated static let protocolVersion = 3" },
    });
    const { lines } = await report(root);
    expect(lines).toContain(
      `✗ The Swift package speaks bridge protocol 3, but the bundle needs protocol ${String(protocol)}.`,
    );
  }, 60_000);

  it("checks that the Swift package has Hermes when the bundle is bytecode", async () => {
    const root = app();
    writeFileSync(
      path.join(root, "ios", "HelloApp", "JavaScript", "app.hbc"),
      "",
    );
    const without = await report(root);
    expect(without.isHealthy).toBe(false);
    expect(without.lines).toContain(
      "✗ The bundle is Hermes bytecode, but the Swift package has no Hermes, so the app can't run it.",
    );
    mkdirSync(
      path.join(packageFolder(root), "Hermes", "hermesvm.xcframework"),
      { recursive: true },
    );
    const stale = await report(root);
    expect(stale.isHealthy).toBe(false);
    mkdirSync(
      path.join(packageFolder(root), "Hermes", "FormatJSIntlCore.xcframework"),
      { recursive: true },
    );
    const found = await report(root);
    expect(found.isHealthy).toBe(true);
    expect(found.lines.at(-1)).toBe(
      "✓ The Swift package includes Hermes, which runs the bundle's bytecode",
    );
  }, 60_000);

  it("warns when an app with a Router registers no URL scheme", async () => {
    const without = await report(app({ router: true }));
    expect(without.isHealthy).toBe(true);
    expect(without.lines).toContain(
      "! The app uses <Router>, but Info.plist registers no URL scheme, so links that start with helloapp:// don't open it.",
    );
    const withScheme = await report(app({ router: true, scheme: true }));
    expect(withScheme.lines.at(-1)).toBe(
      "✓ Info.plist registers a URL scheme for <Router>",
    );
  }, 60_000);

  it("warns when an app with draggable elements doesn't declare their type", async () => {
    const without = await report(app({ draggable: true }));
    expect(without.isHealthy).toBe(true);
    expect(without.lines).toContain(
      "! The app uses draggable, but Info.plist doesn't declare dev.sveltenative.value, the type of dragged values, so iOS doesn't know they're JSON.",
    );
    const declared = await report(app({ draggable: true, dragType: true }));
    expect(declared.lines.at(-1)).toBe(
      "✓ Info.plist declares dev.sveltenative.value for draggable",
    );
    const unused = await report(app());
    expect(unused.lines.join("\n")).not.toContain("draggable");
  }, 60_000);
  it("warns when the app picks its layout by comparing the device idiom", async () => {
    const message =
      "compare the device idiom with phone or pad to pick a layout, so the layout can be wrong on an iPhone Duo, in Split View, or in a resized iPad window.";
    const scripts = app();
    writeFileSync(
      path.join(scripts, "src", "Wide.svelte"),
      '{#if env.idiom === "pad"}<div />{/if}',
    );
    mkdirSync(path.join(scripts, "src", "lib"));
    writeFileSync(
      path.join(scripts, "src", "lib", "layout.ts"),
      'export const isPhone = () => "phone" == env.idiom;',
    );
    const both = await report(scripts);
    expect(both.isHealthy).toBe(true);
    expect(both.lines).toContain(
      `! src/lib/layout.ts and src/Wide.svelte ${message}`,
    );
    expect(both.lines).toContain(
      "  Fix: pick the layout from `env.horizontalSizeClass` or `env.viewportWidth`, which follow the space available to the app, or from the size class in Swift.",
    );
    const swift = app();
    writeFileSync(
      path.join(swift, "ios", "HelloApp", "Layout.swift"),
      "let isPad = UIDevice.current.userInterfaceIdiom == .pad",
    );
    const fromSwift = await report(swift);
    expect(fromSwift.lines).toContain(
      "! ios/HelloApp/Layout.swift compares the device idiom with phone or pad to pick a layout, so the layout can be wrong on an iPhone Duo, in Split View, or in a resized iPad window.",
    );
    const other = app();
    writeFileSync(
      path.join(other, "src", "Tv.svelte"),
      '{#if env.idiom === "tv"}<p>Remote</p>{/if}',
    );
    const unrelated = await report(other);
    expect(unrelated.lines.join("\n")).not.toContain("idiom");
  }, 60_000);
});
