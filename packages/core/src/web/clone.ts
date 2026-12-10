import { DOMException } from "./events.ts";
import { Blob, blobBytes, File } from "./form-data.ts";
import { fromCodeUnits } from "./keys.ts";

const Tag = {
  Undefined: 0,
  Null: 1,
  True: 2,
  False: 3,
  Number: 4,
  BigInt: 5,
  String: 6,
  Reference: 7,
  BooleanObject: 8,
  NumberObject: 9,
  StringObject: 10,
  BigIntObject: 11,
  Date: 12,
  RegExp: 13,
  ArrayBuffer: 14,
  View: 15,
  Array: 16,
  Object: 17,
  Map: 18,
  Set: 19,
  Error: 20,
  Blob: 21,
  File: 22,
} as const;

type ViewConstructor = new (
  buffer: ArrayBuffer,
  byteOffset: number,
  length: number,
) => ArrayBufferView;

const VIEWS: Array<[string, ViewConstructor | undefined]> = [
  ["Int8Array", Int8Array],
  ["Uint8Array", Uint8Array],
  ["Uint8ClampedArray", Uint8ClampedArray],
  ["Int16Array", Int16Array],
  ["Uint16Array", Uint16Array],
  ["Int32Array", Int32Array],
  ["Uint32Array", Uint32Array],
  ["Float32Array", Float32Array],
  ["Float64Array", Float64Array],
  ["BigInt64Array", BigInt64Array],
  ["BigUint64Array", BigUint64Array],
  ["DataView", DataView],
  ["Float16Array", Reflect.get(globalThis, "Float16Array")],
];
const ERRORS = new Map<string, ErrorConstructor>([
  ["Error", Error],
  ["EvalError", EvalError],
  ["RangeError", RangeError],
  ["ReferenceError", ReferenceError],
  ["SyntaxError", SyntaxError],
  ["TypeError", TypeError],
  ["URIError", URIError],
]);
const UNCLONEABLE = new Set([
  "Promise",
  "WeakMap",
  "WeakSet",
  "WeakRef",
  "SharedArrayBuffer",
  "Symbol",
]);

function tagOf(value: object): string {
  return Object.prototype.toString.call(value).slice(8, -1);
}

function uncloneable(what: string): DOMException {
  return new DOMException(`${what} could not be cloned.`, "DataCloneError");
}

function corrupt(): DOMException {
  return new DOMException("The serialized value is corrupt.", "DataCloneError");
}

class Writer {
  private bytes = new Uint8Array(256);
  private view = new DataView(this.bytes.buffer);
  private length = 0;
  private readonly seen = new Map<object, number>();

  private reserve(size: number): void {
    if (this.length + size <= this.bytes.byteLength) return;
    let capacity = this.bytes.byteLength * 2;
    while (capacity < this.length + size) capacity *= 2;
    const next = new Uint8Array(capacity);
    next.set(this.bytes.subarray(0, this.length));
    this.bytes = next;
    this.view = new DataView(next.buffer);
  }

  private byte(value: number): void {
    this.reserve(1);
    this.bytes[this.length++] = value;
  }

  private u32(value: number): void {
    this.reserve(4);
    this.view.setUint32(this.length, value, true);
    this.length += 4;
  }

  private f64(value: number): void {
    this.reserve(8);
    this.view.setFloat64(this.length, value, true);
    this.length += 8;
  }

  private raw(bytes: Uint8Array): void {
    this.u32(bytes.byteLength);
    this.reserve(bytes.byteLength);
    this.bytes.set(bytes, this.length);
    this.length += bytes.byteLength;
  }

  private string(value: string): void {
    let isWide = false;
    for (let index = 0; !isWide && index < value.length; index++)
      isWide = value.charCodeAt(index) > 0xff;
    this.byte(isWide ? 1 : 0);
    this.u32(value.length);
    this.reserve(value.length * (isWide ? 2 : 1));
    for (let index = 0; index < value.length; index++) {
      const unit = value.charCodeAt(index);
      if (isWide) {
        this.view.setUint16(this.length, unit, true);
        this.length += 2;
      } else this.bytes[this.length++] = unit;
    }
  }

  private remember(value: object): boolean {
    const index = this.seen.get(value);
    if (index != null) {
      this.byte(Tag.Reference);
      this.u32(index);
      return true;
    }
    this.seen.set(value, this.seen.size);
    return false;
  }

  private properties(value: object): void {
    const keys = Object.keys(value);
    this.u32(keys.length);
    for (const key of keys) {
      this.string(key);
      this.write(Reflect.get(value, key));
    }
  }

