import { rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { rebuildCommand, sourceStamp } from "@sveltenative/cli/internal/stamp";

it("stamps each host from its own sources and names the rebuild command", () => {
  const ios = sourceStamp("ios");
  const android = sourceStamp("android");
  expect(ios).toMatch(/^[\da-f]{16}$/);
  expect(android).toMatch(/^[\da-f]{16}$/);
  expect(ios).not.toBe(android);
  expect(sourceStamp("ios")).toBe(ios);
  const probe = fileURLToPath(
    new URL("../../../hosts/ios/stamp-probe.swift", import.meta.url),
  );
  writeFileSync(probe, "let probe = 1\n");
  try {
    expect(sourceStamp("ios")).not.toBe(ios);
    expect(sourceStamp("android")).toBe(android);
  } finally {
    rmSync(probe);
  }
  expect(rebuildCommand("ios", "sn-test")).toBe(
    "SN_SIMULATOR=sn-test pnpm dev-app:ios",
  );
  expect(rebuildCommand("android", "sn-test")).toBe(
    "SN_EMULATOR=sn-test pnpm dev-app:android",
  );
});
