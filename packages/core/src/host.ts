import type { Backend } from "./renderer.ts";

export type HostEnv = {
  dark?: boolean;
  fontScale?: number;
  width?: number;
  height?: number;
};

export type HostStorage = {
  load: () => string;
  set: (key: string, value: string | null) => void;
  clear: () => void;
};

export type Host = Backend & {
  platform?: string;
  name?: string;
  reload?: () => void;
  storage?: HostStorage;
  randomBytes?: (length: number) => ArrayBuffer;
  focus?: (id: number) => void;
  blur?: (id: number) => void;
  scrollTo?: (id: number, x: number, y: number) => void;
  type?: (id: number, text: string) => void;
  scrollBy?: (id: number, dx: number, dy: number) => void;
  dispatch?: (id: number, type: string) => boolean;
  input?: (id: number, value: string) => string;
  key?: (id: number, key: string) => boolean;
  focused?: (id: number) => void;
  scrolled?: (id: number, x: number, y: number) => void;
  layout?: () => Array<number>;
  computed?: (id: number, property: string) => string | null;
  query?: (scope: number, selector: string) => Array<number> | null;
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
