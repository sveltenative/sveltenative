import "./setup.ts";
import { expect, it } from "vitest";

const ENTRIES = [
  [
    "index",
    await import("../src/native/index.ts"),
    await import("../src/web/index.ts"),
  ],
  [
    "bits",
    await import("../src/native/bits.ts"),
    await import("../src/web/bits.ts"),
  ],
  [
    "vaul",
    await import("../src/native/vaul.ts"),
    await import("../src/web/vaul.ts"),
  ],
] as const;

it.each(ENTRIES)(
  "exports the same names from the native and web %s entries",
  (_, native, web) => {
    expect(new Set(Object.keys(native))).toEqual(new Set(Object.keys(web)));
  },
);