  private blob(value: Blob): void {
    if (value instanceof File) {
      this.byte(Tag.File);
      this.string(value.name);
      this.f64(value.lastModified);
    } else this.byte(Tag.Blob);
    this.string(value.type);
    this.raw(blobBytes(value));
  }

  private arrayView(tag: string, value: ArrayBufferView): void {
    const kind = VIEWS.findIndex(([name]) => name === tag);
    if (kind === -1) throw uncloneable(`#<${tag}>`);
    this.byte(Tag.View);
    this.byte(kind);
    this.object(value.buffer);
    this.u32(value.byteOffset);
    this.u32(
      value instanceof DataView
        ? value.byteLength
        : Number(Reflect.get(value, "length")),
    );
  }

  private collection(value: Map<unknown, unknown> | Set<unknown>): void {
    if (value instanceof Set) {
      this.byte(Tag.Set);
      this.u32(value.size);
      for (const item of value) this.write(item);
      return;
    }
    this.byte(Tag.Map);
    this.u32(value.size);
    for (const [key, item] of value) {
      this.write(key);
      this.write(item);
    }
  }

  private error(value: object): void {
    this.byte(Tag.Error);
    const name = String(Reflect.get(value, "name"));
    this.string(ERRORS.has(name) ? name : "Error");
    const message = Object.getOwnPropertyDescriptor(value, "message");
    this.byte(message == null ? 0 : 1);
    if (message != null) this.string(String(message.value));
  }

  private builtin(tag: string, value: object): boolean {
    switch (tag) {
      case "ArrayBuffer": {
        this.byte(Tag.ArrayBuffer);
        this.raw(new Uint8Array(value as ArrayBuffer));
        return true;
      }
      case "Boolean": {
        this.byte(Tag.BooleanObject);
        this.byte(Boolean.prototype.valueOf.call(value) ? 1 : 0);
        return true;
      }
      case "Number": {
        this.byte(Tag.NumberObject);
        this.f64(Number.prototype.valueOf.call(value));
        return true;
      }
      case "String": {
        this.byte(Tag.StringObject);
        this.string(String.prototype.valueOf.call(value));
        return true;
      }
      case "BigInt": {
        this.byte(Tag.BigIntObject);
        this.string(BigInt.prototype.toString.call(value));
        return true;
      }
      case "Date": {
        this.byte(Tag.Date);
        this.f64(Date.prototype.getTime.call(value));
        return true;
      }
      case "RegExp": {
        this.byte(Tag.RegExp);
        this.string(String(Reflect.get(value, "source")));
        this.string(String(Reflect.get(value, "flags")));
        return true;
      }
      case "Map":
      case "Set": {
        this.collection(value as Map<unknown, unknown> | Set<unknown>);
        return true;
      }
      case "Error": {
        this.error(value);
        return true;
      }
      case "Array": {
        this.byte(Tag.Array);
        this.u32(Number(Reflect.get(value, "length")));
        this.properties(value);
        return true;
      }
      default: {
        return false;
      }
    }
  }

  private object(value: object): void {
    if (this.remember(value)) return;
    const tag = tagOf(value);
    if (UNCLONEABLE.has(tag)) throw uncloneable(`#<${tag}>`);
    if (value instanceof Blob) this.blob(value);
    else if (ArrayBuffer.isView(value)) this.arrayView(tag, value);
    else if (!this.builtin(tag, value)) {
      this.byte(Tag.Object);
      this.properties(value);
    }
  }

  write(value: unknown): void {
    switch (typeof value) {
      case "undefined": {
        this.byte(Tag.Undefined);
        return;
      }
      case "boolean": {
        this.byte(value ? Tag.True : Tag.False);
        return;
      }
      case "number": {
        this.byte(Tag.Number);
        this.f64(value);
        return;
      }
      case "bigint": {
        this.byte(Tag.BigInt);
        this.string(value.toString());
        return;
      }
      case "string": {
        this.byte(Tag.String);
        this.string(value);
        return;
      }
      case "symbol": {
        throw uncloneable("Symbol()");
      }
      case "function": {
        throw uncloneable(String(value));
      }
      case "object": {
        if (value === null) this.byte(Tag.Null);
        else this.object(value);
      }
    }
  }

  result(): Uint8Array<ArrayBuffer> {
    return this.bytes.slice(0, this.length);
  }
}

class Reader {
  private offset = 0;
  private readonly view: DataView;
  private readonly objects: Array<unknown> = [];
  private readonly bytes: Uint8Array;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  private byte(): number {
    return this.view.getUint8(this.offset++);
  }

  private u32(): number {
    const value = this.view.getUint32(this.offset, true);
    this.offset += 4;
    return value;
  }

  private f64(): number {
    const value = this.view.getFloat64(this.offset, true);
    this.offset += 8;
    return value;
  }

