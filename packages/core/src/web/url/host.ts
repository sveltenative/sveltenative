import { once } from "#once";
import {
  BIDI_CLASSES,
  DISALLOWED,
  JOINING_AFTER,
  JOINING_BEFORE,
  JOINING_TRANSPARENT,
  MAPPED_FROM,
  MAPPED_TO,
  UNASSIGNED_VALID,
  VIRAMAS,
} from "./idna-data.ts";

type Bitmap = { full: Array<number>; pages: Array<number>; bits: Uint8Array };

function bitmap([full, pages, bits]: [Array<number>, string, string]): Bitmap {
  return {
    full,
    pages: pages.split(",").map((page) => Number.parseInt(page, 36)),
    bits: Uint8Array.from(atob(bits), (char) => char.charCodeAt(0)),
  };
}

const lookups = once(() => ({
  disallowed: bitmap(DISALLOWED),
  before: bitmap(JOINING_BEFORE),
  after: bitmap(JOINING_AFTER),
  transparent: bitmap(JOINING_TRANSPARENT),
}));

const BIDI_NAMES = [
  "R",
  "AL",
  "AN",
  "EN",
  "ES",
  "CS",
  "ET",
  "ON",
  "BN",
  "NSM",
  "other",
] as const;
type BidiClass = (typeof BIDI_NAMES)[number] | "L";

const bidiRanges = once(() => {
  const ranges: Array<[number, number, BidiClass]> = [];
  let previous = 0;
  for (const part of BIDI_CLASSES.split(",")) {
    const [gap = 0, length = 0, kind = 10] = part
      .split(".")
      .map((value) => Number.parseInt(value, 36));
    const start = previous + gap;
    previous = start + length;
    ranges.push([start, previous, BIDI_NAMES[kind] ?? "other"]);
  }
  return ranges;
});

function bidiClass(codePoint: number): BidiClass {
  const ranges = bidiRanges();
  let low = 0;
  let high = ranges.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const [start, end, kind] = ranges[middle] ?? [0, 0, "L"];
    if (codePoint < start) high = middle - 1;
    else if (codePoint > end) low = middle + 1;
    else return kind;
  }
  return "L";
}

function isInRanges(ranges: Array<number>, codePoint: number): boolean {
  for (let index = 0; index < ranges.length; index += 2)
    if (
      codePoint >= (ranges[index] ?? 0) &&
      codePoint <= (ranges[index + 1] ?? -1)
    )
      return true;
  return false;
}

function isInBitmap(map: Bitmap, codePoint: number): boolean {
  const page = codePoint >> 8;
  if (isInRanges(map.full, page)) return true;
  const index = map.pages.indexOf(page);
  if (index === -1) return false;
  const offset = codePoint & 255;
  return (
    ((map.bits[32 * index + (offset >> 3)] ?? 0) & (1 << (offset & 7))) !== 0
  );
}

const unassigned = once(() => /[\p{Cn}\p{Co}\p{Cs}]/u);
const ignorable = once(() => /\p{Default_Ignorable_Code_Point}/u);
const leadingMark = once(() => /^\p{Mark}/u);

function isDisallowed(char: string, codePoint: number): boolean {
  return (
    (unassigned().test(char) && !isInRanges(UNASSIGNED_VALID, codePoint)) ||
    isInBitmap(lookups().disallowed, codePoint)
  );
}

const FINAL_SIGMA_SOURCES = new Set([
  931, 1010, 120_531, 120_589, 120_647, 120_705, 120_763,
]);

function mapCodePoint(char: string, codePoint: number): string {
  if (FINAL_SIGMA_SOURCES.has(codePoint)) return "σ";
  if (codePoint >= 5112 && codePoint <= 5117)
    return String.fromCodePoint(codePoint - 8);
  if (codePoint >= 43_888 && codePoint <= 43_967)
    return String.fromCodePoint(codePoint - 38_864);
  if (codePoint >= 93_856 && codePoint <= 93_880)
    return String.fromCodePoint(codePoint + 27);
  if (
    codePoint === 837 ||
    codePoint === 890 ||
    (codePoint >= 8064 && codePoint <= 8111) ||
    (codePoint >= 8114 && codePoint <= 8188)
  )
    return char
      .normalize("NFD")
      .replaceAll("ͅ", "ι")
      .normalize("NFC")
      .toLowerCase();
  const index = MAPPED_FROM.indexOf(codePoint);
  return index === -1 ? char : (MAPPED_TO[index] ?? char);
}

