import { EVENT_OWNER, EventTarget, handlerTarget } from "#web/events";

class WindowTarget extends EventTarget {
  override [EVENT_OWNER](): object {
    return globalThis;
  }
}

export const windowTarget = new WindowTarget();
handlerTarget(globalThis, windowTarget);
