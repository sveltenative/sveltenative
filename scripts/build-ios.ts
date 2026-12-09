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
const HERMES_URL = `https://repo1.maven.org/maven2/com/facebook/hermes/hermes-ios/${HERMES_VERSION}/hermes-ios-${HERMES_VERSION}-hermes-ios-release.tar.gz`;
const RUST_TARGETS = ["aarch64-apple-ios", "aarch64-apple-ios-sim"];

const root = path.resolve(import.meta.dirname, "..");
const frameworks = path.join(root, "hosts", "ios", "Frameworks");
const hermes = path.join(frameworks, "hermes");

function run(command: string, args: Array<string>, cwd = root): void {
  execFileSync(command, args, {
    cwd,
    stdio: "inherit",
    env: { ...process.env, IPHONEOS_DEPLOYMENT_TARGET: "26.0" },
  });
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

  const headers = mkdtempSync(path.join(tmpdir(), "sveltenative-headers-"));
  const module = path.join(headers, "SvelteNativeCore");
  mkdirSync(module);
  cpSync(
    path.join(root, "crates", "core", "include", "sveltenative.h"),
    path.join(module, "sveltenative.h"),
  );
  writeFileSync(
    path.join(module, "module.modulemap"),
    'module SvelteNativeCore {\n  header "sveltenative.h"\n  export *\n}\n',
  );

  const output = path.join(frameworks, "SvelteNativeCore.xcframework");
  rmSync(output, { recursive: true, force: true });
  run("xcodebuild", [
    "-create-xcframework",
    ...RUST_TARGETS.flatMap((target) => [
      "-library",
      path.join(root, "target", target, "release", "libsveltenative_core.a"),
      "-headers",
      headers,
    ]),
    "-output",
    output,
  ]);
  rmSync(headers, { recursive: true, force: true });
}

async function fetchHermes(): Promise<void> {
  const stamp = path.join(hermes, "VERSION");
  if (existsSync(stamp) && readFileSync(stamp, "utf8") === HERMES_VERSION)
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
  mkdirSync(path.join(hermes, "bin"), { recursive: true });
  cpSync(path.join(destroot, "include"), path.join(hermes, "include"), {
    recursive: true,
  });
  cpSync(
    path.join(destroot, "bin", "hermesc"),
    path.join(hermes, "bin", "hermesc"),
  );
  cpSync(path.join(scratch, "LICENSE"), path.join(hermes, "LICENSE"));
  rmSync(path.join(frameworks, "hermesvm.xcframework"), {
    recursive: true,
    force: true,
  });
  cpSync(
    path.join(
      destroot,
      "Library",
      "Frameworks",
      "universal",
      "hermesvm.xcframework",
    ),
    path.join(frameworks, "hermesvm.xcframework"),
    { recursive: true, verbatimSymlinks: true },
  );
  writeFileSync(stamp, HERMES_VERSION);
  rmSync(scratch, { recursive: true, force: true });
}

function buildApp(name: string): void {
  const app = path.join(root, "apps", name);
  run("pnpm", ["--filter", name, "run", "build:native"]);
  const bundle = path.join(app, "ios", "Bundle");
  mkdirSync(bundle, { recursive: true });
  run(path.join(hermes, "bin", "hermesc"), [
    "-emit-binary",
    "-O",
    "-w",
    "-out",
    path.join(bundle, "main.hbc"),
    path.join(app, "dist", "native", "main.js"),
  ]);
  run("xcodegen", ["generate", "--quiet"], path.join(app, "ios"));
}

mkdirSync(frameworks, { recursive: true });
await fetchHermes();
buildCore();
for (const app of process.argv.slice(2)) buildApp(app);
