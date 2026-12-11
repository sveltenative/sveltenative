import vm from "node:vm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { runClassicScript } from "#web/classic-script";
import { transformHandler } from "#web/handler-transform";
import { transformModule } from "#web/module-transform";
import { analyzeScript } from "#web/script-parser";
import { functionFailure, syntaxFailure } from "#web/syntax-error";

const saved = {
  host: Reflect.get(globalThis, "__sveltenative") as unknown,
  hermes: Reflect.get(globalThis, "HermesInternal") as unknown,
};

beforeAll(() => {
  Reflect.set(globalThis, "__sveltenative", {
    scriptTools: {
      analyze: analyzeScript,
      transformModule,
      syntaxFailure,
      functionFailure,
      transformHandler,
    },
    evaluate: (source: string, url: string): unknown =>
      vm.runInThisContext(`{${source}\n}`, { filename: url }),
  });
  Reflect.set(globalThis, "HermesInternal", {});
});

afterAll(() => {
  Reflect.set(globalThis, "__sveltenative", saved.host);
  Reflect.set(globalThis, "HermesInternal", saved.hermes);
});

function run(source: string): unknown {
  try {
    runClassicScript(source, "https://example.com/");
    return "ok";
  } catch (error) {
    return error instanceof Error ? `${error.name}: ${error.message}` : error;
  }
}

function read(expression: string): unknown {
  run(`globalThis.__result = ${expression};`);
  return Reflect.get(globalThis, "__result");
}

it("finds the top-level lexical and var names of a script", () => {
  expect(
    analyzeScript(
      `"use strict";\nlet a = 1, { b, c: [d] } = {}; const e = 1; class F {}\nfunction g() { var inner; }\nif (a) { var h; for (var i of []) {} }`,
    ),
  ).toEqual({
    lexical: [
      ["a", false],
      ["b", false],
      ["d", false],
      ["e", true],
      ["F", false],
    ],
    vars: ["g", "h", "i"],
    imports: [],
    insert: 13,
  });
  expect(analyzeScript("let a = 1; a")?.insert).toBeNull();
  expect(analyzeScript("\nlet a = 1")?.insert).toBe(0);
  expect(analyzeScript("#!x\nlet a = 1")?.insert).toBeNull();
  expect(analyzeScript("#!x\n\nlet a = 1")?.insert).toBe(4);
  expect(analyzeScript("let a = ;")).toBeNull();
  expect(
    analyzeScript(
      "import('a'); x.import(1); f(import ('b'))",
    )?.imports.toSorted((a, b) => a - b),
  ).toEqual([0, 28]);
});

it("shares top-level let, const, and class declarations across scripts", () => {
  expect(
    run("\nlet sharedLet = 1; const sharedConst = 2; class Shared {}"),
  ).toBe("ok");
  expect(run("let inline = 3")).toBe("ok");
  expect(
    read(
      "[typeof sharedLet, typeof sharedConst, typeof Shared, sharedLet + sharedConst + inline]",
    ),
  ).toEqual(["number", "number", "function", 6]);
  expect(Object.keys(globalThis)).not.toContain("sharedLet");
});

it("writes through to the declaring script's binding", () => {
  expect(
    run("\nlet counter = 1;\nfunction readCounter() { return counter; }"),
  ).toBe("ok");
  expect(read("(counter = 5, readCounter())")).toBe(5);
  expect(run("\nconst fixed = 1;")).toBe("ok");
  expect(run("fixed = 2;")).toBe("TypeError: Assignment to constant variable.");
});

it("rejects redeclarations before the script runs", () => {
  expect(run("\nlet taken = 1;")).toBe("ok");
  expect(run("globalThis.ran = true; let taken = 2;")).toBe(
    "SyntaxError: Identifier 'taken' has already been declared",
  );
  expect(run("var taken;")).toBe(
    "SyntaxError: Identifier 'taken' has already been declared",
  );
  expect(Reflect.get(globalThis, "ran")).toBeUndefined();
  expect(run("var declaredVar = 1;")).toBe("ok");
  expect(run("let declaredVar = 2;")).toBe(
    "SyntaxError: Identifier 'declaredVar' has already been declared",
  );
});

it("throws Chromium's error when another script reads a binding before its initialization", () => {
  expect(run("\nfunction readLater() { return later; }")).toBe("ok");
  expect(run("\nlet early = readLater();\nlet later = 1;")).toBe(
    "ReferenceError: later is not defined",
  );
});
