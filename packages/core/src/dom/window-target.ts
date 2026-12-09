import { EventTarget } from "#web/events";

class WindowTarget extends EventTarget {
  override eventOwner(): object {
    return globalThis;
  }
}

export const windowTarget = new WindowTarget();
