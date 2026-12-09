type Size = [number, number] | null;

function ascii(bytes: Uint8Array, start: number, length: number): string {
  return String.fromCodePoint(...bytes.subarray(start, start + length));
}

function webp(bytes: Uint8Array, view: DataView): Size {
  const kind = ascii(bytes, 12, 4);
  if (kind === "VP8X")
    return [
      1 + (view.getUint32(24, true) & 0xff_ff_ff),
      1 + (view.getUint32(27, true) & 0xff_ff_ff),
    ];
  if (kind === "VP8L") {
    const bits = view.getUint32(21, true);
    return [1 + (bits & 0x3f_ff), 1 + ((bits >> 14) & 0x3f_ff)];
  }
  if (kind === "VP8 ")
    return [
      view.getUint16(26, true) & 0x3f_ff,
      view.getUint16(28, true) & 0x3f_ff,
    ];
  return null;
}

function isFrameMarker(marker: number): boolean {
  return (
    marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)
  );
}

function jpeg(bytes: Uint8Array, view: DataView): Size {
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    if (isFrameMarker(bytes[offset + 1] ?? 0))
      return [view.getUint16(offset + 7), view.getUint16(offset + 5)];
    offset += 2 + view.getUint16(offset + 2);
  }
  return null;
}

export function imageSize(bytes: Uint8Array): Size {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length >= 24 && ascii(bytes, 1, 3) === "PNG")
    return [view.getUint32(16), view.getUint32(20)];
  if (bytes.length >= 10 && ascii(bytes, 0, 3) === "GIF")
    return [view.getUint16(6, true), view.getUint16(8, true)];
  if (
    bytes.length >= 30 &&
    ascii(bytes, 0, 4) === "RIFF" &&
    ascii(bytes, 8, 4) === "WEBP"
  )
    return webp(bytes, view);
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8)
    return jpeg(bytes, view);
  return null;
}
