const UNSIGNED_BYTE = 0x14_01;
const BYTE = 0x14_00;
const SHORT = 0x14_02;
const UNSIGNED_SHORT = 0x14_03;
const INT = 0x14_04;
const UNSIGNED_INT = 0x14_05;
const FLOAT = 0x14_06;
const HALF_FLOAT = 0x14_0b;
const HALF_FLOAT_OES = 0x8d_61;
const UNSIGNED_SHORT_4_4_4_4 = 0x80_33;
const UNSIGNED_SHORT_5_5_5_1 = 0x80_34;
const UNSIGNED_SHORT_5_6_5 = 0x83_63;
const UNSIGNED_INT_2_10_10_10_REV = 0x83_68;
const UNSIGNED_INT_10F_11F_11F_REV = 0x8c_3b;
const UNSIGNED_INT_5_9_9_9_REV = 0x8c_3e;
const UNSIGNED_INT_24_8 = 0x84_fa;
const FLOAT_32_UNSIGNED_INT_24_8_REV = 0x8d_ad;

const ALPHA = 0x19_06;
const RGB = 0x19_07;
const RGBA = 0x19_08;
const LUMINANCE = 0x19_09;
const LUMINANCE_ALPHA = 0x19_0a;
const RED = 0x19_03;
const RG = 0x82_27;
const RED_INTEGER = 0x8d_94;
const RG_INTEGER = 0x82_28;
const RGB_INTEGER = 0x8d_98;
const RGBA_INTEGER = 0x8d_99;
const SRGB_EXT = 0x8c_40;
const SRGB_ALPHA_EXT = 0x8c_42;

const CHANNELS: Record<number, number> = {
  [ALPHA]: 1,
  [LUMINANCE]: 1,
  [RED]: 1,
  [RED_INTEGER]: 1,
  [LUMINANCE_ALPHA]: 2,
  [RG]: 2,
  [RG_INTEGER]: 2,
  [RGB]: 3,
  [RGB_INTEGER]: 3,
  [SRGB_EXT]: 3,
  [RGBA]: 4,
  [RGBA_INTEGER]: 4,
  [SRGB_ALPHA_EXT]: 4,
};

type ViewName =
  | "Int8Array"
  | "Uint8Array"
  | "Uint8ClampedArray"
  | "Int16Array"
  | "Uint16Array"
  | "Int32Array"
  | "Uint32Array"
  | "Float32Array";

const VIEWS: Record<number, Array<ViewName>> = {
  [BYTE]: ["Int8Array"],
  [UNSIGNED_BYTE]: ["Uint8Array", "Uint8ClampedArray"],
  [SHORT]: ["Int16Array"],
  [UNSIGNED_SHORT]: ["Uint16Array"],
  [UNSIGNED_SHORT_4_4_4_4]: ["Uint16Array"],
  [UNSIGNED_SHORT_5_5_5_1]: ["Uint16Array"],
  [UNSIGNED_SHORT_5_6_5]: ["Uint16Array"],
  [HALF_FLOAT]: ["Uint16Array"],
  [HALF_FLOAT_OES]: ["Uint16Array"],
  [INT]: ["Int32Array"],
  [UNSIGNED_INT]: ["Uint32Array"],
  [UNSIGNED_INT_2_10_10_10_REV]: ["Uint32Array"],
  [UNSIGNED_INT_10F_11F_11F_REV]: ["Uint32Array"],
  [UNSIGNED_INT_5_9_9_9_REV]: ["Uint32Array"],
  [UNSIGNED_INT_24_8]: ["Uint32Array"],
  [FLOAT]: ["Float32Array"],
};

const PACKED_SHORTS = new Set([
  UNSIGNED_SHORT_4_4_4_4,
  UNSIGNED_SHORT_5_5_5_1,
  UNSIGNED_SHORT_5_6_5,
]);

export function isViewMatching(view: ArrayBufferView, type: number): boolean {
  const allowed = VIEWS[type];
  if (allowed == null) return true;
  if (type === FLOAT_32_UNSIGNED_INT_24_8_REV) return view instanceof DataView;
  return allowed.some((name) => {
    const ctor: unknown = Reflect.get(globalThis, name);
    return typeof ctor === "function" && view instanceof ctor;
  });
}

export function elementSize(view: ArrayBufferView): number {
  const size: unknown = Reflect.get(view, "BYTES_PER_ELEMENT");
  return typeof size === "number" ? size : 1;
}

