import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import type { GLHost } from "./web/parts/webgl/context.ts";
import { platform } from "./platform.ts";

const SWIFTSHADER = 4;
const LIBRARIES: Record<string, [string, string]> = {
  darwin: ["libEGL.dylib", "libGLESv2.dylib"],
  linux: ["libEGL.so", "libGLESv2.so"],
  win32: ["libEGL.dll", "libGLESv2.dll"],
};

type Addon = GLHost & {
  init: (egl: string, gles: string, platform: number) => boolean;
};

const loaded: { host: GLHost | null | undefined } = { host: undefined };

export function gpuFolder(): string {
  return path.join(os.homedir(), ".cache", "sveltenative", "gpu", platform);
}

export function headlessGL(): GLHost | null {
  if (loaded.host !== undefined) return loaded.host;
  loaded.host = null;
  const names = LIBRARIES[platform.split("-", 1)[0] ?? ""];
  if (names == null) return null;
  const [egl, gles] = names.map((name) => path.join(gpuFolder(), name));
  if (egl == null || gles == null || !existsSync(egl) || !existsSync(gles))
    return null;
  const addon = createRequire(import.meta.url)(
    `@sveltenative/core-${platform}/sveltenative-gpu.node`,
  ) as Addon;
  if (!addon.init(egl, gles, SWIFTSHADER)) return null;
  loaded.host = addon;
  return addon;
}
