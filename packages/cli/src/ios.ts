import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { App, Shell } from "./build.ts";
import type { Host } from "./hosts.ts";
import { host, run, stage, write } from "./hosts.ts";
import { swiftSpecs } from "./link.ts";

async function prepare(ios: Host): Promise<void> {
  if (ios.checkout != null) {
    const { prepareFrameworks } = (await import(
      pathToFileURL(path.join(ios.checkout, "scripts", "ios-frameworks.ts"))
        .href
    )) as { prepareFrameworks: () => Promise<void> };
    await prepareFrameworks();
    return;
  }
  if (
    !existsSync(
      path.join(ios.directory, "Frameworks", "SvelteNativeCore.xcframework"),
    )
  )
    throw new Error(`${ios.directory} is missing its frameworks; reinstall it`);
}

function color(hex: string): Record<string, string> {
  const match = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex);
  if (match == null)
    throw new Error(`${hex} is not a color; use the #rrggbb form`);
  const [red = "0", green = "0", blue = "0"] = match
    .slice(1)
    .map((part) => (Number.parseInt(part, 16) / 255).toFixed(3));
  return { red, green, blue, alpha: "1.000" };
}

function resize(source: string, size: number, target: string): void {
  mkdirSync(path.dirname(target), { recursive: true });
  execFileSync("sips", ["-Z", String(size), source, "--out", target], {
    stdio: "ignore",
  });
}

function catalog(shell: Shell, project: string): void {
  const assets = path.join(project, "Assets.xcassets");
  const info = { author: "xcode", version: 1 };
  rmSync(assets, { recursive: true, force: true });
  write(path.join(assets, "Contents.json"), JSON.stringify({ info }));
  resize(shell.icon, 1024, path.join(assets, "AppIcon.appiconset", "icon.png"));
  write(
    path.join(assets, "AppIcon.appiconset", "Contents.json"),
    JSON.stringify({
      images: [
        {
          filename: "icon.png",
          idiom: "universal",
          platform: "ios",
          size: "1024x1024",
        },
      ],
      info,
    }),
  );
  resize(
    shell.splash.image,
    240,
    path.join(assets, "LaunchImage.imageset", "launch.png"),
  );
  write(
    path.join(assets, "LaunchImage.imageset", "Contents.json"),
    JSON.stringify({
      images: [{ filename: "launch.png", idiom: "universal", scale: "3x" }],
      info,
    }),
  );
  write(
    path.join(assets, "LaunchBackground.colorset", "Contents.json"),
    JSON.stringify({
      colors: [
        {
          color: {
            "color-space": "srgb",
            components: color(shell.splash.background),
          },
          idiom: "universal",
        },
      ],
      info,
    }),
  );
}

function registration(shell: Shell, specs: Array<{ type: string }>): string {
  const { modules } = shell.linked.ios;
  const lines: Array<string> = [];
  if (modules.length > 0)
    lines.push(
      `  registerModules(${modules.map((name) => `${name}.self`).join(", ")})`,
    );
  if (specs.length > 0)
    lines.push(
      `  registerNativeModules(${specs.map((spec) => `${spec.type}.self`).join(", ")})`,
    );
  const body = lines.length === 0 ? "" : `\n${lines.join("\n")}\n`;
  return `import SvelteNative\n\n@MainActor\nfunc registerAppModules() {${body}}\n`;
}

function packageName(url: string): string {
  return path.basename(url).replace(/\.git$/, "");
}

function generate(shell: Shell, ios: Host, project: string): void {
  const isDev = shell.stamp != null;
  const { linked } = shell;
  catalog(shell, project);
  const modules = path.join(project, "Generated", "Modules.swift");
  const specs = swiftSpecs(linked);
  const specDirectory = path.join(project, "Generated", "Specs");
  rmSync(specDirectory, { recursive: true, force: true });
  for (const spec of specs)
    write(path.join(specDirectory, spec.name), spec.text);
  write(modules, registration(shell, specs));
  const packages = Object.fromEntries(
    linked.ios.packages.map((item) => [
      packageName(item.url),
      {
        url: item.url,
        ...(item.exact == null
          ? { from: item.version ?? "1.0.0" }
          : { exactVersion: item.exact }),
      },
    ]),
  );
  const products = linked.ios.packages.flatMap((item) =>
    item.products.map((product) => ({
      package: packageName(item.url),
      product,
    })),
  );
  const spec = {
    name: shell.product,
    options: {
      bundleIdPrefix: shell.id.split(".").slice(0, -1).join("."),
      deploymentTarget: { iOS: "26.0" },
    },
    packages: { SvelteNative: { path: ios.directory }, ...packages },
    targets: {
      [shell.product]: {
        type: "application",
        platform: "iOS",
        sources: [
          "Assets.xcassets",
          modules,
          ...(specs.length > 0 ? [specDirectory] : []),
          ...linked.ios.sources,
          ...(isDev
            ? [path.join(ios.directory, "DevApp", "App")]
            : [
                "Sources",
                { path: "app", type: "folder", buildPhase: "resources" },
              ]),
        ],
        dependencies: [{ package: "SvelteNative" }, ...products],
        info: {
          path: path.join(project, "Generated", "Info.plist"),
          properties: {
            CFBundleDisplayName: shell.name,
            CFBundleShortVersionString: shell.version,
            CFBundleVersion: String(shell.build),
            UILaunchScreen: {
              UIColorName: "LaunchBackground",
              UIImageName: "LaunchImage",
            },
            UIApplicationSceneManifest: {
              UIApplicationSupportsMultipleScenes: false,
            },
            UISupportedInterfaceOrientations: [
              "UIInterfaceOrientationPortrait",
              "UIInterfaceOrientationLandscapeLeft",
              "UIInterfaceOrientationLandscapeRight",
            ],
            ...linked.ios.info,
            ...(shell.origin != null && { sveltenativeOrigin: shell.origin }),
            ...(shell.stamp != null && {
              sveltenativeSourceStamp: shell.stamp,
            }),
            ...(shell.driver && { sveltenativeDriver: true }),
            ...((isDev || shell.driver) && {
              NSAppTransportSecurity: { NSAllowsLocalNetworking: true },
            }),
          },
        },
        settings: {
          base: {
            PRODUCT_NAME: shell.product,
            PRODUCT_BUNDLE_IDENTIFIER: shell.id,
            SWIFT_VERSION: "6.0",
            ASSETCATALOG_COMPILER_APPICON_NAME: "AppIcon",
          },
        },
      },
    },
  };
  const file = path.join(project, "project.json");
  write(file, JSON.stringify(spec, null, 2));
  run("xcodegen", ["generate", "--quiet", "--spec", file], project);
}

