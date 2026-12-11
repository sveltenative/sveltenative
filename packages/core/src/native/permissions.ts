export type PermissionState = "granted" | "denied" | "prompt";

export type PermissionDetails = {
  state: PermissionState;
  canAsk: boolean;
  limited: boolean;
  provisional: boolean;
  precise: boolean;
  background: boolean;
};

export type PermissionSource = {
  state: () => Promise<PermissionState>;
  request: (options: Record<string, unknown>) => Promise<PermissionState>;
  details?: () => Promise<PermissionDetails>;
};

export type PermissionControls = {
  state: (name: string, fallback: PermissionState) => PermissionState;
  request: (name: string, fallback: PermissionState) => PermissionState;
  openSettings: () => void;
  changed: ((name: string | null) => void) | null;
};

const sources = new Map<string, PermissionSource>();
const installed: { controls: PermissionControls | null } = { controls: null };
const watchers = new Set<(name: string | null) => void>();

export function registerPermission(
  name: string,
  source: PermissionSource,
): void {
  sources.set(name, source);
}

export function permissionSource(name: string): PermissionSource | null {
  return sources.get(name) ?? null;
}

export function permissionControls(): PermissionControls | null {
  return installed.controls;
}

export function setPermissionControls(next: PermissionControls | null): void {
  installed.controls = next;
  if (next != null) next.changed = permissionsChanged;
}

export function permissionsChanged(name: string | null): void {
  for (const watcher of watchers) watcher(name);
}

export function watchPermissions(watcher: (name: string | null) => void): void {
  watchers.add(watcher);
}

export async function sourceState(
  name: string,
  fallback: PermissionState,
): Promise<PermissionState> {
  const { controls } = installed;
  if (controls != null) return controls.state(name, fallback);
  return (await sources.get(name)?.state()) ?? fallback;
}

export async function sourceRequest(
  name: string,
  fallback: PermissionState,
  options: Record<string, unknown> = {},
): Promise<PermissionState> {
  const { controls } = installed;
  if (controls != null) return controls.request(name, fallback);
  const source = sources.get(name);
  if (source == null) return fallback;
  const state = await source.request(options);
  permissionsChanged(name);
  return state;
}

export async function ensurePermission(name: string): Promise<void> {
  let state = await sourceState(name, "prompt");
  if (state === "prompt") state = await sourceRequest(name, "prompt");
  if (state !== "granted")
    throw new DOMException("Permission denied", "NotAllowedError");
}

export function requiring<Fn extends (...args: Array<never>) => unknown>(
  names: Array<string>,
  fn: Fn,
): Fn {
  if (names.length === 0) return fn;
  return (async (...args: Parameters<Fn>) => {
    for (const name of names) await ensurePermission(name);
    return fn(...args);
  }) as Fn;
}

type Asking = (name: string) => Promise<PermissionState>;

export function registerPermissions(
  descriptor: { permissions: Array<{ name: string }> },
  lookup: (member: string) => unknown,
  fallback: PermissionState,
): void {
  const call = async (
    member: string,
    name: string,
  ): Promise<PermissionState> => {
    const found = lookup(member);
    return typeof found === "function" ? (found as Asking)(name) : fallback;
  };
  for (const { name } of descriptor.permissions)
    registerPermission(name, {
      state: async () => call("permissionState", name),
      request: async () => call("requestPermission", name),
    });
}
