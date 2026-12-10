import {
  AbortController,
  AbortSignal,
  CloseEvent,
  DOMException,
  ErrorEvent,
  Event,
  EventTarget,
  MessageEvent,
  ProgressEvent,
} from "./events.ts";

const globals = {
  DOMException,
  Event,
  EventTarget,
  ErrorEvent,
  MessageEvent,
  CloseEvent,
  ProgressEvent,
  AbortController,
  AbortSignal,
};

for (const [name, value] of Object.entries(globals))
  if (!Reflect.has(globalThis, name))
    Object.defineProperty(globalThis, name, {
      value,
      writable: true,
      configurable: true,
    });
