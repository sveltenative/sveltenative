import { buildAndroidDevApp } from "@sveltenative/cli/internal/android";
import { devShell } from "@sveltenative/cli/internal/build";
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import path from "node:path";
import process from "node:process";

const EMULATOR = process.env.SN_EMULATOR ?? "sn-android";

const [target] = process.argv.slice(2);
const root =
  target == null
    ? path.resolve(import.meta.dirname, "..")
    : path.resolve(target);
const sdk =
  process.env.ANDROID_HOME ?? path.join(homedir(), "Library", "Android", "sdk");
const adb = path.join(sdk, "platform-tools", "adb");

function adbOutput(args: Array<string>): string {
  return execFileSync(adb, args, { encoding: "utf8" });
}

function serial(): string {
  for (const line of adbOutput(["devices"]).split("\n")) {
    const [id = "", state] = line.split("\t", 2);
    if (state !== "device" || !id.startsWith("emulator-")) continue;
    const [name] = adbOutput(["-s", id, "emu", "avd", "name"]).split(
      /\r?\n/,
      1,
    );
    if (name?.trim() === EMULATOR) return id;
  }
  throw new Error(`the ${EMULATOR} emulator is not running`);
}

const apk = buildAndroidDevApp(devShell(root, "android"), ["arm64-v8a"]);
execFileSync(adb, ["-s", serial(), "install", "-r", apk], { stdio: "inherit" });
