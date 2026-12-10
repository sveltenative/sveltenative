import type { Host } from "#host";

export type HostDetail = Record<string, unknown>;
type Handler = (
  id: number,
  detail: HostDetail,
  data: ArrayBuffer | null,
) => unknown;

type ChannelHost = Pick<Host, "web" | "webEvent">;

type Channel = {
  handlers: Map<string, Handler>;
  host: ChannelHost | null;
  settle: () => void;
};

const KEY = Symbol.for("sveltenative.channel");

function sharedChannel(): Channel {
  const existing: unknown = Reflect.get(globalThis, KEY);
  if (existing != null) return existing as Channel;
  const created: Channel = {
    handlers: new Map(),
    host: null,
    settle: () => {},
  };
  Reflect.set(globalThis, KEY, created);
  return created;
}

const channel = sharedChannel();
const { handlers } = channel;

function receive(
  op: string,
  id: number,
  json: string,
  data: ArrayBuffer | null,
): string {
  const handler = handlers.get(op);
  if (handler == null) return "";
  const result = handler(
    id,
    json === "" ? {} : (JSON.parse(json) as HostDetail),
    data,
  );
  channel.settle();
  return result == null ? "" : JSON.stringify(result);
}

export function attachChannel(host: ChannelHost): void {
  channel.host = host;
  host.webEvent = receive;
}

export function settleAfterHostEvents(settle: () => void): void {
  channel.settle = settle;
}

export function hasHostChannel(): boolean {
  return channel.host?.web != null;
}

export function callHost(
  op: string,
  id = 0,
  detail: HostDetail = {},
  data: ArrayBuffer | null = null,
): unknown {
  const web = channel.host?.web;
  if (web == null) return null;
  const result = web(op, id, JSON.stringify(detail), data);
  return result === "" ? null : (JSON.parse(result) as unknown);
}

export function onHostEvent(op: string, handler: Handler): void {
  handlers.set(op, handler);
}
