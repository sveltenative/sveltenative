import { chromium } from "playwright-core";
import { afterAll, expect, inject, it } from "vitest";
import { createConsole, exposeMemory } from "#web/console";

const browser = await chromium.connect(inject("chromium"));
const page = await browser.newPage();
await page.setContent("<!doctype html><html><body></body></html>");

afterAll(async () => {
  await browser.close();
});

function attempt(call: () => unknown): unknown {
  try {
    return call();
  } catch (error) {
    const { name, message } = error as Error;
    return message.endsWith("is not a constructor")
      ? name
      : `${name}: ${message}`;
  }
}

function shape(target: object): unknown {
  const call = (
    owner: object,
    name: string,
    self: unknown,
    args: Array<unknown>,
  ): unknown =>
    Reflect.apply(Reflect.get(owner, name) as () => unknown, self, args);
  const describe = (key: string): unknown => {
    const descriptor = Object.getOwnPropertyDescriptor(target, key);
    const value: unknown = descriptor?.value;
    return [
      key,
      typeof value,
      descriptor?.writable,
      descriptor?.enumerable,
      descriptor?.configurable,
      typeof value === "function"
        ? [value.length, value.name, "prototype" in value]
        : null,
    ];
  };
  const prototype = Object.getPrototypeOf(target) as object;
  const memory = Object.getOwnPropertyDescriptor(target, "memory");
  const context = call(target, "context", target, ["c"]) as object;
  const task = call(target, "createTask", target, ["t"]) as object;
  const run = (callback: unknown): unknown =>
    call(task, "run", task, [callback]);
  return {
    keys: Object.getOwnPropertyNames(target).map((key) => describe(key)),
    tag: Object.getOwnPropertyDescriptor(target, Symbol.toStringTag),
    prototype: [
      prototype === Object.prototype,
      Object.getPrototypeOf(prototype) === Object.prototype,
      Object.getOwnPropertyNames(prototype),
    ],
    memory: [
      typeof memory?.get,
      typeof memory?.set,
      memory?.enumerable,
      memory?.configurable,
    ],
    context: [
      Object.keys(context),
      Object.getPrototypeOf(context) === Object.prototype,
    ],
    task: [
      Object.getOwnPropertyNames(task),
      (Reflect.get(task, "run") as () => unknown).length,
      run((...args: Array<unknown>) => args.length),
    ],
    errors: [
      attempt(() => call(target, "createTask", target, [])),
      attempt(() => call(target, "createTask", target, [""])),
      attempt(() => run(1)),
      attempt(() => call(task, "run", {}, [() => 1])),
      attempt(() =>
        Reflect.construct(Reflect.get(target, "log") as () => unknown, []),
      ),
    ],
  };
}

function exercise(
  target: Record<string, (...data: Array<unknown>) => void>,
): void {
  const { count, countReset, time, timeLog, timeEnd, assert } = target;
  assert?.(true, "never");
  assert?.(false, "first %s", "x");
  assert?.(false, 1, 2);
  count?.();
  count?.();
  count?.("x");
  count?.(null);
  countReset?.();
  count?.();
  countReset?.("missing");
  time?.("t");
  time?.("t");
  timeLog?.("missing");
  timeEnd?.("missing");
}

it("has Chromium's console namespace shape", async () => {
  const expected: unknown = await page.evaluate(
    `const attempt = ${attempt.toString()}; (${shape.toString()})(console)`,
  );
  const ours = createConsole({
    debug() {},
    error() {},
    info() {},
    log() {},
    warn() {},
  });
  exposeMemory(ours);
  expect(shape(ours)).toEqual(expected);
});

it("prints Chromium's console messages", async () => {
  const chromiumLines: Array<string> = [];
  const listener = (message: { text: () => string }): void => {
    chromiumLines.push(message.text());
  };
  page.on("console", listener);
  await page.evaluate(`(${exercise.toString()})(console)`);
  page.off("console", listener);
  const lines: Array<string> = [];
  const print = (...data: Array<unknown>): void => {
    lines.push(data.map(String).join(" "));
  };
  exercise(
    createConsole({
      debug: print,
      error: print,
      info: print,
      log: print,
      warn: print,
    }) as Record<string, (...data: Array<unknown>) => void>,
  );
  expect(lines).toEqual([
    "Assertion failed: first x",
    "Assertion failed 1 2",
    ...chromiumLines.slice(2),
  ]);
  expect(chromiumLines.slice(0, 2)).toEqual(["first %s x", "1 2"]);
});
