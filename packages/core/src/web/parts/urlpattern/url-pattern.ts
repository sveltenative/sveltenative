import type { Options, ParseOptions } from "./path-to-regex-modified.ts";
import type {
  URLPatternComponent,
  URLPatternInit,
  URLPatternOptions,
  URLPatternResult,
} from "./url-pattern.interfaces.ts";
import {
  kFullWildcardRegex,
  Modifier,
  modifierToString,
  parse,
  Part,
  partsToRegexp,
  PartType,
  regexIdentifierPart,
} from "./path-to-regex-modified.ts";
import { Parser } from "./url-pattern-parser.ts";
import {
  canonicalizeHash,
  canonicalizeHostname,
  canonicalizePassword,
  canonicalizePathname,
  canonicalizePort,
  canonicalizeProtocol,
  canonicalizeSearch,
  canonicalizeUsername,
  DEFAULT_OPTIONS,
  defaultPortForProtocol,
  hashEncodeCallback,
  HOSTNAME_OPTIONS,
  hostnameEncodeCallback,
  ipv6HostnameEncodeCallback,
  isAbsolutePathname,
  isIPv6Hostname,
  isSpecialScheme,
  passwordEncodeCallback,
  PATHNAME_OPTIONS,
  pathURLPathnameEncodeCallback,
  portEncodeCallback,
  protocolEncodeCallback,
  searchEncodeCallback,
  standardURLPathnameEncodeCallback,
  usernameEncodeCallback,
} from "./url-utils.ts";

const COMPONENTS: Array<URLPatternComponent> = [
  "protocol",
  "username",
  "password",
  "hostname",
  "port",
  "pathname",
  "search",
  "hash",
];

const DEFAULT_PATTERN = "*";

type Components<T> = Record<URLPatternComponent, T>;

function extractValues(url: string, baseURL?: string): URLPatternInit {
  if (typeof url !== "string")
    throw new TypeError(`parameter 1 is not of type 'string'.`);
  const parsed = new URL(url, baseURL);
  return {
    protocol: parsed.protocol.slice(0, -1),
    username: parsed.username,
    password: parsed.password,
    hostname: parsed.hostname,
    port: parsed.port,
    pathname: parsed.pathname,
    search: parsed.search === "" ? undefined : parsed.search.slice(1),
    hash: parsed.hash === "" ? undefined : parsed.hash.slice(1),
  };
}

function processBaseURLString(input: string, isPattern: boolean): string {
  return isPattern ? escapePatternString(input) : input;
}

function applyBaseURL(
  values: URLPatternInit,
  init: URLPatternInit,
  baseURL: URL,
  isPattern: boolean,
): void {
  const base = (value: string): string =>
    processBaseURLString(value, isPattern);
  const isUnset = (...components: Array<URLPatternComponent>): boolean =>
    components.every((component) => init[component] === undefined);
  if (isUnset("protocol"))
    values.protocol = base(baseURL.protocol.slice(0, -1));
  if (!isPattern && isUnset("protocol", "hostname", "port", "username"))
    values.username = base(baseURL.username);
  if (
    !isPattern &&
    isUnset("protocol", "hostname", "port", "username", "password")
  )
    values.password = base(baseURL.password);
  if (isUnset("protocol", "hostname")) values.hostname = base(baseURL.hostname);
  if (isUnset("protocol", "hostname", "port")) values.port = base(baseURL.port);
  if (isUnset("protocol", "hostname", "port", "pathname"))
    values.pathname = base(baseURL.pathname);
  if (isUnset("protocol", "hostname", "port", "pathname", "search"))
    values.search = base(baseURL.search.slice(1));
  if (isUnset("protocol", "hostname", "port", "pathname", "search", "hash"))
    values.hash = base(baseURL.hash.slice(1));
}

