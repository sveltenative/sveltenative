import { EventTarget, withEventHandlers } from "#web/events";

class WindowTarget extends EventTarget {
  override eventOwner(): object {
    return globalThis;
  }
}

withEventHandlers(WindowTarget);

export const windowTarget = new WindowTarget();
