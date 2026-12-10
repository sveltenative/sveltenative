import { parseHost, parseOpaqueHost, percentDecode } from "./host.ts";

type URLRecord = {
  scheme: string;
  username: string;
  password: string;
  host: string | null;
  port: number | null;
  path: Array<string>;
  opaquePath: boolean;
  query: string | null;
  fragment: string | null;
};

type EncodeSet = (code: number) => boolean;

const HEX = "0123456789ABCDEF";

function percentByte(byte: number): string {
  return `%${HEX[byte >> 4] ?? "0"}${HEX[byte & 15] ?? "0"}`;
}

function encode(input: string, isEncoded: EncodeSet, isPlus = false): string {
  let output = "";
  for (const char of input) {
    let code = char.codePointAt(0) ?? 0;
    if (code >= 0xd8_00 && code <= 0xdf_ff) code = 0xff_fd;
    if (code <= 127) {
      if (isPlus && code === 32) output += "+";
      else output += isEncoded(code) ? percentByte(code) : char;
    } else if (code <= 2047) {
      output += percentByte(192 | (code >> 6)) + percentByte(128 | (code & 63));
    } else if (code <= 65_535) {
      output +=
        percentByte(224 | (code >> 12)) +
        percentByte(128 | ((code >> 6) & 63)) +
        percentByte(128 | (code & 63));
    } else {
      output +=
        percentByte(240 | (code >> 18)) +
        percentByte(128 | ((code >> 12) & 63)) +
        percentByte(128 | ((code >> 6) & 63)) +
        percentByte(128 | (code & 63));
    }
  }
  return output;
}

const isC0Control: EncodeSet = (code) => code <= 31 || code > 126;
const isFragment: EncodeSet = (code) =>
  code === 32 ||
  code === 34 ||
  code === 60 ||
  code === 62 ||
  code === 96 ||
  isC0Control(code);
const isQuery: EncodeSet = (code) =>
  code === 32 ||
  code === 34 ||
  code === 35 ||
  code === 39 ||
  code === 60 ||
  code === 62 ||
  isC0Control(code);
const isPath: EncodeSet = (code) =>
  code === 32 ||
  code === 34 ||
  code === 35 ||
  code === 60 ||
  code === 62 ||
  code === 63 ||
  code === 94 ||
  code === 96 ||
  (code >= 123 && code <= 125) ||
  isC0Control(code);
const isUserinfo: EncodeSet = (code) =>
  code === 39 ||
  code === 47 ||
  code === 58 ||
  code === 59 ||
  code === 61 ||
  code === 64 ||
  (code >= 91 && code <= 94) ||
  code === 124 ||
  isPath(code);
const isFormEncoded: EncodeSet = (code) =>
  !/[\w*.-]/u.test(String.fromCharCode(code));

function parseUrlencoded(input: string): Array<[string, string]> {
  const list: Array<[string, string]> = [];
  for (const part of input.split("&")) {
    if (part === "") continue;
    const equals = part.indexOf("=");
    const name = equals === -1 ? part : part.slice(0, equals);
    const value = equals === -1 ? "" : part.slice(equals + 1);
    list.push([percentDecode(name, true), percentDecode(value, true)]);
  }
  return list;
}

function serializeUrlencoded(list: Array<[string, string]>): string {
  return list
    .map(
      ([name, value]) =>
        `${encode(name, isFormEncoded, true)}=${encode(value, isFormEncoded, true)}`,
    )
    .join("&");
}

const SPECIAL_PORTS = new Map<string, number | null>([
  ["ftp", 21],
  ["file", null],
  ["http", 80],
  ["https", 443],
  ["ws", 80],
  ["wss", 443],
]);

function isSpecial(scheme: string): boolean {
  return SPECIAL_PORTS.has(scheme);
}

function defaultPort(scheme: string): number | null {
  return SPECIAL_PORTS.get(scheme) ?? null;
}

const DOUBLE_DOT = new Set([
  "..",
  ".%2e",
  ".%2E",
  "%2e.",
  "%2E.",
  "%2e%2e",
  "%2e%2E",
  "%2E%2e",
  "%2E%2E",
]);
const SINGLE_DOT = new Set([".", "%2e", "%2E"]);

function isAlpha(code: number | undefined): boolean {
  return (
    code != null && ((code >= 65 && code <= 90) || (code >= 97 && code <= 122))
  );
}

type Override =
  | "scheme"
  | "host"
  | "hostname"
  | "port"
  | "pathStart"
  | "query"
  | "fragment";

