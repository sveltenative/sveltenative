import { Buffer } from "node:buffer";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";

const [appDir, outFile, hermesVersion] = process.argv.slice(2);
if (appDir == null || outFile == null || hermesVersion == null) {
  throw new Error(
    "usage: node scripts/build-android-bundle.ts <app-dir> <out-file> <hermes-version>",
  );
}

const root = path.resolve(import.meta.dirname, "..");
const cache = path.join(
  root,
  "hosts/android/build/hermes-compiler",
  hermesVersion,
);
const platform = {
  darwin: "osx-bin/hermesc",
  linux: "linux64-bin/hermesc",
  win32: "win64-bin/hermesc.exe",
}[process.platform as "darwin" | "linux" | "win32"];
const hermesc = path.join(cache, "package/hermesc", platform);

async function fetchCompiler(): Promise<void> {
  const registry = await fetch(
    `https://registry.npmjs.org/hermes-compiler/${hermesVersion}`,
  );
  const meta = (await registry.json()) as {
    dist: { tarball: string; integrity: string };
  };
  const download = await fetch(meta.dist.tarball);
  const tarball = Buffer.from(await download.arrayBuffer());
  const integrity = `sha512-${createHash("sha512").update(tarball).digest("base64")}`;
  if (integrity !== meta.dist.integrity) {
    throw new Error(`hermes-compiler ${hermesVersion}: integrity mismatch`);
  }
  rmSync(cache, { recursive: true, force: true });
  mkdirSync(cache, { recursive: true });
  const archive = path.join(cache, "hermes-compiler.tgz");
  writeFileSync(archive, tarball);
  execFileSync("tar", ["xzf", archive, "-C", cache]);
  rmSync(archive);
}

if (!existsSync(hermesc)) await fetchCompiler();
execFileSync("pnpm", ["run", "build:native"], {
  cwd: appDir,
  stdio: "inherit",
});
mkdirSync(path.dirname(outFile), { recursive: true });
execFileSync(
  hermesc,
  [
    "-emit-binary",
    "-O",
    "-w",
    "-out",
    outFile,
    path.join(appDir, "dist/native/main.js"),
  ],
  { stdio: "inherit" },
);