function isInvalidLabelCodePoint(codePoint: number): boolean {
  return (
    codePoint <= 32 ||
    codePoint === 37 ||
    codePoint === 127 ||
    (codePoint >= 0xd8_00 && codePoint <= 0xdf_ff) ||
    (codePoint >= 128 && codePoint <= 159) ||
    (codePoint >= 0xfd_d0 && codePoint <= 0xfd_ef) ||
    (codePoint & 0xff_fe) === 0xff_fe ||
    codePoint === 0xff_fd
  );
}

function hasValidJoiners(points: Array<number>): boolean {
  for (const [index, point] of points.entries()) {
    if (point !== 0x20_0c && point !== 0x20_0d) continue;
    if (index > 0 && isInRanges(VIRAMAS, points[index - 1] ?? 0)) continue;
    if (point === 0x20_0d) return false;
    let before = index - 1;
    while (
      before >= 0 &&
      isInBitmap(lookups().transparent, points[before] ?? 0)
    )
      before -= 1;
    let after = index + 1;
    while (
      after < points.length &&
      isInBitmap(lookups().transparent, points[after] ?? 0)
    )
      after += 1;
    if (
      before < 0 ||
      after >= points.length ||
      !isInBitmap(lookups().before, points[before] ?? 0) ||
      !isInBitmap(lookups().after, points[after] ?? 0)
    )
      return false;
  }
  return true;
}

const RTL_ALLOWED = new Set<BidiClass>([
  "R",
  "AL",
  "AN",
  "EN",
  "ES",
  "CS",
  "ET",
  "ON",
  "BN",
  "NSM",
]);
const LTR_ALLOWED = new Set<BidiClass>([
  "L",
  "EN",
  "ES",
  "CS",
  "ET",
  "ON",
  "BN",
  "NSM",
]);

function hasValidBidi(points: Array<number>): boolean {
  const classes = points.map((point) => bidiClass(point));
  const [first] = classes;
  let last = classes.length - 1;
  while (last > 0 && classes[last] === "NSM") last -= 1;
  const end = classes[last];
  if (first === "R" || first === "AL") {
    if (classes.some((kind) => !RTL_ALLOWED.has(kind))) return false;
    if (end !== "R" && end !== "AL" && end !== "EN" && end !== "AN")
      return false;
    return !(classes.includes("EN") && classes.includes("AN"));
  }
  if (first !== "L" || classes.some((kind) => !LTR_ALLOWED.has(kind)))
    return false;
  return end === "L" || end === "EN";
}

const RTL_LABEL = new Set<BidiClass>(["R", "AL", "AN"]);

function isBidiLabel(points: Array<number>): boolean {
  return points.some((point) => {
    const kind = bidiClass(point);
    return RTL_LABEL.has(kind);
  });
}

const BASE = 36;
const T_MIN = 1;
const T_MAX = 26;
const SKEW = 38;
const DAMP = 700;
const INITIAL_BIAS = 72;
const INITIAL_N = 128;

function adapt(delta: number, count: number, isFirst: boolean): number {
  let value = isFirst ? Math.floor(delta / DAMP) : delta >> 1;
  value += Math.floor(value / count);
  let k = 0;
  while (value > ((BASE - T_MIN) * T_MAX) >> 1) {
    value = Math.floor(value / (BASE - T_MIN));
    k += BASE;
  }
  return Math.floor(k + ((BASE - T_MIN + 1) * value) / (value + SKEW));
}

function digit(value: number): string {
  return String.fromCharCode(value + 22 + 75 * Number(value < 26));
}

function threshold(k: number, bias: number): number {
  if (k <= bias) return T_MIN;
  return k >= bias + T_MAX ? T_MAX : k - bias;
}

