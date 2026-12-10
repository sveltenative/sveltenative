import { vi } from "vitest";
import type { HeadlessData } from "#headless-data";
import type { Host } from "#host";
import { HeadlessWeb } from "#headless-web";
import { createCacheStorage } from "#web/caches";
import { attachChannel } from "#web/channel";
import { structuredClone } from "#web/clone";
import { hostDataStore } from "#web/data-store";
import { Blob, File } from "#web/form-data";
import { createIndexedDB } from "#web/indexeddb";

export type Globals = ReturnType<typeof createIndexedDB>;

export function launch(
  data: HeadlessData,
  latency = 0,
  cacheSize?: number,
): Globals {
  const web = new HeadlessWeb(undefined, data);
  web.storeLatency = latency;
  const host: Host = {
    apply: () => {},
    web: (op, id, json, bytes) => web.call(op, id, json, bytes),
  };
  attachChannel(host);
  web.connect(host);
  const store = hostDataStore("http://localhost");
  if (store == null) throw new Error("no store");
  const globals = createIndexedDB(store, cacheSize);
  for (const [name, value] of Object.entries(globals))
    vi.stubGlobal(name, value);
  vi.stubGlobal("structuredClone", structuredClone);
  vi.stubGlobal("Blob", Blob);
  vi.stubGlobal("File", File);
  vi.stubGlobal("caches", createCacheStorage(store));
  return globals;
}
