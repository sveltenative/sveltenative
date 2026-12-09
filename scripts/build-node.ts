import { execFileSync } from "node:child_process";
import { copyFileSync, renameSync } from "node:fs";
import path from "node:path";
import process from "node:process";

const root = path.resolve(import.meta.dirname, "..");
const isRelease = process.argv.includes("--release");
execFileSync(
  "cargo",
  ["build", "-p", "sveltenative-node", ...(isRelease ? ["--release"] : [])],
  { cwd: root, stdio: "inherit" },
);
const library = {
  darwin: "libsveltenative_node.dylib",
  linux: "libsveltenative_node.so",
  win32: "sveltenative_node.dll",
}[process.platform as "darwin" | "linux" | "win32"];
const target = path.join(root, "crates", "node", "sveltenative.node");
copyFileSync(
  path.join(root, "target", isRelease ? "release" : "debug", library),
  `${target}.tmp`,
);
renameSync(`${target}.tmp`, target);
