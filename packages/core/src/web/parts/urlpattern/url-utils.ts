import type { Options, ParseOptions } from "./path-to-regex-modified.ts";

export const DEFAULT_OPTIONS: Options & ParseOptions = {
  delimiter: "",
  prefixes: "",
  sensitive: true,
  strict: true,
};

export const HOSTNAME_OPTIONS: Options & ParseOptions = {
  delimiter: ".",
  prefixes: "",
  sensitive: true,
  strict: true,
};

export const PATHNAME_OPTIONS: Options & ParseOptions = {
  delimiter: "/",
  prefixes: "/",
  sensitive: true,
  strict: true,
};

export function isAbsolutePathname(
  pathname: string,
  isPattern: boolean,
): boolean {
  if (pathname.length === 0) return false;
  if (pathname.startsWith("/")) return true;
  if (!isPattern || pathname.length < 2) return false;
  return (
    (pathname.startsWith("\\") || pathname.startsWith("{")) &&
    pathname[1] === "/"
  );
}

function maybeStripPrefix(value: string, prefix: string): string {
  return value.startsWith(prefix) ? value.slice(prefix.length) : value;
}

function maybeStripSuffix(value: string, suffix: string): string {
  return value.endsWith(suffix)
    ? value.slice(0, value.length - suffix.length)
    : value;
}

export function isIPv6Hostname(value: string | undefined): boolean {
  if (value == null || value.length < 2) return false;
  if (value.startsWith("[")) return true;
  return (value.startsWith("\\") || value.startsWith("{")) && value[1] === "[";
}

export const SPECIAL_SCHEMES = ["ftp", "file", "http", "https", "ws", "wss"];

export function isSpecialScheme(protocolRegexp: RegExp | undefined): boolean {
  if (protocolRegexp == null) return true;
  return SPECIAL_SCHEMES.some((scheme) => protocolRegexp.test(scheme));
}

function exampleURL(): URL {
  return new URL("https://example.com");
}

export function canonicalizeHash(hash: string, isPattern: boolean): string {
  const value = maybeStripPrefix(hash, "#");
  if (isPattern || value === "") return value;
  const url = exampleURL();
  url.hash = value;
  return url.hash.slice(1);
}

export function canonicalizeSearch(search: string, isPattern: boolean): string {
  const value = maybeStripPrefix(search, "?");
  if (isPattern || value === "") return value;
  const url = exampleURL();
  url.search = value;
  return url.search.slice(1);
}

export function canonicalizeHostname(
  hostname: string,
  isPattern: boolean,
): string {
  if (isPattern || hostname === "") return hostname;
  return isIPv6Hostname(hostname)
    ? ipv6HostnameEncodeCallback(hostname)
    : hostnameEncodeCallback(hostname);
}

export function canonicalizePassword(
  password: string,
  isPattern: boolean,
): string {
  if (isPattern || password === "") return password;
  return passwordEncodeCallback(password);
}

export function canonicalizeUsername(
  username: string,
  isPattern: boolean,
): string {
  if (isPattern || username === "") return username;
  return usernameEncodeCallback(username);
}

export function canonicalizePathname(
  pathname: string,
  protocol: string | undefined,
  isPattern: boolean,
): string {
  if (isPattern || pathname === "") return pathname;
  if (
    protocol != null &&
    protocol !== "" &&
    !SPECIAL_SCHEMES.includes(protocol)
  )
    return new URL(`${protocol}:${pathname}`).pathname;
  const hasLeadingSlash = pathname.startsWith("/");
  const canonical = new URL(
    hasLeadingSlash ? pathname : `/-${pathname}`,
    "https://example.com",
  ).pathname;
  return hasLeadingSlash ? canonical : canonical.slice(2);
}

export function canonicalizePort(
  port: string,
  protocol: string | undefined,
  isPattern: boolean,
): string {
  const value = defaultPortForProtocol(protocol) === port ? "" : port;
  if (isPattern || value === "") return value;
  return portEncodeCallback(value);
}

export function canonicalizeProtocol(
  protocol: string,
  isPattern: boolean,
): string {
  const value = maybeStripSuffix(protocol, ":");
  if (isPattern || value === "") return value;
  return protocolEncodeCallback(value);
}

export function defaultPortForProtocol(protocol: string | undefined): string {
  switch (protocol) {
    case "ws":
    case "http": {
      return "80";
    }
    case "wss":
    case "https": {
      return "443";
    }
    case "ftp": {
      return "21";
    }
    default: {
      return "";
    }
  }
}

export function protocolEncodeCallback(input: string): string {
  if (input === "") return input;
  if (/^[-+.A-Z0-9]*$/i.test(input)) return input.toLowerCase();
  throw new TypeError(`Invalid protocol '${input}'.`);
}

export function usernameEncodeCallback(input: string): string {
  if (input === "") return input;
  const url = exampleURL();
  url.username = input;
  return url.username;
}

export function passwordEncodeCallback(input: string): string {
  if (input === "") return input;
  const url = exampleURL();
  url.password = input;
  return url.password;
}

export function hostnameEncodeCallback(input: string): string {
  if (input === "") return input;
  const stripped = input.replaceAll(/[\t\n\r]/g, "");
  const end = stripped.search(/[/?#\\]/);
  const value = end === -1 ? stripped : stripped.slice(0, end);
  if (value === "") return value;
  if (/[ #%/:<>?@[\]^\\|]/.test(value))
    throw new TypeError(`Invalid hostname '${value}'`);
  const url = exampleURL();
  url.hostname = value;
  return url.hostname;
}

export function ipv6HostnameEncodeCallback(input: string): string {
  if (input === "") return input;
  if (/[^0-9a-f[\]:]/i.test(input))
    throw new TypeError(`Invalid IPv6 hostname '${input}'`);
  return input.toLowerCase();
}

export function portEncodeCallback(input: string): string {
  if (input === "") return input;
  const digits = /^\d*/.exec(input.replaceAll(/[\t\n\r]/g, ""))?.[0] ?? "";
  if (digits !== "" && Number(digits) <= 65_535) return digits;
  throw new TypeError(`Invalid port '${input}'.`);
}

export function standardURLPathnameEncodeCallback(input: string): string {
  if (input === "") return input;
  const url = exampleURL();
  const hasLeadingSlash = input.startsWith("/");
  url.pathname = hasLeadingSlash ? input : `/-${input}`;
  return hasLeadingSlash ? url.pathname : url.pathname.slice(2);
}

export function pathURLPathnameEncodeCallback(input: string): string {
  if (input === "") return input;
  return new URL(`data:${input}`).pathname;
}

export function searchEncodeCallback(input: string): string {
  if (input === "") return input;
  const url = exampleURL();
  url.search = input;
  return url.search.slice(1);
}

export function hashEncodeCallback(input: string): string {
  if (input === "") return input;
  const url = exampleURL();
  url.hash = input;
  return url.hash.slice(1);
}
