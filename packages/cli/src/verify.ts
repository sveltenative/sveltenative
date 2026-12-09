import type { Controller, Device, Log } from "@sveltenative/core/dev";
import { Buffer } from "node:buffer";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";

type Rect = { x: number; y: number; width: number; height: number };
type Tree = {
  tag: string;
  class?: string;
  label?: string;
  text?: string;
  rect?: Rect;
  children?: Array<Tree>;
};
type Check = { name: string; prefs: Array<string>; resizes?: boolean };

const CHECKS: Array<Check> = [
  { name: "light", prefs: ["dark=false"] },
  { name: "dark", prefs: ["dark=true"] },
  { name: "largest-text", prefs: ["dark=false", "fontScale=2"] },
  { name: "tablet", prefs: ["width=820", "height=1180"], resizes: true },
];
const RESET = ["dark=false", "fontScale=1"];
const PHONE = ["width=390", "height=844"];
const CONTROLS = new Set(["button", "a", "input", "select", "textarea"]);

function* walk(node: Tree): Generator<Tree> {
  yield node;
  const children = node.children ?? [];
  for (const child of children) yield* walk(child);
}

function textOf(node: Tree): string {
  let out = node.text ?? "";
  const children = node.children ?? [];
  for (const child of children) out += ` ${textOf(child)}`;
  return out.trim();
}

function describe(node: Tree): string {
  return `<${node.tag}${node.class == null ? "" : ` class="${node.class}"`}>`;
}

function inspect(tree: Tree): Array<string> {
  const problems: Array<string> = [];
  const width = tree.rect?.width ?? Infinity;
  for (const node of walk(tree)) {
    if (CONTROLS.has(node.tag) && textOf(node) === "" && node.label == null)
      problems.push(`${describe(node)} has no accessible name`);
    const rect = node.rect;
    if (
      rect != null &&
      rect.width > 0 &&
      (rect.x < -0.5 || rect.x + rect.width > width + 0.5)
    )
      problems.push(
        `${describe(node)} overflows the viewport (${Math.round(rect.x)}..${Math.round(rect.x + rect.width)} of ${Math.round(width)})`,
      );
  }
  return problems;
}

async function screenshot(
  controller: Controller,
  name: string,
): Promise<string | null> {
  try {
    const shot = (await controller.drive("screenshot", [], name)) as {
      png: string;
    };
    return shot.png;
  } catch {
    return null;
  }
}

async function verifyDevice(
  controller: Controller,
  device: Device,
  out: string,
): Promise<Array<string>> {
  const problems: Array<string> = [];
  const started = Date.now();
  const canResize = ["web", "headless"].includes(device.platform);
  for (const check of CHECKS) {
    if (!canResize && check.resizes === true) continue;
    await controller.drive(
      "prefer",
      [...RESET, ...(canResize ? PHONE : []), ...check.prefs],
      device.name,
    );
    const tree = (await controller.drive("tree", [], device.name)) as Tree;
    for (const problem of inspect(tree))
      problems.push(`${device.name} ${check.name}: ${problem}`);
    const png = await screenshot(controller, device.name);
    if (png == null) continue;
    writeFileSync(
      path.join(out, `${device.name}-${check.name}.png`),
      Buffer.from(png, "base64"),
    );
  }
  await controller.drive(
    "prefer",
    [...RESET, ...(canResize ? PHONE : [])],
    device.name,
  );
  const logs = (await controller.drive(
    "logs",
    ["500"],
    device.name,
  )) as Array<Log>;
  for (const log of logs) {
    if (log.level === "error" && log.time >= started)
      problems.push(
        `${device.name}: logged an error: ${log.text.split("\n", 1)[0] ?? ""}`,
      );
  }
  return problems;
}

export async function verify(
  controller: Controller,
  root: string,
  target?: string,
): Promise<number> {
  const connected = await controller.devices();
  const devices = connected.filter(
    (device) =>
      target == null || device.name === target || device.platform === target,
  );
  if (devices.length === 0) throw new Error("no device is connected");
  const out = path.join(root, ".sveltenative", "verify");
  mkdirSync(out, { recursive: true });
  const problems: Array<string> = [];
  for (const device of devices)
    problems.push(...(await verifyDevice(controller, device, out)));
  for (const problem of problems) process.stdout.write(`${problem}\n`);
  process.stdout.write(
    `verify: ${problems.length} problem${problems.length === 1 ? "" : "s"} on ${devices.map((device) => device.name).join(", ")}; screenshots in ${out}\n`,
  );
  return problems.length;
}
