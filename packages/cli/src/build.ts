import type { AppOptions } from "@sveltenative/core/vite";
import remapping from "@jridgewell/remapping";
import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";
import { createBuilder } from "vite";

type BuildPlatform = "ios" | "android";
type App = {
  root: string;
  name: string;
  product: string;
  id: string;
  origin: string;
  version: string;
  build: number;
  bundle: string;
};

const repo = path.resolve(import.meta.dirname, "..", "..", "..");
const PLUGIN = "sveltenative:native";
const HERMESC: Partial<Record<string, string>> = {
  darwin: "osx-bin/hermesc",
  linux: "linux64-bin/hermesc",
  win32: "win64-bin/hermesc.exe",
};
const SKIPPED = /^main\.js$|\.map$|^\.vite(?:\/|$)/;

function run(command: string, args: Array<string>, cwd: string): void {
  execFileSync(command, args, { cwd, stdio: "inherit" });
}

function write(file: string, text: string): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function hosts(platform: BuildPlatform): string {
  const directory = path.join(repo, "hosts", platform);
  if (!existsSync(directory))
    throw new Error(
      `release builds need the ${platform} host sources, which ship with a Svelte Native checkout`,
    );
  return directory;
}

function slug(name: string): string {
  return name.replace(/^@[^/]+\//, "").replaceAll(/[^a-z0-9]/gi, "");
}

function buildNumber(version: string): number {
  const [major = 0, minor = 0, patch = 0] = version
    .split(/[.+-]/, 3)
    .map((part) => Math.trunc(Number(part)) || 0);
  return Math.max(1, major * 1_000_000 + minor * 1000 + patch);
}

export function hermesc(): string {
  const bin = HERMESC[process.platform];
  if (bin == null)
    throw new Error(`hermesc has no build for ${process.platform}`);
  const require = createRequire(import.meta.url);
  return path.join(
    path.dirname(require.resolve("hermes-compiler/package.json")),
    "hermesc",
    bin,
  );
}

export function compile(bundle: string): void {
  const source = path.join(bundle, "main.js");
  const output = path.join(bundle, "main.hbc");
  run(
    hermesc(),
    [
      "-O",
      "-w",
      "-Xes6-block-scoping",
      "-emit-binary",
      "-output-source-map",
      `-out=${output}`,
      source,
    ],
    bundle,
  );
  const jsMap = readFileSync(`${source}.map`, "utf8");
  const composed = remapping(readFileSync(`${output}.map`, "utf8"), (file) =>
    path.basename(file) === "main.js" ? jsMap : null,
  );
  writeFileSync(`${output}.map`, composed.toString());
}

export async function bundleApp(root: string): Promise<App> {
  const builder = await createBuilder({ root, mode: "production" });
  await builder.buildApp();
  const plugin = builder.config.plugins.find((item) => item.name === PLUGIN);
  const native = builder.environments.native;
  if (plugin == null || native == null)
    throw new Error(
      "the Vite config has no Svelte Native plugin; add `sveltenative()` or `sveltekitNative()`",
    );
  const options = (plugin.api as { app?: AppOptions } | undefined)?.app ?? {};
  const bundle = path.resolve(root, native.config.build.outDir);
  compile(bundle);
  const manifest = JSON.parse(
    readFileSync(path.join(root, "package.json"), "utf8"),
  ) as { name?: string; version?: string };
  const name = options.name ?? manifest.name ?? path.basename(root);
  const product = slug(name) === "" ? "App" : slug(name);
  const version = manifest.version ?? "1.0.0";
  return {
    root,
    name,
    product,
    id: options.id ?? `com.example.${product.toLowerCase()}`,
    origin: (options.origin ?? "https://localhost").replace(/\/+$/, ""),
    version,
    build: buildNumber(version),
    bundle,
  };
}

function stage(app: App, target: string): void {
  rmSync(target, { recursive: true, force: true });
  cpSync(app.bundle, target, {
    recursive: true,
    filter: (file) =>
      !SKIPPED.test(path.relative(app.bundle, file).replaceAll("\\", "/")),
  });
}

function iosProject(app: App, project: string): object {
  return {
    name: app.product,
    options: {
      bundleIdPrefix: app.id.split(".").slice(0, -1).join("."),
      deploymentTarget: { iOS: "26.0" },
    },
    packages: { SvelteNative: { path: hosts("ios") } },
    targets: {
      [app.product]: {
        type: "application",
        platform: "iOS",
        sources: [
          "Sources",
          { path: "app", type: "folder", buildPhase: "resources" },
        ],
        dependencies: [{ package: "SvelteNative" }],
        info: {
          path: path.join(project, "Generated", "Info.plist"),
          properties: {
            CFBundleDisplayName: app.name,
            CFBundleShortVersionString: app.version,
            CFBundleVersion: String(app.build),
            SNOrigin: app.origin,
            UILaunchScreen: {},
            UIApplicationSceneManifest: {
              UIApplicationSupportsMultipleScenes: false,
            },
            UISupportedInterfaceOrientations: [
              "UIInterfaceOrientationPortrait",
              "UIInterfaceOrientationLandscapeLeft",
              "UIInterfaceOrientationLandscapeRight",
            ],
          },
        },
        settings: {
          base: {
            PRODUCT_NAME: app.product,
            PRODUCT_BUNDLE_IDENTIFIER: app.id,
            SWIFT_VERSION: "6.0",
          },
        },
      },
    },
  };
}

async function buildIos(
  app: App,
  { simulator, team }: { simulator: boolean; team: string | undefined },
): Promise<Array<string>> {
  const { prepareFrameworks } = (await import(
    pathToFileURL(path.join(repo, "scripts", "ios-frameworks.ts")).href
  )) as { prepareFrameworks: () => Promise<void> };
  await prepareFrameworks();
  const project = path.join(app.root, ".sveltenative", "ios");
  stage(app, path.join(project, "app"));
  write(
    path.join(project, "Sources", "main.swift"),
    "import SvelteNative\nimport UIKit\n\nUIApplicationMain(\n  CommandLine.argc, CommandLine.unsafeArgv, nil, NSStringFromClass(SvelteNativeAppDelegate.self))\n",
  );
  const spec = path.join(project, "project.json");
  write(spec, JSON.stringify(iosProject(app, project), null, 2));
  run("xcodegen", ["generate", "--quiet", "--spec", spec], project);
  const out = path.join(app.root, "dist", "ios");
  const derived = path.join(project, "build");
  const xcode = [
    "-project",
    path.join(project, `${app.product}.xcodeproj`),
    "-scheme",
    app.product,
    "-configuration",
    "Release",
    "-derivedDataPath",
    derived,
    "-quiet",
    "ARCHS=arm64",
  ];
  if (team != null && !simulator) {
    const archive = path.join(derived, `${app.product}.xcarchive`);
    run(
      "xcodebuild",
      [
        ...xcode,
        "-destination",
        "generic/platform=iOS",
        "-archivePath",
        archive,
        "-allowProvisioningUpdates",
        `DEVELOPMENT_TEAM=${team}`,
        "CODE_SIGN_STYLE=Automatic",
        "archive",
      ],
      project,
    );
    const options = path.join(derived, "ExportOptions.plist");
    write(
      options,
      `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "https://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n  <key>method</key>\n  <string>app-store-connect</string>\n  <key>teamID</key>\n  <string>${team}</string>\n</dict>\n</plist>\n`,
    );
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
  const sdk = simulator ? "iphonesimulator" : "iphoneos";
  run(
    "xcodebuild",
    [
      ...xcode,
      "-destination",
      simulator ? "generic/platform=iOS Simulator" : "generic/platform=iOS",
      ...(simulator
        ? ["CODE_SIGN_IDENTITY=-", "CODE_SIGN_STYLE=Manual"]
        : ["CODE_SIGNING_ALLOWED=NO"]),
      "DEPLOYMENT_POSTPROCESSING=YES",
      "build",
    ],
    project,
  );
  const built = path.join(
    derived,
    "Build",
    "Products",
    `Release-${sdk}`,
    `${app.product}.app`,
  );
  const target = path.join(out, simulator ? "simulator" : "device");
  const copy = path.join(target, `${app.product}.app`);
  rmSync(copy, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  cpSync(built, copy, { recursive: true, verbatimSymlinks: true });
  return [copy];
}

function androidFiles(app: App, host: string): Record<string, string> {
  const properties = readFileSync(path.join(host, "gradle.properties"), "utf8")
    .split("\n")
    .filter((line) => !line.startsWith("hermesVersion="))
    .join("\n");
  return {
    "settings.gradle.kts": `pluginManagement {\n  repositories {\n    google()\n    mavenCentral()\n    gradlePluginPortal()\n  }\n}\n\ndependencyResolutionManagement {\n  repositories {\n    google()\n    mavenCentral()\n  }\n}\n\nrootProject.name = ${JSON.stringify(app.product)}\n\ninclude(":app")\nincludeBuild(${JSON.stringify(host)})\n`,
    "build.gradle.kts": `plugins {\n  id("com.android.application") version "9.5.3" apply false\n}\n`,
    "gradle.properties": properties,
    "gradle/gradle-daemon-jvm.properties": readFileSync(
      path.join(host, "gradle", "gradle-daemon-jvm.properties"),
      "utf8",
    ),
    "app/build.gradle.kts": `plugins {\n  id("com.android.application")\n}\n\nval keystore = providers.gradleProperty("snKeystore").orNull\n\nandroid {\n  namespace = ${JSON.stringify(app.id)}\n  compileSdk = 37\n  ndkVersion = "29.0.14206865"\n\n  defaultConfig {\n    applicationId = ${JSON.stringify(app.id)}\n    minSdk = 28\n    targetSdk = 37\n    versionCode = ${app.build}\n    versionName = ${JSON.stringify(app.version)}\n    ndk {\n      abiFilters += listOf("arm64-v8a", "x86_64")\n    }\n  }\n\n  signingConfigs {\n    if (keystore != null) {\n      create("release") {\n        storeFile = file(keystore)\n        storePassword = providers.gradleProperty("snKeystorePassword").orNull\n        keyAlias = providers.gradleProperty("snKeyAlias").orNull\n        keyPassword = providers.gradleProperty("snKeyPassword").orNull\n      }\n    }\n  }\n\n  buildTypes {\n    release {\n      isMinifyEnabled = true\n      isShrinkResources = true\n      proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))\n      signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")\n    }\n  }\n\n  androidResources {\n    noCompress += "hbc"\n  }\n\n  packaging {\n    jniLibs {\n      pickFirsts += "**/libc++_shared.so"\n    }\n  }\n\n  compileOptions {\n    sourceCompatibility = JavaVersion.VERSION_17\n    targetCompatibility = JavaVersion.VERSION_17\n  }\n}\n\ndependencies {\n  implementation("dev.sveltenative:sveltenative")\n}\n`,
    "app/src/main/AndroidManifest.xml": `<?xml version="1.0" encoding="utf-8"?>\n<manifest xmlns:android="http://schemas.android.com/apk/res/android">\n\n  <uses-permission android:name="android.permission.INTERNET" />\n\n  <application\n    android:label="@string/app_name"\n    android:theme="@style/Theme.App">\n    <meta-data\n      android:name="dev.sveltenative.origin"\n      android:value=${JSON.stringify(app.origin)} />\n    <activity\n      android:name="dev.sveltenative.SvelteNativeActivity"\n      android:configChanges="orientation|screenSize|screenLayout|smallestScreenSize|uiMode|fontScale|density|keyboard|keyboardHidden"\n      android:exported="true">\n      <intent-filter>\n        <action android:name="android.intent.action.MAIN" />\n        <category android:name="android.intent.category.LAUNCHER" />\n      </intent-filter>\n    </activity>\n  </application>\n</manifest>\n`,
    "app/src/main/res/values/strings.xml": `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n  <string name="app_name">${app.name
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll("'", String.raw`\'`)}</string>\n</resources>\n`,
    "app/src/main/res/values/themes.xml": `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n  <style name="Theme.App" parent="@android:style/Theme.DeviceDefault.Light.NoActionBar">\n    <item name="android:windowLightStatusBar">true</item>\n    <item name="android:windowLightNavigationBar">true</item>\n  </style>\n</resources>\n`,
  };
}

function buildAndroid(app: App): Array<string> {
  const host = hosts("android");
  const project = path.join(app.root, ".sveltenative", "android");
  const files = Object.entries(androidFiles(app, host));
  for (const [file, text] of files) write(path.join(project, file), text);
  stage(app, path.join(project, "app", "src", "main", "assets", "app"));
  const gradlew = path.join(host, "gradlew");
  try {
    run(
      gradlew,
      ["-p", project, ":app:assembleRelease", ":app:bundleRelease", "--quiet"],
      project,
    );
  } finally {
    run(gradlew, ["-p", project, "--stop", "--quiet"], project);
  }
  const outputs = path.join(project, "app", "build", "outputs");
  const out = path.join(app.root, "dist", "android");
  mkdirSync(out, { recursive: true });
  const apk = path.join(out, `${app.product}.apk`);
  const aab = path.join(out, `${app.product}.aab`);
  cpSync(path.join(outputs, "apk", "release", "app-release.apk"), apk);
  cpSync(path.join(outputs, "bundle", "release", "app-release.aab"), aab);
  return [apk, aab];
}

export async function build(
  platform: string | undefined,
  options: { simulator: boolean; team: string | undefined },
): Promise<Array<string>> {
  if (platform !== "ios" && platform !== "android")
    throw new Error("usage: sveltenative build <ios|android>");
  const app = await bundleApp(process.cwd());
  return platform === "ios" ? buildIos(app, options) : buildAndroid(app);
}
