import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export type NativePlatform = "ios" | "android";

const root = path.resolve(import.meta.dirname, "..", "..", "..");

export function sourceStamp(platform: NativePlatform): string | null {
  if (!existsSync(path.join(root, "crates", "core"))) return null;
  const sources = [
    "crates/core",
    `hosts/${platform}`,
    `scripts/build-dev-${platform}.ts`,
    platform === "ios"
      ? "scripts/ios-frameworks.ts"
      : "scripts/build-android-core.ts",
  ];
  let files: Array<string>;
  try {
    files = execFileSync(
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
      { cwd: root, encoding: "utf8" },
    )
      .split("\0")
      .filter((file) => file !== "" && existsSync(path.join(root, file)));
  } catch {
    return null;
  }
  const hash = createHash("sha256");
  for (const file of files) {
    hash.update(file);
    hash.update("\0");
    hash.update(readFileSync(path.join(root, file)));
    hash.update("\0");
  }
  return hash.digest("hex").slice(0, 16);
}

export function rebuildCommand(
  platform: NativePlatform,
  device: string,
): string {
  return platform === "ios"
    ? `SN_SIMULATOR=${device} pnpm dev-app:ios`
    : `SN_EMULATOR=${device} pnpm dev-app:android`;
}
