import { cpSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";
import type { App, Shell } from "./build.ts";
import type { Host } from "./hosts.ts";
import { DEV_APP, escapeXml, host, run, stage, write } from "./hosts.ts";
import { kotlinSpecs } from "./link.ts";

const ABIS =
  'providers.gradleProperty("sveltenativeAbis").getOrElse("arm64-v8a,x86_64").split(",")';

function gradle(android: Host, project: string, tasks: Array<string>): void {
  run(
    path.join(
      android.directory,
      process.platform === "win32" ? "gradlew.bat" : "gradlew",
    ),
    ["-p", project, ...tasks, "--no-daemon", "--quiet"],
    project,
  );
}

function kotlinPath(file: string): string {
  return JSON.stringify(file.replaceAll("\\", "/")).replaceAll(
    "$",
    String.raw`\$`,
  );
}

function settings(shell: Shell, android: Host): string {
  const local =
    android.checkout == null
      ? `\n    maven { url = uri(${JSON.stringify(pathToFileURL(path.join(android.directory, "maven")).href)}) }`
      : "";
  const included =
    android.checkout == null
      ? ""
      : `includeBuild(${kotlinPath(android.directory)})\n`;
  return `pluginManagement {\n  repositories {\n    google()\n    mavenCentral()\n    gradlePluginPortal()\n  }\n}\n\ndependencyResolutionManagement {\n  repositories {\n    google()\n    mavenCentral()${local}\n  }\n}\n\nrootProject.name = ${JSON.stringify(shell.product)}\n\ninclude(":app")\n${included}`;
}

const APPLICATION = "dev.sveltenative.generated.ModulesApplication";

function registration(
  shell: Shell,
  specs: Array<{ type: string; module: string }>,
): string {
  const { modules } = shell.linked.android;
  const lines: Array<string> = [];
  if (modules.length > 0)
    lines.push(
      `    registerModules(${modules.map((name) => `{ ${name}() }`).join(", ")})`,
    );
  if (specs.length > 0)
    lines.push(
      `    registerNativeModules(${specs.map((spec) => `${JSON.stringify(spec.module)} to { ${spec.type}() }`).join(", ")})`,
    );
  const body = lines.length === 0 ? "" : `\n${lines.join("\n")}`;
  return `package dev.sveltenative.generated\n\nimport android.app.Application\nimport dev.sveltenative.registerModules\nimport dev.sveltenative.registerNativeModules\n\nclass ModulesApplication : Application() {\n  override fun onCreate() {\n    super.onCreate()${body}\n  }\n}\n`;
}

function overlay(shell: Shell): string {
  const permissions = shell.linked.android.permissions
    .map((name) => `  <uses-permission android:name="${escapeXml(name)}" />\n`)
    .join("");
  return `<?xml version="1.0" encoding="utf-8"?>\n<manifest xmlns:android="http://schemas.android.com/apk/res/android">\n${permissions}  <application android:name="${APPLICATION}" />\n</manifest>\n`;
}

function appBuild(shell: Shell, android: Host): string {
  const isDev = shell.stamp != null;
  const { linked } = shell;
  const dependency =
    android.checkout == null
      ? `dev.sveltenative:sveltenative:${android.version}`
      : "dev.sveltenative:sveltenative";
  const devapp = path.join(android.directory, "devapp", "src", "main");
  const kotlin = [
    ...(isDev ? [path.join(devapp, "kotlin")] : []),
    "src/generated/kotlin",
    ...linked.android.sources,
  ]
    .map((directory) => `\n    kotlin.srcDir(${kotlinPath(directory)})`)
    .join("");
  const devSources = isDev
    ? `\n    manifest.srcFile(${kotlinPath(path.join(devapp, "AndroidManifest.xml"))})\n    res.srcDir(${kotlinPath(path.join(devapp, "res"))})`
    : "";
  const sources = `\n  sourceSets.getByName("main") {${devSources}${kotlin}\n  }\n  sourceSets.getByName("${isDev ? "debug" : "release"}") {\n    manifest.srcFile("src/generated/AndroidManifest.xml")\n  }\n`;
  const compose = linked.android.compose
    ? "\n  buildFeatures {\n    compose = true\n  }\n"
    : "";
  const dependencies = linked.android.dependencies
    .map((item) => `\n  implementation(${JSON.stringify(item)})`)
    .join("");
  const release = isDev
    ? ""
    : `\n  signingConfigs {\n    if (keystore != null) {\n      create("release") {\n        storeFile = file(keystore)\n        storePassword = providers.gradleProperty("sveltenativeKeystorePassword").orNull\n        keyAlias = providers.gradleProperty("sveltenativeKeyAlias").orNull\n        keyPassword = providers.gradleProperty("sveltenativeKeyPassword").orNull\n      }\n    }\n  }\n\n  buildTypes {\n    release {\n      isMinifyEnabled = true\n      isShrinkResources = true\n      proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))\n      signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")\n    }\n  }\n\n  androidResources {\n    noCompress += "hbc"\n    ignoreAssetsPatterns += listOf("!.svn", "!.git", "!.ds_store", "!*.scc", ".*", "!CVS", "!thumbs.db", "!picasa.ini", "!*~")\n  }\n`;
  return `plugins {\n  id("com.android.application")${linked.android.compose ? '\n  id("org.jetbrains.kotlin.plugin.compose")' : ""}\n}\n\nval keystore = providers.gradleProperty("sveltenativeKeystore").orNull\n\nandroid {\n  namespace = ${JSON.stringify(isDev ? DEV_APP : shell.id)}\n  compileSdk = 37\n  ndkVersion = "29.0.14206865"\n\n  defaultConfig {\n    applicationId = ${JSON.stringify(shell.id)}\n    minSdk = 28\n    targetSdk = 37\n    versionCode = ${shell.build}\n    versionName = ${JSON.stringify(shell.stamp ?? shell.version)}\n    ndk {\n      abiFilters += ${ABIS}\n    }\n  }\n${sources}${compose}${release}\n  packaging {\n    jniLibs {\n      pickFirsts += "**/libc++_shared.so"\n    }\n  }\n\n  compileOptions {\n    sourceCompatibility = JavaVersion.VERSION_17\n    targetCompatibility = JavaVersion.VERSION_17\n  }\n}\n\ndependencies {\n  implementation(${JSON.stringify(dependency)})${dependencies}\n}\n`;
}

function manifest(shell: Shell): string {
  const metadata = [
    `    <meta-data\n      android:name="dev.sveltenative.origin"\n      android:value="${escapeXml(shell.origin ?? "")}" />`,
    ...(shell.driver
      ? [
          '    <meta-data\n      android:name="dev.sveltenative.driver"\n      android:value="true" />',
        ]
      : []),
  ].join("\n");
  return `<?xml version="1.0" encoding="utf-8"?>\n<manifest xmlns:android="http://schemas.android.com/apk/res/android">\n\n  <uses-permission android:name="android.permission.INTERNET" />\n\n  <application\n    android:icon="@mipmap/ic_launcher"\n    android:label="@string/app_name"\n    android:theme="@style/Theme.App"${shell.driver ? '\n    android:usesCleartextTraffic="true"' : ""}>\n${metadata}\n    <activity\n      android:name="dev.sveltenative.SvelteNativeActivity"\n      android:configChanges="orientation|screenSize|screenLayout|smallestScreenSize|uiMode|fontScale|density|keyboard|keyboardHidden"\n      android:exported="true">\n      <intent-filter>\n        <action android:name="android.intent.action.MAIN" />\n        <category android:name="android.intent.category.LAUNCHER" />\n      </intent-filter>\n    </activity>\n  </application>\n</manifest>\n`;
}

function theme(items: string): string {
  return `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n  <style name="Theme.App" parent="@android:style/Theme.DeviceDefault.Light.NoActionBar">\n    <item name="android:windowLightStatusBar">true</item>\n    <item name="android:windowLightNavigationBar">true</item>\n${items}  </style>\n</resources>\n`;
}

function resources(shell: Shell): Record<string, string> {
  return {
    "values/strings.xml": `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n  <string name="app_name">${escapeXml(shell.name).replaceAll("'", String.raw`\'`)}</string>\n</resources>\n`,
    "values/colors.xml": `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n  <color name="launch_background">${escapeXml(shell.splash.background)}</color>\n</resources>\n`,
    "values/themes.xml": theme(
      '    <item name="android:windowBackground">@drawable/launch</item>\n',
    ),
    "values-v31/themes.xml": theme(
      '    <item name="android:windowBackground">@drawable/launch</item>\n    <item name="android:windowSplashScreenBackground">@color/launch_background</item>\n',
    ),
    "drawable/launch.xml": `<?xml version="1.0" encoding="utf-8"?>\n<layer-list xmlns:android="http://schemas.android.com/apk/res/android">\n  <item android:drawable="@color/launch_background" />\n  <item\n    android:width="80dp"\n    android:height="80dp"\n    android:gravity="center"\n    android:drawable="@drawable/launch_image" />\n</layer-list>\n`,
    "mipmap-anydpi/ic_launcher.xml": `<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n  <background android:drawable="@android:color/white" />\n  <foreground>\n    <inset\n      android:drawable="@drawable/ic_launcher_image"\n      android:inset="16.7%" />\n  </foreground>\n</adaptive-icon>\n`,
  };
}

function generate(shell: Shell, android: Host, project: string): void {
  const properties = readFileSync(
    path.join(android.directory, "gradle.properties"),
    "utf8",
  )
    .split(/\r?\n/)
    .filter((line) => !line.startsWith("hermesVersion="))
    .join("\n");
  const specs = kotlinSpecs(shell.linked);
  const specDirectory = path.join(
    project,
    "app/src/generated/kotlin/dev/sveltenative/specs",
  );
  rmSync(specDirectory, { recursive: true, force: true });
  const files: Record<string, string> = {
    "settings.gradle.kts": settings(shell, android),
    "build.gradle.kts": `plugins {\n  id("com.android.application") version "9.5.3" apply false\n  id("org.jetbrains.kotlin.android") version "2.5.0" apply false${shell.linked.android.compose ? '\n  id("org.jetbrains.kotlin.plugin.compose") version "2.5.0" apply false' : ""}\n}\n`,
    "app/src/generated/AndroidManifest.xml": overlay(shell),
    "app/src/generated/kotlin/dev/sveltenative/generated/ModulesApplication.kt":
      registration(shell, specs),
    ...Object.fromEntries(
      specs.map((spec) => [`app/src/generated/kotlin/${spec.name}`, spec.text]),
    ),
    "gradle.properties": properties,
    "gradle/gradle-daemon-jvm.properties": readFileSync(
      path.join(android.directory, "gradle", "gradle-daemon-jvm.properties"),
      "utf8",
    ),
    "app/build.gradle.kts": appBuild(shell, android),
  };
  for (const [file, text] of Object.entries(files))
    write(path.join(project, file), text);
  if (shell.stamp != null) return;
  const main = path.join(project, "app", "src", "main");
  const res = path.join(main, "res");
  rmSync(res, { recursive: true, force: true });
  write(path.join(main, "AndroidManifest.xml"), manifest(shell));
  const generated = Object.entries(resources(shell));
  for (const [file, text] of generated) write(path.join(res, file), text);
  mkdirSync(path.join(res, "drawable-nodpi"), { recursive: true });
  cpSync(shell.icon, path.join(res, "drawable-nodpi", "ic_launcher_image.png"));
  cpSync(
    shell.splash.image,
    path.join(res, "drawable-nodpi", "launch_image.png"),
  );
}

export function buildAndroid(app: App): Array<string> {
  const android = host("android");
  const project = path.join(app.root, ".sveltenative", "android");
  generate(app, android, project);
  stage(
    app.bundle,
    path.join(project, "app", "src", "main", "assets", "app"),
    "android",
  );
  gradle(android, project, [":app:assembleRelease", ":app:bundleRelease"]);
  const outputs = path.join(project, "app", "build", "outputs");
  const out = path.join(app.root, "dist", "android");
  mkdirSync(out, { recursive: true });
  const apk = path.join(out, `${app.product}.apk`);
  const aab = path.join(out, `${app.product}.aab`);
  cpSync(path.join(outputs, "apk", "release", "app-release.apk"), apk);
  cpSync(path.join(outputs, "bundle", "release", "app-release.aab"), aab);
  return [apk, aab];
}

export function buildAndroidDevApp(
  shell: Shell,
  abis: Array<string> = [],
): string {
  const android = host("android");
  const project = path.join(shell.root, ".sveltenative", "dev-android");
  generate(shell, android, project);
  gradle(android, project, [
    ":app:assembleDebug",
    ...(abis.length > 0 ? [`-PsveltenativeAbis=${abis.join(",")}`] : []),
  ]);
  return path.join(
    project,
    "app",
    "build",
    "outputs",
    "apk",
    "debug",
    "app-debug.apk",
  );
}