function encodePunycode(points: Array<number>): string {
  let output = "";
  for (const point of points)
    if (point < 128) output += String.fromCharCode(point);
  const basic = output.length;
  let handled = basic;
  if (basic > 0) output += "-";
  let n = INITIAL_N;
  let delta = 0;
  let bias = INITIAL_BIAS;
  while (handled < points.length) {
    let next = Number.MAX_SAFE_INTEGER;
    for (const point of points) if (point >= n && point < next) next = point;
    delta += (next - n) * (handled + 1);
    n = next;
    for (const point of points) {
      if (point < n) delta += 1;
      if (point !== n) continue;
      let q = delta;
      for (let k = BASE; ; k += BASE) {
        const t = threshold(k, bias);
        if (q < t) break;
        output += digit(t + ((q - t) % (BASE - t)));
        q = Math.floor((q - t) / (BASE - t));
      }
      output += digit(q);
      bias = adapt(delta, handled + 1, handled === basic);
      delta = 0;
      handled += 1;
    }
    delta += 1;
    n += 1;
  }
  return output;
}

function decodeDigit(code: number): number {
  if (code >= 48 && code <= 57) return code - 22;
  if (code >= 65 && code <= 90) return code - 65;
  if (code >= 97 && code <= 122) return code - 97;
  return BASE;
}

function decodePunycode(input: string): Array<number> | null {
  const separator = input.lastIndexOf("-");
  const output: Array<number> = [];
  for (let index = 0; index < Math.max(separator, 0); index += 1) {
    const code = input.charCodeAt(index);
    if (code >= 128) return null;
    output.push(code);
  }
  let n = INITIAL_N;
  let bias = INITIAL_BIAS;
  let i = 0;
  for (let index = separator > 0 ? separator + 1 : 0; index < input.length;) {
    const previous = i;
    let weight = 1;
    for (let k = BASE; ; k += BASE) {
      if (index >= input.length) return null;
      const value = decodeDigit(input.charCodeAt(index));
      index += 1;
      if (value >= BASE) return null;
      i += value * weight;
      if (i > 0x7f_ff_ff_ff) return null;
      const t = threshold(k, bias);
      if (value < t) break;
      weight *= BASE - t;
    }
    bias = adapt(i - previous, output.length + 1, previous === 0);
    n += Math.floor(i / (output.length + 1));
    if (n > 0x10_ff_ff) return null;
    i %= output.length + 1;
    output.splice(i, 0, n);
    i += 1;
  }
  return output;
}

function isValidLabel(points: Array<number>): boolean {
  const label = String.fromCodePoint(...points);
  if (label.normalize("NFC") !== label || leadingMark().test(label))
    return false;
  for (const point of points)
    if (
      point >= 128 &&
      (isInvalidLabelCodePoint(point) ||
        isDisallowed(String.fromCodePoint(point), point))
    )
      return false;
  return hasValidJoiners(points);
}

function domainToASCII(input: string): string | null {
  for (const char of input)
    if (isDisallowed(char, char.codePointAt(0) ?? 0)) return null;
  let mapped = "";
  for (const char of input) {
    const point = char.codePointAt(0) ?? 0;
    if (point !== 0x20_0c && point !== 0x20_0d && ignorable().test(char))
      continue;
    mapped += mapCodePoint(char, point);
  }
  const labels = mapped
    .normalize("NFKC")
    .replaceAll(/[。．｡]/gu, ".")
    .toLowerCase()
    .normalize("NFC")
    .split(".");
  const decoded: Array<Array<number>> = [];
  for (const label of labels) {
    if (label.startsWith("xn--")) {
      if (/[^\0-\u{7F}]/u.test(label)) return null;
      const points = decodePunycode(label.slice(4));
      if (points == null || points.every((point) => point < 128)) return null;
      const text = String.fromCodePoint(...points);
      for (const char of text)
        if (
          mapCodePoint(char, char.codePointAt(0) ?? 0) !== char ||
          text.normalize("NFKC").toLowerCase() !== text
        )
          return null;
      decoded.push(points);
    } else {
      decoded.push(Array.from(label, (char) => char.codePointAt(0) ?? 0));
    }
  }
  const isBidi = decoded.some((points) => isBidiLabel(points));
  const output: Array<string> = [];
  for (const [index, points] of decoded.entries()) {
    const label = labels[index] ?? "";
    if (points.length === 0) {
      output.push(label);
      continue;
    }
    if (!isValidLabel(points)) return null;
    if (isBidi && !hasValidBidi(points)) return null;
    output.push(
      label.startsWith("xn--") || points.every((point) => point < 128)
        ? label
        : `xn--${encodePunycode(points)}`,
    );
  }
  return output.join(".");
}

