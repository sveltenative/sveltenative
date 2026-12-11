import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:http";
import path from "node:path";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";

const root = path.resolve(import.meta.dirname, "..");
const adb =
  process.env.ANDROID_HOME == null
    ? "adb"
    : path.join(process.env.ANDROID_HOME, "platform-tools", "adb");
const serial = process.env.ANDROID_SERIAL;
const CHROME = "com.android.chrome";
const CHROME_FLAGS = "/data/local/tmp/chrome-command-line";
const FACES: Array<[string, string]> = [
  ["sans-serif", "e"],
  ["serif", "e"],
  ["sans-serif", "文"],
  ["sans-serif", "Hello world"],
  ["serif", "The quick brown fox jumps"],
];

const sizes: Array<number> = [];
for (let eighth = 64; eighth <= 192; eighth++) sizes.push(eighth / 8);
sizes.push(9.3, 11.7, 13.3, 14.7, 15.1, 17.25, 19.9, 21.13, 12.34, 16.66);

const PROBE = `(() => {
  const faces = ${JSON.stringify(FACES)};
  const sizes = ${JSON.stringify(sizes)};
  const host = document.createElement("div");
  document.body.append(host);
  const spans = [];
  const boxes = [];
  for (const [family, text] of faces) {
    for (const size of sizes) {
      const line = document.createElement("div");
      const span = document.createElement("span");
      span.setAttribute("style", "font: " + size + "px/1 " + family + "; white-space: nowrap");
      span.textContent = text.length === 1 ? text.repeat(16) : text;
      line.append(span);
      host.append(line);
      spans.push(span);
    }
  }
  const widths = spans.map((span) => span.getBoundingClientRect().width);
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
  return JSON.stringify({ dpr: devicePixelRatio, widths, lines });
})()`;

type Result = { dpr: number; widths: Array<number>; lines: Array<number> };

function output(command: string, args: Array<string>): string {
  return execFileSync(command, args, { encoding: "utf8" }).trim();
}

async function chrome(): Promise<Result> {
  const device = serial ?? "";
  const shell = (...args: Array<string>): string =>
    output(adb, ["-s", device, "shell", ...args]);
  const server = createServer((_, response) => {
    response.setHeader("content-type", "text/html; charset=utf-8");
    response.end(
      '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><body style="margin: 0">',
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port =
    typeof address === "object" && address != null ? address.port : 0;
  shell(
    `echo '_ --disable-fre --no-default-browser-check --no-first-run' > ${CHROME_FLAGS}`,
  );
  shell("am", "set-debug-app", "--persistent", CHROME);
  output(adb, ["-s", device, "reverse", `tcp:${port}`, `tcp:${port}`]);
  const forward = output(adb, [
    "-s",
    device,
    "forward",
    "tcp:0",
    "localabstract:chrome_devtools_remote",
  ]);
  try {
    shell("am", "force-stop", CHROME);
    const url = `http://127.0.0.1:${port}/text-${Date.now()}`;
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
            return JSON.parse(await tab.evaluate(PROBE)) as Result;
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
    output(adb, ["-s", device, "reverse", "--remove", `tcp:${port}`]);
    output(adb, ["-s", device, "forward", "--remove", `tcp:${forward}`]);
    server.close();
  }
}

async function native(): Promise<Result> {
  const dev = spawn(
    "pnpm",
    ["sveltenative", "dev", "android", "--on", serial ?? ""],
    { cwd: path.join(root, "apps/lab"), stdio: "ignore", detached: true },
  );
  try {
    const deadline = Date.now() + 300_000;
    for (;;) {
      await delay(3000);
      try {
        const raw = output("pnpm", [
          "--dir",
          path.join(root, "apps/lab"),
          "sveltenative",
          "drive",
          "eval",
          "--on",
          "android",
          "--",
          PROBE,
        ]);
        return JSON.parse(JSON.parse(raw) as string) as Result;
      } catch (error) {
        if (Date.now() > deadline) throw error;
      }
    }
  } finally {
    if (dev.pid != null) process.kill(-dev.pid);
  }
}

if (serial == null)
  throw new Error(
    "run this under heavy.ts with --device so that ANDROID_SERIAL names the emulator",
  );
const expected = await chrome();
const actual = await native();
const differences: Array<string> = [];
let index = 0;
for (const [family, text] of FACES) {
  for (const size of sizes) {
    const chromeWidth = Math.round(
      (expected.widths[index] ?? 0) * expected.dpr * 64,
    );
    const nativeWidth = Math.round(
      (actual.widths[index] ?? 0) * actual.dpr * 64,
    );
    if (chromeWidth !== nativeWidth)
      differences.push(
        `${family} ${size}px "${text}": Chrome ${chromeWidth}, native ${nativeWidth} (1/64 device px)`,
      );
    for (const inset of [0, 1]) {
      const at = index * 2 + inset;
      if (expected.lines[at] !== actual.lines[at])
        differences.push(
          `${family} ${size}px "${text}" in a box ${inset} layout unit narrower: Chrome ${expected.lines[at]} lines, native ${actual.lines[at]}`,
        );
    }
    index++;
  }
}
process.stdout.write(
  `${differences.join("\n")}\n${index} widths and ${index * 2} wraps at ${expected.dpr}x, ${differences.length} differences\n`,
);
process.exitCode = differences.length > 0 ? 1 : 0;
