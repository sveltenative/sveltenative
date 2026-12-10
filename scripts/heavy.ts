import { spawn } from "cross-spawn";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";

const locks = path.join(os.homedir(), ".cache", "sveltenative", "heavy");
const slots = Number(process.env.SN_HEAVY_SLOTS ?? 3);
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

function didClaim(slot: string): boolean {
  try {
    mkdirSync(slot, { recursive: false });
    writeFileSync(path.join(slot, "pid"), String(process.pid));
    return true;
  } catch {
    const owner = Number(
      readFileSync(path.join(slot, "pid"), { encoding: "utf8", flag: "a+" }),
    );
    if (!isAlive(owner)) rmSync(slot, { recursive: true, force: true });
    return false;
  }
}

function freeSlot(): string | undefined {
  for (let index = 0; index < slots; index++) {
    const slot = path.join(locks, String(index));
    if (didClaim(slot)) return slot;
  }
  return undefined;
}

async function acquire(): Promise<string> {
  mkdirSync(locks, { recursive: true });
  let isWaiting = false;
  for (;;) {
    const slot = memoryLevel() < 30 ? undefined : freeSlot();
    if (slot != null) return slot;
    if (!isWaiting) {
      console.warn(
        `heavy: waiting for one of ${slots} build slots and free memory (${locks})`,
      );
      isWaiting = true;
    }
    await delay(2000);
  }
}

const isHeld = process.env.SN_HEAVY_LOCK === "held";
const slot = isHeld ? undefined : await acquire();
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
  if (slot != null) rmSync(slot, { recursive: true, force: true });
  process.exitCode = code ?? (signal == null ? 1 : 128);
});
