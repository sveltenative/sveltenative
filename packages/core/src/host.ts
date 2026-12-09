import type { Backend } from "./renderer.ts";

export type HostEnv = {
  dark?: boolean;
  fontScale?: number;
  width?: number;
  height?: number;
};

export type Host = Backend & {
  platform?: string;
  name?: string;
  reload?: () => void;
  dispatch?: (id: number, type: string) => boolean;
  layout?: () => Array<number>;
  computed?: (id: number, property: string) => string | null;
  screenshot?: () => string;
  tap?: (x: number, y: number) => void;
  setEnv?: (env: HostEnv) => void;
  send?: (text: string) => void;
  receive?: (text: string) => void;
};

export function host(): Host {
  const found = (globalThis as typeof globalThis & { __sveltenative?: Host })
    .__sveltenative;
  if (found == null)
    throw new Error("no native host: globalThis.__sveltenative is missing");
  return found;
}
