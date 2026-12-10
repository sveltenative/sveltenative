import { spawn } from "cross-spawn";
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";

const holders = path.join(os.homedir(), ".cache", "sveltenative", "heavy");
const admission = path.join(holders, ".admit");
const capacity = Number(
  process.env.SN_HEAVY_MEMORY ?? Math.floor(os.totalmem() / 2 / 2 ** 20),
);
const argv = process.argv.slice(2);
const flag = argv[0]?.match(/^--mem=(\d+)$/);
const [command, ...args] = flag == null ? argv : argv.slice(1);
if (command == null) {
  throw new Error(
    "usage: node scripts/heavy.ts [--mem=<MB>] <command> [args...]",
  );
}
const budget = Number(flag?.[1] ?? 3000);
const minimumLevel = 40;

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function memoryLevel(): number {
  if (process.platform !== "darwin") return 100;
  return Number(
    execFileSync("sysctl", ["-n", "kern.memorystatus_level"], {
      encoding: "utf8",
    }),
  );
}

function heldBudget(): number {
  let total = 0;
  const entries = readdirSync(holders, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isFile() || !/^\d+$/.test(entry.name)) continue;
    const file = path.join(holders, entry.name);
    if (!isAlive(Number(entry.name))) {
      rmSync(file, { force: true });
      continue;
    }
    const held = Number(readFileSync(file, "utf8"));
    if (Number.isFinite(held)) total += held;
  }
  return total;
}

function didLock(): boolean {
  try {
    mkdirSync(admission);
    writeFileSync(path.join(admission, "pid"), String(process.pid));
    return true;
  } catch {
    let owner = NaN;
    try {
      owner = Number(readFileSync(path.join(admission, "pid"), "utf8"));
    } catch {}
    const stat = statSync(admission, { throwIfNoEntry: false });
    const isStale = stat != null && Date.now() - stat.mtimeMs > 10_000;
    if (isStale || (owner > 0 && !isAlive(owner)))
      rmSync(admission, { recursive: true, force: true });
    return false;
  }
}

function didAdmit(): boolean {
  if (memoryLevel() < minimumLevel || !didLock()) return false;
  try {
    const held = heldBudget();
    if (held > 0 && held + budget > capacity) return false;
    writeFileSync(path.join(holders, String(process.pid)), String(budget));
    return true;
  } finally {
    rmSync(admission, { recursive: true, force: true });
  }
}

async function acquire(): Promise<string> {
  mkdirSync(holders, { recursive: true });
  let isWaiting = false;
  while (!didAdmit()) {
    if (!isWaiting) {
      console.warn(
        `heavy: waiting for ${budget} MB of the ${capacity} MB budget and a memory level of at least ${minimumLevel} (${holders})`,
      );
      isWaiting = true;
    }
    await delay(2000);
  }
  return path.join(holders, String(process.pid));
}

const isHeld = process.env.SN_HEAVY_LOCK === "held";
const holder = isHeld ? undefined : await acquire();
const child = spawn(command, args, {
  stdio: "inherit",
  env: {
    ...process.env,
    SN_HEAVY_LOCK: "held",
    NODE_OPTIONS:
      `${process.env.NODE_OPTIONS ?? ""} --max-old-space-size=4096`.trim(),
  },
});
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    child.kill(signal);
  });
}
child.on("exit", (code, signal) => {
  if (holder != null) rmSync(holder, { force: true });
  process.exitCode = code ?? (signal == null ? 1 : 128);
});
