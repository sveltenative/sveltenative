import { DOMException, Event, EventTarget } from "./events.ts";
import { Blob, blobBytes, File } from "./form-data.ts";

type Tree = null | boolean | number | string | Array<Tree>;
type View = ArrayBufferView & { length?: number };
type ViewConstructor = new (
  buffer: ArrayBuffer,
  byteOffset: number,
  length: number,
) => ArrayBufferView;

export type Cloned = {
  json: string;
  data: ArrayBuffer | null;
  ports: Array<number>;
};

export type PortHooks = {
  idOf: (value: object) => number | null;
  detach: (value: object) => void;
  create: (id: number) => object;
};

const UNDEFINED = 0;
const NUMBER = 1;
const BIGINT = 2;
const REFERENCE = 3;
const OBJECT = 4;
const ARRAY = 5;
const HOLE = 6;
const DATE = 7;
const REGEXP = 8;
const MAP = 9;
const SET = 10;
const BUFFER = 11;
const VIEW = 12;
const ERROR = 13;
const WRAPPER = 14;
const PORT = 15;
const BLOB = 16;
const EXCEPTION = 17;

const VIEWS: Record<string, ViewConstructor> = {
  Int8Array,
  Uint8Array,
  Uint8ClampedArray,
  Int16Array,
  Uint16Array,
  Int32Array,
  Uint32Array,
  Float32Array,
  Float64Array,
  BigInt64Array,
  BigUint64Array,
  DataView,
};
const ERRORS: Record<string, ErrorConstructor> = {
  Error,
  EvalError,
  RangeError,
  ReferenceError,
  SyntaxError,
  TypeError,
  URIError,
};

const registry: { hooks: PortHooks | null } = { hooks: null };

export function setPortHooks(next: PortHooks): void {
  registry.hooks = next;
}

function tagOf(value: object): string {
  return Object.prototype.toString.call(value).slice(8, -1);
}

function describe(value: unknown): string {
  if (typeof value === "function" || typeof value === "symbol")
    return String(value);
  const constructor = (value as { constructor?: { name?: unknown } })
    .constructor;
  return `#<${typeof constructor?.name === "string" ? constructor.name : "Object"}>`;
}

function isDetached(buffer: ArrayBuffer): boolean {
  const detached: unknown = Reflect.get(buffer, "detached");
  return detached === true;
}

function detach(buffer: ArrayBuffer): void {
  const transfer: unknown = Reflect.get(buffer, "transfer");
  if (typeof transfer === "function") Reflect.apply(transfer, buffer, []);
}

function isIterable(value: object): boolean {
  return typeof Reflect.get(value, Symbol.iterator) === "function";
}

class Writer {
  private readonly objects = new Map<object, number>();
  private readonly buffers: Array<Uint8Array> = [];
  private readonly ports = new Map<object, number>();
  private readonly prefix: string;
  readonly portIds: Array<number> = [];

  constructor(prefix: string, ports: Array<object>) {
    this.prefix = prefix;
    for (const port of ports) {
      this.ports.set(port, this.portIds.length);
      this.portIds.push(registry.hooks?.idOf(port) ?? 0);
    }
  }

  private fail(value: unknown): never {
    throw new DOMException(
      `${this.prefix}${describe(value)} could not be cloned.`,
      "DataCloneError",
    );
  }

  private object(value: object): Tree {
    const seen = this.objects.get(value);
    if (seen != null) return [REFERENCE, seen];
    if (this.ports.has(value)) {
      this.objects.set(value, this.objects.size);
      return [PORT, this.ports.get(value) ?? 0];
    }
    if (registry.hooks?.idOf(value) != null)
      throw new DOMException(
        `${this.prefix}A MessagePort could not be cloned because it was not transferred.`,
        "DataCloneError",
      );
    if (
      value instanceof EventTarget ||
      value instanceof Event ||
      value instanceof Promise
    )
      this.fail(value);
    this.objects.set(value, this.objects.size);
    return this.tagged(value, tagOf(value));
  }

