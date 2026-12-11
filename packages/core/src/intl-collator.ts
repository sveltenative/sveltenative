import type { Call } from "./intl-hosted.ts";

type Resolved = {
  locale: string;
  usage: string;
  sensitivity: string;
  ignorePunctuation: boolean;
  collation: string;
  numeric: boolean;
  caseFirst: string;
};

type Opened = {
  id: number;
  collation: string;
  tagged: string;
  caseFirst: string;
  ignorePunctuation: boolean;
};

type Settings = {
  usage: string;
  collation: string | undefined;
  numeric: boolean | undefined;
  caseFirst: string | undefined;
  sensitivity: string;
  ignorePunctuation: boolean | undefined;
};

type Extension = {
  co: string | undefined;
  kf: string | undefined;
  kn: boolean | undefined;
};

type Compare = (left: unknown, right: unknown) => number;

const KEY_LIMIT = 10_000;
const TYPE = /^[\da-z]{3,8}(?:-[\da-z]{3,8})*$/iu;
const CASE_FIRST = ["upper", "lower", "false"];

function text(options: object, name: string): string | undefined {
  const value: unknown = Reflect.get(options, name);
  return value === undefined ? undefined : String(value);
}

function choice(
  options: object,
  name: string,
  values: Array<string>,
): string | undefined {
  const value = text(options, name);
  if (value != null && !values.includes(value))
    throw new RangeError(
      `Value ${value} out of range for Intl.Collator options property ${name}`,
    );
  return value;
}

function flag(options: object, name: string): boolean | undefined {
  const value: unknown = Reflect.get(options, name);
  return value === undefined ? undefined : Boolean(value);
}

function settingsOf(options: unknown): Settings {
  const source: object = options === undefined ? {} : new Object(options);
  const usage = choice(source, "usage", ["sort", "search"]) ?? "sort";
  choice(source, "localeMatcher", ["lookup", "best fit"]);
  const collation = text(source, "collation");
  if (collation != null && !TYPE.test(collation))
    throw new RangeError(`Invalid collation : ${collation}`);
  const numeric = flag(source, "numeric");
  const caseFirst = choice(source, "caseFirst", CASE_FIRST);
  return {
    usage,
    collation: collation?.toLowerCase(),
    numeric,
    caseFirst,
    sensitivity:
      choice(source, "sensitivity", ["base", "accent", "case", "variant"]) ??
      "variant",
    ignorePunctuation: flag(source, "ignorePunctuation"),
  };
}

function extensionOf(tag: string | undefined): Extension {
  const keys = new Map<string, string>();
  const subtags =
    /-u((?:-[\da-z]{2,8})+)/u.exec(tag?.toLowerCase() ?? "")?.[1]?.slice(1) ??
    "";
  let key = "";
  for (const subtag of subtags.split("-")) {
    if (subtag.length === 2) {
      key = subtag;
      keys.set(key, "");
    } else if (key !== "") {
      const current = keys.get(key) ?? "";
      keys.set(key, current === "" ? subtag : `${current}-${subtag}`);
    }
  }
  const kn = keys.get("kn");
  const kf = keys.get("kf");
  return {
    co: keys.get("co"),
    kf: kf != null && CASE_FIRST.includes(kf) ? kf : undefined,
    kn: kn == null ? undefined : kn === "" || kn === "true",
  };
}

function additionsOf(
  settings: Settings,
  extension: Extension,
  opened: Opened,
): Array<string> {
  const additions: Array<string> = [];
  if (opened.tagged !== "") additions.push(`co-${opened.tagged}`);
  if (
    extension.kf != null &&
    (settings.caseFirst == null || settings.caseFirst === extension.kf)
  )
    additions.push(`kf-${extension.kf}`);
  if (
    extension.kn != null &&
    (settings.numeric == null || settings.numeric === extension.kn)
  )
    additions.push(extension.kn ? "kn" : "kn-false");
  return additions;
}

