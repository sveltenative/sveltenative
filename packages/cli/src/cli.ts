#!/usr/bin/env node
import { Controller, HeadlessHost, isOp, OPS } from "@sveltenative/core/dev";
import { Buffer } from "node:buffer";
import { execFile } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import process from "node:process";
import { parseArgs, promisify } from "node:util";
import { createServer } from "vite";
import type { NativePlatform } from "./stamp.ts";
import { rebuildCommand, sourceStamp } from "./stamp.ts";
import { verify } from "./verify.ts";
import { WebDevice } from "./web.ts";

type Rect = { x: number; y: number; width: number; height: number };
type Tree = {
  tag: string;
  class?: string;
  label?: string;
  text?: string;
  rect?: Rect;
  children?: Array<Tree>;
};

const STATE = path.join(".sveltenative", "dev.json");
const DEV_APP = "dev.sveltenative.devapp";
const run = promisify(execFile);
const USAGE = `Usage:
  sveltenative dev [--headless] [--web] [--ios] [--android] [--device <name>] [--port <port>]
  sveltenative devices [--port <port>]
  sveltenative drive <op> [args...] [--on <device>] [--out <file>] [--port <port>]
  sveltenative verify [--on <device>] [--port <port>]

Driver operations: ${OPS.join(", ")}
`;

function print(text: string): void {
  process.stdout.write(`${text}\n`);
}

function findRoot(from: string): string {
  let current = from;
  for (;;) {
    if (existsSync(path.join(current, STATE))) return current;
    const parent = path.dirname(current);
    if (parent === current)
      throw new Error(
        "no dev server is running here; start one with `sveltenative dev`",
      );
    current = parent;
  }
}

function server(port: string | undefined): { root: string; url: string } {
  if (port != null)
    return { root: process.cwd(), url: `http://localhost:${port}/` };
  const root = findRoot(process.cwd());
  const { url } = JSON.parse(readFileSync(path.join(root, STATE), "utf8")) as {
    url: string;
  };
  return { root, url };
}

function only<T>(
  found: Array<T>,
  kind: string,
  describe: (item: T) => string,
): T {
  const [first] = found;
  if (first != null && found.length === 1) return first;
  throw new Error(
    found.length === 0
      ? `no ${kind} is running`
      : `${found.length} ${kind}s are running (${found.map((item) => describe(item)).join(", ")}); pick one with --device`,
  );
}

async function simulator(device: string | undefined): Promise<string> {
  const { stdout } = await run("xcrun", ["simctl", "list", "devices", "-j"]);
  const all = Object.values(
    (
      JSON.parse(stdout) as {
        devices: Record<
          string,
          Array<{ name: string; udid: string; state: string }>
        >;
      }
    ).devices,
  ).flat();
  if (device == null)
    return only(
      all.filter((item) => item.state === "Booted"),
      "simulator",
      (item) => item.name,
    ).udid;
  const match = only(
    all.filter((item) => item.udid === device || item.name === device),
    "simulator",
    (item) => item.udid,
  );
  if (match.state !== "Booted")
    await run("xcrun", ["simctl", "boot", match.udid]);
  return match.udid;
}

async function emulator(device: string | undefined): Promise<string> {
  const { stdout } = await run("adb", ["devices"]);
  const serials = stdout
    .split("\n")
    .slice(1)
    .map((line) => line.split("\t"))
    .filter(([, state]) => state?.trim() === "device")
    .map(([serial = ""]) => serial);
  return only(
    serials.filter((serial) => device == null || serial === device),
    "emulator",
    (serial) => serial,
  );
}

function formatTree(node: Tree, depth = 0): Array<string> {
  const rect = node.rect;
  const box =
    rect == null
      ? ""
      : ` [${[rect.x, rect.y, rect.width, rect.height].map((value) => Math.round(value * 100) / 100).join(" ")}]`;
  const name = `${node.tag}${node.class == null ? "" : `.${node.class.replaceAll(/\s+/g, ".")}`}`;
  const label = node.label == null ? "" : ` aria-label="${node.label}"`;
  const text = node.text == null ? "" : ` "${node.text}"`;
  return [
    `${"  ".repeat(depth)}${name}${box}${label}${text}`,
    ...(node.children ?? []).flatMap((child) => formatTree(child, depth + 1)),
  ];
}

async function output(command: string, args: Array<string>): Promise<string> {
  try {
    const { stdout } = await run(command, args);
    return stdout.trim();
  } catch {
    return "";
  }
}

function checkStamp(
  platform: NativePlatform,
  device: string,
  installed: string,
): void {
  const expected = sourceStamp(platform);
  if (expected == null || installed === expected) return;
  throw new Error(
    `the dev app on ${device} ${installed === "" ? "is missing or predates source stamps" : "was built from older core or host sources"}; rebuild it with \`${rebuildCommand(platform, device)}\``,
  );
}

