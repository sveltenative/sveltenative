import type { Blob } from "./form-data.ts";
import {
  dispatch,
  DOMException,
  EventTarget,
  ProgressEvent,
  trust,
  withEventHandlers,
} from "./events.ts";
import { blobBytes } from "./form-data.ts";
import { idl, slotted } from "./idl.ts";

type Format = "ArrayBuffer" | "BinaryString" | "Text" | "DataURL";
type ReaderState = {
  readyState: number;
  result: string | ArrayBuffer | null;
  read: number;
};

const EMPTY = 0;
const LOADING = 1;
const DONE = 2;
const BOMS: Array<[Array<number>, string]> = [
  [[0xef, 0xbb, 0xbf], "utf8"],
  [[0xfe, 0xff], "utf-16be"],
  [[0xff, 0xfe], "utf-16le"],
];

const readers = slotted<ReaderState>();

function decoderFor(bytes: Uint8Array, label: unknown): TextDecoder {
  for (const [bom, encoding] of BOMS)
    if (bom.every((byte, index) => bytes[index] === byte))
      return new TextDecoder(encoding);
  if (label != null)
    try {
      return new TextDecoder(String(label));
    } catch {
      return new TextDecoder();
    }
  return new TextDecoder();
}

function binaryString(bytes: Uint8Array): string {
  let text = "";
  for (let start = 0; start < bytes.length; start += 0x80_00)
    text += String.fromCodePoint(...bytes.subarray(start, start + 0x80_00));
  return text;
}

function resultOf(
  format: Format,
  blob: Blob,
  bytes: Uint8Array,
  label: unknown,
): string | ArrayBuffer {
  switch (format) {
    case "ArrayBuffer": {
      return new Uint8Array(bytes).buffer;
    }
    case "BinaryString": {
      return binaryString(bytes);
    }
    case "Text": {
      return decoderFor(bytes, label).decode(bytes);
    }
    case "DataURL": {
      const type = blob.type === "" ? "application/octet-stream" : blob.type;
      return `data:${type};base64,${btoa(binaryString(bytes))}`;
    }
  }
}

function isBlob(value: unknown): value is Blob {
  return value instanceof globalThis.Blob;
}

function blobArgument(
  args: Array<unknown>,
  method: string,
  owner = "FileReader",
): Blob {
  const context = `Failed to execute '${method}' on '${owner}': `;
  if (args.length === 0)
    throw new TypeError(`${context}1 argument required, but only 0 present.`);
  const [blob] = args;
  if (!isBlob(blob))
    throw new TypeError(`${context}parameter 1 is not of type 'Blob'.`);
  return blob;
}

function fire(
  reader: FileReader,
  type: string,
  loaded: number,
  total: number,
): void {
  const event = new ProgressEvent(type, {
    lengthComputable: true,
    loaded,
    total,
  });
  trust(event);
  dispatch(reader, event);
}

function task(run: () => void): void {
  setTimeout(run, 0);
}

export class FileReader extends EventTarget {
  declare static readonly EMPTY: number;
  declare static readonly LOADING: number;
  declare static readonly DONE: number;
  declare readonly EMPTY: number;
  declare readonly LOADING: number;
  declare readonly DONE: number;

  constructor() {
    super();
    readers.slots.set(this, { readyState: EMPTY, result: null, read: 0 });
  }

  #start(format: Format, blob: Blob, label: unknown): void {
    const state = readers.slot(this);
    if (state.readyState === LOADING)
      throw new DOMException(
        `Failed to execute 'readAs${format}' on 'FileReader': The object is already busy reading Blobs.`,
        "InvalidStateError",
      );
    state.readyState = LOADING;
    state.result = null;
    state.read += 1;
    const read = state.read;
    const total = blob.size;
    const isCurrent = (): boolean => state.read === read;
    const bytes = blob.arrayBuffer();
    task(() => {
      if (!isCurrent()) return;
      fire(this, "loadstart", 0, total);
      void bytes.then((buffer) => {
        task(() => {
          if (!isCurrent()) return;
          if (total > 0) fire(this, "progress", total, total);
          if (!isCurrent()) return;
          state.result = resultOf(format, blob, new Uint8Array(buffer), label);
          state.readyState = DONE;
          fire(this, "load", total, total);
          if (state.readyState !== LOADING) fire(this, "loadend", total, total);
        });
      });
    });
  }
  get readyState(): number {
    return readers.slot(this).readyState;
  }

  get result(): string | ArrayBuffer | null {
    return readers.slot(this).result;
  }

  get error(): DOMException | null {
    readers.slot(this);
    return null;
  }

  readAsArrayBuffer(...args: [blob?: Blob]): void {
    this.#start("ArrayBuffer", blobArgument(args, "readAsArrayBuffer"), null);
  }

  readAsBinaryString(...args: [blob?: Blob]): void {
    this.#start("BinaryString", blobArgument(args, "readAsBinaryString"), null);
  }

  readAsText(...args: [blob?: Blob, encoding?: string]): void {
    this.#start("Text", blobArgument(args, "readAsText"), args[1]);
  }

  readAsDataURL(...args: [blob?: Blob]): void {
    this.#start("DataURL", blobArgument(args, "readAsDataURL"), null);
  }

  abort(): void {
    const state = readers.slot(this);
    if (state.readyState === EMPTY || state.readyState === DONE) {
      state.result = null;
      return;
    }
    state.readyState = DONE;
    state.result = null;
    state.read += 1;
    fire(this, "abort", 0, 0);
    if (state.readyState !== LOADING) fire(this, "loadend", 0, 0);
  }
}

withEventHandlers(FileReader, [
  "loadstart",
  "progress",
  "load",
  "abort",
  "error",
  "loadend",
]);
idl(FileReader, { EMPTY, LOADING, DONE });

export class FileReaderSync {
  readAsArrayBuffer(...args: [blob?: Blob]): ArrayBuffer {
    const blob = blobArgument(args, "readAsArrayBuffer", "FileReaderSync");
    return resultOf("ArrayBuffer", blob, blobBytes(blob), null) as ArrayBuffer;
  }

  readAsBinaryString(...args: [blob?: Blob]): string {
    const blob = blobArgument(args, "readAsBinaryString", "FileReaderSync");
    return resultOf("BinaryString", blob, blobBytes(blob), null) as string;
  }

  readAsText(...args: [blob?: Blob, encoding?: string]): string {
    const blob = blobArgument(args, "readAsText", "FileReaderSync");
    return resultOf("Text", blob, blobBytes(blob), args[1]) as string;
  }

  readAsDataURL(...args: [blob?: Blob]): string {
    const blob = blobArgument(args, "readAsDataURL", "FileReaderSync");
    return resultOf("DataURL", blob, blobBytes(blob), null) as string;
  }
}

idl(FileReaderSync);
