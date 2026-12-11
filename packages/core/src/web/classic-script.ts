import type { Host } from "#host";
import { host } from "#host";
import type { ScriptAnalysis } from "./script-parser.ts";

export const PARSER_PATH = "/__sveltenative/script-parser.js";

type Access = (...args: [string] | [string, unknown]) => unknown;

export const scriptHost: {
  evaluate: ((source: string, url: string) => unknown) | null;
} = { evaluate: null };

const LEXICAL = /\b(?:let|const|class)\b/;
const declared = new Set<string>();
const pending: Array<ScriptAnalysis["lexical"]> = [];
const state: { parser: string | null; isWarned: boolean } = {
  parser: null,
  isWarned: false,
};

export function setParserURL(url: string): void {
  state.parser = url;
}

function parserURL(): string {
  if (state.parser != null) return state.parser;
  const location = Reflect.get(globalThis, "location") as Location | undefined;
  return new URL(PARSER_PATH, host().baseURL ?? location?.href).href;
}

function analyzer(): ((source: string) => ScriptAnalysis | null) | null {
  const native = host();
  if (native.analyze == null) native.load?.(parserURL());
  if (native.analyze == null && !state.isWarned) {
    state.isWarned = true;
    console.warn(
      `[sveltenative] ${parserURL()} did not load, so top-level let, const, and class declarations stay local to each script`,
    );
  }
  return native.analyze ?? null;
}

function thrownFrom<T extends Error>(
  error: T,
  caller: (...args: Array<never>) => unknown,
): T {
  const capture: unknown = Reflect.get(Error, "captureStackTrace");
  if (typeof capture === "function")
    Reflect.apply(capture, Error, [error, caller]);
  return error;
}

function bind(access: Access): void {
  const lexical = pending.pop() ?? [];
  for (const [name, isConst] of lexical) {
    const get = (): unknown => {
      try {
        return access(name);
      } catch (error) {
        if (error instanceof ReferenceError)
          throw thrownFrom(new ReferenceError(`${name} is not defined`), get);
        throw error;
      }
    };
    const set = (value: unknown): void => {
      if (isConst)
        throw thrownFrom(
          new TypeError("Assignment to constant variable."),
          set,
        );
      try {
        access(name, value);
      } catch (error) {
        if (error instanceof ReferenceError)
          throw thrownFrom(new ReferenceError(`${name} is not defined`), set);
        throw error;
      }
    };
    Object.defineProperty(globalThis, name, {
      configurable: true,
      enumerable: false,
      get,
      set,
    });
  }
}

function handoff(lexical: ScriptAnalysis["lexical"]): string {
  let cases = "";
  for (const [name, isConst] of lexical)
    cases += isConst
      ? `case${JSON.stringify(name)}:return ${name};`
      : `case${JSON.stringify(name)}:if(arguments.length>1)${name}=arguments[1];return ${name};`;
  return `;__sveltenative.lexical(function(){switch(arguments[0]){${cases}}});`;
}

function redeclared(name: string, url: string): SyntaxError {
  const error = new SyntaxError(
    `Identifier '${name}' has already been declared`,
  );
  Object.defineProperty(error, "stack", {
    configurable: true,
    writable: true,
    value: `${error.name}: ${error.message}\n    at ${url}:1:1`,
  });
  return error;
}

function isRestricted(name: string): boolean {
  if (declared.has(name)) return true;
  return (
    Object.getOwnPropertyDescriptor(globalThis, name)?.configurable === false
  );
}

function evaluateIndirectly(source: string, url: string): unknown {
  const run = Reflect.get(globalThis, "eval") as (code: string) => unknown;
  return run(`${source}\n//# sourceURL=${url}`);
}

export function runClassicScript(source: string, url: string): void {
  const native = Reflect.get(globalThis, "__sveltenative") as Host | undefined;
  const evaluate =
    native?.evaluate ?? scriptHost.evaluate ?? evaluateIndirectly;
  const isScoped = Reflect.get(globalThis, "HermesInternal") != null;
  if (
    native == null ||
    !isScoped ||
    (declared.size === 0 && !LEXICAL.test(source))
  ) {
    evaluate(source, url);
    return;
  }
  const analysis = analyzer()?.(source);
  if (analysis == null) {
    evaluate(source, url);
    return;
  }
  for (const [name] of analysis.lexical)
    if (isRestricted(name)) throw redeclared(name, url);
  for (const name of analysis.vars)
    if (declared.has(name)) throw redeclared(name, url);
  if (analysis.lexical.length === 0) {
    evaluate(source, url);
    return;
  }
  for (const [name] of analysis.lexical) declared.add(name);
  native.lexical = bind;
  const code =
    analysis.insert == null
      ? `${source}\n${handoff(analysis.lexical)}`
      : `${source.slice(0, analysis.insert)}${handoff(analysis.lexical)}${source.slice(analysis.insert)}`;
  pending.push(analysis.lexical);
  try {
    evaluate(code, url);
  } finally {
    if (pending.at(-1) === analysis.lexical) pending.pop();
  }
}