function applyInit(
  values: URLPatternInit,
  init: URLPatternInit,
  isPattern: boolean,
): URLPatternInit {
  let baseURL: URL | undefined;
  if (typeof init.baseURL === "string") {
    try {
      baseURL = new URL(init.baseURL);
      applyBaseURL(values, init, baseURL, isPattern);
    } catch {
      throw new TypeError(`invalid baseURL '${init.baseURL}'.`);
    }
  }
  if (typeof init.protocol === "string")
    values.protocol = canonicalizeProtocol(init.protocol, isPattern);
  if (typeof init.username === "string")
    values.username = canonicalizeUsername(init.username, isPattern);
  if (typeof init.password === "string")
    values.password = canonicalizePassword(init.password, isPattern);
  if (typeof init.hostname === "string")
    values.hostname = canonicalizeHostname(init.hostname, isPattern);
  if (typeof init.port === "string")
    values.port = canonicalizePort(init.port, values.protocol, isPattern);
  if (typeof init.pathname === "string") {
    let pathname = init.pathname;
    if (baseURL != null && !isAbsolutePathname(pathname, isPattern)) {
      const slashIndex = baseURL.pathname.lastIndexOf("/");
      if (slashIndex !== -1)
        pathname =
          processBaseURLString(
            baseURL.pathname.slice(0, slashIndex + 1),
            isPattern,
          ) + pathname;
    }
    values.pathname = canonicalizePathname(
      pathname,
      values.protocol,
      isPattern,
    );
  }
  if (typeof init.search === "string")
    values.search = canonicalizeSearch(init.search, isPattern);
  if (typeof init.hash === "string")
    values.hash = canonicalizeHash(init.hash, isPattern);
  return values;
}

function escapePatternString(value: string): string {
  return value.replaceAll(/([+*?:{}()\\])/g, String.raw`\$1`);
}

function escapeRegexpString(value: string): string {
  return value.replaceAll(/([.+*?^${}()[\]|/\\])/g, String.raw`\$1`);
}

function isGroupingNeeded(
  part: Part,
  lastPart: Part | undefined,
  nextPart: Part | undefined,
  prefixes: string,
): boolean {
  if (
    part.suffix !== "" ||
    (part.prefix !== "" &&
      (part.prefix.length !== 1 || !prefixes.includes(part.prefix)))
  )
    return true;
  if (
    nextPart?.prefix === "" &&
    nextPart.suffix === "" &&
    part.type === PartType.kSegmentWildcard &&
    part.modifier === Modifier.kNone &&
    part.hasCustomName()
  ) {
    const isGrouped =
      nextPart.type === PartType.kFixed
        ? regexIdentifierPart.test(nextPart.value.slice(0, 1))
        : !nextPart.hasCustomName();
    if (isGrouped) return true;
  }
  return (
    part.prefix === "" &&
    lastPart?.type === PartType.kFixed &&
    prefixes.includes(lastPart.value.at(-1) ?? "\0")
  );
}

function partsToPattern(
  parts: Array<Part>,
  options: Options & ParseOptions,
): string {
  const prefixes = options.prefixes ?? "./";
  const segmentWildcardRegex = `[^${escapeRegexpString(options.delimiter ?? "/#?")}]+?`;
  let result = "";
  for (const [i, part] of parts.entries()) {
    if (part.type === PartType.kFixed) {
      result +=
        part.modifier === Modifier.kNone
          ? escapePatternString(part.value)
          : `{${escapePatternString(part.value)}}${modifierToString(part.modifier)}`;
      continue;
    }
    const isCustomName = part.hasCustomName();
    const lastPart = parts[i - 1];
    const isGrouped = isGroupingNeeded(part, lastPart, parts[i + 1], prefixes);
    if (isGrouped) result += "{";
    result += escapePatternString(part.prefix);
    if (isCustomName) result += `:${part.name}`;
    switch (part.type) {
      case PartType.kRegex: {
        result += `(${part.value})`;
        break;
      }
      case PartType.kSegmentWildcard: {
        if (!isCustomName) result += `(${segmentWildcardRegex})`;
        else if (regexIdentifierPart.test(part.suffix.slice(0, 1)))
          result += "\\";
        break;
      }
      default: {
        result +=
          !isCustomName &&
          (isGrouped ||
            lastPart == null ||
            part.prefix !== "" ||
            lastPart.type === PartType.kFixed ||
            lastPart.modifier !== Modifier.kNone)
            ? "*"
            : `(${kFullWildcardRegex})`;
      }
    }
    result += escapePatternString(part.suffix);
    if (isGrouped) result += "}";
    result += modifierToString(part.modifier);
  }
  return result;
}

function isInit(value: unknown): value is URLPatternInit {
  return typeof value === "object" && value != null;
}