type State =
  | "schemeStart"
  | "scheme"
  | "noScheme"
  | "specialRelativeOrAuthority"
  | "pathOrAuthority"
  | "relative"
  | "relativeSlash"
  | "specialAuthoritySlashes"
  | "specialAuthorityIgnoreSlashes"
  | "authority"
  | "host"
  | "port"
  | "file"
  | "fileHost"
  | "pathStart"
  | "path"
  | "opaquePath"
  | "query"
  | "fragment";

const FAILURE = 1;
const RETURN = 0;
type Step = State | typeof FAILURE | typeof RETURN;

function emptyRecord(): URLRecord {
  return {
    scheme: "",
    username: "",
    password: "",
    host: null,
    port: null,
    path: [],
    opaquePath: false,
    query: null,
    fragment: null,
  };
}

function trimControls(input: string): string {
  let start = 0;
  let end = input.length;
  while (start < end && input.charCodeAt(start) <= 32) start += 1;
  while (end > start && input.charCodeAt(end - 1) <= 32) end -= 1;
  return input.slice(start, end);
}

class Parser {
  readonly input: Array<string>;
  readonly base: URLRecord | null;
  readonly url: URLRecord;
  readonly override: Override | null;
  pointer = 0;
  buffer = "";
  atSignSeen = false;
  passwordTokenSeen = false;
  portColon: number | undefined;

  constructor(
    input: string,
    base: URLRecord | null,
    url: URLRecord | null,
    override: Override | null,
  ) {
    const trimmed = url == null ? trimControls(input) : input;
    this.input = [...trimmed.replaceAll(/[\t\n\r]/gu, "")];
    this.base = base;
    this.url = url ?? emptyRecord();
    this.override = override;
  }

  get special(): boolean {
    return isSpecial(this.url.scheme);
  }

  at(offset = 0): number | undefined {
    return this.input[this.pointer + offset]?.codePointAt(0);
  }

  isSlash(code: number | undefined): boolean {
    return code === 47 || (this.special && code === 92);
  }

  findPortColon(): number {
    let end = this.pointer;
    while (end < this.input.length) {
      const code = this.input[end]?.codePointAt(0);
      if (code === 35 || code === 63 || this.isSlash(code)) break;
      end += 1;
    }
    let terminator = this.input[this.pointer] === "[" ? end : -1;
    let colon = -1;
    for (let index = this.pointer; index < end; index += 1) {
      if (this.input[index] === "]") terminator = index;
      else if (this.input[index] === ":") colon = index;
    }
    return colon > terminator ? colon : -1;
  }

  run(initial: State): URLRecord | null {
    let state = initial;
    for (; this.pointer <= this.input.length; this.pointer += 1) {
      const next = this.step(state, this.at());
      if (next === FAILURE) return null;
      if (next === RETURN) return this.url;
      state = next;
    }
    return this.url;
  }

  step(state: State, code: number | undefined): Step {
    switch (state) {
      case "schemeStart": {
        return this.schemeStart(code);
      }
      case "scheme": {
        return this.scheme(code);
      }
      case "noScheme": {
        return this.noScheme(code);
      }
      case "specialRelativeOrAuthority": {
        return this.specialRelativeOrAuthority(code);
      }
      case "pathOrAuthority": {
        return this.pathOrAuthority(code);
      }
      case "relative": {
        return this.relative(code);
      }
      case "relativeSlash": {
        return this.relativeSlash(code);
      }
      case "specialAuthoritySlashes": {
        return this.specialAuthoritySlashes(code);
      }
      case "specialAuthorityIgnoreSlashes": {
        return this.specialAuthorityIgnoreSlashes(code);
      }
      case "authority": {
        return this.authority(code);
      }
      case "host": {
        return this.host(code);
      }
      case "port": {
        return this.port(code);
      }
      case "file": {
        return this.file(code);
      }
      case "fileHost": {
        return this.fileHost(code);
      }
      case "pathStart": {
        return this.pathStart(code);
      }
      case "path": {
        return this.path(code);
      }
      case "opaquePath": {
        return this.opaquePath(code);
      }
      case "query": {
        return this.query(code);
      }
      case "fragment": {
        return this.fragment(code);
      }
    }
  }

  schemeStart(code: number | undefined): Step {
    if (isAlpha(code)) {
      this.buffer += String.fromCodePoint(code ?? 0).toLowerCase();
      return "scheme";
    }
    if (this.override != null) return FAILURE;
    this.pointer -= 1;
    return "noScheme";
  }

