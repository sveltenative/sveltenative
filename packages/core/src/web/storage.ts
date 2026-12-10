import { callHost, hasHostChannel } from "./channel.ts";
import { DOMException } from "./events.ts";
import { idl, slotted } from "./idl.ts";

export type StorageBackend = {
  load: () => string;
  set: (key: string, value: string | null) => void;
  clear: () => void;
};

const QUOTA = 5_000_000;

export class QuotaExceededError extends DOMException {
  constructor(message: string) {
    super(message, "QuotaExceededError");
  }

  get quota(): number | null {
    return null;
  }

  get requested(): number | null {
    return null;
  }
}

idl(QuotaExceededError);

const STORAGE = Symbol("Storage");
const storages = slotted<{
  items: Map<string, string>;
  backend: StorageBackend | null;
  size: number;
}>();
const builtIns = new Set<PropertyKey>();

function isNamed(property: PropertyKey): property is string {
  return typeof property === "string" && !builtIns.has(property);
}

export class Storage {
  constructor(token?: symbol, backend: StorageBackend | null = null) {
    if (token !== STORAGE)
      throw new TypeError("Failed to construct 'Storage': Illegal constructor");
    const items = new Map<string, string>();
    const slot = { items, backend, size: 0 };
    if (backend != null) {
      const stored = JSON.parse(backend.load() || "{}") as Record<
        string,
        unknown
      >;
      for (const [key, value] of Object.entries(stored)) {
        if (typeof value !== "string") continue;
        items.set(key, value);
        slot.size += key.length + value.length;
      }
    }
    const storage = new Proxy(this, {
      get(target, property, receiver) {
        if (!isNamed(property))
          return Reflect.get(target, property, receiver) as unknown;
        return items.get(property);
      },
      set(target, property, value: unknown, receiver) {
        if (!isNamed(property))
          return Reflect.set(target, property, value, receiver);
        storage.setItem(property, String(value));
        return true;
      },
      deleteProperty(target, property) {
        if (isNamed(property)) storage.removeItem(property);
        return true;
      },
      has(target, property) {
        if (!isNamed(property)) return Reflect.has(target, property);
        return items.has(property);
      },
      ownKeys() {
        return [...items.keys()];
      },
      getOwnPropertyDescriptor(target, property) {
        if (!isNamed(property)) return;
        const value = items.get(property);
        return value == null
          ? undefined
          : { value, writable: true, enumerable: true, configurable: true };
      },
    });
    storages.slots.set(storage, slot);
    return storage;
  }

  get length(): number {
    return storages.slot(this).items.size;
  }

  key(index: number): string | null {
    let at = 0;
    for (const key of storages.slot(this).items.keys()) {
      if (at === Math.trunc(index)) return key;
      at++;
    }
    return null;
  }

  getItem(key: string): string | null {
    return storages.slot(this).items.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    const slot = storages.slot(this);
    const name = key;
    const text = value;
    const previous = slot.items.get(name);
    if (previous === text) return;
    const size =
      slot.size -
      (previous == null ? 0 : name.length + previous.length) +
      name.length +
      text.length;
    if (size > QUOTA)
      throw new QuotaExceededError(
        `Failed to execute 'setItem' on 'Storage': Setting the value of '${name}' exceeded the quota.`,
      );
    slot.size = size;
    slot.items.set(name, text);
    slot.backend?.set(name, text);
  }

  removeItem(key: string): void {
    const slot = storages.slot(this);
    const name = key;
    const previous = slot.items.get(name);
    if (previous == null) return;
    slot.size -= name.length + previous.length;
    slot.items.delete(name);
    slot.backend?.set(name, null);
  }

  clear(): void {
    const slot = storages.slot(this);
    if (slot.items.size === 0) return;
    slot.items.clear();
    slot.size = 0;
    slot.backend?.clear();
  }
}

idl(Storage);

for (
  let prototype: object | null = Storage.prototype;
  prototype != null;
  prototype = Reflect.getPrototypeOf(prototype)
)
  for (const name of Reflect.ownKeys(prototype)) builtIns.add(name);

export function createStorage(backend: StorageBackend | null): Storage {
  return new Storage(STORAGE, backend);
}

export function sessionBackend(origin: string): StorageBackend | null {
  if (!hasHostChannel()) return null;
  return {
    load: () => JSON.stringify(callHost("session.load", 0, { origin }) ?? {}),
    set: (key, value) => {
      callHost("session.set", 0, { origin, key, value });
    },
    clear: () => {
      callHost("session.clear", 0, { origin });
    },
  };
}
