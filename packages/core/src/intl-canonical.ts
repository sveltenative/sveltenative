const PROVIDER = Symbol.for("@formatjs/intlCanonicalizeLocaleList");

export type Canonicalize = (locales?: unknown) => Array<string>;

const SHARED: Array<[string, string]> = [
  ["fat", "ak"],
  ["jaw", "jv"],
  ["dek", "dek"],
  ["mrd", "mrd"],
  ["nte", "nte"],
  ["shl", "shl"],
  ["yol", "yol"],
  ["sgn-no", "nsl"],
];

const ALIASES: Record<string, Array<[string, string]>> = {
  ios: [...SHARED, ["cls", "cls"], ["nbx", "ekc"]],
  android: SHARED,
};

const LIST_ALIASES: Record<string, Array<[string, string]>> = {
  android: [
    ["bh", "bh"],
    ["tw", "tw"],
  ],
};

export function withoutListAliases(
  platform: string,
  locales: unknown,
): unknown {
  const aliases = LIST_ALIASES[platform];
  if (aliases == null) return locales;
  if (typeof locales !== "string" && !Array.isArray(locales)) return locales;
  const entries: Array<unknown> =
    typeof locales === "string" ? [locales] : locales;
  const kept = entries.filter((entry) => {
    if (typeof entry !== "string") return true;
    const lower = entry.toLowerCase();
    return aliases.every(
      ([key]) => !(lower === key || lower.startsWith(`${key}-`)),
    );
  });
  return kept.length === entries.length ? locales : kept;
}

export function installCanonicalLocales(
  platform: string,
  load: () => Canonicalize,
): () => void {
  const corrected = (aliases: Array<[string, string]>): Canonicalize => {
    const adjust = (entry: unknown): string => {
      const canonicalize = load();
      const [tag = ""] = canonicalize(entry);
      if (typeof entry !== "string") return tag;
      const lower = entry.toLowerCase();
      for (const [key, value] of aliases) {
        if (lower !== key && !lower.startsWith(`${key}-`)) continue;
        const [alias = ""] = canonicalize(key);
        if (tag === alias || tag.startsWith(`${alias}-`))
          return value + tag.slice(alias.length);
      }
      return tag;
    };
    return (locales) => {
      if (locales === undefined) return [];
      const all = load()(locales);
      if (typeof locales !== "string" && !Array.isArray(locales)) return all;
      const entries: Array<unknown> =
        typeof locales === "string" ? [locales] : locales;
      return [...new Set(entries.map((entry) => adjust(entry)))];
    };
  };
  const shared = ALIASES[platform] ?? [];
  const provider = corrected(shared);
  const getCanonicalLocales = corrected([
    ...shared,
    ...(LIST_ALIASES[platform] ?? []),
  ]);
  Object.defineProperties(getCanonicalLocales, {
    name: { value: "getCanonicalLocales" },
    length: { value: 1 },
  });
  const claim = (): void => {
    for (const [key, value] of [
      ["getCanonicalLocales", getCanonicalLocales],
      [PROVIDER, provider],
    ] as const)
      if (Reflect.get(Intl, key) !== value)
        Object.defineProperty(Intl, key, {
          value,
          writable: true,
          configurable: true,
          enumerable: false,
        });
  };
  claim();
  return claim;
}
