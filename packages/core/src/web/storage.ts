import { callHost, hasHostChannel } from "./channel.ts";

export type StorageBackend = {
  load: () => string;
  set: (key: string, value: string | null) => void;
  clear: () => void;
};

const QUOTA = 5_000_000;

export class QuotaExceededError extends Error {
  override readonly name = "QuotaExceededError";
}

export class SNStorage {
  private readonly items: Map<string, string>;
  private readonly backend: StorageBackend | null;
  private size = 0;

  constructor(backend: StorageBackend | null) {
    this.backend = backend;
    this.items = new Map();
    if (backend == null) return;
    const stored = JSON.parse(backend.load() || "{}") as Record<
      string,
      unknown
    >;
    for (const [key, value] of Object.entries(stored)) {
      if (typeof value !== "string") continue;
      this.items.set(key, value);
      this.size += key.length + value.length;
    }
  }

  get length(): number {
    return this.items.size;
  }

  key(index: number): string | null {
    let at = 0;
    for (const key of this.items.keys()) {
      if (at === Math.trunc(index)) return key;
      at++;
    }
    return null;
  }

  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    const name = key;
    const text = value;
    const previous = this.items.get(name);
    if (previous === text) return;
    const size =
      this.size -
      (previous == null ? 0 : name.length + previous.length) +
      name.length +
      text.length;
    if (size > QUOTA)
      throw new QuotaExceededError(
        "The quota has been exceeded: localStorage holds at most 5,000,000 characters.",
      );
    this.size = size;
    this.items.set(name, text);
    this.backend?.set(name, text);
  }

  removeItem(key: string): void {
    const name = key;
    const previous = this.items.get(name);
    if (previous == null) return;
    this.size -= name.length + previous.length;
    this.items.delete(name);
    this.backend?.set(name, null);
  }

  clear(): void {
    if (this.items.size === 0) return;
    this.items.clear();
    this.size = 0;
    this.backend?.clear();
  }

  get [Symbol.toStringTag](): string {
    return "Storage";
  }
}

export function withPropertyAccess(storage: SNStorage): SNStorage {
  const own = new Set<PropertyKey>();
  let prototype: object | null = storage;
  while (prototype != null) {
    for (const name of Reflect.ownKeys(prototype)) own.add(name);
    prototype = Reflect.getPrototypeOf(prototype);
  }
  return new Proxy(storage, {
    get(target, property, receiver) {
      if (typeof property !== "string" || own.has(property)) {
        const value: unknown = Reflect.get(target, property, receiver);
        return typeof value === "function"
          ? (value.bind(target) as unknown)
          : value;
      }
      return target.getItem(property) ?? undefined;
    },
    set(target, property, value: unknown, receiver) {
      if (typeof property !== "string" || own.has(property))
        return Reflect.set(target, property, value, receiver);
      target.setItem(property, String(value));
      return true;
    },
    deleteProperty(target, property) {
      if (typeof property === "string" && !own.has(property))
        target.removeItem(property);
      return true;
    },
    has(target, property) {
      if (typeof property !== "string" || own.has(property))
        return Reflect.has(target, property);
      return target.getItem(property) != null;
    },
    ownKeys(target) {
      const keys: Array<string> = [];
      for (let index = 0; index < target.length; index++) {
        const key = target.key(index);
        if (key != null) keys.push(key);
      }
      return keys;
    },
    getOwnPropertyDescriptor(target, property) {
      if (typeof property !== "string" || own.has(property)) return;
      const value = target.getItem(property);
      return value == null
        ? undefined
        : { value, writable: true, enumerable: true, configurable: true };
    },
  });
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
