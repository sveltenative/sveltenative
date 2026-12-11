import type { Subscriber } from "observable-polyfill/fn";
import "#web/event-globals";
import * as observables from "observable-polyfill/fn";
import { EventTarget } from "#web/events";
import { method } from "./node-members.ts";

type WhenOptions = { capture?: unknown; passive?: unknown };

const { Observable } = observables;

function when(
  target: EventTarget,
  type: unknown,
  options: unknown,
): InstanceType<typeof Observable> {
  const { capture, passive } = (options ?? {}) as WhenOptions;
  return new Observable((subscriber: Subscriber) => {
    if (subscriber.signal.aborted) return;
    target.addEventListener(
      String(type),
      (event) => {
        subscriber.next(event);
      },
      {
        capture: capture === true,
        ...(passive != null && { passive: passive === true }),
        signal: subscriber.signal as never,
      },
    );
  });
}

export function installObservable(): void {
  Object.defineProperty(
    EventTarget.prototype,
    "when",
    method("EventTarget", "when", 1, (self: EventTarget, [type, options]) =>
      when(self, type, options),
    ),
  );
}

function illegalSubscriber(): never {
  throw new TypeError("Failed to construct 'Subscriber': Illegal constructor");
}

function subscriberType(): unknown {
  const original = Reflect.get(observables, "Subscriber") as {
    prototype: object;
  };
  Object.defineProperties(illegalSubscriber, {
    name: { value: "Subscriber" },
    prototype: { value: original.prototype, writable: false },
  });
  Object.defineProperty(original.prototype, "constructor", {
    configurable: true,
    writable: true,
    value: illegalSubscriber,
  });
  return illegalSubscriber;
}

export const observableGlobals = { Observable, Subscriber: subscriberType() };
