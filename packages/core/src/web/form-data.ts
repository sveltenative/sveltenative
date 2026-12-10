import { ReadableStream } from "web-streams-polyfill";

type BlobPart = string | ArrayBuffer | ArrayBufferView | Blob;
type FormDataValue = string | File;
type FormEntry = [string, FormDataValue];

const encoder = new TextEncoder();
const contents = new WeakMap<Blob, Uint8Array<ArrayBuffer>>();

export function join(chunks: Array<Uint8Array>): Uint8Array<ArrayBuffer> {
  let length = 0;
  for (const chunk of chunks) length += chunk.byteLength;
  const out = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export function bytesOfView(
  value: ArrayBuffer | ArrayBufferView,
): Uint8Array<ArrayBuffer> {
  return ArrayBuffer.isView(value)
    ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength).slice()
    : new Uint8Array(value).slice();
}

export function isBufferSource(
  value: unknown,
): value is ArrayBuffer | ArrayBufferView {
  return (
    ArrayBuffer.isView(value) ||
    Object.prototype.toString.call(value) === "[object ArrayBuffer]"
  );
}

export function blobBytes(blob: Blob): Uint8Array<ArrayBuffer> {
  return contents.get(blob) ?? new Uint8Array(0);
}

function partBytes(part: BlobPart): Uint8Array {
  if (part instanceof Blob) return blobBytes(part);
  if (isBufferSource(part)) return bytesOfView(part);
  return encoder.encode(part);
}

export class Blob {
  readonly type: string;

  constructor(parts: Iterable<BlobPart> = [], options: { type?: string } = {}) {
    const chunks: Array<Uint8Array> = Array.from(parts, (part) =>
      partBytes(part),
    );
    contents.set(this, join(chunks));
    const type = options.type ?? "";
    this.type = [...type].every(
      (character) => character >= " " && character <= "~",
    )
      ? type.toLowerCase()
      : "";
  }

  get size(): number {
    return blobBytes(this).byteLength;
  }

  slice(start?: number, end?: number, type?: string): Blob {
    const blob = new Blob([], type == null ? {} : { type });
    contents.set(blob, blobBytes(this).slice(start, end));
    return blob;
  }

  async arrayBuffer(): Promise<ArrayBuffer> {
    return new Uint8Array(blobBytes(this)).buffer;
  }

  async bytes(): Promise<Uint8Array<ArrayBuffer>> {
    return new Uint8Array(blobBytes(this));
  }

  async text(): Promise<string> {
    return new TextDecoder().decode(blobBytes(this));
  }

  stream(): ReadableStream<Uint8Array> {
    const bytes = blobBytes(this);
    return new ReadableStream({
      start(controller) {
        if (bytes.byteLength > 0) controller.enqueue(new Uint8Array(bytes));
        controller.close();
      },
    });
  }

  get [Symbol.toStringTag](): string {
    return "Blob";
  }
}

export class File extends Blob {
  readonly name: string;
  readonly lastModified: number;

  constructor(
    parts: Iterable<BlobPart>,
    name: string,
    options: { type?: string; lastModified?: number } = {},
  ) {
    super(parts, options);
    this.name = name;
    this.lastModified = options.lastModified ?? Date.now();
  }

  override get [Symbol.toStringTag](): string {
    return "File";
  }
}

export class FileList {
  readonly length: number;
  [index: number]: File;

  constructor(files: Array<File> = []) {
    this.length = files.length;
    for (const [index, file] of files.entries())
      Object.defineProperty(this, index, { value: file, enumerable: true });
  }

  item(index: number): File | null {
    return this[index] ?? null;
  }

  *[Symbol.iterator](): IterableIterator<File> {
    for (let index = 0; index < this.length; index++) {
      const file = this[index];
      if (file != null) yield file;
    }
  }

  get [Symbol.toStringTag](): string {
    return "FileList";
  }
}

function entry(name: unknown, value: unknown, filename?: unknown): FormEntry {
  const key = String(name);
  if (!(value instanceof Blob)) {
    if (filename !== undefined)
      throw new TypeError(
        "Failed to execute 'append' on 'FormData': parameter 2 is not of type 'Blob'.",
      );
    return [key, String(value)];
  }
  if (filename === undefined && value instanceof File) return [key, value];
  return [
    key,
    new File(
      [value],
      filename === undefined
        ? value instanceof File
          ? value.name
          : "blob"
        : String(filename),
      value instanceof File
        ? { type: value.type, lastModified: value.lastModified }
        : { type: value.type },
    ),
  ];
}