  scheme(code: number | undefined): Step {
    if (
      code === 43 ||
      code === 45 ||
      code === 46 ||
      isAlpha(code) ||
      (code != null && code >= 48 && code <= 57)
    ) {
      this.buffer += String.fromCodePoint(code ?? 0).toLowerCase();
      return "scheme";
    }
    if (code === 58) {
      const url = this.url;
      if (this.override != null) {
        if (isSpecial(url.scheme) !== isSpecial(this.buffer)) return RETURN;
        if (
          (url.username !== "" || url.password !== "" || url.port != null) &&
          this.buffer === "file"
        )
          return RETURN;
        if (url.scheme === "file" && url.host === "") return RETURN;
      }
      url.scheme = this.buffer;
      if (this.override != null) {
        if (url.port === defaultPort(url.scheme)) url.port = null;
        return RETURN;
      }
      this.buffer = "";
      if (url.scheme === "file") return "file";
      if (this.special && this.base?.scheme === url.scheme)
        return "specialRelativeOrAuthority";
      if (this.special) return "specialAuthoritySlashes";
      if (this.at(1) === 47) {
        this.pointer += 1;
        return "pathOrAuthority";
      }
      url.path = [""];
      url.opaquePath = true;
      return "opaquePath";
    }
    if (this.override != null) return FAILURE;
    this.buffer = "";
    this.pointer = -1;
    return "noScheme";
  }

  noScheme(code: number | undefined): Step {
    const base = this.base;
    if (base == null || (code !== 35 && base.opaquePath)) return FAILURE;
    if (base.opaquePath) {
      this.url.scheme = base.scheme;
      this.url.path = [...base.path];
      this.url.opaquePath = true;
      this.url.query = base.query;
      this.url.fragment = "";
      return "fragment";
    }
    this.pointer -= 1;
    return base.scheme === "file" ? "file" : "relative";
  }

  specialRelativeOrAuthority(code: number | undefined): Step {
    if (code === 47 && this.at(1) === 47) {
      this.pointer += 1;
      return "specialAuthorityIgnoreSlashes";
    }
    this.pointer -= 1;
    return "relative";
  }

  pathOrAuthority(code: number | undefined): Step {
    if (code === 47) return "authority";
    this.pointer -= 1;
    return "path";
  }

  inheritAuthority(base: URLRecord): void {
    this.url.username = base.username;
    this.url.password = base.password;
    this.url.host = base.host;
    this.url.port = base.port;
  }

  relative(code: number | undefined): Step {
    const base = this.base ?? emptyRecord();
    this.url.scheme = base.scheme;
    if (this.isSlash(code)) return "relativeSlash";
    this.inheritAuthority(base);
    this.url.path = [...base.path];
    this.url.query = base.query;
    if (code === 63) {
      this.url.query = "";
      return "query";
    }
    if (code === 35) {
      this.url.fragment = "";
      return "fragment";
    }
    if (code != null) {
      this.url.query = null;
      this.url.path.pop();
      this.pointer -= 1;
      return "path";
    }
    return "relative";
  }

  relativeSlash(code: number | undefined): Step {
    if (this.special && (code === 47 || code === 92))
      return "specialAuthorityIgnoreSlashes";
    if (code === 47) return "authority";
    this.inheritAuthority(this.base ?? emptyRecord());
    this.pointer -= 1;
    return "path";
  }

  specialAuthoritySlashes(code: number | undefined): Step {
    if (code === 47 && this.at(1) === 47) this.pointer += 1;
    else this.pointer -= 1;
    return "specialAuthorityIgnoreSlashes";
  }

  specialAuthorityIgnoreSlashes(code: number | undefined): Step {
    if (code === 47 || code === 92) return "specialAuthorityIgnoreSlashes";
    this.pointer -= 1;
    return "authority";
  }

  authority(code: number | undefined): Step {
    if (code === 64) {
      if (this.atSignSeen) this.buffer = `%40${this.buffer}`;
      this.atSignSeen = true;
      for (const char of this.buffer) {
        if (char === ":" && !this.passwordTokenSeen) {
          this.passwordTokenSeen = true;
          continue;
        }
        const encoded = encode(char, isUserinfo);
        if (this.passwordTokenSeen) this.url.password += encoded;
        else this.url.username += encoded;
      }
      this.buffer = "";
      return "authority";
    }
    if (code == null || code === 35 || code === 63 || this.isSlash(code)) {
      if (this.atSignSeen && this.buffer === "") return FAILURE;
      this.pointer -= [...this.buffer].length + 1;
      this.buffer = "";
      return "host";
    }
    this.buffer += String.fromCodePoint(code);
    return "authority";
  }

