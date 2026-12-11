import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { installHermes } from "./hermes.ts";

const RUST_TARGETS = ["aarch64-apple-ios", "aarch64-apple-ios-sim"];

const root = path.resolve(import.meta.dirname, "..");
const frameworks = path.join(root, "hosts", "ios", "Frameworks");

function run(command: string, args: Array<string>): void {
  execFileSync(command, args, {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, IPHONEOS_DEPLOYMENT_TARGET: "26.0" },
  });
}

function stripped(target: string, scratch: string): string {
  const library = path.join(scratch, target, "libsveltenative_core.a");
  mkdirSync(path.dirname(library), { recursive: true });
  run("strip", [
    "-S",
    "-o",
    library,
    path.join(root, "target", target, "release", "libsveltenative_core.a"),
  ]);
  return library;
}

function buildCore(): void {
  const installed = new Set(
    execFileSync("rustup", ["target", "list", "--installed"], {
      encoding: "utf8",
    }).split("\n"),
  );
  const missing = RUST_TARGETS.filter((target) => !installed.has(target));
  if (missing.length > 0) run("rustup", ["target", "add", ...missing]);
  for (const target of RUST_TARGETS) {
    run("cargo", [
      "build",
      "-p",
      "sveltenative-core",
      "--release",
      "--target",
      target,
    ]);
  }

  const scratch = mkdtempSync(path.join(tmpdir(), "sveltenative-core-"));
  const headers = path.join(scratch, "headers");
  const module = path.join(headers, "SvelteNativeCore");
  mkdirSync(module, { recursive: true });
  for (const header of [
    "sveltenative.h",
    "sveltenative_crypto.h",
    "sveltenative_subtle.hpp",
    "sveltenative_workers.hpp",
  ])
    cpSync(
      path.join(root, "crates", "core", "include", header),
      path.join(module, header),
    );
  writeFileSync(
    path.join(module, "module.modulemap"),
    'module SvelteNativeCore {\n  header "sveltenative.h"\n  header "sveltenative_crypto.h"\n  textual header "sveltenative_subtle.hpp"\n  textual header "sveltenative_workers.hpp"\n  export *\n}\n',
  );

  const output = path.join(frameworks, "SvelteNativeCore.xcframework");
  rmSync(output, { recursive: true, force: true });
  run("xcodebuild", [
    "-create-xcframework",
    ...RUST_TARGETS.flatMap((target) => [
      "-library",
      stripped(target, scratch),
      "-headers",
      headers,
    ]),
    "-output",
    output,
  ]);
  rmSync(scratch, { recursive: true, force: true });
}

export async function prepareFrameworks(): Promise<void> {
  mkdirSync(frameworks, { recursive: true });
  installHermes();
  buildCore();
}
