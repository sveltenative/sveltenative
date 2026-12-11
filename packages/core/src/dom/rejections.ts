import { PromiseRejectionEvent } from "#web/events";
import { fireOnWindow } from "./window.ts";

type Rejection = { promise: Promise<unknown>; reason: unknown };

const aboutToBeNotified: Array<Rejection> = [];
const newlyHandled: Array<Rejection> = [];
const outstanding = new WeakMap<Promise<unknown>, unknown>();
const state = { isScheduled: false };

function dispatchRejection(
  type: string,
  rejection: Rejection,
): PromiseRejectionEvent {
  const event = new PromiseRejectionEvent(type, {
    cancelable: type === "unhandledrejection",
    promise: rejection.promise,
    reason: rejection.reason,
  });
  fireOnWindow(event);
  return event;
}

function notifyRejections(): void {
  state.isScheduled = false;
  for (const rejection of aboutToBeNotified.splice(0)) {
    if (!dispatchRejection("unhandledrejection", rejection).defaultPrevented) {
      const log: unknown = Reflect.get(console, "error");
      if (typeof log === "function")
        Reflect.apply(log, console, [
          "Uncaught (in promise)",
          rejection.reason,
        ]);
    }
    outstanding.set(rejection.promise, rejection.reason);
  }
  for (const rejection of newlyHandled.splice(0))
    dispatchRejection("rejectionhandled", rejection);
}

function schedule(): void {
  if (state.isScheduled) return;
  state.isScheduled = true;
  setTimeout(notifyRejections, 0);
}

export function trackRejection(
  promise: Promise<unknown>,
  operation: "reject" | "handle",
  reason: unknown,
): void {
  if (operation === "reject") {
    aboutToBeNotified.push({ promise, reason });
    schedule();
    return;
  }
  const index = aboutToBeNotified.findIndex(
    (rejection) => rejection.promise === promise,
  );
  if (index !== -1) {
    aboutToBeNotified.splice(index, 1);
    return;
  }
  if (!outstanding.has(promise)) return;
  outstanding.delete(promise);
  newlyHandled.push({ promise, reason });
  schedule();
}