  parseHost(text: string): string | null {
    return this.special
      ? parseHost(text)
      : parseOpaqueHost(text, (value) => encode(value, isC0Control));
  }

  host(code: number | undefined): Step {
    this.portColon ??= this.findPortColon();
    if (this.override != null && this.url.scheme === "file") {
      this.pointer -= 1;
      return "fileHost";
    }
    if (code === 58 && this.pointer === this.portColon) {
      if (this.buffer === "" || this.override === "hostname") return FAILURE;
      const host = this.parseHost(this.buffer);
      if (host == null) return FAILURE;
      this.url.host = host;
      this.buffer = "";
      return "port";
    }
    if (code == null || code === 35 || code === 63 || this.isSlash(code)) {
      this.pointer -= 1;
      if (this.special && this.buffer === "") return FAILURE;
      if (
        this.override != null &&
        this.buffer === "" &&
        (this.url.username !== "" ||
          this.url.password !== "" ||
          this.url.port != null)
      )
        return FAILURE;
      const host = this.parseHost(this.buffer);
      if (host == null) return FAILURE;
      this.url.host = host;
      this.buffer = "";
      return this.override == null ? "pathStart" : RETURN;
    }
    this.buffer += String.fromCodePoint(code);
    return "host";
  }

  port(code: number | undefined): Step {
    if (code != null && code >= 48 && code <= 57) {
      this.buffer += String.fromCharCode(code);
      return "port";
    }
    if (
      code == null ||
      code === 35 ||
      code === 63 ||
      this.override != null ||
      this.isSlash(code)
    ) {
      if (this.buffer !== "") {
        const port = Number(this.buffer);
        if (port > 65_535) return FAILURE;
        this.url.port = port === defaultPort(this.url.scheme) ? null : port;
        this.buffer = "";
        if (this.override != null) return RETURN;
      }
      if (this.override != null) return FAILURE;
      this.pointer -= 1;
      return "pathStart";
    }
    return FAILURE;
  }

  file(code: number | undefined): Step {
    const url = this.url;
    const base = this.base?.scheme === "file" ? this.base : null;
    url.scheme = "file";
    url.host = "";
    let slashes = 0;
    while (this.at(slashes) === 47 || this.at(slashes) === 92) slashes += 1;
    if (slashes >= 3) {
      this.pointer += slashes - 2;
      return "pathStart";
    }
    if (slashes === 2) {
      this.pointer += 1;
      return "fileHost";
    }
    if (base == null) {
      if (slashes === 0) this.pointer -= 1;
      return "path";
    }
    url.host = base.host;
    if (slashes === 1) return "path";
    url.path = [...base.path];
    url.query = base.query;
    if (code === 63) {
      url.query = "";
      return "query";
    }
    if (code === 35) {
      url.fragment = "";
      return "fragment";
    }
    if (code != null) {
      url.query = null;
      url.path.pop();
      this.pointer -= 1;
      return "path";
    }
    return "file";
  }

  fileHost(code: number | undefined): Step {
    if (
      code != null &&
      code !== 47 &&
      code !== 92 &&
      code !== 63 &&
      code !== 35 &&
      (this.override !== "host" || this.pointer !== this.portColon)
    ) {
      this.buffer += String.fromCodePoint(code);
      return "fileHost";
    }
    this.pointer -= 1;
    if (this.buffer === "") {
      this.url.host = "";
    } else {
      const host = parseHost(this.buffer);
      if (host == null) return FAILURE;
      this.url.host = host;
      this.buffer = "";
    }
    return this.override == null ? "pathStart" : RETURN;
  }

  pathStart(code: number | undefined): Step {
    if (this.special) {
      if (code !== 47 && code !== 92) this.pointer -= 1;
      return "path";
    }
    if (code === 63 && this.override == null) {
      this.url.query = "";
      return "query";
    }
    if (code === 35 && this.override == null) {
      this.url.fragment = "";
      return "fragment";
    }
    if (code != null) {
      if (code !== 47) this.pointer -= 1;
      return "path";
    }
    if (this.override != null && this.url.host == null) this.url.path.push("");
    return "pathStart";
  }

