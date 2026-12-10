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

export function mixin(
  type: { prototype: object },
  ...sources: Array<{ prototype: object }>
): void {
  for (const source of sources)
    for (const key of Reflect.ownKeys(source.prototype)) {
      const descriptor = Object.getOwnPropertyDescriptor(source.prototype, key);
      if (
        key !== "constructor" &&
        descriptor != null &&
        !Object.hasOwn(type.prototype, key)
      )
        Object.defineProperty(type.prototype, key, descriptor);
    }
}

export function unsupportedIndex(
  name: string,
  key: string,
  isDelete = false,
): TypeError {
  return new TypeError(
    isDelete
      ? `Failed to delete an indexed property [${key}] from '${name}': Index property deleter is not supported.`
      : `Failed to set an indexed property [${key}] on '${name}': Indexed property setter is not supported.`,
  );
}

export function unsupportedName(
  name: string,
  key: string,
  isDelete = false,
): TypeError {
  return new TypeError(
    isDelete
      ? `Failed to delete a named property '${key}' from '${name}': Named property deleter is not supported.`
      : `Failed to set a named property '${key}' on '${name}': Named property setter is not supported.`,
  );
}
