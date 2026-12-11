import { Buffer } from "node:buffer";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";

const HERMES_VERSION = "260318099.0.9";
const HERMES_SLICES = "ios-arm64,ios-arm64_x86_64-simulator";
const HERMES_URL = `https://repo1.maven.org/maven2/com/facebook/hermes/hermes-ios/${HERMES_VERSION}/hermes-ios-${HERMES_VERSION}-hermes-ios-release.tar.gz`;
const RUST_TARGETS = ["aarch64-apple-ios", "aarch64-apple-ios-sim"];

const root = path.resolve(import.meta.dirname, "..");
const frameworks = path.join(root, "hosts", "ios", "Frameworks");
const hermes = path.join(frameworks, "hermes");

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

async function fetchHermes(): Promise<void> {
  const stamp = path.join(hermes, "VERSION");
  if (
    existsSync(stamp) &&
    readFileSync(stamp, "utf8") === `${HERMES_VERSION} ${HERMES_SLICES}`
  )
    return;

  const [archive, checksum] = await Promise.all(
    [HERMES_URL, `${HERMES_URL}.sha256`].map(async (url) => {
      const response = await fetch(url);
      if (!response.ok)
        throw new Error(`${url}: ${response.status} ${response.statusText}`);
      return Buffer.from(await response.arrayBuffer());
    }),
  );
  if (archive == null || checksum == null) throw new Error("download failed");
  const digest = createHash("sha256").update(archive).digest("hex");
  if (digest !== checksum.toString("utf8").trim())
    throw new Error(`Hermes ${HERMES_VERSION}: checksum mismatch`);

  const scratch = mkdtempSync(path.join(tmpdir(), "sveltenative-hermes-"));
  const tarball = path.join(scratch, "hermes.tar.gz");
  writeFileSync(tarball, archive);
  run("tar", ["-xzf", tarball, "-C", scratch]);
  const destroot = path.join(scratch, "destroot");

  rmSync(hermes, { recursive: true, force: true });
  cpSync(path.join(destroot, "include"), path.join(hermes, "include"), {
    recursive: true,
  });
  cpSync(path.join(scratch, "LICENSE"), path.join(hermes, "LICENSE"));
  rmSync(path.join(frameworks, "hermesvm.xcframework"), {
    recursive: true,
    force: true,
  });
  const universal = path.join(
    destroot,
    "Library",
    "Frameworks",
    "universal",
    "hermesvm.xcframework",
  );
  run("xcodebuild", [
    "-create-xcframework",
    ...HERMES_SLICES.split(",").flatMap((slice) => [
      "-framework",
      path.join(universal, slice, "hermesvm.framework"),
    ]),
    "-output",
    path.join(frameworks, "hermesvm.xcframework"),
  ]);
  writeFileSync(stamp, `${HERMES_VERSION} ${HERMES_SLICES}`);
  rmSync(scratch, { recursive: true, force: true });
}

export async function prepareFrameworks(): Promise<void> {
  mkdirSync(frameworks, { recursive: true });
  await fetchHermes();
  buildCore();
}
