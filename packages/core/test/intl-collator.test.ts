import { expect, it } from "vitest";
import { installCollator } from "#intl-collator";

const requests: Array<[string, Record<string, unknown>]> = [];

installCollator(
  (kind, tag, request) => {
    if (kind === "collatorLocales")
      return JSON.stringify(["en", "en-US", "de", "zh", "zh-Hant-HK"]);
    if (kind === "collationKey") return request.toLowerCase();
    const options = JSON.parse(request) as Record<string, unknown>;
    requests.push([tag, options]);
    const collation = options.collation ?? options.co;
    return JSON.stringify({
      id: requests.length,
      collation: collation ?? "default",
      tagged: collation ?? "",
      caseFirst: options.caseFirst ?? "false",
      ignorePunctuation: options.ignorePunctuation ?? false,
    });
  },
  () => "de-AT",
);

function locale(tag: string, options?: Intl.CollatorOptions): string {
  return new Intl.Collator(tag, options).resolvedOptions().locale;
}

it("resolves locales and extensions as Chrome does", () => {
  expect(locale("de-DE-u-co-phonebk-kf-upper")).toBe(
    "de-u-co-phonebk-kf-upper",
  );
  expect(locale("en-u-kn-true", { numeric: false })).toBe("en");
  expect(locale("en-u-kn")).toBe("en-u-kn");
  expect(locale("zh-HK")).toBe("zh-HK");
  expect(locale("xx")).toBe("de");
  expect(Intl.Collator.supportedLocalesOf(["en-GB", "xx", "zh-HK"])).toEqual([
    "en-GB",
    "zh-HK",
  ]);
});

it("passes options to the host and validates them", () => {
  expect(
    locale("de-u-kf-lower", { sensitivity: "base", caseFirst: "upper" }),
  ).toBe("de");
  expect(requests.at(-1)).toEqual([
    "de",
    { usage: "sort", sensitivity: "base", numeric: false, caseFirst: "upper" },
  ]);
  const invalid: Array<object> = [{ sensitivity: "none" }, { collation: "a" }];
  for (const options of invalid)
    expect(() => new Intl.Collator("en", options)).toThrow(RangeError);
});

it("compares by host sort keys, in localeCompare too", () => {
  const collator = new Intl.Collator("en");
  expect(collator.compare).toBe(collator.compare);
  expect(["b", "A", "a"].toSorted(collator.compare)).toEqual(["A", "a", "b"]);
  expect("B".localeCompare("a", "en")).toBe(1);
  expect("A".localeCompare("a")).toBe(0);
});