export const FORM_ENTRIES = Symbol("formEntries");
export const FORM_DATA = Symbol("formData");

function isForm(
  value: unknown,
): value is {
  [FORM_ENTRIES]: (submitter: unknown) => Array<FormEntry>;
  [FORM_DATA]: (formData: object) => void;
} {
  return (
    typeof value === "object" &&
    value != null &&
    typeof Reflect.get(value, FORM_ENTRIES) === "function" &&
    typeof Reflect.get(value, FORM_DATA) === "function"
  );
}

export class FormData {
  private readonly list: Array<FormEntry> = [];

  constructor(form?: unknown, submitter?: unknown) {
    if (form === undefined) return;
    if (!isForm(form))
      throw new TypeError(
        "Failed to construct 'FormData': parameter 1 is not of type 'HTMLFormElement'.",
      );
    this.list.push(...form[FORM_ENTRIES](submitter ?? null));
    form[FORM_DATA](this);
  }

  append(name: string, value: string | Blob, filename?: string): void {
    this.list.push(entry(name, value, filename));
  }

  set(name: string, value: string | Blob, filename?: string): void {
    const next = entry(name, value, filename);
    const index = this.list.findIndex(([key]) => key === next[0]);
    if (index === -1) {
      this.list.push(next);
      return;
    }
    this.delete(next[0]);
    this.list.splice(index, 0, next);
  }

  get(name: string): FormDataValue | null {
    return this.list.find(([key]) => key === name)?.[1] ?? null;
  }

  getAll(name: string): Array<FormDataValue> {
    const values: Array<FormDataValue> = [];
    for (const [key, value] of this.list) if (key === name) values.push(value);
    return values;
  }

  has(name: string): boolean {
    return this.list.some(([key]) => key === name);
  }

  delete(name: string): void {
    const kept = this.list.filter(([key]) => key !== name);
    this.list.splice(0, this.list.length, ...kept);
  }

  forEach(
    callback: (value: FormDataValue, name: string, form: FormData) => void,
    thisArg?: unknown,
  ): void {
    for (const [name, value] of this.list)
      callback.call(thisArg, value, name, this);
  }

  *entries(): IterableIterator<FormEntry> {
    for (const [name, value] of this.list) yield [name, value];
  }

  *keys(): IterableIterator<string> {
    for (const [name] of this.list) yield name;
  }

  *values(): IterableIterator<FormDataValue> {
    for (const [, value] of this.list) yield value;
  }

  [Symbol.iterator](): IterableIterator<FormEntry> {
    return this.entries();
  }

  get [Symbol.toStringTag](): string {
    return "FormData";
  }
}

const BOUNDARY =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

function crlf(text: string): string {
  return text.replaceAll(/\r\n|\r|\n/g, "\r\n");
}

function quoted(text: string): string {
  return text
    .replaceAll("\n", "%0A")
    .replaceAll("\r", "%0D")
    .replaceAll('"', "%22");
}

export function encodeMultipart(form: FormData): {
  bytes: Uint8Array<ArrayBuffer>;
  type: string;
} {
  let boundary = "----WebKitFormBoundary";
  for (let index = 0; index < 16; index++)
    boundary += BOUNDARY[Math.floor(Math.random() * BOUNDARY.length)];
  const chunks: Array<Uint8Array> = [];
  for (const [name, value] of form) {
    const head = `--${boundary}\r\nContent-Disposition: form-data; name="${quoted(crlf(name))}"`;
    if (typeof value === "string") {
      chunks.push(encoder.encode(`${head}\r\n\r\n${crlf(value)}\r\n`));
      continue;
    }
    const type = value.type === "" ? "application/octet-stream" : value.type;
    chunks.push(
      encoder.encode(
        `${head}; filename="${quoted(value.name)}"\r\nContent-Type: ${type}\r\n\r\n`,
      ),
      blobBytes(value),
      encoder.encode("\r\n"),
    );
  }
  chunks.push(encoder.encode(`--${boundary}--\r\n`));
  return {
    bytes: join(chunks),
    type: `multipart/form-data; boundary=${boundary}`,
  };
}
