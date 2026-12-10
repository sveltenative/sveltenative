import { execFileSync } from "node:child_process";
import { copyFileSync, renameSync } from "node:fs";
import path from "node:path";
import process from "node:process";

const DARWIN = "libsveltenative_node.dylib";
const LINUX = "libsveltenative_node.so";
const TARGETS: Record<
  string,
  { triple: string; library: string; libc?: "gnu" }
> = {
  "darwin-arm64": { triple: "aarch64-apple-darwin", library: DARWIN },
  "darwin-x64": { triple: "x86_64-apple-darwin", library: DARWIN },
  "linux-x64-gnu": {
    triple: "x86_64-unknown-linux-gnu",
    library: LINUX,
    libc: "gnu",
  },
  "linux-arm64-gnu": {
    triple: "aarch64-unknown-linux-gnu",
    library: LINUX,
    libc: "gnu",
  },
};

const root = path.resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const isRelease = args.includes("--release");
const host = `${process.platform}-${process.arch}${process.platform === "linux" ? "-gnu" : ""}`;
const requested = args.filter((arg) => !arg.startsWith("--"));

function install(name: string, built: string): void {
  const target = path.join(
    root,
    "crates",
    "node",
    "npm",
    name,
    "sveltenative.node",
  );
  copyFileSync(built, `${target}.tmp`);
  renameSync(`${target}.tmp`, target);
}

function run(command: string, commandArgs: Array<string>): void {
  execFileSync(command, commandArgs, { cwd: root, stdio: "inherit" });
}

if (requested.length === 0) {
  const target = TARGETS[host];
  if (target == null) throw new Error(`no binding target for ${host}`);
  run("cargo", [
    "build",
    "-p",
    "sveltenative-node",
    ...(isRelease ? ["--release"] : []),
  ]);
  install(
    host,
    path.join(root, "target", isRelease ? "release" : "debug", target.library),
  );
}

for (const name of requested) {
  const target = TARGETS[name];
  if (target == null) throw new Error(`no binding target named ${name}`);
  run("rustup", ["target", "add", target.triple]);
  run("cargo", [
    target.libc == null ? "build" : "zigbuild",
    "-p",
    "sveltenative-node",
    "--release",
    "--target",
    target.libc === "gnu" ? `${target.triple}.2.28` : target.triple,
  ]);
  install(
    name,
    path.join(root, "target", target.triple, "release", target.library),
  );
}