  private raw(): Uint8Array<ArrayBuffer> {
    const length = this.u32();
    const out = this.bytes.slice(this.offset, this.offset + length);
    this.offset += length;
    return out;
  }

  private string(): string {
    const isWide = this.byte() === 1;
    const length = this.u32();
    const units: Array<number> = [];
    for (let index = 0; index < length; index++) {
      if (isWide) {
        units.push(this.view.getUint16(this.offset, true));
        this.offset += 2;
      } else units.push(this.byte());
    }
    return fromCodeUnits(units);
  }

  private keep<T>(value: T): T {
    this.objects.push(value);
    return value;
  }

  private fill(target: object): void {
    const count = this.u32();
    for (let index = 0; index < count; index++) {
      const key = this.string();
      Object.defineProperty(target, key, {
        value: this.read(),
        writable: true,
        enumerable: true,
        configurable: true,
      });
    }
  }

  private arrayView(): ArrayBufferView {
    const index = this.objects.length;
    this.objects.push(null);
    const [, View] = VIEWS[this.byte()] ?? [];
    if (View == null) throw corrupt();
    const buffer = this.read();
    if (!(buffer instanceof ArrayBuffer)) throw corrupt();
    const view = new View(buffer, this.u32(), this.u32());
    this.objects[index] = view;
    return view;
  }

  private map(): Map<unknown, unknown> {
    const map = this.keep(new Map<unknown, unknown>());
    const count = this.u32();
    for (let index = 0; index < count; index++) {
      const key = this.read();
      map.set(key, this.read());
    }
    return map;
  }

  private set(): Set<unknown> {
    const set = this.keep(new Set<unknown>());
    const count = this.u32();
    for (let index = 0; index < count; index++) set.add(this.read());
    return set;
  }

  private error(): Error {
    const Constructor = ERRORS.get(this.string()) ?? Error;
    const error =
      this.byte() === 1 ? new Constructor(this.string()) : new Constructor();
    return this.keep(error);
  }

  private file(): File {
    const name = this.string();
    const lastModified = this.f64();
    const type = this.string();
    return this.keep(new File([this.raw()], name, { type, lastModified }));
  }

  private container(tag: number): unknown {
    switch (tag) {
      case Tag.Array: {
        const array = this.keep<Array<unknown>>([]);
        array.length = this.u32();
        this.fill(array);
        return array;
      }
      case Tag.Object: {
        const object = this.keep({});
        this.fill(object);
        return object;
      }
      case Tag.Map: {
        return this.map();
      }
      case Tag.Set: {
        return this.set();
      }
      case Tag.Error: {
        return this.error();
      }
      case Tag.Blob: {
        const type = this.string();
        return this.keep(new Blob([this.raw()], { type }));
      }
      case Tag.File: {
        return this.file();
      }
      case Tag.View: {
        return this.arrayView();
      }
      default: {
        throw corrupt();
      }
    }
  }

  read(): unknown {
    const tag = this.byte();
    switch (tag) {
      case Tag.Undefined: {
        return undefined;
      }
      case Tag.Null: {
        return null;
      }
      case Tag.True: {
        return true;
      }
      case Tag.False: {
        return false;
      }
      case Tag.Number: {
        return this.f64();
      }
      case Tag.BigInt: {
        return BigInt(this.string());
      }
      case Tag.String: {
        return this.string();
      }
      case Tag.Reference: {
        return this.objects[this.u32()];
      }
      case Tag.BooleanObject: {
        return this.keep(new Object(this.byte() === 1));
      }
      case Tag.NumberObject: {
        return this.keep(new Object(this.f64()));
      }
      case Tag.StringObject: {
        return this.keep(new Object(this.string()));
      }
      case Tag.BigIntObject: {
        return this.keep(new Object(BigInt(this.string())));
      }
      case Tag.Date: {
        return this.keep(new Date(this.f64()));
      }
      case Tag.RegExp: {
        const source = this.string();
        return this.keep(new RegExp(source, this.string()));
      }
      case Tag.ArrayBuffer: {
        return this.keep(this.raw().buffer);
      }
      default: {
        return this.container(tag);
      }
    }
  }
}

export function serialize(value: unknown): Uint8Array<ArrayBuffer> {
  const writer = new Writer();
  writer.write(value);
  return writer.result();
}

export function deserialize(bytes: Uint8Array): unknown {
  return new Reader(bytes).read();
}

export function structuredClone<T>(value: T): T {
  if (arguments.length === 0)
    throw new TypeError(
      "Failed to execute 'structuredClone' on 'Window': 1 argument required, but only 0 present.",
    );
  return deserialize(serialize(value)) as T;
}
