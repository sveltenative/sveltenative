import { chromium } from "playwright-core";
import { afterAll, expect, inject, it } from "vitest";
import { installStackFrames, withoutNativeCalls } from "#web/stack";

const browser = await chromium.connect(inject("chromium"));
const page = await browser.newPage();

afterAll(async () => {
  await browser.close();
});

const HERMES = {
  call: "Error: x\n    at warn (:1:44)\n    at wrapper (:1:91)\n    at call (native)\n    at caller (:1:502)\n    at anonymous (:1:512)",
  apply:
    "Error: x\n    at warn (:1:44)\n    at wrapper (:1:91)\n    at apply (native)\n    at caller (:1:569)\n    at anonymous (:1:583)",
  reflect:
    "Error: x\n    at warn (:1:44)\n    at wrapper (:1:91)\n    at apply (native)\n    at caller (:1:642)\n    at anonymous (:1:665)",
  map: "Error: x\n    at warn (:1:44)\n    at wrapper (:1:91)\n    at anonymous (:1:796)\n    at map (native)\n    at caller (:1:782)\n    at anonymous (:1:806)",
};

const CHROMIUM = `(() => {
  function warn() {
    return new Error("x").stack;
  }
  function wrapper() {
    return warn();
  }
  return {
    call: (function caller() { return wrapper.call(null); })(),
    apply: (function caller() { return wrapper.apply(null, []); })(),
    reflect: (function caller() { return Reflect.apply(wrapper, null, []); })(),
    map: (function caller() { return [1].map(() => wrapper())[0]; })(),
  };
})()`;

class HermesError {
  static captureStackTrace(target: object): void {
    Object.defineProperty(target, "stack", {
      configurable: true,
      get: () => HERMES.call,
    });
  }

  get stack(): string {
    return HERMES.call;
  }
}

function callerIndex(stack: string): number {
  return stack.split("\n").findIndex((line) => line.includes("at caller "));
}

it("drops the call and apply frames that V8 leaves out of Hermes stacks", async () => {
  const chrome = await page.evaluate<Record<string, string>>(CHROMIUM);
  for (const [name, stack] of Object.entries(HERMES))
    expect([name, callerIndex(withoutNativeCalls(stack))]).toEqual([
      name,
      callerIndex(chrome[name] ?? ""),
    ]);
});

it("filters the stack getter on Error.prototype and on captured objects", () => {
  installStackFrames(HermesError);
  expect(new HermesError().stack).toBe(withoutNativeCalls(HERMES.call));
  const target: { stack?: string } = {};
  HermesError.captureStackTrace(target);
  expect(target.stack).toBe(withoutNativeCalls(HERMES.call));
});