async function iosStamp(udid: string): Promise<string> {
  const container = await output("xcrun", [
    "simctl",
    "get_app_container",
    udid,
    DEV_APP,
    "app",
  ]);
  if (container === "") return "";
  return output("plutil", [
    "-extract",
    "SNSourceStamp",
    "raw",
    path.join(container, "Info.plist"),
  ]);
}

async function androidStamp(serial: string): Promise<string> {
  const dump = await output("adb", [
    "-s",
    serial,
    "shell",
    "dumpsys",
    "package",
    DEV_APP,
  ]);
  return /versionName=(\S+)/.exec(dump)?.[1] ?? "";
}

async function launchIos(url: string, device?: string): Promise<void> {
  const udid = await simulator(device);
  const name = await output("xcrun", [
    "simctl",
    "getenv",
    udid,
    "SIMULATOR_DEVICE_NAME",
  ]);
  checkStamp("ios", name === "" ? udid : name, await iosStamp(udid));
  await run("xcrun", [
    "simctl",
    "launch",
    "--terminate-running-process",
    udid,
    DEV_APP,
    "-SNServer",
    url,
  ]);
}

async function launchAndroid(url: string, device?: string): Promise<void> {
  const { port } = new URL(url);
  const serial = await emulator(device);
  const avds = await output("adb", ["-s", serial, "emu", "avd", "name"]);
  const [avd] = avds.split(/\r?\n/, 1);
  checkStamp(
    "android",
    avd == null || avd === "" ? serial : avd,
    await androidStamp(serial),
  );
  await run("adb", ["-s", serial, "reverse", `tcp:${port}`, `tcp:${port}`]);
  await run("adb", [
    "-s",
    serial,
    "shell",
    "am",
    "start",
    "-S",
    "-n",
    `${DEV_APP}/.DevActivity`,
    "--es",
    "server",
    url,
  ]);
}

async function dev(options: {
  headless: boolean;
  web: boolean;
  ios: boolean;
  android: boolean;
  device: string | undefined;
  port: string | undefined;
}): Promise<void> {
  const root = process.cwd();
  const server = await createServer({
    root,
    mode: "development",
    ...(options.port != null && { server: { port: Number(options.port) } }),
  });
  await server.listen();
  server.printUrls();
  const url = server.resolvedUrls?.local[0];
  if (url == null) throw new Error("the dev server has no local address");
  mkdirSync(path.join(root, ".sveltenative"), { recursive: true });
  writeFileSync(path.join(root, STATE), JSON.stringify({ url }));
  const headless = options.headless ? new HeadlessHost(url) : null;
  const web = options.web ? new WebDevice(url) : null;
  await headless?.start();
  await web?.start();
  if (options.ios) await launchIos(url, options.device);
  if (options.android) await launchAndroid(url, options.device);
  const stop = async (): Promise<void> => {
    rmSync(path.join(root, STATE), { force: true });
    headless?.close();
    await web?.close();
    await server.close();
    process.exit(0);
  };
  process.once("SIGINT", () => void stop());
  process.once("SIGTERM", () => void stop());
}

async function drive(
  op: string,
  args: Array<string>,
  target?: string,
  out = "screenshot.png",
  port?: string,
): Promise<void> {
  if (!isOp(op))
    throw new Error(`unknown operation ${op}; one of: ${OPS.join(", ")}`);
  const controller = await Controller.connect(server(port).url);
  try {
    const value = await controller.drive(op, args, target);
    if (op === "screenshot") {
      const file = path.resolve(out);
      writeFileSync(
        file,
        Buffer.from((value as { png: string }).png, "base64"),
      );
      print(file);
    } else if (op === "tree") {
      print(formatTree(value as Tree).join("\n"));
    } else {
      print(JSON.stringify(value, null, 2));
    }
  } finally {
    controller.close();
  }
}

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      on: { type: "string" },
      out: { type: "string" },
      port: { type: "string" },
      device: { type: "string" },
      headless: { type: "boolean", default: false },
      web: { type: "boolean", default: false },
      ios: { type: "boolean", default: false },
      android: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  const [command, ...rest] = positionals;
  if (command == null || values.help) {
    print(USAGE);
    return command == null && !values.help ? 1 : 0;
  }
  switch (command) {
    case "dev": {
      await dev({
        headless: values.headless,
        web: values.web,
        ios: values.ios,
        android: values.android,
        device: values.device,
        port: values.port,
      });
      return 0;
    }
    case "devices": {
      const controller = await Controller.connect(server(values.port).url);
      const devices = await controller.devices();
      for (const device of devices)
        print(`${device.name} (${device.platform})`);
      controller.close();
      return 0;
    }
    case "drive": {
      const [op = "", ...args] = rest;
      await drive(op, args, values.on, values.out, values.port);
      return 0;
    }
    case "verify": {
      const { root, url } = server(values.port);
      const controller = await Controller.connect(url);
      const problems = await verify(controller, root, values.on);
      controller.close();
      return problems === 0 ? 0 : 1;
    }
    default: {
      print(USAGE);
      return 1;
    }
  }
}

try {
  const code = await main();
  if (code !== 0) process.exitCode = code;
} catch (error) {
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
}
