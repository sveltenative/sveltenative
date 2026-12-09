export type Emulator = { serial: string; avd: string };

export function only<T>(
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

export function pickEmulator(
  running: Array<Emulator>,
  device: string | undefined,
): Emulator {
  return only(
    running.filter(
      (item) => device == null || item.serial === device || item.avd === device,
    ),
    "emulator",
    (item) => (item.avd === "" ? item.serial : `${item.serial} (${item.avd})`),
  );
}