function componentOptions(
  component: URLPatternComponent,
  pattern: string,
  protocol: RegExp | undefined,
  isIgnoringCase: boolean,
): Options & ParseOptions {
  switch (component) {
    case "protocol": {
      return { ...DEFAULT_OPTIONS, encodePart: protocolEncodeCallback };
    }
    case "username": {
      return { ...DEFAULT_OPTIONS, encodePart: usernameEncodeCallback };
    }
    case "password": {
      return { ...DEFAULT_OPTIONS, encodePart: passwordEncodeCallback };
    }
    case "hostname": {
      return {
        ...HOSTNAME_OPTIONS,
        encodePart: isIPv6Hostname(pattern)
          ? ipv6HostnameEncodeCallback
          : hostnameEncodeCallback,
      };
    }
    case "port": {
      return { ...DEFAULT_OPTIONS, encodePart: portEncodeCallback };
    }
    case "pathname": {
      return isSpecialScheme(protocol)
        ? {
            ...PATHNAME_OPTIONS,
            ignoreCase: isIgnoringCase,
            encodePart: standardURLPathnameEncodeCallback,
          }
        : {
            ...DEFAULT_OPTIONS,
            ignoreCase: isIgnoringCase,
            encodePart: pathURLPathnameEncodeCallback,
          };
    }
    case "search": {
      return {
        ...DEFAULT_OPTIONS,
        ignoreCase: isIgnoringCase,
        encodePart: searchEncodeCallback,
      };
    }
    case "hash": {
      return {
        ...DEFAULT_OPTIONS,
        ignoreCase: isIgnoringCase,
        encodePart: hashEncodeCallback,
      };
    }
  }
}

function emptyValues(): URLPatternInit {
  return {
    pathname: "",
    protocol: "",
    username: "",
    password: "",
    hostname: "",
    port: "",
    search: "",
    hash: "",
  };
}

const EMPTY_FIXED_PART = new Part(
  PartType.kFixed,
  "",
  "",
  "",
  "",
  Modifier.kNone,
);

const WILDCARD_ONLY_PART = new Part(
  PartType.kFullWildcard,
  "",
  "",
  "",
  "",
  Modifier.kNone,
);

function comparePart(left: Part, right: Part): number {
  for (const key of [
    "type",
    "modifier",
    "prefix",
    "value",
    "suffix",
  ] as const) {
    if (left[key] < right[key]) return -1;
    if (left[key] !== right[key]) return 1;
  }
  return 0;
}

function comparePartList(left: Array<Part>, right: Array<Part>): number {
  const shorter = Math.min(left.length, right.length);
  for (let i = 0; i < shorter; ++i) {
    const result = comparePart(
      left[i] ?? EMPTY_FIXED_PART,
      right[i] ?? EMPTY_FIXED_PART,
    );
    if (result !== 0) return result;
  }
  if (left.length === right.length) return 0;
  return comparePart(
    left[shorter] ?? EMPTY_FIXED_PART,
    right[shorter] ?? EMPTY_FIXED_PART,
  );
}

export class URLPattern {
  static compareComponent(
    component: URLPatternComponent,
    left: URLPattern,
    right: URLPattern,
  ): number {
    const leftPattern = left.#componentPattern[component] ?? "";
    const rightPattern = right.#componentPattern[component] ?? "";
    if (leftPattern === "" && rightPattern === "") return 0;
    const leftParts = left.#parts[component] ?? [];
    if (rightPattern === "")
      return comparePartList(leftParts, [WILDCARD_ONLY_PART]);
    const rightParts = right.#parts[component] ?? [];
    if (leftPattern === "")
      return comparePartList([WILDCARD_ONLY_PART], rightParts);
    return comparePartList(leftParts, rightParts);
  }

  readonly #regexp: Partial<Components<RegExp>> = {};
  readonly #names: Partial<Components<Array<string | number>>> = {};
  readonly #componentPattern: Partial<Components<string>> = {};
  readonly #parts: Partial<Components<Array<Part>>> = {};
  #hasRegExpGroups = false;

