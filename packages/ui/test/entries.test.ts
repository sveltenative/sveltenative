import "./setup.ts";
import { expect, it } from "vitest";

it.each([
  ["index", import("../src/native/index.ts"), import("../src/web/index.ts")],
  ["bits", import("../src/native/bits.ts"), import("../src/web/bits.ts")],
  ["vaul", import("../src/native/vaul.ts"), import("../src/web/vaul.ts")],
])(
  "exports the same names from the native and web %s entries",
  async (_, native, web) => {
    expect(new Set(Object.keys(await native))).toEqual(
      new Set(Object.keys(await web)),
    );
  },
  30_000,
);