  private tagged(value: object, tag: string): Tree {
    switch (tag) {
      case "Object": {
        const out: Array<Tree> = [OBJECT];
        for (const key of Object.keys(value))
          out.push(key, this.write(Reflect.get(value, key)));
        return out;
      }
      case "Array": {
        const array = value as Array<unknown>;
        const out: Array<Tree> = [ARRAY, array.length];
        for (let index = 0; index < array.length; index++)
          out.push(
            Object.hasOwn(array, index) ? this.write(array[index]) : [HOLE],
          );
        return out;
      }
      case "Date": {
        return [DATE, (value as Date).getTime()];
      }
      case "RegExp": {
        const regexp = value as RegExp;
        return [REGEXP, regexp.source, regexp.flags];
      }
      case "Map": {
        const out: Array<Tree> = [MAP];
        for (const [key, item] of value as Map<unknown, unknown>)
          out.push(this.write(key), this.write(item));
        return out;
      }
      case "Set": {
        const out: Array<Tree> = [SET];
        for (const item of value as Set<unknown>) out.push(this.write(item));
        return out;
      }
      case "ArrayBuffer": {
        const buffer = value as ArrayBuffer;
        if (isDetached(buffer))
          throw new DOMException(
            `${this.prefix}An ArrayBuffer is detached and could not be cloned.`,
            "DataCloneError",
          );
        this.buffers.push(new Uint8Array(buffer));
        return [BUFFER, this.buffers.length - 1];
      }
      case "Boolean":
      case "Number":
      case "String":
      case "BigInt": {
        return [WRAPPER, tag, this.write(value.valueOf())];
      }
      case "Blob":
      case "File": {
        return this.blob(value as Blob);
      }
      default: {
        return this.rest(value, tag);
      }
    }
  }

  private rest(value: object, tag: string): Tree {
    if (value instanceof DOMException)
      return [EXCEPTION, value.name, value.message];
    if (tag === "Error") {
      const error = value as Error;
      const name = Object.hasOwn(ERRORS, error.name) ? error.name : "Error";
      const out: Array<Tree> = [
        ERROR,
        name,
        error.message,
        typeof error.stack === "string" ? error.stack : null,
      ];
      if ("cause" in error) out.push(this.write(error.cause));
      return out;
    }
    const view = VIEWS[tag];
    if (view != null && ArrayBuffer.isView(value)) {
      const item = value as View;
      return [
        VIEW,
        tag,
        this.write(item.buffer),
        item.byteOffset,
        item.length ?? item.byteLength,
      ];
    }
    return this.fail(value);
  }

  private blob(blob: Blob): Tree {
    this.buffers.push(blobBytes(blob));
    const index = this.buffers.length - 1;
    return blob instanceof File
      ? [BLOB, index, blob.type, blob.name, blob.lastModified]
      : [BLOB, index, blob.type];
  }

  write(value: unknown): Tree {
    switch (typeof value) {
      case "string":
      case "boolean": {
        return value;
      }
      case "number": {
        if (Number.isFinite(value) && !Object.is(value, -0)) return value;
        return [NUMBER, Object.is(value, -0) ? "-0" : String(value)];
      }
      case "undefined": {
        return [UNDEFINED];
      }
      case "bigint": {
        return [BIGINT, value.toString()];
      }
      case "object": {
        return value === null ? null : this.object(value);
      }
      default: {
        return this.fail(value);
      }
    }
  }

  finish(tree: Tree): Cloned {
    let length = 0;
    const sizes: Array<number> = [];
    for (const buffer of this.buffers) {
      sizes.push(buffer.byteLength);
      length += buffer.byteLength;
    }
    let data: ArrayBuffer | null = null;
    if (this.buffers.length > 0) {
      const bytes = new Uint8Array(length);
      let offset = 0;
      for (const buffer of this.buffers) {
        bytes.set(buffer, offset);
        offset += buffer.byteLength;
      }
      data = bytes.buffer;
    }
    return { json: JSON.stringify([tree, sizes]), data, ports: this.portIds };
  }
}

