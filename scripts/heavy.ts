import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";

const lock = path.join(os.homedir(), ".cache", "sveltenative", "heavy.lock");
const [command, ...args] = process.argv.slice(2);
if (command == null) {
  throw new Error("usage: node scripts/heavy.ts <command> [args...]");
}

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

function didAcquire(): boolean {
  try {
    mkdirSync(lock, { recursive: false });
    writeFileSync(path.join(lock, "pid"), String(process.pid));
    return true;
  } catch {
    const owner = Number(
      readFileSync(path.join(lock, "pid"), { encoding: "utf8", flag: "a+" }),
    );
    if (!isAlive(owner)) rmSync(lock, { recursive: true, force: true });
    return false;
  }
}

async function acquire(): Promise<void> {
  mkdirSync(path.dirname(lock), { recursive: true });
  let isWaiting = false;
  while (memoryLevel() < 30 || !didAcquire()) {
    if (!isWaiting) {
      console.warn(
        `heavy: waiting for the machine-wide build lock and free memory (${lock})`,
      );
      isWaiting = true;
    }
    await delay(2000);
  }
}

const isHeld = process.env.SN_HEAVY_LOCK === "held";
if (!isHeld) await acquire();
const child = spawn(command, args, {
  stdio: "inherit",
  env: { ...process.env, SN_HEAVY_LOCK: "held" },
});
const release = () => {
  if (!isHeld) rmSync(lock, { recursive: true, force: true });
};
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    child.kill(signal);
  });
}
child.on("exit", (code, signal) => {
  release();
  process.exitCode = code ?? (signal == null ? 1 : 128);
});
