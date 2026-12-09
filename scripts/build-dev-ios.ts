import { sourceStamp } from "@sveltenative/cli/stamp";
import { execFileSync } from "node:child_process";
import path from "node:path";
import process from "node:process";
import { prepareFrameworks } from "./ios-frameworks.ts";

const SIMULATOR = process.env.SN_SIMULATOR ?? "sn-ios";

const root = path.resolve(import.meta.dirname, "..");
const devApp = path.join(root, "hosts", "ios", "DevApp");

function run(command: string, args: Array<string>, cwd = root): void {
  execFileSync(command, args, {
    cwd,
    stdio: "inherit",
    env: { ...process.env, IPHONEOS_DEPLOYMENT_TARGET: "26.0" },
  });
}

function buildDevApp(): void {
  run("xcodegen", ["generate", "--quiet"], devApp);
  run("xcodebuild", [
    "-project",
    path.join(devApp, "DevApp.xcodeproj"),
    "-scheme",
    "DevApp",
    "-configuration",
    "Debug",
    "-destination",
    `platform=iOS Simulator,name=${SIMULATOR}`,
    "-derivedDataPath",
    path.join(devApp, "build"),
    "-quiet",
    `SN_SOURCE_STAMP=${sourceStamp("ios") ?? ""}`,
    "build",
  ]);
  run("xcrun", [
    "simctl",
    "install",
    SIMULATOR,
    path.join(
      devApp,
      "build",
      "Build",
      "Products",
      "Debug-iphonesimulator",
      "DevApp.app",
    ),
  ]);
}

await prepareFrameworks();
buildDevApp();
