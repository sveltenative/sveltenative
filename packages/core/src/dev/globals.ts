class Utf8Decoder {
  decode(input?: ArrayBufferView | ArrayBuffer): string {
    if (input == null) return "";
    const bytes =
      input instanceof ArrayBuffer
        ? new Uint8Array(input)
        : new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    let out = "";
    let index = 0;
    while (index < bytes.length) {
      const first = bytes[index++] ?? 0;
      let code = first;
      let extra = 0;
      if (first >= 0xf0) {
        code = first & 0x07;
        extra = 3;
      } else if (first >= 0xe0) {
        code = first & 0x0f;
        extra = 2;
      } else if (first >= 0xc0) {
        code = first & 0x1f;
        extra = 1;
      }
      for (; extra > 0; extra--)
        code = (code << 6) | ((bytes[index++] ?? 0) & 0x3f);
      out += String.fromCodePoint(code);
    }
    return out;
  }
}

if (!("TextDecoder" in globalThis))
  Object.assign(globalThis, { TextDecoder: Utf8Decoder });