export function installCollator(call: Call, language: () => string): void {
  let available: Set<string> | undefined;
  const best = (tag: string): string | undefined => {
    if (available == null) {
      const list = call("collatorLocales", "", "{}");
      const locales = list === "" ? [] : (JSON.parse(list) as Array<string>);
      available = new Set<string>();
      for (const locale of locales) {
        available.add(locale.toLowerCase());
        available.add(
          locale.replace(/^([a-z]{2,3})-[a-z]{4}(?=-|$)/iu, "$1").toLowerCase(),
        );
      }
    }
    let candidate = tag.replace(/-[\da-z]-.*$/iu, "");
    for (;;) {
      if (available.has(candidate.toLowerCase())) return candidate;
      const cut = candidate.lastIndexOf("-");
      if (cut === -1) return undefined;
      candidate = candidate.slice(0, cut);
      if (candidate.at(-2) === "-") candidate = candidate.slice(0, -2);
    }
  };
  const requested = (locales: unknown): Array<string> =>
    locales === undefined
      ? []
      : Intl.getCanonicalLocales(locales as string | Array<string>);

  const ids = new WeakMap<object, number>();
  const keys = new WeakMap<object, Map<string, string>>();
  const states = new WeakMap<object, Resolved>();
  const compares = new WeakMap<object, Compare>();

  const sortKey = (collator: object, value: string): string => {
    const cache = keys.get(collator) ?? new Map<string, string>();
    keys.set(collator, cache);
    let key = cache.get(value);
    if (key == null) {
      if (cache.size >= KEY_LIMIT) cache.clear();
      key = call("collationKey", String(ids.get(collator)), value);
      cache.set(value, key);
    }
    return key;
  };

  const receiver = (self: unknown, method: string): object => {
    if (typeof self !== "object" || self == null || !states.has(self))
      throw new TypeError(
        `Method Intl.Collator.prototype.${method} called on incompatible receiver`,
      );
    return self;
  };

  function Collator(
    this: unknown,
    locales?: unknown,
    options?: unknown,
  ): object {
    const target: unknown = new.target;
    if (target === undefined)
      return Reflect.construct(Collator, [locales, options]) as object;
    const tags = requested(locales);
    const settings = settingsOf(options);
    const tag = tags.find((candidate) => best(candidate) != null);
    const locale =
      (tag == null ? undefined : best(tag)) ?? best(language()) ?? "en-US";
    const extension = extensionOf(tag);
    const request: Record<string, unknown> = {
      usage: settings.usage,
      sensitivity: settings.sensitivity,
      numeric: settings.numeric ?? extension.kn ?? false,
      caseFirst: settings.caseFirst ?? extension.kf,
      ignorePunctuation: settings.ignorePunctuation,
      collation: settings.collation,
      co: extension.co,
    };
    const answer = call("collator", locale, JSON.stringify(request));
    if (answer === "")
      throw new RangeError("Intl.Collator could not be created");
    const opened = JSON.parse(answer) as Opened;
    const additions = additionsOf(settings, extension, opened);
    ids.set(this as object, opened.id);
    states.set(this as object, {
      locale:
        additions.length === 0 ? locale : `${locale}-u-${additions.join("-")}`,
      usage: settings.usage,
      sensitivity: settings.sensitivity,
      ignorePunctuation: opened.ignorePunctuation,
      collation: opened.collation,
      numeric: settings.numeric ?? extension.kn ?? false,
      caseFirst: opened.caseFirst,
    });
    return this as object;
  }

  Reflect.defineProperty(Collator, "length", { value: 0 });
  Reflect.defineProperty(Collator, "supportedLocalesOf", {
    configurable: true,
    writable: true,
    value: (locales: unknown): Array<string> =>
      requested(locales).filter((tag) => best(tag) != null),
  });
  const prototype = Collator.prototype as object;
  Reflect.defineProperty(prototype, "compare", {
    configurable: true,
    get(this: unknown): Compare {
      const self = receiver(this, "compare");
      let compare = compares.get(self);
      if (compare == null) {
        compare = (left, right) => {
          const a = sortKey(self, String(left));
          const b = sortKey(self, String(right));
          if (a === b) return 0;
          return a < b ? -1 : 1;
        };
        compares.set(self, compare);
      }
      return compare;
    },
  });
  Reflect.defineProperty(prototype, "resolvedOptions", {
    configurable: true,
    writable: true,
    value(this: unknown): Resolved {
      return { ...states.get(receiver(this, "resolvedOptions"))! };
    },
  });
  Reflect.defineProperty(prototype, Symbol.toStringTag, {
    configurable: true,
    value: "Intl.Collator",
  });
  Reflect.defineProperty(Intl, "Collator", {
    configurable: true,
    writable: true,
    value: Collator,
  });

  const shared = new Map<string, Compare>();
  const compareFor = (locales: unknown, options: unknown): Compare => {
    const key =
      options === undefined ? JSON.stringify(locales ?? null) : undefined;
    let compare = key == null ? undefined : shared.get(key);
    if (compare == null) {
      const collator = Reflect.construct(Collator, [locales, options]) as {
        compare: Compare;
      };
      compare = collator.compare;
      if (key != null) shared.set(key, compare);
    }
    return compare;
  };
  Reflect.defineProperty(String.prototype, "localeCompare", {
    configurable: true,
    writable: true,
    value(
      this: unknown,
      that: unknown,
      locales?: unknown,
      options?: unknown,
    ): number {
      if (this == null)
        throw new TypeError(
          "String.prototype.localeCompare called on null or undefined",
        );
      return compareFor(locales, options)(String(this), String(that));
    },
  });
}
