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
  sveltenative dev [--headless] [--web] [--ios] [--android] [--port <port>]
  sveltenative devices
  sveltenative drive <op> [args...] [--on <device>] [--out <file>]
  sveltenative verify [--on <device>]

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

function serverUrl(root: string): string {
  return (
    JSON.parse(readFileSync(path.join(root, STATE), "utf8")) as { url: string }
  ).url;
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

async function launchIos(url: string): Promise<void> {
  await run("xcrun", [
    "simctl",
    "launch",
    "--terminate-running-process",
    "booted",
    DEV_APP,
    "-SNServer",
    url,
  ]);
}

async function launchAndroid(url: string): Promise<void> {
  const { port } = new URL(url);
  await run("adb", ["reverse", `tcp:${port}`, `tcp:${port}`]);
  await run("adb", [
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
  if (options.ios) await launchIos(url);
  if (options.android) await launchAndroid(url);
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
): Promise<void> {
  if (!isOp(op))
    throw new Error(`unknown operation ${op}; one of: ${OPS.join(", ")}`);
  const root = findRoot(process.cwd());
  const controller = await Controller.connect(serverUrl(root));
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
        port: values.port,
      });
      return 0;
    }
    case "devices": {
      const controller = await Controller.connect(
        serverUrl(findRoot(process.cwd())),
      );
      const devices = await controller.devices();
      for (const device of devices)
        print(`${device.name} (${device.platform})`);
      controller.close();
      return 0;
    }
    case "drive": {
      const [op = "", ...args] = rest;
      await drive(op, args, values.on, values.out);
      return 0;
    }
    case "verify": {
      const root = findRoot(process.cwd());
      const controller = await Controller.connect(serverUrl(root));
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
