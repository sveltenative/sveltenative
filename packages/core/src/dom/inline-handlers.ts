import type { SNElement } from "#renderer";
import {
  document,
  during,
  scriptContext,
  watchHandlerAttributes,
} from "#renderer";
import {
  evaluator,
  loadScriptTools,
  syntaxError,
  thrownFrom,
} from "#web/classic-script";
import {
  isHandlerProperty,
  LazyHandler,
  registerSource,
  report,
  setHandler,
} from "#web/events";
import { withSourceText } from "#web/idl";
import {
  HTML_NAMESPACE,
  MATHML_NAMESPACE,
  SVG_NAMESPACE,
} from "./interfaces.ts";
import { WINDOW_HANDLERS } from "./reflection.ts";

type Resolve = (name: string, mode: number) => object;
type Factory = (resolve: Resolve) => (...args: Array<unknown>) => unknown;
type GlobalHolder = { v: object; c: object; t: object; h: () => boolean };

const CALL = 1;
const TYPEOF = 2;
const WRITE = 3;
const NAMESPACES = new Set([HTML_NAMESPACE, SVG_NAMESPACE, MATHML_NAMESPACE]);
const FORM_ASSOCIATED = new Set([
  "button",
  "fieldset",
  "input",
  "object",
  "output",
  "select",
  "textarea",
]);
const WINDOW_NAMES = new Set(
  WINDOW_HANDLERS.split(" ").map((event) => `on${event}`),
);
const ERROR_PARAMETERS = ["event", "source", "lineno", "colno", "error"];

const factories = new Map<string, Factory>();
const globalHolders = new Map<string, GlobalHolder>();

function globalHolder(name: string): GlobalHolder {
  const known = globalHolders.get(name);
  if (known != null) return known;
  const run = Reflect.get(globalThis, "eval") as (code: string) => GlobalHolder;
  const created = run(
    `({v:{get ${name}(){return ${name}},set ${name}(__sn_v){${name}=__sn_v}},c:{${name}(...__sn_a){return ${name}(...__sn_a)}},t:{get ${name}(){return typeof ${name}==="undefined"?void 0:${name}}},h(){try{${name};return true}catch(__sn_e){return !(__sn_e instanceof ReferenceError)}}})`,
  );
  globalHolders.set(name, created);
  return created;
}

function isInScope(holder: object, name: string): boolean {
  if (!Reflect.has(holder, name)) return false;
  const unscopables: unknown = Reflect.get(holder, Symbol.unscopables);
  if (unscopables == null || typeof unscopables !== "object") return true;
  const isBlocked: unknown = Reflect.get(unscopables, name);
  return [false, 0, -0, 0n, "", null, undefined, NaN].includes(
    isBlocked as never,
  );
}

function scopeOf(element: SNElement): Array<object> {
  const form =
    element.namespaceURI === HTML_NAMESPACE &&
    FORM_ASSOCIATED.has(element.localName)
      ? (Reflect.get(element, "form") as object | null)
      : null;
  return form == null ? [element, document] : [element, form, document];
}

function resolver(element: SNElement): Resolve {
  const objects = scopeOf(element);
  const resolve = (name: string, mode: number): object => {
    for (const holder of objects) if (isInScope(holder, name)) return holder;
    const holder = globalHolder(name);
    if (mode === TYPEOF) return holder.t;
    if (mode === WRITE) return holder.v;
    if (!Reflect.has(globalThis, name) && !holder.h())
      throw thrownFrom(new ReferenceError(`${name} is not defined`), resolve);
    return mode === CALL ? holder.c : holder.v;
  };
  return resolve;
}

function factoryOf(
  name: string,
  parameters: Array<string>,
  body: string,
): Factory | null {
  const key = `${name}(${parameters.join(",")})${body}`;
  const known = factories.get(key);
  if (known != null) return known;
  const tools = loadScriptTools();
  if (tools == null) return null;
  const result = tools.transformHandler(name, parameters, body);
  if ("error" in result) {
    report(
      syntaxError(
        `${scriptContext()}${result.error}`,
        document.URL,
        result.line,
        result.column,
      ),
    );
    return null;
  }
  const evaluatedAs = `inline-handler-${factories.size + 1}`;
  registerSource(evaluatedAs, document.URL, result.mappings);
  const factory = evaluator()(result.code, evaluatedAs) as Factory;
  factories.set(key, factory);
  return factory;
}

function compile(
  element: SNElement,
  name: string,
  body: string,
  isWindow: boolean,
): unknown {
  const parameters =
    isWindow && name === "onerror"
      ? ERROR_PARAMETERS
      : [element.namespaceURI === SVG_NAMESPACE ? "evt" : "event"];
  const factory = factoryOf(name, parameters, body);
  if (factory == null) return null;
  const handler = factory(resolver(element));
  withSourceText(
    handler,
    `function ${name}(${parameters.join(", ")}) {\n${body}\n}`,
  );
  return handler;
}

function changed(element: SNElement, name: string, text: string | null): void {
  if (!NAMESPACES.has(element.namespaceURI ?? "")) return;
  const isWindow =
    element.namespaceURI === HTML_NAMESPACE &&
    (element.localName === "body" || element.localName === "frameset") &&
    WINDOW_NAMES.has(name);
  if (!isWindow && !isHandlerProperty(element, name)) return;
  if (isWindow && element.ownerDocument !== document) return;
  const owner = isWindow ? globalThis : element;
  setHandler(
    owner,
    name,
    text == null
      ? null
      : new LazyHandler((context) => {
          if (element.ownerDocument !== document) return null;
          const run = (): unknown => compile(element, name, text, isWindow);
          return context === "" ? run() : during(context, run);
        }),
  );
}

watchHandlerAttributes(changed);
