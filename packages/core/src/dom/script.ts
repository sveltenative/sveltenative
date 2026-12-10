import type { SNElement } from "#renderer";
import { document, onFlush, watchElements } from "#renderer";
import { dispatch, Event, report } from "#web/events";

const CLASSIC = new Set([
  "",
  "text/javascript",
  "application/javascript",
  "application/ecmascript",
  "text/ecmascript",
]);

const scripts = watchElements("script");
const started = new WeakSet<SNElement>();
const state: { current: SNElement | null; isInstalled: boolean } = {
  current: null,
  isInstalled: false,
};

function fire(element: SNElement, type: string): void {
  const event = new Event(type);
  event.isTrusted = true;
  dispatch(element, event);
}

async function execute(element: SNElement, url: string): Promise<void> {
  let source: string;
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url} answered ${response.status}`);
    source = await response.text();
  } catch {
    fire(element, "error");
    return;
  }
  const evaluate = Reflect.get(globalThis, "eval") as (code: string) => unknown;
  state.current = element;
  try {
    evaluate(`${source}\n//# sourceURL=${url}`);
  } catch (error) {
    report(error);
  } finally {
    state.current = null;
  }
  fire(element, "load");
}

function syncScripts(): void {
  for (const element of scripts) {
    if (started.has(element) || !element.isConnected) continue;
    const src = element.getAttribute("src");
    if (src == null && (element.textContent ?? "") === "") continue;
    started.add(element);
    const type = (element.getAttribute("type") ?? "").trim().toLowerCase();
    if (src == null || !CLASSIC.has(type)) {
      console.warn(
        "Svelte Native runs only classic scripts with a src, so it skipped this script element.",
      );
      continue;
    }
    void execute(element, element.src);
  }
}

export function installScripts(): void {
  if (state.isInstalled) return;
  state.isInstalled = true;
  Object.defineProperties(document, {
    currentScript: { configurable: true, get: () => state.current },
    scripts: {
      configurable: true,
      get: () => document.querySelectorAll("script"),
    },
  });
  onFlush(syncScripts);
}
