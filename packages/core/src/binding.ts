import { createRequire } from "node:module";
import { platform } from "./platform.ts";

const name = `@sveltenative/core-${platform}`;

function load(): unknown {
  try {
    return createRequire(import.meta.url)(name);
  } catch (error) {
    throw new Error(
      `${name} failed to load because Svelte Native has no prebuilt core for ${platform}`,
      { cause: error },
    );
  }
}

export const binding = load();
