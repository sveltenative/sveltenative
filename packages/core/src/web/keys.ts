const NUMBER = 0x10;
const DATE = 0x20;
const STRING = 0x30;
const BINARY = 0x40;
const ARRAY = 0x50;
const END = 0x00;
const MORE = 0x01;

export type Key = number | string | Date | ArrayBuffer | Array<Key>;

const scratch = new DataView(new ArrayBuffer(8));

export function fromCodeUnits(units: Array<number> | Uint8Array): string {
  let out = "";
  for (let start = 0; start < units.length; start += 4096)
    out += String.fromCharCode(...units.slice(start, start + 4096));
  return out;
}

class KeyWriter {
  readonly bytes: Array<number> = [];

  double(value: number): void {
    const view = scratch;
    view.setFloat64(0, Object.is(value, -0) ? 0 : value);
    const isNegative = (view.getUint8(0) & 0x80) !== 0;
    for (let index = 0; index < 8; index++) {
      const byte = view.getUint8(index);
      this.bytes.push(
        isNegative ? ~byte & 0xff : index === 0 ? byte | 0x80 : byte,
      );
    }
  }

  u32(value: number): void {
    this.bytes.push(
      (value >>> 24) & 0xff,
      (value >>> 16) & 0xff,
      (value >>> 8) & 0xff,
      value & 0xff,
    );
  }

  string(value: string): void {
    this.bytes.push(STRING);
    for (let index = 0; index < value.length; index++) {
      const unit = value.charCodeAt(index);
      this.bytes.push(MORE, unit >> 8, unit & 0xff);
    }
    this.bytes.push(END);
  }

  key(value: Key): void {
    if (typeof value === "number") {
      this.bytes.push(NUMBER);
      this.double(value);
    } else if (typeof value === "string") this.string(value);
    else if (value instanceof Date) {
      this.bytes.push(DATE);
      this.double(value.getTime());
    } else if (Array.isArray(value)) {
      this.bytes.push(ARRAY);
      for (const item of value) this.key(item);
      this.bytes.push(END);
    } else {
      this.bytes.push(BINARY);
      const bytes = new Uint8Array(value);
      for (const byte of bytes) this.bytes.push(MORE, byte);
      this.bytes.push(END);
    }
  }
}

export class KeyBuilder {
  private readonly writer = new KeyWriter();

  byte(value: number): this {
    this.writer.bytes.push(value);
    return this;
  }

  u32(value: number): this {
    this.writer.u32(value);
    return this;
  }

  string(value: string): this {
    this.writer.string(value);
    return this;
  }

  key(value: Key): this {
    this.writer.key(value);
    return this;
  }

  build(): Uint8Array<ArrayBuffer> {
    return Uint8Array.from(this.writer.bytes);
  }
}

export function encodeKey(value: Key): Uint8Array<ArrayBuffer> {
  return new KeyBuilder().key(value).build();
}

export class KeyReader {
  private readonly bytes: Uint8Array;
  offset = 0;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }

  private double(): number {
    const view = new DataView(new ArrayBuffer(8));
    const first = this.bytes[this.offset] ?? 0;
    const isNegative = (first & 0x80) === 0;
    for (let index = 0; index < 8; index++) {
      const byte = this.byte();
      view.setUint8(
        index,
        isNegative ? ~byte & 0xff : index === 0 ? byte & 0x7f : byte,
      );
    }
    return view.getFloat64(0);
  }

  private text(): string {
    const units: Array<number> = [];
    while (this.byte() === MORE) units.push((this.byte() << 8) | this.byte());
    return fromCodeUnits(units);
  }

  byte(): number {
    return this.bytes[this.offset++] ?? 0;
  }

  u32(): number {
    return (
      ((this.byte() << 24) |
        (this.byte() << 16) |
        (this.byte() << 8) |
        this.byte()) >>>
      0
    );
  }

  string(): string {
    if (this.byte() !== STRING) throw new Error("expected a string key");
    return this.text();
  }

  key(): Key {
    const tag = this.byte();
    switch (tag) {
      case NUMBER: {
        return this.double();
      }
      case DATE: {
        return new Date(this.double());
      }
      case STRING: {
        return this.text();
      }
      case BINARY: {
        const bytes: Array<number> = [];
        while (this.byte() === MORE) bytes.push(this.byte());
        return Uint8Array.from(bytes).buffer;
      }
      case ARRAY: {
        const items: Array<Key> = [];
        while (this.bytes[this.offset] !== END) items.push(this.key());
        this.offset++;
        return items;
      }
    }
    throw new Error(`unknown key tag ${tag}`);
  }
}
