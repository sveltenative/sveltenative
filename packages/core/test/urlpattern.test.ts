import { expect, it } from "vitest";
import { URLPattern } from "#web/parts/urlpattern";

it("canonicalizes patterns and inputs like Chromium", () => {
  expect(new URLPattern({ hostname: "example.com/ignored" }).hostname).toBe(
    "example.com",
  );
  expect(new URLPattern({ hostname: "bad\thost" }).hostname).toBe("badhost");
  expect(new URLPattern({ port: "80" }).test({ port: "80x" })).toBe(true);
  expect(new URLPattern({ protocol: "http", port: "80 " }).port).toBe("80");
  expect(new URLPattern({ pathname: "test/:a\u{10450}b" }).pathname).toBe(
    "test/:a\u{10450}b",
  );
  expect(
    new URLPattern({ pathname: "/:\u{20000}" }).exec({ pathname: "/foo" })
      ?.pathname.groups,
  ).toEqual({ "\u{20000}": "foo" });
  expect(new URLPattern({ protocol: "wss", port: "443" }).port).toBe("");
  expect(new URLPattern("wss://h:443/").port).toBe("");
});

it("compiles regular expression groups with the v flag", () => {
  const subtract = new URLPattern({ pathname: "/([[a-z]--a])" });
  expect(subtract.test({ pathname: "/a" })).toBe(false);
  expect(subtract.exec({ pathname: "/z" })?.pathname.groups).toEqual({
    0: "z",
  });
  const intersect = new URLPattern({ pathname: String.raw`/([\d&&[0-1]])` });
  expect(intersect.exec({ pathname: "/0" })?.pathname.groups).toEqual({
    0: "0",
  });
  expect(intersect.test({ pathname: "/3" })).toBe(false);
});
