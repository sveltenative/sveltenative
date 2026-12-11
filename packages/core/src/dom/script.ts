import type { SNElement } from "#renderer";
import {
  isMainDocumentNode,
  onFlush,
  scriptHooks,
  SNDocument,
  SNText,
  watchElements,
} from "#renderer";
import { dispatch, Event, report, trust } from "#web/events";

const JAVASCRIPT = new Set([
  "application/ecmascript",
  "application/javascript",
  "application/x-ecmascript",
  "application/x-javascript",
  "text/ecmascript",
  "text/javascript",
  "text/javascript1.0",
  "text/javascript1.1",
  "text/javascript1.2",
  "text/javascript1.3",
  "text/javascript1.4",
  "text/javascript1.5",
  "text/jscript",
  "text/livescript",
  "text/x-ecmascript",
  "text/x-javascript",
]);

const pending = watchElements("script");
const claimed = new Set<SNElement>();
const state: { current: SNElement | null; isInstalled: boolean } = {
  current: null,
  isInstalled: false,
};

function fire(element: SNElement, type: string): void {
  const event = new Event(type);
  trust(event);
  dispatch(element, event);
}

function evaluate(element: SNElement, source: string, url: string): void {
  const run = Reflect.get(globalThis, "eval") as (code: string) => unknown;
  const previous = state.current;
  state.current = element.getRootNode() instanceof SNDocument ? element : null;
  try {
    run(`${source}\n//# sourceURL=${url}`);
  } catch (error) {
    report(error);
  } finally {
    state.current = previous;
  }
}

async function fetchAndRun(element: SNElement, url: string): Promise<void> {
  let source: string;
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url} answered ${response.status}`);
    source = await response.text();
  } catch {
    fire(element, "error");
    return;
  }
  evaluate(element, source, url);
  fire(element, "load");
}

function sourceText(element: SNElement): string {
  let text = "";
  for (const child of element.childNodes)
    if (child instanceof SNText) text += child.data;
  return text;
}

function kind(element: SNElement): "classic" | "module" | null {
  const type = element.getAttribute("type");
  const language = element.getAttribute("language");
  const essence =
    type == null
      ? language == null || language === ""
        ? ""
        : `text/${language}`
      : type.trim();
  if (essence === "") return "classic";
  const lowered = essence.toLowerCase();
  if (JAVASCRIPT.has(lowered)) return "classic";
  return lowered === "module" && type != null ? "module" : null;
}

function prepare(element: SNElement): void {
  const src = element.getAttribute("src");
  const source = sourceText(element);
  if (src == null && source === "") return;
  const type = kind(element);
  if (type == null) return;
  pending.delete(element);
  if (!isMainDocumentNode(element)) return;
  if (type === "module") {
    console.warn(
      "Svelte Native doesn't run module scripts, so it skipped this script element.",
    );
    return;
  }
  if (element.hasAttribute("nomodule")) return;
  if (src != null) {
    void fetchAndRun(element, element.src);
    return;
  }
  evaluate(element, source, document.URL);
}

function connectedScripts(): Array<SNElement> {
  const found: Array<SNElement> = [];
  for (const element of pending)
    if (element.isConnected && !claimed.has(element)) found.push(element);
  return found.toSorted((a, b) =>
    a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_PRECEDING ? 1 : -1,
  );
}

function runInserted(): void {
  if (pending.size === 0) return;
  const batch = connectedScripts();
  for (const element of batch) claimed.add(element);
  try {
    for (const element of batch)
      if (pending.has(element) && element.isConnected) prepare(element);
  } finally {
    for (const element of batch) claimed.delete(element);
  }
}

export function installScripts(): void {
  if (state.isInstalled) return;
  state.isInstalled = true;
  Object.defineProperties(SNDocument.prototype, {
    currentScript: {
      configurable: true,
      enumerable: true,
      get: () => state.current,
    },
  });
  scriptHooks.inserted = runInserted;
  scriptHooks.cloned = (from, to) => {
    if (!pending.has(from)) pending.delete(to);
  };
  onFlush(runInserted);
}