function xcodebuild(
  shell: Shell,
  project: string,
  configuration: string,
  args: Array<string>,
): void {
  run(
    "xcodebuild",
    [
      "-project",
      path.join(project, `${shell.product}.xcodeproj`),
      "-scheme",
      shell.product,
      "-configuration",
      configuration,
      "-derivedDataPath",
      path.join(project, "build"),
      "-quiet",
      "ARCHS=arm64",
      ...args,
    ],
    project,
  );
}

function exportOptions(team: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "https://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n  <key>method</key>\n  <string>app-store-connect</string>\n  <key>teamID</key>\n  <string>${team}</string>\n</dict>\n</plist>\n`;
}

export async function buildIos(
  app: App,
  { simulator, team }: { simulator: boolean; team: string | undefined },
): Promise<Array<string>> {
  const ios = host("ios");
  await prepare(ios);
  const project = path.join(app.root, ".sveltenative", "ios");
  stage(app.bundle, path.join(project, "app"), "ios");
  write(
    path.join(project, "Sources", "main.swift"),
    "import SvelteNative\nimport UIKit\n\nregisterAppModules()\nUIApplicationMain(\n  CommandLine.argc, CommandLine.unsafeArgv, nil, NSStringFromClass(SvelteNativeAppDelegate.self))\n",
  );
  generate(app, ios, project);
  const out = path.join(app.root, "dist", "ios");
  const derived = path.join(project, "build");
  if (team != null && !simulator) {
    const archive = path.join(derived, `${app.product}.xcarchive`);
    xcodebuild(app, project, "Release", [
      "-destination",
      "generic/platform=iOS",
      "-archivePath",
      archive,
      "-allowProvisioningUpdates",
      `DEVELOPMENT_TEAM=${team}`,
      "CODE_SIGN_STYLE=Automatic",
      "archive",
    ]);
    const options = path.join(derived, "ExportOptions.plist");
    write(options, exportOptions(team));
    run(
      "xcodebuild",
      [
        "-exportArchive",
        "-archivePath",
        archive,
        "-exportOptionsPlist",
        options,
        "-exportPath",
        path.join(out, "device"),
        "-allowProvisioningUpdates",
      ],
      project,
    );
    return [path.join(out, "device", `${app.product}.ipa`)];
  }
  xcodebuild(app, project, "Release", [
    "-destination",
    simulator ? "generic/platform=iOS Simulator" : "generic/platform=iOS",
    ...(simulator
      ? ["CODE_SIGN_IDENTITY=-", "CODE_SIGN_STYLE=Manual"]
      : ["CODE_SIGNING_ALLOWED=NO"]),
    "DEPLOYMENT_POSTPROCESSING=YES",
    "build",
  ]);
  const sdk = simulator ? "iphonesimulator" : "iphoneos";
  const target = path.join(out, simulator ? "simulator" : "device");
  const copy = path.join(target, `${app.product}.app`);
  rmSync(copy, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  cpSync(
    path.join(
      derived,
      "Build",
      "Products",
      `Release-${sdk}`,
      `${app.product}.app`,
    ),
    copy,
    { recursive: true, verbatimSymlinks: true },
  );
  return [copy];
}

export async function buildIosDevApp(shell: Shell): Promise<string> {
  const ios = host("ios");
  await prepare(ios);
  const project = path.join(shell.root, ".sveltenative", "dev-ios");
  generate(shell, ios, project);
  xcodebuild(shell, project, "Debug", [
    "-destination",
    "generic/platform=iOS Simulator",
    "CODE_SIGN_IDENTITY=-",
    "CODE_SIGN_STYLE=Manual",
    "build",
  ]);
  return path.join(
    project,
    "build",
    "Build",
    "Products",
    "Debug-iphonesimulator",
    `${shell.product}.app`,
  );
}