function cloneError(prefix: string, message: string): never {
  throw new DOMException(`${prefix}${message}`, "DataCloneError");
}

function bufferAt(
  item: unknown,
  buffers: Array<ArrayBuffer>,
  index: number,
  prefix: string,
): ArrayBuffer {
  if (
    typeof item !== "object" ||
    item === null ||
    tagOf(item) !== "ArrayBuffer"
  )
    throw new TypeError(
      `${prefix}Value at index ${index} does not have a transferable type.`,
    );
  const buffer = item as ArrayBuffer;
  if (buffers.includes(buffer))
    cloneError(
      prefix,
      `ArrayBuffer at index ${index} is a duplicate of an earlier ArrayBuffer.`,
    );
  if (isDetached(buffer))
    cloneError(prefix, `ArrayBuffer at index ${index} is already detached.`);
  return buffer;
}

function split(
  transfer: Iterable<unknown>,
  prefix: string,
): { buffers: Array<ArrayBuffer>; ports: Array<object> } {
  const buffers: Array<ArrayBuffer> = [];
  const ports: Array<object> = [];
  let index = 0;
  for (const item of transfer) {
    const id =
      typeof item === "object" && item !== null
        ? registry.hooks?.idOf(item)
        : null;
    if (id != null) {
      if (id === -1)
        cloneError(prefix, `Port at index ${index} is already neutered.`);
      if (ports.includes(item as object))
        cloneError(
          prefix,
          `Message port at index ${index} is a duplicate of an earlier port.`,
        );
      ports.push(item as object);
    } else {
      buffers.push(bufferAt(item, buffers, index, prefix));
    }
    index++;
  }
  return { buffers, ports };
}

export function transferList(options: unknown, prefix: string): Array<unknown> {
  if (options == null) return [];
  if (typeof options !== "object")
    throw new TypeError(
      `${prefix}The provided value cannot be converted to a sequence.`,
    );
  if (isIterable(options)) return [...(options as Iterable<unknown>)];
  const transfer = (options as { transfer?: unknown }).transfer;
  if (transfer == null) return [];
  if (typeof transfer !== "object" || !isIterable(transfer))
    throw new TypeError(
      `${prefix}Failed to read the 'transfer' property from 'StructuredSerializeOptions': The provided value cannot be converted to a sequence.`,
    );
  return [...(transfer as Iterable<unknown>)];
}

export function serialize(
  value: unknown,
  transfer: Array<unknown>,
  prefix: string,
  source: object | null = null,
): Cloned {
  const { buffers, ports } = split(transfer, prefix);
  if (source != null) {
    const index = ports.indexOf(source);
    if (index !== -1)
      throw new DOMException(
        `${prefix}Port at index ${index} contains the source port.`,
        "DataCloneError",
      );
  }
  const writer = new Writer(prefix, ports);
  const cloned = writer.finish(writer.write(value));
  for (const buffer of buffers) detach(buffer);
  for (const port of ports) registry.hooks?.detach(port);
  return cloned;
}

class Reader {
  private readonly objects: Array<unknown> = [];
  private readonly buffers: Array<ArrayBuffer> = [];
  private readonly ports: Array<object>;

  constructor(
    sizes: Array<number>,
    data: ArrayBuffer | null,
    ports: Array<object>,
  ) {
    this.ports = ports;
    let offset = 0;
    for (const size of sizes) {
      this.buffers.push(
        data == null ? new ArrayBuffer(0) : data.slice(offset, offset + size),
      );
      offset += size;
    }
  }

  private keep<T>(value: T): T {
    this.objects.push(value);
    return value;
  }

