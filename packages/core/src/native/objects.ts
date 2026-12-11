export class Observers {
  readonly listeners = new Map<string, Set<(detail: unknown) => unknown>>();
  readonly cache = new Map<number, unknown>();
  readonly watchers = new Map<number, () => void>();
}

export type Instance = {
  name: string;
  handle: number;
  stub: object | null;
  observers: Observers;
  subscribers: Map<number, () => void>;
  isClosed: boolean;
};

type Owner = {
  emittedTo: (wrapper: object, type: string, detail: unknown) => unknown;
  isObserving: (wrapper: object, type: string) => boolean;
  closes: (name: string) => boolean;
};

export const instances = new WeakMap<object, Instance>();
export const wrappers = new WeakMap<object, object>();
const owners = new WeakMap<object, Owner>();

export function own(prototype: object, owner: Owner): void {
  owners.set(prototype, owner);
}

export function track(
  wrapper: object,
  name: string,
  handle: number,
  stub: object | null,
): void {
  instances.set(wrapper, {
    name,
    handle,
    stub,
    observers: new Observers(),
    subscribers: new Map(),
    isClosed: false,
  });
  if (stub != null) wrappers.set(stub, wrapper);
}

export function nativeObjectOf(value: unknown): object | null {
  if (typeof value !== "object" || value == null) return null;
  return instances.has(value) ? value : (wrappers.get(value) ?? null);
}

export function ownerOf(wrapper: object): Owner {
  const owner = owners.get(Object.getPrototypeOf(wrapper) as object);
  if (owner == null) throw new TypeError("expected a native object");
  return owner;
}

export function emitToObject(
  wrapper: object,
  type: string,
  detail: unknown,
): unknown {
  return ownerOf(wrapper).emittedTo(wrapper, type, detail);
}

export function isObjectObserved(wrapper: object, type: string): boolean {
  return ownerOf(wrapper).isObserving(wrapper, type);
}
