import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { platform } from "#core/platform";

export const DAWN_REVISION = "012d339b80be5c3eed5222a915f866ab0c15958f";
const DAWN_RELEASE = "v20261210.185708";
const CACHE = path.join(os.homedir(), ".cache", "sveltenative");
const SOURCE = path.join(CACHE, "gpu-src");
const DAWN = path.join(SOURCE, "dawn");
const TOOLS = path.join(SOURCE, "depot_tools");

const ARGS = [
  "is_debug=false",
  "is_component_build=false",
  "symbol_level=0",
  "use_siso=false",
  "dawn_use_swiftshader=true",
  "dawn_enable_vulkan=true",
  "dawn_enable_vulkan_loader=false",
  "dawn_enable_vulkan_validation_layers=false",
  "dawn_enable_metal=false",
  "dawn_enable_null=false",
  "dawn_enable_opengles=false",
  "dawn_enable_desktop_gl=false",
  "tint_build_cmds=false",
  "tint_build_unittests=false",
  "tint_build_benchmarks=false",
];

const TARGETS: Record<
  string,
  { os: "mac" | "linux"; cpu: string; suffix: string }
> = {
  "darwin-arm64": { os: "mac", cpu: "arm64", suffix: ".dylib" },
  "linux-x64-gnu": { os: "linux", cpu: "x64", suffix: ".so" },
};

const PREBUILT: Record<string, { archive: string; slice: string }> = {
  "ios-arm64": { archive: "apple", slice: "ios-arm64" },
  "iossim-arm64": { archive: "apple", slice: "ios-arm64_x86_64-simulator" },
  "android-arm64-v8a": { archive: "android", slice: "arm64-v8a" },
  "android-x86_64": { archive: "android", slice: "x86_64" },
};

const ARCHIVES: Record<string, string> = {
  apple: `dawn-apple-${DAWN_REVISION}.xcframework`,
  android: `dawn-android-${DAWN_REVISION}`,
};

const OUTPUTS = [
  "src/dawn/native:webgpu_dawn_shared",
  "third_party/swiftshader/src/Vulkan:swiftshader_libvulkan",
];

const env = {
  ...process.env,
  PATH: `${TOOLS}${path.delimiter}${process.env.PATH ?? ""}`,
  DEPOT_TOOLS_UPDATE: "0",
};

function run(command: string, args: Array<string>, cwd = DAWN): void {
  execFileSync(command, args, { cwd, env, stdio: "inherit" });
}

function checkout(systems: Array<string>): void {
  mkdirSync(SOURCE, { recursive: true });
  if (!existsSync(TOOLS))
    run(
      "git",
      [
        "clone",
        "https://chromium.googlesource.com/chromium/tools/depot_tools.git",
        TOOLS,
      ],
      SOURCE,
    );
  if (!existsSync(DAWN))
    run("git", ["clone", "https://dawn.googlesource.com/dawn", DAWN], SOURCE);
  run("git", ["fetch", "origin"]);
  run("git", ["checkout", "--detach", DAWN_REVISION]);
  writeFileSync(
    path.join(DAWN, ".gclient"),
    `${readFileSync(path.join(DAWN, "scripts", "standalone.gclient"), "utf8").trimEnd()}\ntarget_os = ${JSON.stringify(systems)}\n`,
  );
  const swiftshader = path.join(DAWN, "third_party", "swiftshader");
  if (existsSync(swiftshader))
    run("git", ["checkout", "--", "src/Vulkan/BUILD.gn"], swiftshader);
  run("gclient", ["sync", "-D", "--jobs", "8"]);
  filterLikeChromium(path.join(swiftshader, "src", "Vulkan", "BUILD.gn"));
}

function filterLikeChromium(file: string): void {
  const text = readFileSync(file, "utf8");
  const define = text.indexOf('"SWIFTSHADER_HIGH_PRECISION_FILTERING"');
  const gate = "if (build_with_chromium) {";
  const start = text.lastIndexOf(gate, define);
  if (define === -1 || start === -1)
    throw new Error("SwiftShader no longer gates high precision filtering");
  writeFileSync(
    file,
    `${text.slice(0, start)}if (true) {${text.slice(start + gate.length)}`,
  );
}

function build(name: string): void {
  const target = TARGETS[name]!;
  const out = path.join("out", name);
  const args = [
    ...ARGS,
    `target_os="${target.os}"`,
    `target_cpu="${target.cpu}"`,
  ];
  run("gn", ["gen", out, `--args=${args.join(" ")}`]);
  run("ninja", [
    "-j",
    String(Math.max(os.availableParallelism() - 2, 1)),
    "-C",
    out,
    ...OUTPUTS,
  ]);
  const destination = path.join(CACHE, "gpu-dawn", name);
  rmSync(destination, { recursive: true, force: true });
  mkdirSync(destination, { recursive: true });
  const entries = readdirSync(path.join(DAWN, out));
  for (const entry of entries)
    if (
      entry.endsWith(target.suffix) &&
      (entry.includes("webgpu_dawn") || entry.includes("vk_swiftshader"))
    )
      cpSync(path.join(DAWN, out, entry), path.join(destination, entry));
  writeFileSync(path.join(destination, "REVISION"), `${DAWN_REVISION}\n`);
}

async function download(names: Array<string>): Promise<void> {
  const scratch = path.join(CACHE, "gpu-downloads", `dawn-${DAWN_RELEASE}`);
  mkdirSync(scratch, { recursive: true });
  const archives = new Set(names.map((name) => PREBUILT[name]!.archive));
  for (const archive of archives) {
    const stem = ARCHIVES[archive]!;
    const file = path.join(scratch, `${stem}.tar.gz`);
    if (!existsSync(file)) {
      const response = await fetch(
        `https://github.com/google/dawn/releases/download/${DAWN_RELEASE}/${stem}.tar.gz`,
      );
      if (!response.ok)
        throw new Error(`Dawn ${stem} download failed with ${response.status}`);
      writeFileSync(file, new Uint8Array(await response.arrayBuffer()));
    }
    const unpacked = path.join(scratch, archive);
    rmSync(unpacked, { recursive: true, force: true });
    mkdirSync(unpacked, { recursive: true });
    run("tar", ["-xzf", file, "-C", unpacked], scratch);
    for (const name of names) {
      const { slice } = PREBUILT[name]!;
      if (PREBUILT[name]!.archive !== archive) continue;
      const destination = path.join(CACHE, "gpu-dawn", name);
      rmSync(destination, { recursive: true, force: true });
      mkdirSync(destination, { recursive: true });
      cpSync(
        path.join(unpacked, stem, slice, "libwebgpu_dawn.a"),
        path.join(destination, "libwebgpu_dawn.a"),
      );
      writeFileSync(path.join(destination, "REVISION"), `${DAWN_REVISION}\n`);
    }
    rmSync(unpacked, { recursive: true, force: true });
  }
}

const requested = process.argv.slice(2);
if (requested.includes("devices")) await download(Object.keys(PREBUILT));
else {
  const names = requested.length > 0 ? requested : [platform];
  for (const name of names)
    if (TARGETS[name] == null) throw new Error(`no Dawn target named ${name}`);
  checkout([...new Set(names.map((name) => TARGETS[name]!.os))]);
  for (const name of names) build(name);
}
