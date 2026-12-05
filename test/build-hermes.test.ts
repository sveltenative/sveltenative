import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const original = path.resolve("scripts/build-hermes.sh");
const source = readFileSync(original, "utf8");
const version = /^version=(\S+)$/m.exec(source)?.[1] ?? "";
const sha256 = /^sha256=(\S+)$/m.exec(source)?.[1] ?? "";
const intl = /^intl=(\S+)$/m.exec(source)?.[1] ?? "";
const intlSha256 = /^intl_sha256=(\S+)$/m.exec(source)?.[1] ?? "";
const triples = [
  "aarch64-apple-ios",
  "aarch64-apple-ios-sim",
  "x86_64-apple-ios",
  "aarch64-apple-darwin",
  "x86_64-apple-darwin",
];

const plist = `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict><key>AvailableLibraries</key><array>
<dict><key>LibraryIdentifier</key><string>ios-arm64</string><key>LibraryPath</key><string>hermesvm.framework</string></dict>
<dict><key>LibraryIdentifier</key><string>tvos-arm64</string><key>LibraryPath</key><string>hermesvm.framework</string></dict>
</array></dict></plist>
`;

let root = "";
let bin = "";

function file(name: string, content: string): void {
  mkdirSync(path.dirname(name), { recursive: true });
  writeFileSync(name, content);
}

function tool(name: string, body: string): void {
  const target = path.join(bin, name);
  file(target, `#!/bin/sh\n${body}\n`);
  chmodSync(target, 0o755);
}

function archive(): string {
  const destroot = path.join(root, "fixture", "destroot");
  const universal = path.join(
    destroot,
    "Library/Frameworks/universal/hermesvm.xcframework",
  );
  file(path.join(universal, "Info.plist"), plist);
  file(path.join(universal, "ios-arm64/hermesvm.framework/hermesvm"), "ios");
  file(path.join(universal, "tvos-arm64/hermesvm.framework/hermesvm"), "tvos");
  file(
    path.join(
      destroot,
      "Library/Frameworks/macosx/hermesvm.framework/hermesvm",
    ),
    "macos",
  );
  file(
    path.join(destroot, "include/hermes/hermes.h"),
    '#include "jsi/jsi.h"\n',
  );
  file(path.join(destroot, "include/hermes/Public/a.h"), "");
  file(path.join(destroot, "include/jsi/jsi.h"), "");
  const tarball = path.join(root, "fixture", "hermes.tar.gz");
  spawnSync("tar", [
    "-czf",
    tarball,
    "-C",
    path.join(root, "fixture"),
    "destroot",
  ]);
  return tarball;
}

function intlArchive(): string {
  const sdk = path.join(root, "fixture", "formatjs");
  for (const triple of triples) {
    file(path.join(sdk, "lib", triple, "libformatjs_intl_hermes.a"), triple);
  }
  file(
    path.join(sdk, "include/formatjs/hermes/intl.h"),
    "#include <jsi/jsi.h>\n",
  );
  file(path.join(sdk, "src/intl.cpp"), '#include "jsi/jsi.h"\n');
  file(path.join(sdk, "src/intl.inc"), "");
  file(path.join(sdk, "src/temporal.cpp"), "");
  file(path.join(sdk, "LICENSE.md"), "");
  file(path.join(sdk, "THIRD_PARTY_NOTICES.html"), "");
  const tarball = path.join(root, "fixture", "formatjs.tar.gz");
  spawnSync("tar", ["-czf", tarball, "-C", sdk, "."]);
  return tarball;
}

function run(): { status: number | null; output: string } {
  const result = spawnSync("sh", [path.join(root, "scripts/build-hermes.sh")], {
    encoding: "utf8",
    env: { PATH: `${bin}:${path.dirname(process.execPath)}:/usr/bin:/bin` },
  });
  return { status: result.status, output: result.stdout + result.stderr };
}

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "build-hermes-"));
  bin = path.join(root, "bin");
  file(path.join(root, "scripts/build-hermes.sh"), source);
  file(
    path.join(root, "package.json"),
    JSON.stringify({ devDependencies: { "hermes-compiler": version } }),
  );
  const hermes = archive();
  const formatjs = intlArchive();
  tool(
    "curl",
    `case "$4" in *formatjs*) cp "${formatjs}" "$3" ;; *) cp "${hermes}" "$3" ;; esac`,
  );
  tool("lipo", 'while [ "$1" != "-output" ]; do shift; done; echo fat > "$2"');
  tool(
    "xcodebuild",
    'while [ "$1" != "-output" ]; do shift; done; mkdir -p "$2"',
  );
});

function checksums(): void {
  tool(
    "shasum",
    `case "$3" in *formatjs*) echo "${intlSha256}  -" ;; *) echo "${sha256}  -" ;; esac`,
  );
}

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe.runIf(process.platform === "darwin")("build-hermes.sh", () => {
  it("assembles the framework and its version stamp", () => {
    checksums();
    expect(run().status).toBe(0);
    const framework = path.join(root, "Hermes/hermesvm.xcframework");
    expect(
      existsSync(path.join(framework, "ios-arm64/hermesvm.framework")),
    ).toBe(true);
    expect(existsSync(path.join(framework, "macos-arm64_x86_64"))).toBe(true);
    expect(existsSync(path.join(framework, "tvos-arm64"))).toBe(false);
    expect(readFileSync(path.join(root, "Hermes/version"), "utf8")).toBe(
      `${version} formatjs-intl ${intl}\n`,
    );
    const adapter = path.join(root, "Hermes/FormatJSIntl");
    expect(
      readFileSync(
        path.join(adapter, "include/formatjs/hermes/intl.h"),
        "utf8",
      ),
    ).toBe("#include <hermesvm/jsi/jsi.h>\n");
    expect(readFileSync(path.join(adapter, "src/intl.cpp"), "utf8")).toBe(
      '#include "hermesvm/jsi/jsi.h"\n',
    );
    expect(existsSync(path.join(adapter, "src/temporal.cpp"))).toBe(false);
    expect(
      existsSync(path.join(root, "Hermes/FormatJSIntlCore.xcframework")),
    ).toBe(true);
    expect(existsSync(path.join(root, ".build", `hermes-${version}`))).toBe(
      false,
    );
  });

  it("leaves no framework when the script is killed after the download", () => {
    checksums();
    tool("find", 'kill -9 "$PPID"');
    const result = run();
    expect(result.status).not.toBe(0);
    expect(existsSync(path.join(root, "Hermes/hermesvm.xcframework"))).toBe(
      false,
    );
  });

  it("rejects a download that doesn't match the pinned checksum", () => {
    const result = run();
    expect(result.status).not.toBe(0);
    expect(result.output).toContain("pinned SHA-256");
    expect(existsSync(path.join(root, "Hermes"))).toBe(false);
  });

  it("rejects a FormatJS Intl download that doesn't match its checksum", () => {
    tool("shasum", `echo "${sha256}  -"`);
    const result = run();
    expect(result.status).not.toBe(0);
    expect(result.output).toContain("FormatJS Intl");
    expect(existsSync(path.join(root, "Hermes"))).toBe(false);
  });
});