  path(code: number | undefined): Step {
    if (
      code != null &&
      !this.isSlash(code) &&
      (this.override != null || (code !== 63 && code !== 35))
    ) {
      this.buffer += encode(String.fromCodePoint(code), isPath);
      return "path";
    }
    const url = this.url;
    const hasMore = this.isSlash(code);
    if (DOUBLE_DOT.has(this.buffer)) {
      url.path.pop();
      if (!hasMore) url.path.push("");
    } else if (SINGLE_DOT.has(this.buffer)) {
      if (!hasMore) url.path.push("");
    } else {
      url.path.push(this.buffer);
    }
    this.buffer = "";
    if (code === 63) {
      url.query = "";
      return "query";
    }
    if (code === 35) {
      url.fragment = "";
      return "fragment";
    }
    return "path";
  }

  opaquePath(code: number | undefined): Step {
    if (code === 63) {
      this.url.query = "";
      return "query";
    }
    if (code === 35) {
      this.url.fragment = "";
      return "fragment";
    }
    if (code != null)
      this.url.path[0] += encode(String.fromCodePoint(code), isC0Control);
    return "opaquePath";
  }

  query(code: number | undefined): Step {
    if (code == null) return "query";
    if (code === 35 && this.override == null) {
      this.url.fragment = "";
      return "fragment";
    }
    this.url.query += encode(String.fromCodePoint(code), isQuery);
    return "query";
  }

  fragment(code: number | undefined): Step {
    if (code != null)
      this.url.fragment += encode(String.fromCodePoint(code), isFragment);
    return "fragment";
  }
}

function parseURL(
  input: string,
  base: URLRecord | null = null,
  url: URLRecord | null = null,
  override: Override | null = null,
): URLRecord | null {
  let initial: State = "schemeStart";
  if (override === "hostname") initial = "host";
  else if (override != null && override !== "scheme") initial = override;
  return new Parser(input, base, url, override).run(initial);
}

function serializePath(url: URLRecord): string {
  if (url.opaquePath) return url.path[0] ?? "";
  let output = "";
  for (const segment of url.path) output += `/${segment}`;
  return output;
}

function serializeURL(url: URLRecord): string {
  let output = `${url.scheme}:`;
  if (url.host != null) {
    output += "//";
    if (url.username !== "" || url.password !== "") {
      output += url.username;
      if (url.password !== "") output += `:${url.password}`;
      output += "@";
    }
    output += url.host;
    if (url.port != null) output += `:${url.port}`;
  } else if (!url.opaquePath && url.path.length > 1 && url.path[0] === "") {
    output += "/.";
  }
  output += serializePath(url);
  if (url.query != null) output += `?${url.query}`;
  if (url.fragment != null) output += `#${url.fragment}`;
  return output;
}

function serializeOrigin(url: URLRecord): string {
  switch (url.scheme) {
    case "blob": {
      const inner = parseURL(serializePath(url));
      return inner != null && isSpecial(inner.scheme)
        ? serializeOrigin(inner)
        : "null";
    }
    case "ftp":
    case "http":
    case "https":
    case "ws":
    case "wss": {
      return `${url.scheme}://${url.host ?? ""}${url.port == null ? "" : `:${url.port}`}`;
    }
    case "file": {
      return "file://";
    }
    default: {
      return "null";
    }
  }
}

function canHaveCredentials(url: URLRecord): boolean {
  return url.host != null && url.host !== "" && url.scheme !== "file";
}

function parseBase(base: unknown): URLRecord | null | undefined {
  if (base === undefined) return null;
  return parseURL(String(base)) ?? undefined;
}

const records = new WeakMap<object, URLRecord>();
const queries = new WeakMap<object, URLSearchParams>();
const lists = new WeakMap<object, Array<[string, string]>>();
const owners = new WeakMap<object, URL>();

type Broken = {
  scheme: string;
  userinfo: string;
  host: string;
  port: string;
  rest: string;
};

const broken = new WeakMap<object, Broken>();

function escapeBrokenHost(host: string, isFile: boolean): string {
  const escaped = host.replaceAll(/%(?![\dA-F]{2})/giu, "%25");
  return isFile ? escaped.replaceAll("@", "%40") : escaped;
}

function breakRecord(record: URLRecord, scheme: string): Broken {
  const isFile = scheme === "file";
  let path = serializePath(record);
  let userinfo = "";
  let host = "";
  let port = "";
  if (record.host == null) {
    const slash = path.indexOf("/");
    host = slash === -1 ? path : path.slice(0, slash);
    path = slash === -1 ? "" : path.slice(slash);
  } else {
    if (record.username !== "" || record.password !== "")
      userinfo = `${record.username}${record.password === "" ? "" : `:${record.password}`}@`;
    host = record.host;
    if (record.port != null) port = `:${record.port}`;
  }
  if (isFile) {
    host = `${userinfo}${host}${port}`;
    userinfo = "";
    port = "";
  }
  if (host === "" && userinfo === "")
    return { scheme, userinfo, host, port, rest: "" };
  const query = record.query == null ? "" : `?${record.query}`;
  const fragment = record.fragment == null ? "" : `#${record.fragment}`;
  return {
    scheme,
    userinfo,
    host: escapeBrokenHost(host, isFile),
    port,
    rest: `${path === "" ? "/" : path}${query}${fragment}`,
  };
}

