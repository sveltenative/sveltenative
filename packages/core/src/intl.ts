export type IntlPolyfill = {
  name: string;
  isNeeded: boolean;
  after: Array<string>;
  run: Array<() => void>;
  triggers: Array<readonly [object, string]>;
};

function replace(
  target: object,
  key: string,
  descriptor: PropertyDescriptor,
): () => void {
  const original = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, { configurable: true, ...descriptor });
  return () => {
    if (original == null) Reflect.deleteProperty(target, key);
    else Object.defineProperty(target, key, original);
  };
}

export function installIntl(polyfills: Array<IntlPolyfill>): void {
  const pending = new Map(
    polyfills
      .filter((polyfill) => polyfill.isNeeded)
      .map((polyfill) => [polyfill.name, polyfill]),
  );
  const restores = new Map<string, Array<() => void>>();

  const install = (name: string): void => {
    const polyfill = pending.get(name);
    if (polyfill == null) return;
    pending.delete(name);
    for (const dependency of polyfill.after) install(dependency);
    const undo = restores.get(name) ?? [];
    for (const restore of undo) restore();
    for (const run of polyfill.run) run();
  };

  for (const { name, triggers } of pending.values()) {
    const restoreIntl = replace(Intl, name, {
      enumerable: false,
      get: () => {
        install(name);
        return Reflect.get(Intl, name) as unknown;
      },
      set: (value: unknown) => {
        pending.delete(name);
        Object.defineProperty(Intl, name, {
          value,
          writable: true,
          configurable: true,
        });
      },
    });
    const restoreTriggers = triggers.map(([target, key]) =>
      replace(target, key, {
        writable: true,
        enumerable: false,
        value(this: unknown, ...args: Array<unknown>): unknown {
          install(name);
          return Reflect.apply(
            Reflect.get(target, key) as (...values: Array<unknown>) => unknown,
            this,
            args,
          );
        },
      }),
    );
    restores.set(name, [restoreIntl, ...restoreTriggers]);
  }
}
