import { nativeHost } from "./renderer.ts";

export type Profile = "android" | "ios";

export function profile(): Profile {
  const host = nativeHost();
  return host?.profile ?? (host?.platform === "ios" ? "ios" : "android");
}
