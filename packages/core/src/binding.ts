import { createRequire } from "node:module";
import process from "node:process";

const name = `@sveltenative/core-${process.platform}-${process.arch}${process.platform === "linux" ? "-gnu" : ""}`;

function load(): unknown {
  try {
    return createRequire(import.meta.url)(name);
  } catch (error) {
    throw new Error(
      `${name} failed to load because Svelte Native has no prebuilt core for ${process.platform}-${process.arch}`,
      { cause: error },
    );
  }
}

export const binding = load();
