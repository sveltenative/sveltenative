export function illegal(): TypeError {
  return new TypeError("Illegal invocation");
}

export function slotted<T extends object>(): {
  slots: WeakMap<object, T>;
  slot: (self: object) => T;
} {
  const slots = new WeakMap<object, T>();
  return {
    slots,
    slot: (self) => {
      const found = slots.get(self);
      if (found == null) throw illegal();
      return found;
    },
  };
}

export function idl(
  type: { prototype: object; name: string },
  constants: Record<string, number> = {},
  name = type.name,
): void {
  const { prototype } = type;
  for (const target of [prototype, type])
    for (const key of Object.getOwnPropertyNames(target)) {
      if (["constructor", "length", "name", "prototype"].includes(key))
        continue;
      const descriptor = Object.getOwnPropertyDescriptor(target, key);
      if (descriptor?.configurable === true)
        Object.defineProperty(target, key, { ...descriptor, enumerable: true });
    }
  for (const [key, value] of Object.entries(constants))
    for (const target of [type, prototype])
      Object.defineProperty(target, key, {
        value,
        writable: false,
        enumerable: true,
        configurable: false,
      });
  Object.defineProperty(prototype, Symbol.toStringTag, {
    configurable: true,
    value: name,
  });
}