function decodeHexDigit(code: number): number {
  if (code >= 48 && code <= 57) return code - 48;
  if (code >= 65 && code <= 70) return code - 55;
  if (code >= 97 && code <= 102) return code - 87;
  return -1;
}

const utf8 = new TextDecoder();

export function percentDecode(input: string, isPlus = false): string {
  const text = isPlus ? input.replaceAll("+", " ") : input;
  if (!text.includes("%")) return text;
  return text.replaceAll(/(?:%[\dA-F]{2})+/giu, (match) =>
    utf8.decode(
      Uint8Array.from(match.slice(1).split("%"), (hex) =>
        Number.parseInt(hex, 16),
      ),
    ),
  );
}

function parseIPv4Number(input: string): number {
  let text = input;
  let radix = 10;
  if (
    text.length >= 2 &&
    text.startsWith("0") &&
    (text[1] === "x" || text[1] === "X")
  ) {
    text = text.slice(2);
    radix = 16;
  } else if (text.length >= 2 && text.startsWith("0")) {
    text = text.slice(1);
    radix = 8;
  } else if (text === "") {
    return -1;
  }
  let value = 0;
  for (let index = 0; index < text.length; index += 1) {
    const digitValue = decodeHexDigit(text.charCodeAt(index));
    if (digitValue >= radix || digitValue < 0) return -1;
    value = value * radix + digitValue;
  }
  return value;
}

function isEndingInNumber(input: string): boolean {
  let end = input.length;
  let start = input.lastIndexOf(".", end - 2) + 1;
  if (input.charCodeAt(end - 1) === 46) end -= 1;
  if (end <= start) return false;
  if (parseIPv4Number(input.slice(start, end)) >= 0) return true;
  for (; start < end; start += 1) {
    const code = input.charCodeAt(start);
    if (code < 48 || code > 57) return false;
  }
  return true;
}

function parseIPv4(input: string): number | null {
  const parts = input.split(".");
  let count = parts.length;
  if (parts[count - 1] === "") count -= 1;
  if (count > 4) return null;
  let address = 0;
  for (let index = 0; index < count - 1; index += 1) {
    const value = parseIPv4Number(parts[index] ?? "");
    if (value < 0 || value > 255) return null;
    address += value * 2 ** (8 * (3 - index));
  }
  const last = parseIPv4Number(parts[count - 1] ?? "");
  if (last < 0 || last >= 256 ** (5 - count)) return null;
  return address + last;
}

function parseIPv6(input: string): Array<number> | null {
  const address = [0, 0, 0, 0, 0, 0, 0, 0];
  let pieceIndex = 0;
  let compress: number | null = null;
  let pointer = 0;
  const points = Array.from(input, (char) => char.codePointAt(0) ?? 0);
  const at = (index: number): number | undefined => points[index];
  if (at(pointer) === 58) {
    if (at(pointer + 1) !== 58) return null;
    pointer += 2;
    pieceIndex += 1;
    compress = pieceIndex;
  }
  while (at(pointer) !== undefined) {
    if (pieceIndex === 8) return null;
    if (at(pointer) === 58) {
      if (compress != null) return null;
      pointer += 1;
      pieceIndex += 1;
      compress = pieceIndex;
      continue;
    }
    let value = 0;
    let length = 0;
    while (length < 4 && decodeHexDigit(at(pointer) ?? -1) >= 0) {
      value = value * 16 + decodeHexDigit(at(pointer) ?? -1);
      pointer += 1;
      length += 1;
    }
    if (at(pointer) === 46) {
      if (length === 0 || pieceIndex > 6) return null;
      pointer -= length;
      let numbersSeen = 0;
      while (at(pointer) !== undefined) {
        if (numbersSeen > 0) {
          if (at(pointer) === 46 && numbersSeen < 4) pointer += 1;
          else return null;
        }
        const first = at(pointer);
        if (first == null || first < 48 || first > 57) return null;
        let piece: number | null = null;
        for (
          let code = at(pointer);
          code != null && code >= 48 && code <= 57;
          code = at(pointer)
        ) {
          const number = code - 48;
          if (piece == null) piece = number;
          else if (piece === 0) return null;
          else piece = piece * 10 + number;
          if (piece > 255) return null;
          pointer += 1;
        }
        address[pieceIndex] = (address[pieceIndex] ?? 0) * 256 + (piece ?? 0);
        numbersSeen += 1;
        if (numbersSeen % 2 === 0) pieceIndex += 1;
      }
      if (numbersSeen !== 4) return null;
      break;
    }
    if (at(pointer) === 58) {
      pointer += 1;
      if (at(pointer) === undefined) return null;
    } else if (at(pointer) !== undefined) {
      return null;
    }
    address[pieceIndex] = value;
    pieceIndex += 1;
  }
  if (compress != null) {
    let swaps = pieceIndex - compress;
    pieceIndex = 7;
    while (pieceIndex !== 0 && swaps > 0) {
      const target = compress + swaps - 1;
      const kept = address[target] ?? 0;
      address[target] = address[pieceIndex] ?? 0;
      address[pieceIndex] = kept;
      pieceIndex -= 1;
      swaps -= 1;
    }
  } else if (pieceIndex !== 8) {
    return null;
  }
  return address;
}

