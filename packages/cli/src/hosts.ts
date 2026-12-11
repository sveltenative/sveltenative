import { spawnSync } from "cross-spawn";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const SKIPPED = /^(?:main|intl)\.js$|\.map$|^\.vite(?:\/|$)/;

export const DEV_APP = "dev.sveltenative.devapp";

export type NativePlatform = "ios" | "android";

export type Host = {
  directory: string;
  version: string;
  checkout: string | null;
};

export function host(platform: NativePlatform): Host {
  const manifest = createRequire(import.meta.url).resolve(
    `@sveltenative/${platform}/package.json`,
  );
  const directory = path.dirname(manifest);
  const checkout = path.resolve(directory, "..", "..");
  return {
    directory,
    version: (JSON.parse(readFileSync(manifest, "utf8")) as { version: string })
      .version,
    checkout: existsSync(path.join(checkout, "crates", "core"))
      ? checkout
      : null,
  };
}

export function run(command: string, args: Array<string>, cwd: string): void {
  const { status, error } = spawnSync(command, args, { cwd, stdio: "inherit" });
  if (error != null) throw error;
  if (status !== 0) throw new Error(`${command} exited with ${status}`);
}

export function write(file: string, text: string | Uint8Array): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
}

export function escapeXml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function stage(
  bundle: string,
  target: string,
  platform: NativePlatform,
): void {
  const other = `intl/${platform === "ios" ? "android" : "ios"}.gaps`;
  rmSync(target, { recursive: true, force: true });
  cpSync(bundle, target, {
    recursive: true,
    filter: (file) => {
      const relative = path.relative(bundle, file).replaceAll("\\", "/");
      return !SKIPPED.test(relative) && relative !== other;
    },
  });
}