function brokenHref({ scheme, userinfo, host, port, rest }: Broken): string {
  const authority = `${userinfo}${host}${port}`;
  return authority === "" && rest === ""
    ? `${scheme}:`
    : `${scheme}://${authority}${rest}`;
}

function setBroken(url: URL, parts: Broken): void {
  const next = parseURL(brokenHref(parts));
  if (next != null) {
    replaceRecord(url, next);
    return;
  }
  records.set(url, {
    ...emptyRecord(),
    host: "",
    port: parts.port === "" ? null : 0,
    path: [""],
    opaquePath: true,
  });
  broken.set(url, parts);
}

function recordOf(url: object): URLRecord {
  const record = records.get(url);
  if (record == null) throw new TypeError("Illegal invocation");
  return record;
}

function listOf(params: object): Array<[string, string]> {
  const list = lists.get(params);
  if (list == null) throw new TypeError("Illegal invocation");
  return list;
}

function replaceList(
  list: Array<[string, string]>,
  entries: Array<[string, string]>,
): void {
  list.length = 0;
  for (const entry of entries) list.push(entry);
}

function syncSearchParams(url: URL): void {
  const params = queries.get(url);
  if (params != null)
    replaceList(listOf(params), parseUrlencoded(recordOf(url).query ?? ""));
}

function updateOwner(params: URLSearchParams): void {
  const owner = owners.get(params);
  if (owner == null) return;
  const record = recordOf(owner);
  const serialized = serializeUrlencoded(listOf(params));
  record.query = serialized === "" ? null : serialized;
}

function wellFormed(value: unknown): string {
  return String(value).replaceAll(
    /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/gu,
    "�",
  );
}

function replaceRecord(url: URL, record: URLRecord): void {
  records.set(url, record);
  broken.delete(url);
  syncSearchParams(url);
}

export class URL {
  static parse(url: string | URL, base?: string | URL): URL | null {
    try {
      return new URL(url, base);
    } catch {
      return null;
    }
  }

  static canParse(url: string | URL, base?: string | URL): boolean {
    const parsedBase = parseBase(base);
    return (
      parsedBase !== undefined && parseURL(String(url), parsedBase) != null
    );
  }

  constructor(...args: [url?: string | URL, base?: string | URL]) {
    if (args.length === 0)
      throw new TypeError(
        "Failed to construct 'URL': 1 argument required, but only 0 present.",
      );
    const [url, base] = args;
    const parsedBase = parseBase(base);
    const record =
      parsedBase === undefined ? null : parseURL(String(url), parsedBase);
    if (record == null)
      throw new TypeError(`Failed to construct 'URL': Invalid URL`);
    records.set(this, record);
  }

  get href(): string {
    const parts = broken.get(this);
    return parts == null ? serializeURL(recordOf(this)) : brokenHref(parts);
  }

  set href(value: unknown) {
    const record = parseURL(wellFormed(value));
    if (record == null)
      throw new TypeError(
        "Failed to set the 'href' property on 'URL': Invalid URL",
      );
    replaceRecord(this, record);
  }

  get origin(): string {
    return serializeOrigin(recordOf(this));
  }

  get protocol(): string {
    return `${recordOf(this).scheme}:`;
  }

  set protocol(value: unknown) {
    const record = recordOf(this);
    const [scheme = ""] = wellFormed(value).split(":", 1);
    if (!/^[a-z][\d+.a-z-]*$/iu.test(scheme)) return;
    const lower = scheme.toLowerCase();
    const parts = broken.get(this);
    if (parts != null) {
      setBroken(this, { ...parts, scheme: lower });
      return;
    }
    if (isSpecial(record.scheme) || !isSpecial(lower)) {
      parseURL(`${lower}:`, null, record, "scheme");
      return;
    }
    const next = parseURL(
      `${lower}${serializeURL(record).slice(record.scheme.length)}`,
    );
    if (next != null) {
      replaceRecord(this, next);
      return;
    }
    setBroken(this, breakRecord(record, lower));
  }

