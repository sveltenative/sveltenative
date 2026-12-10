import { URL } from "whatwg-url-minimum";
import { define, native } from "./common.ts";
import { sessionBackend, SNStorage, withPropertyAccess } from "./storage.ts";

define(
  "localStorage",
  withPropertyAccess(new SNStorage(native?.storage ?? null)),
);
define(
  "sessionStorage",
  withPropertyAccess(
    new SNStorage(
      sessionBackend(
        new URL(native?.url ?? native?.baseURL ?? "about:blank").origin,
      ),
    ),
  ),
);

if (native?.baseURL != null) {
  const base = new URL(native.baseURL);
  define(
    "location",
    Object.freeze({
      href: base.href,
      origin: base.origin,
      protocol: base.protocol,
      host: base.host,
      hostname: base.hostname,
      port: base.port,
      pathname: base.pathname,
      search: base.search,
      hash: base.hash,
      toString: () => base.href,
    }),
  );
}

const viewport = native?.viewport;
if (viewport != null) {
  for (const [name, index] of [
    ["innerWidth", 0],
    ["innerHeight", 1],
  ] as const) {
    if (!Reflect.has(globalThis, name))
      Object.defineProperty(globalThis, name, {
        get: () => viewport()[index] ?? 0,
        configurable: true,
      });
  }
}
