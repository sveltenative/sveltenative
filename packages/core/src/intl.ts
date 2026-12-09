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

function placeholder(): void {}

const HOST_DEFAULT_LOCALE = Symbol.for("@formatjs/intlHostDefaultLocale");

Object.defineProperty(Intl, HOST_DEFAULT_LOCALE, {
  value: undefined,
  writable: true,
  configurable: true,
});

export function preferredLocale(
  requested: ReadonlyArray<string>,
  available: ReadonlyArray<string>,
): string {
  const bundled = new Set(available.map((locale) => locale.toLowerCase()));
  for (const tag of requested) {
    let candidate = tag.toLowerCase();
    while (candidate !== "") {
      if (bundled.has(candidate)) return tag;
      candidate = candidate.slice(0, Math.max(0, candidate.lastIndexOf("-")));
    }
  }
  return bundled.has("en") ? "en" : (available[0] ?? "en");
}

function requestedLocales(): ReadonlyArray<string> {
  const navigator = Reflect.get(globalThis, "navigator") as
    | { languages?: ReadonlyArray<string> }
    | undefined;
  return navigator?.languages ?? [];
}

export function installIntl(
  polyfills: Array<IntlPolyfill>,
  locales: Array<string>,
): void {
  const pending = new Map(
    polyfills
      .filter((polyfill) => polyfill.isNeeded)
      .map((polyfill) => [polyfill.name, polyfill]),
  );
  const restores = new Map<string, Array<() => void>>();
  const stubs = new Map<string, unknown>();

  const install = (name: string): void => {
    const polyfill = pending.get(name);
    if (polyfill == null) return;
    pending.delete(name);
    for (const dependency of polyfill.after) install(dependency);
    const current: unknown = Reflect.get(Intl, name);
    const undo = restores.get(name) ?? [];
    for (const restore of undo) restore();
    if (current !== stubs.get(name)) {
      Object.defineProperty(Intl, name, {
        value: current,
        writable: true,
        configurable: true,
      });
      return;
    }
    Reflect.set(
      Intl,
      HOST_DEFAULT_LOCALE,
      preferredLocale(requestedLocales(), locales),
    );
    for (const run of polyfill.run) run();
  };

  const load = (name: string): object => {
    install(name);
    const value: unknown = Reflect.get(Intl, name);
    if (typeof value !== "function" || value === stubs.get(name))
      throw new TypeError(`Intl.${name} could not be installed`);
    return value;
  };

  for (const { name, triggers } of pending.values()) {
    const stub: object = new Proxy(placeholder, {
      apply: (_, self: unknown, args: Array<unknown>): unknown =>
        Reflect.apply(load(name) as () => unknown, self, args) as unknown,
      construct: (_, args: Array<unknown>, target: unknown): object => {
        const value = load(name) as new () => object;
        return Reflect.construct(
          value,
          args,
          target === stub ? value : (target as new () => object),
        ) as object;
      },
      get: (_, key) => Reflect.get(load(name), key) as unknown,
      has: (_, key) => Reflect.has(load(name), key),
    });
    stubs.set(name, stub);
    const restoreIntl = replace(Intl, name, {
      value: stub,
      writable: true,
      enumerable: false,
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