  get username(): string {
    return recordOf(this).username;
  }

  set username(value: unknown) {
    const record = recordOf(this);
    if (canHaveCredentials(record))
      record.username = encode(wellFormed(value), isUserinfo);
  }

  get password(): string {
    return recordOf(this).password;
  }

  set password(value: unknown) {
    const record = recordOf(this);
    if (canHaveCredentials(record))
      record.password = encode(wellFormed(value), isUserinfo);
  }

  get host(): string {
    const { host, port } = recordOf(this);
    if (host == null) return "";
    return port == null ? host : `${host}:${port}`;
  }

  set host(value: unknown) {
    const parts = broken.get(this);
    if (parts != null) {
      const host = wellFormed(value);
      setBroken(this, {
        ...parts,
        host,
        port: host.includes(":") ? "" : parts.port,
      });
      return;
    }
    const record = recordOf(this);
    if (!record.opaquePath) parseURL(wellFormed(value), null, record, "host");
  }

  get hostname(): string {
    return recordOf(this).host ?? "";
  }

  set hostname(value: unknown) {
    const parts = broken.get(this);
    if (parts != null) {
      setBroken(this, { ...parts, host: wellFormed(value) });
      return;
    }
    const record = recordOf(this);
    if (!record.opaquePath)
      parseURL(wellFormed(value), null, record, "hostname");
  }

  get port(): string {
    const { port } = recordOf(this);
    return port == null ? "" : String(port);
  }

  set port(value: unknown) {
    const record = recordOf(this);
    if (!canHaveCredentials(record)) return;
    const text = wellFormed(value);
    if (text === "") record.port = null;
    else parseURL(text, null, record, "port");
  }

  get pathname(): string {
    return serializePath(recordOf(this));
  }

  set pathname(value: unknown) {
    const record = recordOf(this);
    if (record.opaquePath) return;
    record.path = [];
    parseURL(wellFormed(value), null, record, "pathStart");
  }

  get search(): string {
    const { query } = recordOf(this);
    return query == null || query === "" ? "" : `?${query}`;
  }

  set search(value: unknown) {
    if (broken.has(this)) return;
    const record = recordOf(this);
    const text = wellFormed(value);
    const query = text.startsWith("?") ? text.slice(1) : text;
    record.query = query === "" ? null : "";
    if (query !== "") parseURL(query, null, record, "query");
    const params = queries.get(this);
    if (params != null) replaceList(listOf(params), parseUrlencoded(query));
  }

  get searchParams(): URLSearchParams {
    let params = queries.get(this);
    if (params == null) {
      params = new URLSearchParams(recordOf(this).query ?? "");
      queries.set(this, params);
      owners.set(params, this);
    }
    return params;
  }

  get hash(): string {
    const { fragment } = recordOf(this);
    return fragment == null || fragment === "" ? "" : `#${fragment}`;
  }

  set hash(value: unknown) {
    if (broken.has(this)) return;
    const record = recordOf(this);
    const text = wellFormed(value);
    if (text === "") {
      record.fragment = null;
      return;
    }
    record.fragment = "";
    parseURL(
      text.startsWith("#") ? text.slice(1) : text,
      null,
      record,
      "fragment",
    );
  }

  toJSON(): string {
    return this.href;
  }

  toString(): string {
    return this.href;
  }
}

type IteratorState = {
  list: Array<[string, string]>;
  map: (entry: [string, string]) => unknown;
  index: number;
};

const iterators = new WeakMap<object, IteratorState>();

const ITERATOR_PROTOTYPE = Object.create(
  Object.getPrototypeOf(Object.getPrototypeOf([][Symbol.iterator]())) as object,
  {
    next: {
      value: function next(this: object): IteratorResult<unknown, undefined> {
        const state = iterators.get(this);
        if (state == null) throw new TypeError("Illegal invocation");
        const entry = state.list[state.index];
        if (entry == null) return { value: undefined, done: true };
        state.index += 1;
        return { value: state.map(entry), done: false };
      },
      writable: true,
      enumerable: true,
      configurable: true,
    },
    [Symbol.toStringTag]: {
      value: "URLSearchParams Iterator",
      configurable: true,
    },
  },
) as object;

function iterate<T>(
  params: URLSearchParams,
  map: (entry: [string, string]) => T,
): IterableIterator<T, undefined> {
  const iterator = Object.create(ITERATOR_PROTOTYPE) as IterableIterator<
    T,
    undefined
  >;
  iterators.set(iterator, { list: listOf(params), map, index: 0 });
  return iterator;
}

