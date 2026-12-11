import type { Host } from "#host";
import { host } from "#host";
import type { HandlerTransform } from "./handler-transform.ts";
import type { ModuleTransform } from "./module-transform.ts";
import type { ScriptAnalysis } from "./script-parser.ts";
import type { SyntaxFailure } from "./syntax-error.ts";
import { looksNative } from "./idl.ts";
import { installStackFrames } from "./stack.ts";

export const PARSER_PATH = "/__sveltenative/script-parser.js";

type Access = (...args: [string] | [string, unknown]) => unknown;

export type ScriptTools = {
  analyze: (source: string) => ScriptAnalysis | null;
  transformModule: (source: string, importName: string) => ModuleTransform;
  syntaxFailure: (source: string, isModule: boolean) => SyntaxFailure | null;
  functionFailure: (parameters: string, body: string) => string;
  transformHandler: (
    name: string,
    parameters: Array<string>,
    body: string,
  ) => HandlerTransform;
};

export const scriptHost: {
  evaluate: ((source: string, url: string) => unknown) | null;
  tools: ScriptTools | null;
} = { evaluate: null, tools: null };

const LEXICAL = /\b(?:let|const|class)\b/;
const DYNAMIC_IMPORT = /\bimport\s*\(/;
const REDECLARED = /^Identifier '(.+)' has already been declared$/;
export const IMPORT_FUNCTION = "$snimp";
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

function nativeHost(): Host | undefined {
  return Reflect.get(globalThis, "__sveltenative") as Host | undefined;
}

export function loadScriptTools(): ScriptTools | null {
  if (scriptHost.tools != null) return scriptHost.tools;
  const native = nativeHost();
  if (native == null) return null;
  if (native.scriptTools == null) native.load?.(parserURL());
  if (native.scriptTools == null && !state.isWarned) {
    state.isWarned = true;
    console.warn(`[sveltenative] ${parserURL()} did not load`);
  }
  return native.scriptTools ?? null;
}

function evaluateIndirectly(source: string, url: string): unknown {
  const run = Reflect.get(globalThis, "eval") as (code: string) => unknown;
  return run(`${source}\n//# sourceURL=${url}`);
}

export function evaluator(): (source: string, url: string) => unknown {
  return nativeHost()?.evaluate ?? scriptHost.evaluate ?? evaluateIndirectly;
}

export function thrownFrom<T extends Error>(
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

export function syntaxError(
  message: string,
  url: string,
  line = 1,
  column = 1,
): SyntaxError {
  const error = new SyntaxError(message);
  Object.defineProperty(error, "stack", {
    configurable: true,
    writable: true,
    value: `${error.name}: ${error.message}\n    at ${url}:${line}:${column}`,
  });
  return error;
}

function redeclared(name: string, url: string): SyntaxError {
  return syntaxError(`Identifier '${name}' has already been declared`, url);
}

function isRestricted(name: string): boolean {
  if (declared.has(name)) return true;
  return (
    Object.getOwnPropertyDescriptor(globalThis, name)?.configurable === false
  );
}

function withImports(source: string, imports: Array<number>): string {
  let code = source;
  for (const index of imports)
    code = `${code.slice(0, index)}${IMPORT_FUNCTION}${code.slice(index + 6)}`;
  return code;
}

function checkDeclarations(analysis: ScriptAnalysis, url: string): void {
  for (const [name] of analysis.lexical)
    if (isRestricted(name)) throw redeclared(name, url);
  for (const name of analysis.vars)
    if (declared.has(name)) throw redeclared(name, url);
}

function isAnalyzed(source: string, isScoped: boolean): boolean {
  if (DYNAMIC_IMPORT.test(source)) return true;
  return isScoped && (declared.size > 0 || LEXICAL.test(source));
}

export function runClassicScript(
  source: string,
  url: string,
  context = "",
): void {
  try {
    runScript(source, url);
  } catch (error) {
    throw error instanceof SyntaxError
      ? compileError(error, source, url, context)
      : error;
  }
}

function compileError(
  error: SyntaxError,
  source: string,
  url: string,
  context: string,
): SyntaxError {
  const tools = loadScriptTools();
  const failure = tools?.syntaxFailure(source, false);
  if (failure != null)
    return syntaxError(
      `${context}${failure.message}`,
      url,
      failure.line,
      failure.column,
    );
  const name = REDECLARED.exec(error.message)?.[1];
  const lexical = name == null ? [] : (tools?.analyze(source)?.lexical ?? []);
  if (lexical.some(([lexicalName]) => lexicalName === name))
    error.message = `${context}${error.message}`;
  return error;
}

function runScript(source: string, url: string): void {
  const evaluate = evaluator();
  const native = nativeHost();
  const isScoped =
    native != null && Reflect.get(globalThis, "HermesInternal") != null;
  const analysis = isAnalyzed(source, isScoped)
    ? loadScriptTools()?.analyze(source)
    : null;
  if (analysis == null) {
    evaluate(source, url);
    return;
  }
  let code = withImports(source, analysis.imports);
  if (!isScoped) {
    evaluate(code, url);
    return;
  }
  checkDeclarations(analysis, url);
  if (analysis.lexical.length === 0) {
    evaluate(code, url);
    return;
  }
  for (const [name] of analysis.lexical) declared.add(name);
  native.lexical = bind;
  code =
    analysis.insert == null
      ? `${code}\n${handoff(analysis.lexical)}`
      : `${code.slice(0, analysis.insert)}${handoff(analysis.lexical)}${code.slice(analysis.insert)}`;
  pending.push(analysis.lexical);
  try {
    evaluate(code, url);
  } finally {
    if (pending.at(-1) === analysis.lexical) pending.pop();
  }
}

function rebuilt(
  args: Array<unknown>,
  target: unknown,
  error: SyntaxError,
): unknown {
  const texts = args.map(String);
  const parameters = texts.slice(0, -1).join(",");
  const body = texts.at(-1) ?? "";
  const message = loadScriptTools()?.functionFailure(parameters, body);
  if (message == null) throw error;
  if (message !== "") throw new SyntaxError(message);
  const made: unknown = evaluateIndirectly(
    `(function anonymous(${parameters}\n) {\n${body}\n})`,
    "",
  );
  if (typeof target === "function" && typeof made === "function")
    Object.setPrototypeOf(made, target.prototype as object);
  return made;
}

function installFunction(): void {
  const Native = globalThis.Function;
  function Function(...args: Array<unknown>): unknown {
    const target: unknown = new.target;
    try {
      return typeof target === "function"
        ? Reflect.construct(Native, args, target)
        : Reflect.apply(Native, undefined, args);
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      return rebuilt(args, target, error);
    }
  }
  Object.defineProperties(Function, {
    length: { value: 1 },
    name: { value: "Function" },
    prototype: { value: Native.prototype, writable: false },
  });
  Object.defineProperty(Native.prototype, "constructor", { value: Function });
  Object.defineProperty(globalThis, "Function", { value: Function });
  looksNative(Function, "Function");
}

if (Reflect.get(globalThis, "HermesInternal") != null) {
  installFunction();
  installStackFrames(Error);
}
