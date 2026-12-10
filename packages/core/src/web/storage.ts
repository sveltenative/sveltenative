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
type Slot = {
  items: Map<string, string> | null;
  backend: StorageBackend | null;
  size: number;
};

const storages = slotted<Slot>();
const builtIns = new Set<PropertyKey>();

function itemsOf(slot: Slot): Map<string, string> {
  if (slot.items != null) return slot.items;
  const items = new Map<string, string>();
  slot.items = items;
  if (slot.backend == null) return items;
  const stored = JSON.parse(slot.backend.load() || "{}") as Record<
    string,
    unknown
  >;
  for (const [key, value] of Object.entries(stored)) {
    if (typeof value !== "string") continue;
    items.set(key, value);
    slot.size += key.length + value.length;
  }
  return items;
}

function isNamed(property: PropertyKey): property is string {
  return typeof property === "string" && !builtIns.has(property);
}

export class Storage {
  [name: string]: unknown;

  constructor(token?: symbol, backend: StorageBackend | null = null) {
    if (token !== STORAGE)
      throw new TypeError("Failed to construct 'Storage': Illegal constructor");
    const slot: Slot = { items: null, backend, size: 0 };
    const storage = new Proxy(this, {
      get(target, property, receiver) {
        if (!isNamed(property))
          return Reflect.get(target, property, receiver) as unknown;
        return itemsOf(slot).get(property);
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
        return itemsOf(slot).has(property);
      },
      ownKeys() {
        return [...itemsOf(slot).keys()];
      },
      getOwnPropertyDescriptor(target, property) {
        if (!isNamed(property)) return;
        const value = itemsOf(slot).get(property);
        return value == null
          ? undefined
          : { value, writable: true, enumerable: true, configurable: true };
      },
    });
    storages.slots.set(storage, slot);
    return storage;
  }

  get length(): number {
    return itemsOf(storages.slot(this)).size;
  }

  key(index: number): string | null {
    let at = 0;
    const items = itemsOf(storages.slot(this));
    for (const key of items.keys()) {
      if (at === Math.trunc(index)) return key;
      at++;
    }
    return null;
  }

  getItem(key: string): string | null {
    return itemsOf(storages.slot(this)).get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    const slot = storages.slot(this);
    const items = itemsOf(slot);
    const name = key;
    const text = value;
    const previous = items.get(name);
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
    items.set(name, text);
    slot.backend?.set(name, text);
  }

  removeItem(key: string): void {
    const slot = storages.slot(this);
    const items = itemsOf(slot);
    const name = key;
    const previous = items.get(name);
    if (previous == null) return;
    slot.size -= name.length + previous.length;
    items.delete(name);
    slot.backend?.set(name, null);
  }

  clear(): void {
    const slot = storages.slot(this);
    const items = itemsOf(slot);
    if (items.size === 0) return;
    items.clear();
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
