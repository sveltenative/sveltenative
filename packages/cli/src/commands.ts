import { OPERATIONS } from "@sveltenative/core/dev";
import {
  FLAGS as CREATE_FLAGS,
  OPTIONS as CREATE_OPTIONS,
} from "create-sveltenative";

export const OPTIONS = {
  ...CREATE_OPTIONS,
  simulator: { type: "boolean", default: false },
  driver: { type: "boolean", default: false },
  team: { type: "string" },
  headless: { type: "boolean", default: false },
  web: { type: "boolean", default: false },
  ios: { type: "boolean", default: false },
  android: { type: "boolean", default: false },
  device: { type: "string", multiple: true },
  on: { type: "string" },
  out: { type: "string" },
  port: { type: "string" },
  help: { type: "boolean", short: "h", default: false },
} as const;

type Flag = keyof typeof OPTIONS;

export const FLAGS: Record<Flag, { value?: string; summary: string }> = {
  ...CREATE_FLAGS,
  simulator: { summary: "Builds for the iOS simulator instead of a device." },
  driver: {
    summary:
      "Includes the driver so that `sveltenative drive` can test the release app. While `sveltenative dev` runs, launch the app with `-SNServer <url>` on iOS or `--es server <url>` on Android.",
  },
  team: {
    value: "<id>",
    summary:
      "Signs the iOS build with this Apple development team and exports an `.ipa` for App Store Connect. Without it, a device build is an unsigned `.app`.",
  },
  headless: {
    summary:
      "Connects the headless host, which runs the app in Node with the Rust core.",
  },
  web: { summary: "Connects a headless Chromium page." },
  ios: { summary: "Launches the dev app on an iOS simulator." },
  android: { summary: "Launches the dev app on an Android emulator." },
  device: {
    value: "<name>",
    summary:
      "Picks the simulator (by name or UDID) or emulator (by serial) to launch, when more than one is running. Repeat it to pick one of each.",
  },
  on: {
    value: "<device>",
    summary:
      "Targets only the device with this name, or the devices on this platform (`ios`, `android`, `web`, or `headless`).",
  },
  out: {
    value: "<file>",
    summary:
      "Writes the screenshot to this file, which defaults to `screenshot.png`.",
  },
  port: {
    value: "<port>",
    summary:
      "Uses the dev server on this port instead of the one recorded in `.sveltenative/dev.json`.",
  },
  help: { summary: "Prints this help." },
};

export const COMMANDS: Record<
  string,
  { args: string; flags: Array<Flag>; summary: string }
> = {
  dev: {
    args: "",
    flags: ["headless", "web", "ios", "android", "device", "port"],
    summary:
      "Starts the Vite dev server for the app in the current directory and connects the devices you ask for.",
  },
  devices: {
    args: "",
    flags: ["port"],
    summary: "Lists the devices connected to the running dev server.",
  },
  drive: {
    args: "<op> [args...]",
    flags: ["on", "out", "port"],
    summary:
      "Runs one driver operation on a connected device and prints the result.",
  },
  build: {
    args: "<ios|android>",
    flags: ["simulator", "team", "driver"],
    summary:
      "Builds a release app from the app in the current directory, with its code compiled to Hermes bytecode: an `.app` or `.ipa` in `dist/ios`, or an `.apk` and an `.aab` in `dist/android`.",
  },
  create: {
    args: "<directory>",
    flags: ["kit", "tailwind", "ui"],
    summary:
      "Creates a new app in the directory, which must be empty or missing. `pnpm create sveltenative` runs the same command.",
  },
  verify: {
    args: "",
    flags: ["on", "port"],
    summary:
      "Checks every connected device in light mode, dark mode, and at the largest text size, and exits with an error if it finds problems.",
  },
};

function flagUsage(flag: Flag): string {
  const { value } = FLAGS[flag];
  return value == null ? `[--${flag}]` : `[--${flag} ${value}]`;
}

export function usage(): string {
  const lines = ["Usage:"];
  for (const [name, command] of Object.entries(COMMANDS))
    lines.push(
      `  ${["sveltenative", name, command.args, ...command.flags.map((flag) => flagUsage(flag))].filter((part) => part !== "").join(" ")}`,
      `      ${command.summary}`,
    );
  lines.push("", "Options:");
  for (const [flag, { value, summary }] of Object.entries(FLAGS))
    lines.push(
      `  --${flag}${value == null ? "" : ` ${value}`}`,
      `      ${summary}`,
    );
  lines.push("", "Driver operations:");
  for (const [name, operation] of Object.entries(OPERATIONS))
    lines.push(
      `  ${[name, operation.args].filter((part) => part !== "").join(" ")}`,
      `      ${operation.summary}`,
    );
  return lines.join("\n");
}
