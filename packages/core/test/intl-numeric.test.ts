import { expect, it } from "vitest";
import { duration, iosHost, LOCALES, withIntl } from "./intl-host.ts";

it("gives the number formatters inside other polyfills the host's data for their locale", async () => {
  const expected = LOCALES.map((locale) => duration(locale));
  await withIntl(iosHost(), ["en"], () => {
    expect(new Intl.NumberFormat("ko").format(1.5)).toBe("1.5");
    expect(LOCALES.map((locale) => duration(locale))).toEqual(expected);
  });
}, 60_000);
