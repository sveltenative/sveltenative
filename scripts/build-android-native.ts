import { Buffer } from "node:buffer";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";

const [outDir, hermesVersion] = process.argv.slice(2);
if (outDir == null || hermesVersion == null) {
  throw new Error(
    "usage: node scripts/build-android-native.ts <out-dir> <hermes-version>",
  );
}

const root = path.resolve(import.meta.dirname, "..");
const ndk =
  process.env.ANDROID_NDK_ROOT ??
  path.join(os.homedir(), "Library/Android/sdk/ndk/29.0.14206865");
const host = { darwin: "darwin-x86_64", linux: "linux-x86_64" }[
  process.platform as "darwin" | "linux"
];
const bin = path.join(ndk, "toolchains/llvm/prebuilt", host, "bin");
const triple = "aarch64-linux-android";
const api = 28;

execFileSync(
  "cargo",
  ["build", "-p", "sveltenative-core", "--release", "--target", triple],
  {
    cwd: root,
    stdio: "inherit",
    env: {
      ...process.env,
      CARGO_TARGET_AARCH64_LINUX_ANDROID_LINKER: path.join(
        bin,
        `${triple}${api}-clang`,
      ),
      CC_aarch64_linux_android: path.join(bin, `${triple}${api}-clang`),
      AR_aarch64_linux_android: path.join(bin, "llvm-ar"),
    },
  },
);
mkdirSync(path.join(outDir, "arm64-v8a"), { recursive: true });
copyFileSync(
  path.join(root, "target", triple, "release", "libsveltenative_core.a"),
  path.join(outDir, "arm64-v8a", "libsveltenative_core.a"),
);

const jsiDir = path.join(outDir, "jsi", hermesVersion, "jsi");
const files = [
  "jsi.h",
  "jsi-inl.h",
  "jsi.cpp",
  "hermes-interfaces.h",
  "instrumentation.h",
];
mkdirSync(jsiDir, { recursive: true });
for (const file of files) {
  const target = path.join(jsiDir, file);
  if (existsSync(target)) continue;
  const url = `https://raw.githubusercontent.com/facebook/hermes/hermes-v${hermesVersion}/API/jsi/jsi/${file}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  writeFileSync(target, Buffer.from(await response.arrayBuffer()));
}
