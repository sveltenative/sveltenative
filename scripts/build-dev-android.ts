import { sourceStamp } from "@sveltenative/cli/stamp";
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import path from "node:path";
import process from "node:process";

const EMULATOR = process.env.SN_EMULATOR ?? "sn-android";

const root = path.resolve(import.meta.dirname, "..");
const project = path.join(root, "hosts", "android");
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

execFileSync(
  path.join(project, "gradlew"),
  [
    ":devapp:assembleDebug",
    "--quiet",
    "-PsnAbis=arm64-v8a",
    `-PsnSourceStamp=${sourceStamp("android") ?? ""}`,
  ],
  { cwd: project, stdio: "inherit" },
);
execFileSync(
  adb,
  [
    "-s",
    serial(),
    "install",
    "-r",
    path.join(
      project,
      "devapp",
      "build",
      "outputs",
      "apk",
      "debug",
      "devapp-debug.apk",
    ),
  ],
  { stdio: "inherit" },
);
