export const HUB_PATH = "/__sveltenative";
export const CLIENT_PATH = "/__sveltenative/client.js";

export type Platform = "ios" | "android" | "web" | "headless";

export const OPS = [
  "tree",
  "a11y",
  "reader",
  "layout",
  "styles",
  "screenshot",
  "tap",
  "type",
  "scroll",
  "eval",
  "logs",
  "clock",
  "perf",
  "frames",
  "prefer",
  "surfaces",
  "dismiss",
  "select",
  "longpress",
  "goto",
  "back",
  "url",
] as const;

export type Op = (typeof OPS)[number];

export type Device = { name: string; platform: Platform };

export type Log = { level: string; text: string; time: number };

export type Message =
  | { channel: "hello"; role: "device"; device: Device }
  | { channel: "hello"; role: "controller" }
  | { channel: "start"; entry: string; driver: string }
  | { channel: "vite"; payload: unknown }
  | { channel: "devices"; devices?: Array<Device> }
  | {
      channel: "drive";
      id: number;
      op: Op;
      args: Array<string>;
      target?: string;
    }
  | { channel: "result"; id: number; value: unknown }
  | { channel: "result"; id: number; error: string }
  | { channel: "log"; device?: string; log: Log };

export function isOp(name: string): name is Op {
  return (OPS as ReadonlyArray<string>).includes(name);
}
