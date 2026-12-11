import type { Buffer } from "node:buffer";
import { binding } from "#binding";

interface NodeCodec {
  push: (input: Uint8Array, isFinal: boolean) => Buffer;
}

const native = binding as {
  Codec: new (format: number, isDecoder: boolean) => NodeCodec;
};

export function codec(format: number, isDecoder: boolean): object {
  return new native.Codec(format, isDecoder);
}

export function codecPush(
  handle: object,
  bytes: Uint8Array,
  isFinal: boolean,
): ArrayBuffer {
  const output = (handle as NodeCodec).push(bytes, isFinal);
  return output.buffer.slice(
    output.byteOffset,
    output.byteOffset + output.byteLength,
  ) as ArrayBuffer;
}
