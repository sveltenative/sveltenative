import {
  EVENT_OWNER,
  EventTarget,
  handlerTarget,
  hasListeners,
  LISTENER_CHANGED,
} from "#web/events";

const watchers = new Map<string, (hasListeners: boolean) => void>();

class WindowTarget extends EventTarget {
  override [EVENT_OWNER](): object {
    return globalThis;
  }

  override [LISTENER_CHANGED](type: string): void {
    watchers.get(type)?.(hasListeners(this, type));
  }
}

export const windowTarget = new WindowTarget();
handlerTarget(globalThis, windowTarget);

export function watchWindowListeners(
  type: string,
  watcher: (hasListeners: boolean) => void,
): void {
  watchers.set(type, watcher);
}
