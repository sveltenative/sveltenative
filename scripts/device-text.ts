import type { ChildProcess } from "node:child_process";
import { execFileSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";

type Result = {
  dpr: number;
  widths: Array<number>;
  lines: Array<number>;
  trims: Array<[number, number, number]>;
};

const root = path.resolve(import.meta.dirname, "..");
const lab = path.join(root, "apps/lab");
const adb =
  process.env.ANDROID_HOME == null
    ? "adb"
    : path.join(process.env.ANDROID_HOME, "platform-tools", "adb");
const emulator =
  process.env.ANDROID_HOME == null
    ? "emulator"
    : path.join(process.env.ANDROID_HOME, "emulator", "emulator");
const serial = process.env.ANDROID_SERIAL;
const udid = process.env.SN_SIMULATOR_UDID;
if (serial == null && udid == null)
  throw new Error(
    "run this under heavy.ts with --device so that ANDROID_SERIAL or SN_SIMULATOR_UDID names the device",
  );
const platform = serial == null ? "ios" : "android";
const CHROME = "com.android.chrome";
const CHROME_FLAGS = "/data/local/tmp/chrome-command-line";
const VIEWPORT =
  '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">';
const WEB_FACES: Array<[string, string]> = [
  ["Halt", "文"],
  ["Halt", "a"],
  ["Halt", "文、a（文）"],
];
const FACES: Array<[string, string]> =
  platform === "ios"
    ? WEB_FACES
    : [
        ["sans-serif", "e"],
        ["serif", "e"],
        ["sans-serif", "文"],
        ["sans-serif", "Hello world"],
        ["serif", "The quick brown fox jumps"],
        ...WEB_FACES,
      ];
const ALL_TRIMS: Array<[string, string]> = [
  ["", "文」「文"],
  ["", "文。」文"],
  ["", "文（「文"],
  ["", "文」・文"],
  ["", "文・「文"],
  ["", "「文"],
  ["text-spacing-trim: trim-start", "「文"],
  ["text-spacing-trim: space-first", "「文"],
  ["text-spacing-trim: space-all", "文」「文"],
  ["", "文<span>」</span>「文"],
  ["", "文」<span>「</span>文"],
  ["", "文“文”「文"],
  ["", "文、「文"],
  ["", "文：「文"],
  ["", "文」(文"],
  ["", "文)「文"],
  ["", "文\u{3000}「文"],
  ["font-feature-settings: 'palt'", "文」「文"],
  ["width: 70px", "文文文。文"],
  ["width: 70px", "文文文」」文"],
  ["width: 60px", "文文文「文文"],
  ["width: 60px; text-spacing-trim: space-first", "文文文「文文"],
  ["width: 60px; text-spacing-trim: trim-start", "「文文「文文"],
  ["width: 60px", "文文」「文文"],
  ["width: 60px; text-spacing-trim: space-first", "文文文」「文"],
  ["width: 70px; text-spacing-trim: space-all", "文文文。文"],
  ["width: 60px", "文文文<br>「文"],
  ["width: 60px; text-spacing-trim: trim-start", "文文文<br>「文"],
  ["", "文」“文"],
  ["", "文”」文"],
  ["", "文”「文"],
  ["", "文’「文"],
  ["", "文“「文"],
  ["", "”「"],
  ["", '<span lang="zh">文”「文</span>'],
  ["width: 71px", "文文文。文"],
  ["width: 75px", "文文文。文"],
  ["width: 70px", "文文文」文"],
  ["width: 75px", "文文文」文"],
  ["width: 75px", "文文文、文"],
  ["width: 75px", "文文文”文"],
  ["", "文：」文"],
  ["", "文；」文"],
  ["", "文、」文"],
  ["", "文・」文"],
];
const TRIMS = platform === "ios" ? [] : ALL_TRIMS;

const sizes: Array<number> = [];
for (let eighth = 64; eighth <= 192; eighth++) sizes.push(eighth / 8);
sizes.push(9.3, 11.7, 13.3, 14.7, 15.1, 17.25, 19.9, 21.13, 12.34, 16.66);

const SETUP = `((base) => {
  const style = document.createElement("style");
  style.textContent = "@font-face { font-family: Halt; src: url(" + base + "/halt.ttf) } @font-face { font-family: HaltChws; src: url(" + base + "/haltchws.ttf) }";
  document.head.append(style);
  const host = document.createElement("div");
  host.id = "sn-text";
  document.body.append(host);
  for (const [family, text] of ${JSON.stringify(FACES)}) {
    for (const size of ${JSON.stringify(sizes)}) {
      const line = document.createElement("div");
      const span = document.createElement("span");
      span.setAttribute("style", "font: " + size + "px/1 " + family + "; white-space: nowrap");
      span.textContent = text.length === 1 ? text.repeat(16) : text;
      line.append(span);
      host.append(line);
    }
  }
  for (const family of ["Halt", "HaltChws"]) {
    for (const [extra, html] of ${JSON.stringify(TRIMS)}) {
      const box = document.createElement("div");
      box.className = "sn-trim";
      box.setAttribute("style", "font: 20px/1 " + family + "; width: max-content; margin-bottom: 4px; " + extra);
      box.innerHTML = html + "<i></i>";
      host.append(box);
    }
  }
})`;

const MEASURE = `(() => {
  const host = document.getElementById("sn-text");
  const spans = [...host.querySelectorAll("span[style]")];
  const widths = spans.map((span) => span.getBoundingClientRect().width);
  const trims = [...host.querySelectorAll(".sn-trim")].map((box) => {
    const rect = box.getBoundingClientRect();
    const marker = box.querySelector("i").getBoundingClientRect();
    return [rect.width, rect.height, marker.left - rect.left];
  });
  const boxes = [];
  for (const [index, span] of spans.entries()) {
    for (const inset of [0, 1]) {
      const box = document.createElement("div");
      box.setAttribute("style", span.getAttribute("style").replace("; white-space: nowrap", "") + "; width: " + (widths[index] - inset / (64 * devicePixelRatio)) + "px");
      box.textContent = span.textContent;
      host.append(box);
      boxes.push(box);
    }
  }
  const lines = boxes.map((box) => Math.round(box.getBoundingClientRect().height / parseFloat(box.style.fontSize)));
  host.remove();
  return JSON.stringify({ dpr: devicePixelRatio, widths, lines, trims });
})()`;

function output(command: string, args: Array<string>): string {
  return execFileSync(command, args, { encoding: "utf8" }).trim();
}

function quietly(command: string, args: Array<string>): string {
  try {
    return execFileSync(command, args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

const fonts = path.join(import.meta.dirname, "fonts");
const waiting = new Map<string, (body: string) => void>();
const server = createServer((request, response) => {
  const url = request.url ?? "/";
  if (request.method === "POST") {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk: string) => {
      body += chunk;
    });
    request.on("end", () => {
      response.end("ok");
      waiting.get(url)?.(body);
    });
    return;
  }
  response.setHeader("Access-Control-Allow-Origin", "*");
  response.setHeader("Cache-Control", "no-store");
  if (url.endsWith(".ttf")) {
    response.setHeader("Content-Type", "font/ttf");
    response.end(readFileSync(path.join(fonts, path.basename(url))));
    return;
  }
  response.setHeader("Content-Type", "text/html; charset=utf-8");
  const script = url.startsWith("/safari")
    ? `<script>${SETUP}(location.origin); setTimeout(() => fetch("/result", { method: "POST", body: ${MEASURE} }), 3000);</script>`
    : "";
  response.end(`<!doctype html>${VIEWPORT}<body style="margin: 0">${script}`);
});
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const address = server.address();
const port = typeof address === "object" && address != null ? address.port : 0;
const base = `http://127.0.0.1:${port}`;

function shell(...args: Array<string>): string {
  return output(adb, ["-s", serial ?? "", "shell", ...args]);
}

async function chrome(): Promise<Result> {
  shell(
    `echo '_ --disable-fre --no-default-browser-check --no-first-run' > ${CHROME_FLAGS}`,
  );
  shell("am", "set-debug-app", "--persistent", CHROME);
  const forward = output(adb, [
    "-s",
    serial ?? "",
    "forward",
    "tcp:0",
    "localabstract:chrome_devtools_remote",
  ]);
  try {
    shell("am", "force-stop", CHROME);
    const url = `${base}/text-${Date.now()}`;
    shell("am", "start", "-a", "android.intent.action.VIEW", "-d", url, CHROME);
    const deadline = Date.now() + 90_000;
    for (;;) {
      try {
        const browser = await chromium.connectOverCDP(
          `http://127.0.0.1:${forward}`,
        );
        try {
          const tab = browser
            .contexts()
            .flatMap((context) => context.pages())
            .find((each) => each.url() === url);
          if (tab != null) {
            await tab.waitForLoadState("load");
            await tab.evaluate(`${SETUP}(${JSON.stringify(base)})`);
            await delay(3000);
            return JSON.parse(await tab.evaluate(MEASURE)) as Result;
          }
        } finally {
          await browser.close();
        }
      } catch (error) {
        if (Date.now() > deadline) throw error;
      }
      await delay(1000);
    }
  } finally {
    shell("am", "force-stop", CHROME);
    shell("am", "clear-debug-app");
    shell("rm", "-f", CHROME_FLAGS);
    output(adb, ["-s", serial ?? "", "forward", "--remove", `tcp:${forward}`]);
  }
}

async function safari(): Promise<Result> {
  const body = new Promise<string>((resolve, reject) => {
    waiting.set("/result", resolve);
    setTimeout(() => {
      reject(new Error("Safari sent no results within 90 s"));
    }, 90_000).unref();
  });
  output("xcrun", [
    "simctl",
    "openurl",
    udid ?? "",
    `${base}/safari-${Date.now()}`,
  ]);
  try {
    return JSON.parse(await body) as Result;
  } finally {
    quietly("xcrun", [
      "simctl",
      "terminate",
      udid ?? "",
      "com.apple.mobilesafari",
    ]);
  }
}

function drive(port: number, script: string): string {
  return output("pnpm", [
    "--dir",
    lab,
    "sveltenative",
    "drive",
    "eval",
    "--on",
    platform,
    "--port",
    String(port),
    "--",
    script,
  ]);
}

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const bound = probe.address();
  probe.close();
  return typeof bound === "object" && bound != null ? bound.port : 0;
}

async function native(): Promise<Result> {
  const devPort = await freePort();
  const dev = spawn(
    "pnpm",
    [
      "sveltenative",
      "dev",
      platform,
      "--on",
      serial ?? udid ?? "",
      "--port",
      String(devPort),
    ],
    { cwd: lab, stdio: ["ignore", "ignore", "inherit"], detached: true },
  );
  try {
    const deadline = Date.now() + 300_000;
    for (;;) {
      await delay(3000);
      try {
        drive(devPort, `${SETUP}(${JSON.stringify(base)})`);
        break;
      } catch (error) {
        if (Date.now() > deadline) throw error;
      }
    }
    await delay(3000);
    return JSON.parse(JSON.parse(drive(devPort, MEASURE)) as string) as Result;
  } finally {
    try {
      if (dev.pid != null) process.kill(-dev.pid);
    } catch {}
  }
}

async function boot(): Promise<ChildProcess | null> {
  if (platform === "ios") {
    quietly("xcrun", ["simctl", "boot", udid ?? ""]);
    output("xcrun", ["simctl", "bootstatus", udid ?? "", "-b"]);
    return null;
  }
  if (
    quietly(adb, [
      "-s",
      serial ?? "",
      "shell",
      "getprop",
      "sys.boot_completed",
    ]) === "1"
  )
    return null;
  const child = spawn(
    emulator,
    [
      "-avd",
      process.env.SN_DEVICE ?? "",
      "-port",
      process.env.SN_EMULATOR_PORT ?? "",
      "-no-window",
      "-no-audio",
      "-no-boot-anim",
      "-memory",
      "2048",
    ],
    { stdio: "ignore" },
  );
  output(adb, ["-s", serial ?? "", "wait-for-device"]);
  while (
    quietly(adb, [
      "-s",
      serial ?? "",
      "shell",
      "getprop",
      "sys.boot_completed",
    ]) !== "1"
  )
    await delay(2000);
  return child;
}

const booted = await boot();
let expected: Result;
let actual: Result;
try {
  execFileSync(
    "pnpm",
    [
      `dev-app:${platform}`,
      "--device",
      platform === "ios" ? (udid ?? "") : (process.env.SN_DEVICE ?? ""),
    ],
    { cwd: root, stdio: ["ignore", "ignore", "inherit"] },
  );
  if (platform === "android")
    output(adb, ["-s", serial ?? "", "reverse", `tcp:${port}`, `tcp:${port}`]);
  expected = platform === "ios" ? await safari() : await chrome();
  actual = await native();
} finally {
  server.close();
  if (platform === "ios") quietly("xcrun", ["simctl", "shutdown", udid ?? ""]);
  else if (booted != null) {
    quietly(adb, ["-s", serial ?? "", "emu", "kill"]);
    await new Promise((resolve) => booted.once("exit", resolve));
  }
}
const browser = platform === "ios" ? "Safari" : "Chrome";
const unit = (value: number, dpr: number): number =>
  Math.round(value * dpr * 64);
const tolerance = platform === "ios" ? Math.ceil(expected.dpr) : 0;
const differences: Array<string> = [];
let index = 0;
for (const [family, text] of FACES) {
  for (const size of sizes) {
    const browserWidth = unit(expected.widths[index] ?? 0, expected.dpr);
    const nativeWidth = unit(actual.widths[index] ?? 0, actual.dpr);
    if (Math.abs(browserWidth - nativeWidth) > tolerance)
      differences.push(
        `${family} ${size}px "${text}": ${browser} ${browserWidth}, native ${nativeWidth} (1/64 device px)`,
      );
    for (const inset of [0, 1]) {
      const at = index * 2 + inset;
      const browserLines =
        platform === "ios" ? expected.lines[index * 2] : expected.lines[at];
      if (browserLines !== actual.lines[at])
        differences.push(
          `${family} ${size}px "${text}" in a box ${inset} layout unit narrower: ${browser} ${browserLines} lines, native ${actual.lines[at]}`,
        );
    }
    index++;
  }
}
const trims = [...TRIMS, ...TRIMS];
for (const [at, [style, html]] of trims.entries()) {
  const family = at < TRIMS.length ? "Halt" : "HaltChws";
  const browserBox = (expected.trims[at] ?? []).map((value) =>
    unit(value, expected.dpr),
  );
  const nativeBox = (actual.trims[at] ?? []).map((value) =>
    unit(value, actual.dpr),
  );
  if (
    browserBox.some(
      (value, part) => Math.abs(value - (nativeBox[part] ?? 0)) > 1,
    )
  )
    differences.push(
      `${family} ${style} ${html}: ${browser} ${browserBox.join(" ")}, native ${nativeBox.join(" ")} (width, height, and end of the last line in 1/64 device px)`,
    );
}
process.stdout.write(
  `${differences.join("\n")}\n${index} widths, ${index * 2} wraps, and ${trims.length} trim boxes at ${expected.dpr}x against ${browser}, ${differences.length} differences\n`,
);
process.exitCode = differences.length > 0 ? 1 : 0;