  private special(tree: Array<Tree>, tag: number): unknown {
    switch (tag) {
      case DATE: {
        return this.keep(new Date(Number(tree[1])));
      }
      case REGEXP: {
        return this.keep(new RegExp(String(tree[1]), String(tree[2])));
      }
      case MAP: {
        const out = this.keep(new Map<unknown, unknown>());
        for (let index = 1; index + 1 < tree.length; index += 2)
          out.set(
            this.read(tree[index] ?? null),
            this.read(tree[index + 1] ?? null),
          );
        return out;
      }
      case SET: {
        const out = this.keep(new Set<unknown>());
        for (const item of tree.slice(1)) out.add(this.read(item));
        return out;
      }
      case BUFFER: {
        return this.keep(this.buffers[Number(tree[1])] ?? new ArrayBuffer(0));
      }
      case WRAPPER: {
        const slot = this.objects.length;
        this.objects.push(null);
        const out = new Object(this.read(tree[2] ?? null));
        this.objects[slot] = out;
        return out;
      }
      case PORT: {
        return this.keep(this.ports[Number(tree[1])] ?? null);
      }
      default: {
        return this.rest(tree, tag);
      }
    }
  }

  private rest(tree: Array<Tree>, tag: number): unknown {
    switch (tag) {
      case VIEW: {
        const slot = this.objects.length;
        this.objects.push(null);
        const buffer = this.read(tree[2] ?? null) as ArrayBuffer;
        const View = VIEWS[String(tree[1])] ?? Uint8Array;
        const out = new View(buffer, Number(tree[3]), Number(tree[4]));
        this.objects[slot] = out;
        return out;
      }
      case ERROR: {
        const Type = ERRORS[String(tree[1])] ?? Error;
        const out = this.keep(new Type(String(tree[2])));
        if (typeof tree[3] === "string")
          Object.defineProperty(out, "stack", {
            value: tree[3],
            writable: true,
            configurable: true,
          });
        if (tree.length > 4)
          Object.defineProperty(out, "cause", {
            value: this.read(tree[4] ?? null),
            writable: true,
            configurable: true,
          });
        return out;
      }
      case BLOB: {
        const bytes = this.buffers[Number(tree[1])] ?? new ArrayBuffer(0);
        const type = String(tree[2]);
        return this.keep(
          tree.length > 3
            ? new File([bytes], String(tree[3]), {
                type,
                lastModified: Number(tree[4]),
              })
            : new Blob([bytes], { type }),
        );
      }
      case EXCEPTION: {
        return this.keep(new DOMException(String(tree[2]), String(tree[1])));
      }
      default: {
        throw new DOMException(
          "Unable to deserialize cloned data.",
          "DataCloneError",
        );
      }
    }
  }

  read(tree: Tree): unknown {
    if (!Array.isArray(tree)) return tree;
    const [tag] = tree;
    switch (tag) {
      case UNDEFINED: {
        return undefined;
      }
      case NUMBER: {
        return tree[1] === "-0" ? -0 : Number(tree[1]);
      }
      case BIGINT: {
        return BigInt(String(tree[1]));
      }
      case REFERENCE: {
        return this.objects[Number(tree[1])];
      }
      case OBJECT: {
        const out = this.keep<Record<string, unknown>>({});
        for (let index = 1; index + 1 < tree.length; index += 2)
          out[String(tree[index])] = this.read(tree[index + 1] ?? null);
        return out;
      }
      case ARRAY: {
        const out = this.keep<Array<unknown>>([]);
        out.length = Number(tree[1]);
        for (let index = 2; index < tree.length; index++) {
          const item = tree[index] ?? null;
          if (Array.isArray(item) && item[0] === HOLE) continue;
          out[index - 2] = this.read(item);
        }
        return out;
      }
      default: {
        return this.special(tree, Number(tag));
      }
    }
  }
}

export function deserialize(
  body: unknown,
  data: ArrayBuffer | null,
  ports: Array<object> = [],
): unknown {
  const [tree, sizes] = body as [Tree, Array<number>];
  return new Reader(sizes, data, ports).read(tree);
}

export function structuredClone(value: unknown, options?: unknown): unknown {
  const prefix = "Failed to execute 'structuredClone' on 'Window': ";
  const cloned = serialize(value, transferList(options, prefix), prefix);
  return deserialize(
    JSON.parse(cloned.json),
    cloned.data,
    cloned.ports.map((id) => registry.hooks?.create(id) ?? {}),
  );
}
