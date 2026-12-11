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
