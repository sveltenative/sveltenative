import { Event } from "#web/events";
import { idl } from "#web/idl";

const messages = new WeakMap<object, string>();

export class WebGLContextEvent extends Event {
  constructor(type: string, init: EventInit & { statusMessage?: string } = {}) {
    if (arguments.length === 0)
      throw new TypeError(
        "Failed to construct 'WebGLContextEvent': 1 argument required, but only 0 present.",
      );
    super(type, init);
    messages.set(this, init.statusMessage ?? "");
  }

  get statusMessage(): string {
    const found = messages.get(this);
    if (found == null) throw new TypeError("Illegal invocation");
    return found;
  }
}

idl(WebGLContextEvent);