export function bytesPerPixel(format: number, type: number): number {
  if (PACKED_SHORTS.has(type)) return 2;
  if (
    [
      UNSIGNED_INT_2_10_10_10_REV,
      UNSIGNED_INT_10F_11F_11F_REV,
      UNSIGNED_INT_5_9_9_9_REV,
      UNSIGNED_INT_24_8,
    ].includes(type)
  )
    return 4;
  if (type === FLOAT_32_UNSIGNED_INT_24_8_REV) return 8;
  const channels = CHANNELS[format] ?? 1;
  if ([FLOAT, INT, UNSIGNED_INT].includes(type)) return channels * 4;
  if ([HALF_FLOAT, HALF_FLOAT_OES, SHORT, UNSIGNED_SHORT].includes(type))
    return channels * 2;
  return channels;
}

export function flipRows(
  bytes: Uint8Array,
  rowBytes: number,
  stride: number,
  height: number,
): Uint8Array<ArrayBuffer> {
  const flipped = new Uint8Array(bytes.length);
  for (let row = 0; row < height; row++) {
    const from = row * stride;
    const to = (height - 1 - row) * stride;
    flipped.set(bytes.subarray(from, from + rowBytes), to);
  }
  return flipped;
}

function toHalf(value: number): number {
  const view = new DataView(new ArrayBuffer(4));
  view.setFloat32(0, value);
  const bits = view.getUint32(0);
  const sign = (bits >>> 16) & 0x80_00;
  const exponent = ((bits >>> 23) & 0xff) - 112;
  if (exponent <= 0) return sign;
  if (exponent >= 31) return sign | 0x7c_00;
  return sign | (exponent << 10) | ((bits & 0x7f_ff_ff) >>> 13);
}

export function premultiply(rgba: Uint8ClampedArray): void {
  for (let index = 0; index < rgba.length; index += 4) {
    const alpha = rgba[index + 3] ?? 255;
    if (alpha === 255) continue;
    for (let channel = 0; channel < 3; channel++)
      rgba[index + channel] = Math.round(
        ((rgba[index + channel] ?? 0) * alpha) / 255,
      );
  }
}

function pick(format: number): Array<number> {
  if (format === ALPHA) return [3];
  if ([LUMINANCE, RED, RED_INTEGER].includes(format)) return [0];
  if (format === LUMINANCE_ALPHA) return [0, 3];
  if (format === RG || format === RG_INTEGER) return [0, 1];
  if ([RGB, RGB_INTEGER, SRGB_EXT].includes(format)) return [0, 1, 2];
  return [0, 1, 2, 3];
}

export function packPixels(
  rgba: Uint8ClampedArray,
  count: number,
  format: number,
  type: number,
): ArrayBufferView<ArrayBuffer> | null {
  const channels = pick(format);
  if (type === UNSIGNED_BYTE) {
    if (channels.length === 4) return new Uint8Array(rgba.slice(0, count * 4));
    const out = new Uint8Array(count * channels.length);
    for (let pixel = 0; pixel < count; pixel++)
      for (const [slot, channel] of channels.entries())
        out[pixel * channels.length + slot] = rgba[pixel * 4 + channel] ?? 0;
    return out;
  }
  if (PACKED_SHORTS.has(type)) {
    const out = new Uint16Array(count);
    for (let pixel = 0; pixel < count; pixel++) {
      const [r = 0, g = 0, b = 0, a = 0] = rgba.subarray(
        pixel * 4,
        pixel * 4 + 4,
      );
      if (type === UNSIGNED_SHORT_5_6_5)
        out[pixel] = ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3);
      else if (type === UNSIGNED_SHORT_4_4_4_4)
        out[pixel] =
          ((r >> 4) << 12) | ((g >> 4) << 8) | ((b >> 4) << 4) | (a >> 4);
      else
        out[pixel] =
          ((r >> 3) << 11) | ((g >> 3) << 6) | ((b >> 3) << 1) | (a >> 7);
    }
    return out;
  }
  if ([FLOAT, HALF_FLOAT, HALF_FLOAT_OES].includes(type)) {
    const isFloat = type === FLOAT;
    const out = isFloat
      ? new Float32Array(count * channels.length)
      : new Uint16Array(count * channels.length);
    for (let pixel = 0; pixel < count; pixel++)
      for (const [slot, channel] of channels.entries()) {
        const value = (rgba[pixel * 4 + channel] ?? 0) / 255;
        out[pixel * channels.length + slot] = isFloat ? value : toHalf(value);
      }
    return out;
  }
  if (type === UNSIGNED_INT_2_10_10_10_REV) {
    const out = new Uint32Array(count);
    for (let pixel = 0; pixel < count; pixel++) {
      const [r = 0, g = 0, b = 0, a = 0] = rgba.subarray(
        pixel * 4,
        pixel * 4 + 4,
      );
      const scale = (value: number): number => Math.round((value * 1023) / 255);
      out[pixel] =
        ((Math.round((a * 3) / 255) << 30) |
          (scale(b) << 20) |
          (scale(g) << 10) |
          scale(r)) >>>
        0;
    }
    return out;
  }
  return null;
}
