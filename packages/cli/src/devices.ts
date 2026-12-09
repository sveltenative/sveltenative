import { execFile } from "node:child_process";
import { promisify } from "node:util";

export type Simulator = { name: string; udid: string; state: string };

const run = promisify(execFile);

export async function simulators(): Promise<Array<Simulator>> {
  const { stdout } = await run("xcrun", ["simctl", "list", "devices", "-j"]);
  return Object.values(
    (JSON.parse(stdout) as { devices: Record<string, Array<Simulator>> })
      .devices,
  ).flat();
}

export async function emulators(): Promise<Array<string>> {
  const { stdout } = await run("adb", ["devices"]);
  return stdout
    .split("\n")
    .slice(1)
    .map((line) => line.split("\t"))
    .filter(([, state]) => state?.trim() === "device")
    .map(([serial = ""]) => serial);
}

function isSimulator(item: Simulator, name: string): boolean {
  return item.udid === name || item.name === name;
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

export function chooseSimulator(
  all: Array<Simulator>,
  names: Array<string>,
): Simulator {
  const named = all.filter((item) =>
    names.some((name) => isSimulator(item, name)),
  );
  return only(
    named.length > 0 ? named : all.filter((item) => item.state === "Booted"),
    "simulator",
    (item) => item.name,
  );
}

export function chooseEmulator(
  serials: Array<string>,
  names: Array<string>,
): string {
  const named = serials.filter((serial) => names.includes(serial));
  return only(
    named.length > 0 ? named : serials,
    "emulator",
    (serial) => serial,
  );
}

export function checkNames(
  names: Array<string>,
  sims: Array<Simulator>,
  serials: Array<string>,
): void {
  for (const name of names)
    if (
      sims.every((item) => !isSimulator(item, name)) &&
      !serials.includes(name)
    )
      throw new Error(`no simulator or emulator is named ${name}`);
}
