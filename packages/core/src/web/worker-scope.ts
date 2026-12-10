import { URL } from "whatwg-url-minimum";
import { transferList } from "./clone.ts";
import { define } from "./common.ts";
import { dispatch, DOMException, ErrorEvent, EventTarget } from "./events.ts";
import {
  deliver,
  ERROR,
  FAILED,
  listen,
  logError,
  MESSAGE,
  NETWORK,
  open,
  post,
  setRuntimeURL,
  STORAGE,
} from "./messaging.ts";
import { native, settings } from "./worker-host.ts";
import {
  receiveStorage,
  shutdownStorage,
  storageGlobals,
} from "./worker-storage.ts";

type Handler = (...args: Array<unknown>) => unknown;

class WorkerGlobalScope extends EventTarget {
  override eventOwner(): object {
    return globalThis;
  }
}
class DedicatedWorkerGlobalScope extends WorkerGlobalScope {}

const scope = new DedicatedWorkerGlobalScope();
const href = new URL(settings.url);
const state = { isClosing: false, isReporting: false };

function handler(name: string): Handler | null {
  const value: unknown = Reflect.get(globalThis, name);
  return typeof value === "function" ? (value as Handler) : null;
}

function where(error: unknown): {
  filename: string;
  lineno: number;
  colno: number;
} {
  const stack = error instanceof Error ? (error.stack ?? "") : "";
  const match = /((?:https?|file):\/\/[^\s()]+?):(\d+):(\d+)/.exec(stack);
  return match == null
    ? { filename: settings.url, lineno: 0, colno: 0 }
    : {
        filename: match[1] ?? settings.url,
        lineno: Number(match[2]),
        colno: Number(match[3]),
      };
}

function reportError(error: unknown): void {
  const message = `Uncaught ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`;
  if (state.isReporting) {
    logError(message);
    return;
  }
  state.isReporting = true;
  try {
    const { filename, lineno, colno } = where(error);
    const event = new ErrorEvent("error", {
      cancelable: true,
      message,
      filename,
      lineno,
      colno,
      error,
    });
    dispatch(scope, event);
    const onerror = handler("onerror");
    if (
      onerror?.call(globalThis, message, filename, lineno, colno, error) ===
      true
    )
      event.preventDefault();
    if (!event.defaultPrevented)
      post(settings.port, ERROR, { message, filename, lineno, colno }, "");
  } finally {
    state.isReporting = false;
  }
}

function importScripts(...urls: Array<unknown>): void {
  const prefix = "Failed to execute 'importScripts' on 'WorkerGlobalScope': ";
  if (settings.type === "module")
    throw new TypeError(
      `${prefix}Module scripts don't support importScripts().`,
    );
  const resolved = urls.map((url) => {
    try {
      return new URL(String(url), settings.url).href;
    } catch {
      throw new DOMException(
        `${prefix}The URL '${String(url)}' is invalid.`,
        "SyntaxError",
      );
    }
  });
  for (const url of resolved)
    if (native.load?.(url) !== true)
      throw new DOMException(
        `${prefix}The script at '${url}' failed to load.`,
        "NetworkError",
      );
}

const languages = Object.freeze(
  settings.languages.length > 0 ? [...settings.languages] : ["en-US"],
);

try {
  Object.setPrototypeOf(globalThis, DedicatedWorkerGlobalScope.prototype);
} catch {}

Object.assign(globalThis, {
  self: globalThis,
  name: settings.name,
  onmessage: null,
  onmessageerror: null,
  onerror: null,
  addEventListener: scope.addEventListener.bind(scope),
  removeEventListener: scope.removeEventListener.bind(scope),
  dispatchEvent: scope.dispatchEvent.bind(scope),
  postMessage(message: unknown, options?: unknown) {
    const prefix =
      "Failed to execute 'postMessage' on 'DedicatedWorkerGlobalScope': ";
    post(
      settings.port,
      MESSAGE,
      message,
      prefix,
      transferList(options, prefix),
    );
  },
  close() {
    state.isClosing = true;
    shutdownStorage();
    native.close?.();
  },
  importScripts,
  reportError,
});
for (const [name, value] of Object.entries(storageGlobals)) define(name, value);
define("WorkerGlobalScope", WorkerGlobalScope);
define("DedicatedWorkerGlobalScope", DedicatedWorkerGlobalScope);
define(
  "location",
  Object.freeze({
    href: href.href,
    origin: href.origin,
    protocol: href.protocol,
    host: href.host,
    hostname: href.hostname,
    port: href.port,
    pathname: href.pathname,
    search: href.search,
    hash: href.hash,
    toString: () => href.href,
  }),
);
define(
  "navigator",
  Object.freeze({
    userAgent: settings.userAgent,
    language: languages[0],
    languages,
    onLine: true,
    platform: settings.platform,
  }),
);

function network(event: Array<unknown>): void {
  const [op, id, ...rest] = event;
  const target = Number(id);
  switch (op) {
    case "responded": {
      const [status, statusText, url, headers] = rest;
      native.responded?.(
        target,
        Number(status),
        String(statusText),
        String(url),
        headers as Array<[string, string]>,
      );
      break;
    }
    case "received": {
      native.received?.(target, rest[0] as ArrayBuffer);
      break;
    }
    case "completed": {
      native.completed?.(target, rest[0] == null ? null : String(rest[0]));
      break;
    }
    case "webEvent": {
      const [name, json, data] = rest;
      native.webEvent?.(
        String(name),
        target,
        String(json),
        (data as ArrayBuffer | null) ?? null,
      );
      break;
    }
    default:
  }
}

setRuntimeURL(settings.runtime);
native.uncaught = reportError;
listen(settings.port, (kind, data, ports) => {
  if (state.isClosing) return;
  if (kind === NETWORK || kind === STORAGE) {
    const opened = open(data, ports);
    if (!Array.isArray(opened?.data)) return;
    if (kind === NETWORK) network(opened.data as Array<unknown>);
    else receiveStorage(opened.data as Array<unknown>);
    return;
  }
  if (kind !== MESSAGE) return;
  const event = deliver(scope, data, ports);
  const onmessage = handler(`on${event.type}`);
  try {
    onmessage?.call(globalThis, event);
  } catch (error) {
    reportError(error);
  }
});

let isLoaded = true;
try {
  isLoaded = native.load?.(settings.url) === true;
} catch (error) {
  reportError(error);
}
if (!isLoaded) {
  post(settings.port, FAILED, null, "");
  native.close?.();
}
