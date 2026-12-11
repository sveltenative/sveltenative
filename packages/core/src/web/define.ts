import type { Parts } from "./parts.ts";
import { markPlatform } from "./clone.ts";
import { exposeInterfaces } from "./idl.ts";
import { isPartLoaded, part, whenPartLoads } from "./parts.ts";

export function define(name: string, value: unknown): void {
  markPlatform(name, value);
  if (Reflect.has(globalThis, name)) return;
  Object.defineProperty(globalThis, name, {
    value,
    writable: true,
    configurable: true,
  });
}

export function defineFrom<Name extends keyof Parts>(
  name: Name,
  globals: Array<keyof Parts[Name]>,
  shouldReplace = false,
): void {
  const names = shouldReplace
    ? globals
    : globals.filter((key) => !Reflect.has(globalThis, key));
  const install = (): void => {
    const exports = part(name);
    for (const key of globals) {
      if (names.includes(key)) Reflect.deleteProperty(globalThis, key);
      define(String(key), exports[key]);
    }
    exposeInterfaces();
  };
  if (isPartLoaded(name)) {
    install();
    return;
  }
  whenPartLoads(name, install);
  for (const key of names)
    Object.defineProperty(globalThis, key, {
      get: () => {
        part(name);
        return Reflect.get(globalThis, key);
      },
      set: (value: unknown) => {
        Object.defineProperty(globalThis, key, {
          value,
          writable: true,
          configurable: true,
        });
      },
      configurable: true,
    });
}
