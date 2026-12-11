import {
  AbortController,
  AbortSignal,
  CloseEvent,
  ConstructedDOMException,
  ErrorEvent,
  Event,
  EventTarget,
  MessageEvent,
  ProgressEvent,
} from "./events.ts";
import { URL, URLSearchParams } from "./url/url.ts";

const globals = {
  DOMException: ConstructedDOMException,
  Event,
  EventTarget,
  ErrorEvent,
  MessageEvent,
  CloseEvent,
  ProgressEvent,
  AbortController,
  AbortSignal,
  URL,
  URLSearchParams,
};

for (const [name, value] of Object.entries(globals))
  if (!Reflect.has(globalThis, name))
    Object.defineProperty(globalThis, name, {
      value,
      writable: true,
      configurable: true,
    });
