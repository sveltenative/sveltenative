import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { expect, it } from "vitest";
import { intlSource } from "#vite-intl";

const MISSING = [
  "Locale",
  "PluralRules",
  "RelativeTimeFormat",
  "ListFormat",
  "DisplayNames",
  "Segmenter",
  "supportedValuesOf",
] as const;

function sample(): Array<unknown> {
  return [
    new Intl.Locale("tr-TR").region,
    new Intl.PluralRules("tr").select(1),
    new Intl.RelativeTimeFormat("tr").format(-1, "day"),
    new Intl.ListFormat("tr").format(["a", "b", "c"]),
    new Intl.DisplayNames("tr", { type: "language" }).of("en"),
    [...new Intl.Segmenter("tr", { granularity: "grapheme" }).segment("çğ")]
      .length,
    Intl.supportedValuesOf("currency").includes("TRY"),
    new Intl.NumberFormat("tr")
      .formatToParts(1234.5)
      .map((part) => part.type)
      .join(","),
    (1234.5).toLocaleString("tr"),
  ];
}

it("installs the missing Intl APIs lazily, with the app's locale data", async () => {
  const expected = sample();
  const saved = new Map(
    [...MISSING, "NumberFormat"].map((name) => [
      name,
      Object.getOwnPropertyDescriptor(Intl, name),
    ]),
  );
  const toLocaleString = Object.getOwnPropertyDescriptor(
    Number.prototype,
    "toLocaleString",
  );
  const directory = mkdtempSync(path.join(tmpdir(), "sn-intl-"));
  const file = path.join(directory, "intl.mjs");
  writeFileSync(file, await intlSource(["tr"]));
  const Native = Intl.NumberFormat;
  const deficient = Object.assign(
    (
      locales?: string,
      options?: Intl.NumberFormatOptions,
    ): Intl.NumberFormat => {
      return Object.assign(Object.create(null) as Intl.NumberFormat, {
        format: (value: number) => new Native(locales, options).format(value),
        resolvedOptions: () => new Native(locales, options).resolvedOptions(),
      });
    },
    {
      supportedLocalesOf: (locales: Array<string>) =>
        Native.supportedLocalesOf(locales),
    },
  );
  try {
    for (const name of MISSING) Reflect.deleteProperty(Intl, name);
    Object.defineProperty(Intl, "NumberFormat", {
      value: deficient,
      writable: true,
      configurable: true,
    });
    await import(pathToFileURL(file).href);
    for (const name of [...MISSING, "NumberFormat"])
      expect(
        typeof Object.getOwnPropertyDescriptor(Intl, name)?.get,
        name,
      ).toBe("function");
    expect((1234.5).toLocaleString("tr")).toBe(expected.at(-1));
    expect(Intl.NumberFormat).not.toBe(deficient);
    expect(sample()).toEqual(expected);
    expect(typeof Object.getOwnPropertyDescriptor(Intl, "Locale")?.get).toBe(
      "undefined",
    );
  } finally {
    for (const [name, descriptor] of saved)
      if (descriptor == null) Reflect.deleteProperty(Intl, name);
      else Reflect.defineProperty(Intl, name, descriptor);
    if (toLocaleString != null)
      Reflect.defineProperty(
        Number.prototype,
        "toLocaleString",
        toLocaleString,
      );
    rmSync(directory, { recursive: true, force: true });
  }
}, 60_000);
