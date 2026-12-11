import type { PermissionDetails, PermissionState } from "./permissions.ts";
import { permissionSource, sourceRequest } from "./permissions.ts";

async function stateOf(name: string): Promise<PermissionState> {
  const source = permissionSource(name);
  if (source != null) return source.state();
  const status = await navigator.permissions.query({
    name,
    userVisibleOnly: true,
  } as PermissionDescriptor);
  return status.state;
}

async function capture(constraints: MediaStreamConstraints): Promise<void> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    const tracks = stream.getTracks();
    for (const track of tracks) track.stop();
  } catch {}
}

const ASKS: Record<string, () => Promise<unknown>> = {
  geolocation: async () =>
    new Promise<void>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        () => {
          resolve();
        },
        () => {
          resolve();
        },
      );
    }),
  camera: async () => capture({ video: true }),
  microphone: async () => capture({ audio: true }),
  notifications: async () => Notification.requestPermission(),
  push: async () => Notification.requestPermission(),
  "persistent-storage": async () => navigator.storage.persist(),
};

export async function permissionDetails(
  name: string,
): Promise<PermissionDetails> {
  const details = await permissionSource(name)?.details?.();
  if (details != null) return details;
  const state = await stateOf(name);
  return {
    state,
    canAsk: state === "prompt",
    limited: false,
    provisional: false,
    precise: state === "granted",
    background: false,
  };
}

export async function requestPermission(
  name: string,
  options: Record<string, unknown> = {},
): Promise<PermissionState> {
  const state = await stateOf(name);
  if (state !== "prompt") return state;
  if (permissionSource(name) != null)
    return sourceRequest(name, state, options);
  await ASKS[name]?.();
  return stateOf(name);
}

export async function openPermissionSettings(): Promise<void> {
  throw new DOMException(
    "a browser has no settings page that a site can open",
    "NotSupportedError",
  );
}
