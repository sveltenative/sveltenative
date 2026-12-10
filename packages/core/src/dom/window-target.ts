import { EVENT_OWNER, EventTarget, withEventHandlers } from "#web/events";

class WindowTarget extends EventTarget {
  override [EVENT_OWNER](): object {
    return globalThis;
  }
}

withEventHandlers(WindowTarget);

export const windowTarget = new WindowTarget();