function isIterable(value: object): value is Iterable<unknown> {
  return (
    typeof (value as Partial<Iterable<unknown>>)[Symbol.iterator] === "function"
  );
}

export class URLSearchParams {
  constructor(init: unknown = "") {
    const list: Array<[string, string]> = [];
    lists.set(this, list);
    if (typeof init !== "object" || init == null) {
      const text = wellFormed(init);
      replaceList(
        list,
        parseUrlencoded(text.startsWith("?") ? text.slice(1) : text),
      );
      return;
    }
    if (isIterable(init)) {
      for (const pair of init) {
        if (typeof pair !== "object" || pair == null || !isIterable(pair))
          throw new TypeError(
            "Failed to construct 'URLSearchParams': The provided value cannot be converted to a sequence.",
          );
        const values = Array.from(pair, wellFormed);
        if (values.length !== 2)
          throw new TypeError(
            "Failed to construct 'URLSearchParams': Sequence initializer must only contain pair elements",
          );
        list.push([values[0] ?? "", values[1] ?? ""]);
      }
      return;
    }
    for (const [key, value] of Object.entries(init)) {
      const name = wellFormed(key);
      const text = wellFormed(value);
      const existing = list.find(([entry]) => entry === name);
      if (existing == null) list.push([name, text]);
      else existing[1] = text;
    }
  }

  get size(): number {
    return listOf(this).length;
  }

  append(name: string, value: string): void {
    listOf(this).push([wellFormed(name), wellFormed(value)]);
    updateOwner(this);
  }

  delete(name: string, value?: string): void {
    const key = wellFormed(name);
    const match = value === undefined ? null : wellFormed(value);
    const list = listOf(this);
    replaceList(
      list,
      list.filter(
        ([entry, entryValue]) =>
          entry !== key || (match != null && entryValue !== match),
      ),
    );
    updateOwner(this);
  }

  get(name: string): string | null {
    const key = wellFormed(name);
    return listOf(this).find(([entry]) => entry === key)?.[1] ?? null;
  }

  getAll(name: string): Array<string> {
    const key = wellFormed(name);
    return listOf(this)
      .filter(([entry]) => entry === key)
      .map(([, value]) => value);
  }

  has(name: string, value?: string): boolean {
    const key = wellFormed(name);
    const match = value === undefined ? null : wellFormed(value);
    return listOf(this).some(
      ([entry, entryValue]) =>
        entry === key && (match == null || entryValue === match),
    );
  }

  set(name: string, value: string): void {
    const key = wellFormed(name);
    const text = wellFormed(value);
    const list = listOf(this);
    const index = list.findIndex(([entry]) => entry === key);
    if (index === -1) {
      list.push([key, text]);
    } else {
      list[index] = [key, text];
      replaceList(
        list,
        list.filter(([entry], position) => position <= index || entry !== key),
      );
    }
    updateOwner(this);
  }

  sort(): void {
    const list = listOf(this);
    replaceList(
      list,
      list.toSorted(([left], [right]) => {
        if (left < right) return -1;
        return left > right ? 1 : 0;
      }),
    );
    updateOwner(this);
  }

  forEach(callback: unknown, thisArg?: unknown): void {
    if (typeof callback !== "function")
      throw new TypeError(
        "Failed to execute 'forEach' on 'URLSearchParams': The callback provided as parameter 1 is not a function.",
      );
    const entries = this.entries();
    for (const [name, value] of entries)
      Reflect.apply(callback, thisArg, [value, name, this]);
  }

  entries(): IterableIterator<[string, string], undefined> {
    return iterate(this, ([name, value]) => [name, value]);
  }

  keys(): IterableIterator<string, undefined> {
    return iterate(this, ([name]) => name);
  }

  values(): IterableIterator<string, undefined> {
    return iterate(this, ([, value]) => value);
  }

  toString(): string {
    return serializeUrlencoded(listOf(this));
  }

  [Symbol.iterator](): IterableIterator<[string, string], undefined> {
    return this.entries();
  }
}

Object.defineProperty(
  URLSearchParams.prototype,
  Symbol.iterator,
  Object.getOwnPropertyDescriptor(URLSearchParams.prototype, "entries") ?? {},
);

for (const [target, name] of [
  [URL.prototype, "URL"],
  [URLSearchParams.prototype, "URLSearchParams"],
] as const)
  Object.defineProperty(target, Symbol.toStringTag, {
    value: name,
    configurable: true,
  });