  constructor(
    init: URLPatternInit | string,
    baseURL?: string,
    options?: URLPatternOptions,
  );
  constructor(init: URLPatternInit | string, options?: URLPatternOptions);
  constructor(
    input: URLPatternInit | string = {},
    baseURLOrOptions?: string | URLPatternOptions,
    patternOptions?: URLPatternOptions,
  ) {
    try {
      const baseURL =
        typeof baseURLOrOptions === "string" ? baseURLOrOptions : undefined;
      const options = (typeof baseURLOrOptions === "string"
        ? patternOptions
        : baseURLOrOptions) ?? { ignoreCase: false };
      let init: URLPatternInit;
      if (typeof input === "string") {
        const parser = new Parser(input);
        parser.parse();
        init = parser.result;
        if (baseURL === undefined && typeof init.protocol !== "string")
          throw new TypeError(
            `A base URL must be provided for a relative constructor string.`,
          );
        init.baseURL = baseURL;
      } else {
        if (!isInit(input))
          throw new TypeError(
            `parameter 1 is not of type 'string' and cannot convert to dictionary.`,
          );
        if (baseURL != null && baseURL !== "")
          throw new TypeError(`parameter 1 is not of type 'string'.`);
        init = input;
      }
      const isIgnoringCase = options.ignoreCase === true;
      const pattern = applyInit(
        {
          pathname: DEFAULT_PATTERN,
          protocol: DEFAULT_PATTERN,
          username: DEFAULT_PATTERN,
          password: DEFAULT_PATTERN,
          hostname: DEFAULT_PATTERN,
          port: DEFAULT_PATTERN,
          search: DEFAULT_PATTERN,
          hash: DEFAULT_PATTERN,
        },
        init,
        true,
      );
      if (defaultPortForProtocol(pattern.protocol) === pattern.port)
        pattern.port = "";
      for (const component of COMPONENTS) {
        const value = pattern[component] ?? "";
        const names: Array<string | number> = [];
        this.#names[component] = names;
        const componentOptionsValue = componentOptions(
          component,
          value,
          this.#regexp.protocol,
          isIgnoringCase,
        );
        try {
          const parts = parse(value, componentOptionsValue);
          this.#parts[component] = parts;
          this.#regexp[component] = partsToRegexp(
            parts,
            names,
            componentOptionsValue,
          );
          this.#componentPattern[component] = partsToPattern(
            parts,
            componentOptionsValue,
          );
          this.#hasRegExpGroups ||= parts.some(
            (part) => part.type === PartType.kRegex,
          );
        } catch {
          throw new TypeError(`invalid ${component} pattern '${value}'.`);
        }
      }
    } catch (error) {
      throw new TypeError(
        `Failed to construct 'URLPattern': ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  #match(
    input: string | URLPatternInit,
    baseURL: string | undefined,
  ): URLPatternInit | null {
    if (typeof input !== "string" && baseURL != null && baseURL !== "")
      throw new TypeError(`parameter 1 is not of type 'string'.`);
    try {
      return applyInit(
        emptyValues(),
        typeof input === "object" ? input : extractValues(input, baseURL),
        false,
      );
    } catch {
      return null;
    }
  }

  get [Symbol.toStringTag](): string {
    return "URLPattern";
  }

  test(input: string | URLPatternInit = {}, baseURL?: string): boolean {
    const values = this.#match(input, baseURL);
    if (values == null) return false;
    return COMPONENTS.every(
      (component) =>
        this.#regexp[component]?.exec(values[component] ?? "") != null,
    );
  }

  exec(
    input: string | URLPatternInit = {},
    baseURL?: string,
  ): URLPatternResult | null {
    const values = this.#match(input, baseURL);
    if (values == null) return null;
    const result: Partial<URLPatternResult> = {
      inputs: baseURL != null && baseURL !== "" ? [input, baseURL] : [input],
    };
    for (const component of COMPONENTS) {
      const value = values[component] ?? "";
      const match = this.#regexp[component]?.exec(value);
      if (match == null) return null;
      const groups: Record<string, string | undefined> = {};
      const names = this.#names[component] ?? [];
      for (const [i, name] of names.entries()) groups[name] = match[i + 1];
      result[component] = { input: value, groups };
    }
    return result as URLPatternResult;
  }

  get protocol(): string {
    return this.#componentPattern.protocol ?? "";
  }

  get username(): string {
    return this.#componentPattern.username ?? "";
  }

  get password(): string {
    return this.#componentPattern.password ?? "";
  }

  get hostname(): string {
    return this.#componentPattern.hostname ?? "";
  }

  get port(): string {
    return this.#componentPattern.port ?? "";
  }

  get pathname(): string {
    return this.#componentPattern.pathname ?? "";
  }

  get search(): string {
    return this.#componentPattern.search ?? "";
  }

  get hash(): string {
    return this.#componentPattern.hash ?? "";
  }

  get hasRegExpGroups(): boolean {
    return this.#hasRegExpGroups;
  }
}