function serializeIPv4(address: number): string {
  const parts: Array<number> = [];
  for (let shift = 24; shift >= 0; shift -= 8)
    parts.push((address >>> shift) & 255);
  return parts.join(".");
}

function serializeIPv6(address: Array<number>): string {
  let compress = -1;
  let longest = 1;
  let start = -1;
  let length = 0;
  for (const [index, piece] of address.entries()) {
    if (piece !== 0) {
      if (length > longest) {
        compress = start;
        longest = length;
      }
      start = -1;
      length = 0;
    } else {
      if (start === -1) start = index;
      length += 1;
    }
  }
  if (length > longest) compress = start;
  let output = "";
  let isIgnoring = false;
  for (const [index, piece] of address.entries()) {
    if (isIgnoring && piece === 0) continue;
    isIgnoring = false;
    if (compress === index) {
      output += index === 0 ? "::" : ":";
      isIgnoring = true;
      continue;
    }
    output += piece.toString(16);
    if (index !== 7) output += ":";
  }
  return `[${output}]`;
}

const FORBIDDEN_HOST = /[\0\t\n\r #/:<>?@[\\\]^|]/u;

export function parseOpaqueHost(
  input: string,
  encode: (text: string) => string,
): string | null {
  if (input.startsWith("[")) {
    const address = input.endsWith("]") ? parseIPv6(input.slice(1, -1)) : null;
    return address == null ? null : serializeIPv6(address);
  }
  return FORBIDDEN_HOST.test(input) ? null : encode(input);
}

const FORBIDDEN_DOMAIN = /[#%/:<>?@[\\\]^|]/u;

function canonicalASCII(host: string): string | null {
  let output = "";
  for (const char of host) {
    const code = char.charCodeAt(0);
    if (code > 127) output += char;
    else if (code === 32) output += "%20";
    else if (code === 42) output += "%2A";
    else if (code === 127 || code < 32 || FORBIDDEN_DOMAIN.test(char))
      return null;
    else output += char.toLowerCase();
  }
  return output;
}

export function parseHost(input: string): string | null {
  const host = percentDecode(input);
  if (host.startsWith("[")) {
    const address = host.endsWith("]") ? parseIPv6(host.slice(1, -1)) : null;
    return address == null ? null : serializeIPv6(address);
  }
  let output = canonicalASCII(host);
  if (output != null && /[^\0-\u{7F}]/u.test(output)) {
    const ascii = domainToASCII(host);
    output = ascii == null ? null : canonicalASCII(percentDecode(ascii));
    if (output != null && /[^\0-\u{7F}]/u.test(output)) return null;
  }
  if (output == null || output === "") return null;
  if (!isEndingInNumber(output)) return output;
  const address = parseIPv4(output);
  return address == null ? null : serializeIPv4(address);
}
