import { callHost, hasHostChannel, onHostEvent } from "./channel.ts";
import { DOMException } from "./events.ts";
import { idl, slotted } from "./idl.ts";

export type Entry = [Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>];
export type StoreOp =
  | { type: "put"; key: Uint8Array; value: Uint8Array }
  | { type: "delete"; key: Uint8Array }
  | { type: "range"; lower: Uint8Array; upper: Uint8Array };
export type Estimate = { usage: number; quota: number };
export type ReadOptions = {
  limit?: number | undefined;
  isReverse?: boolean | undefined;
};
export type Range = [Uint8Array, Uint8Array];
export type DataStore = {
  readRanges: (
    ranges: Array<Range>,
    options?: ReadOptions,
  ) => Promise<Array<Array<Entry>>>;
  read: (
    lower: Uint8Array,
    upper: Uint8Array,
    options?: ReadOptions,
  ) => Promise<Array<Entry>>;
  write: (ops: Array<StoreOp>) => Promise<void>;
  estimate: () => Estimate;
};

const OPS = { put: 0, delete: 1, range: 2 } as const;

function frame(parts: Array<Uint8Array | number>): Uint8Array<ArrayBuffer> {
  let length = 0;
  for (const part of parts)
    length += typeof part === "number" ? 1 : 4 + part.byteLength;
  const out = new Uint8Array(length);
  const view = new DataView(out.buffer);
  let offset = 0;
  for (const part of parts) {
    if (typeof part === "number") {
      out[offset++] = part;
      continue;
    }
    view.setUint32(offset, part.byteLength, true);
    out.set(part, offset + 4);
    offset += 4 + part.byteLength;
  }
  return out;
}

export function encodeWrite(ops: Array<StoreOp>): Uint8Array<ArrayBuffer> {
  const parts: Array<Uint8Array | number> = [];
  for (const op of ops) {
    parts.push(OPS[op.type]);
    if (op.type === "range") parts.push(op.lower, op.upper);
    else parts.push(op.key, op.type === "put" ? op.value : new Uint8Array(0));
  }
  return frame(parts);
}

class Frames {
  private readonly bytes: Uint8Array;
  private readonly view: DataView;
  private offset = 0;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  get isDone(): boolean {
    return this.offset >= this.bytes.byteLength;
  }

  byte(): number {
    return this.bytes[this.offset++] ?? 0;
  }

  take(): Uint8Array<ArrayBuffer> {
    const length = this.view.getUint32(this.offset, true);
    const out = this.bytes.slice(this.offset + 4, this.offset + 4 + length);
    this.offset += 4 + length;
    return out;
  }
}

export function decodeWrite(bytes: Uint8Array): Array<StoreOp> {
  const ops: Array<StoreOp> = [];
  const frames = new Frames(bytes);
  while (!frames.isDone) {
    const type = frames.byte();
    const first = frames.take();
    const second = frames.take();
    if (type === OPS.range)
      ops.push({ type: "range", lower: first, upper: second });
    else if (type === OPS.delete) ops.push({ type: "delete", key: first });
    else ops.push({ type: "put", key: first, value: second });
  }
  return ops;
}

export function encodeEntries(entries: Array<Entry>): Uint8Array<ArrayBuffer> {
  return frame(entries.flat());
}

export function decodeEntries(bytes: Uint8Array): Array<Entry> {
  const entries: Array<Entry> = [];
  const frames = new Frames(bytes);
  while (!frames.isDone) entries.push([frames.take(), frames.take()]);
  return entries;
}

export function splitEntries(entries: Array<Entry>): Array<Array<Entry>> {
  const groups: Array<Array<Entry>> = [[]];
  for (const entry of entries) {
    if (entry[0].byteLength === 0) groups.push([]);
    else groups.at(-1)?.push(entry);
  }
  return groups;
}

export function successor(prefix: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = Uint8Array.from(prefix);
  for (let index = out.length - 1; index >= 0; index--) {
    if ((out[index] ?? 0) < 0xff) {
      out[index] = (out[index] ?? 0) + 1;
      return out.slice(0, index + 1);
    }
  }
  return Uint8Array.of(0xff, 0xff, 0xff, 0xff);
}

type Pending = {
  resolve: (data: ArrayBuffer | null) => void;
  reject: (error: Error) => void;
};

class HostRequests {
  private readonly pending = new Map<number, Pending>();
  private nextId = 0;
  private isListening = false;

  private listen(): void {
    if (this.isListening) return;
    this.isListening = true;
    onHostEvent("store.done", (id, detail, reply) => {
      const waiting = this.pending.get(id);
      if (waiting == null) return;
      this.pending.delete(id);
      if (typeof detail.error === "string")
        waiting.reject(
          new DOMException(
            detail.error,
            detail.quota === true ? "QuotaExceededError" : "UnknownError",
          ),
        );
      else waiting.resolve(reply);
    });
  }

  async send(
    op: string,
    detail: Record<string, unknown>,
    data: Uint8Array<ArrayBuffer>,
  ): Promise<ArrayBuffer | null> {
    this.listen();
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      callHost(op, id, detail, data.buffer);
    });
  }
}

const requests = new HostRequests();

export function hostDataStore(origin: string): DataStore | null {
  if (!hasHostChannel()) return null;
  const readRanges = async (
    ranges: Array<Range>,
    options?: ReadOptions,
  ): Promise<Array<Array<Entry>>> => {
    const reply = await requests.send(
      "store.read",
      { origin, limit: options?.limit, reverse: options?.isReverse === true },
      frame(ranges.flat()),
    );
    return reply == null
      ? ranges.map(() => [])
      : splitEntries(decodeEntries(new Uint8Array(reply)));
  };
  return {
    readRanges,
    read: async (lower, upper, options) => {
      const [entries] = await readRanges([[lower, upper]], options);
      return entries ?? [];
    },
    write: async (ops) => {
      if (ops.length === 0) return;
      await requests.send("store.write", { origin }, encodeWrite(ops));
    },
    estimate: () => {
      const reply = callHost("store.estimate", 0, {
        origin,
      }) as Partial<Estimate> | null;
      return { usage: reply?.usage ?? 0, quota: reply?.quota ?? 0 };
    },
  };
}

const MANAGER = Symbol("StorageManager");
const managers = slotted<DataStore>();

export class StorageManager {
  constructor(token?: symbol, store?: DataStore) {
    if (token !== MANAGER || store == null)
      throw new TypeError(
        "Failed to construct 'StorageManager': Illegal constructor",
      );
    managers.slots.set(this, store);
  }

  async estimate(): Promise<Estimate> {
    return managers.slot(this).estimate();
  }

  async persist(): Promise<boolean> {
    managers.slot(this);
    return true;
  }

  async persisted(): Promise<boolean> {
    managers.slot(this);
    return true;
  }
}

idl(StorageManager);

export function createStorageManager(store: DataStore): StorageManager {
  return new StorageManager(MANAGER, store);
}
