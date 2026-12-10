import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { NativePlatform } from "./hosts.ts";
import type { Linked } from "./link.ts";
import { host } from "./hosts.ts";

export function sourceStamp(platform: NativePlatform): string {
  const { checkout, version } = host(platform);
  if (checkout == null) return version;
  const sources = [
    "crates/core",
    `hosts/${platform}`,
    `packages/cli/src/${platform}.ts`,
    platform === "ios"
      ? "scripts/ios-frameworks.ts"
      : "scripts/build-android-core.ts",
  ];
  const files = execFileSync(
    "git",
    [
      "ls-files",
      "-z",
      "--cached",
      "--others",
      "--exclude-standard",
      "--",
      ...sources,
    ],
    { cwd: checkout, encoding: "utf8" },
  )
    .split("\0")
    .filter((file) => file !== "" && existsSync(path.join(checkout, file)));
  const hash = createHash("sha256");
  for (const file of files) {
    hash.update(file);
    hash.update("\0");
    hash.update(readFileSync(path.join(checkout, file)));
    hash.update("\0");
  }
  return hash.digest("hex").slice(0, 16);
}

export function devStamp(platform: NativePlatform, linked: Linked): string {
  const base = sourceStamp(platform);
  if (linked[platform].modules.length === 0) return base;
  const hash = createHash("sha256");
  hash.update(base);
  for (const file of linked.files) {
    hash.update(file);
    hash.update("\0");
    hash.update(readFileSync(file));
    hash.update("\0");
  }
  return hash.digest("hex").slice(0, 16);
}

export function rebuildCommand(
  platform: NativePlatform,
  device: string,
  app?: string,
): string {
  const target = app == null ? "" : ` ${app}`;
  return platform === "ios"
    ? `SN_SIMULATOR=${device} pnpm dev-app:ios${target}`
    : `SN_EMULATOR=${device} pnpm dev-app:android${target}`;
}
