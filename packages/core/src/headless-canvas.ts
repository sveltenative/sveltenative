import { Buffer } from "node:buffer";
import { binding } from "#binding";
import type { Host } from "./host.ts";

const native = binding as {
  canvasRun: (
    commands: Float64Array,
    strings: Array<string>,
    data: Buffer | null,
  ) => Buffer;
  canvasRead: (id: number) => Buffer | null;
};

export const canvasRun: NonNullable<Host["canvas"]> = (
  commands,
  count,
  strings,
  data,
) => {
  const result = native.canvasRun(
    new Float64Array(commands, 0, count),
    strings,
    data == null ? null : Buffer.from(data),
  );
  return result.buffer.slice(
    result.byteOffset,
    result.byteOffset + result.byteLength,
  ) as ArrayBuffer;
};

export function canvasPixels(id: number): Uint8Array | null {
  return native.canvasRead(id);
}
