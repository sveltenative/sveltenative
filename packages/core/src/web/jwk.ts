import { DOMException } from "./events.ts";

export type Jwk = Record<string, unknown>;

export const USAGES = [
  "encrypt",
  "decrypt",
  "sign",
  "verify",
  "deriveKey",
  "deriveBits",
  "wrapKey",
  "unwrapKey",
  "encapsulateKey",
  "encapsulateBits",
  "decapsulateKey",
  "decapsulateBits",
];

const ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const ENC_USAGES = 0xf_f3;
const SIG_USAGES = 0xc;

export function usageNames(mask: number): Array<string> {
  const names: Array<string> = [];
  for (const [index, name] of USAGES.entries())
    if (mask & (1 << index)) names.push(name);
  return names;
}

export function dataError(message = ""): never {
  throw new DOMException(message, "DataError");
}

function encode(bytes: Uint8Array): string {
  let text = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const [a = 0, b = 0, c = 0] = bytes.subarray(index, index + 3);
    const chunk = (a << 16) | (b << 8) | c;
    const count = Math.min(3, bytes.length - index) + 1;
    for (let digit = 0; digit < count; digit++)
      text += ALPHABET[(chunk >> (18 - digit * 6)) & 63];
  }
  return text;
}

function decode(text: string): Uint8Array | null {
  if (text.length % 4 === 1) return null;
  const out: Array<number> = [];
  let buffer = 0;
  let bits = 0;
  for (const character of text) {
    const value = ALPHABET.indexOf(character);
    if (value === -1) return null;
    buffer = ((buffer << 6) | value) & 0xff_ff_ff;
    bits += 6;
    if (bits < 8) continue;
    bits -= 8;
    out.push((buffer >> bits) & 0xff);
  }
  return Uint8Array.from(out);
}

function member(jwk: Jwk, name: string): unknown {
  return Object.hasOwn(jwk, name) ? jwk[name] : undefined;
}

function wrongType(name: string, type: string): never {
  dataError(`The JWK member "${name}" must be a ${type}`);
}

export function getString(jwk: Jwk, name: string): string {
  const value = member(jwk, name);
  if (value === undefined)
    dataError(`The required JWK member "${name}" was missing`);
  if (typeof value !== "string") wrongType(name, "string");
  return value;
}

export function optionalString(jwk: Jwk, name: string): string | undefined {
  const value = member(jwk, name);
  if (value === undefined) return undefined;
  if (typeof value !== "string") wrongType(name, "string");
  return value;
}

export function hasMember(jwk: Jwk, name: string): boolean {
  return Object.hasOwn(jwk, name);
}

export function getBytes(jwk: Jwk, name: string): Uint8Array {
  const text = getString(jwk, name);
  const bytes = /[+/=]/.test(text) ? null : decode(text);
  if (bytes == null)
    dataError(
      `The JWK member "${name}" could not be base64url decoded or contained padding`,
    );
  return bytes;
}

export function getBigInteger(jwk: Jwk, name: string): Uint8Array {
  const bytes = getBytes(jwk, name);
  if (bytes.length === 0) dataError(`The JWK "${name}" member was empty.`);
  if (bytes.length > 1 && bytes[0] === 0)
    dataError(`The JWK "${name}" member contained a leading zero.`);
  return bytes;
}

export function getSized(jwk: Jwk, name: string, size: number): Uint8Array {
  const bytes = getBytes(jwk, name);
  if (bytes.length !== size)
    dataError(
      `The JWK's "${name}" member defines an octet string of length ${bytes.length} bytes but should be ${size}`,
    );
  return bytes;
}

function isSubset(mask: number, usages: number): boolean {
  return (mask & usages) === usages;
}

function keyOpsMask(keyOps: unknown): number {
  if (!Array.isArray(keyOps)) wrongType("key_ops", "list");
  const seen = new Set<string>();
  let mask = 0;
  for (const [index, op] of keyOps.entries()) {
    if (typeof op !== "string") wrongType(`key_ops[${index}]`, "string");
    if (seen.has(op))
      dataError(
        'The "key_ops" member of the JWK dictionary contains duplicate usages.',
      );
    seen.add(op);
    const bit = USAGES.indexOf(op);
    if (bit !== -1) mask |= 1 << bit;
  }
  return mask;
}

function verifyUsages(jwk: Jwk, usages: number): void {
  const keyOps = member(jwk, "key_ops");
  const opsMask = keyOps === undefined ? 0 : keyOpsMask(keyOps);
  if (keyOps !== undefined && !isSubset(opsMask, usages))
    dataError(
      'The JWK "key_ops" member was inconsistent with that specified by the Web Crypto call. The JWK usage must be a superset of those requested',
    );
  const use = optionalString(jwk, "use");
  if (use === undefined) return;
  let useMask = 0;
  if (use === "enc") useMask = ENC_USAGES;
  else if (use === "sig") useMask = SIG_USAGES;
  else dataError('The JWK "use" member could not be parsed');
  if (!isSubset(useMask, usages))
    dataError(
      'The JWK "use" member was inconsistent with that specified by the Web Crypto call. The JWK usage must be a superset of those requested',
    );
  if (keyOps !== undefined && !isSubset(useMask, opsMask))
    dataError(
      'The JWK "use" and "key_ops" properties were both found but are inconsistent with each other.',
    );
}

export function verifyAlg(jwk: Jwk, alg: string): void {
  const value = optionalString(jwk, "alg");
  if (value !== undefined && value !== alg)
    dataError(
      'The JWK "alg" member was inconsistent with that specified by the Web Crypto call',
    );
}

export function readJwk(
  jwk: Jwk,
  isExtractable: boolean,
  usages: number,
  kty: string,
  alg = "",
): void {
  if (getString(jwk, "kty") !== kty)
    dataError(`The JWK "kty" member was not "${kty}"`);
  const ext = member(jwk, "ext");
  if (ext !== undefined && typeof ext !== "boolean")
    wrongType("ext", "boolean");
  if (ext === false && isExtractable)
    dataError(
      'The "ext" member of the JWK dictionary is inconsistent what that specified by the Web Crypto call',
    );
  verifyUsages(jwk, usages);
  if (alg !== "") verifyAlg(jwk, alg);
}

export function writeJwk(
  alg: string,
  isExtractable: boolean,
  usages: number,
  kty: string,
  members: Record<string, Uint8Array | string>,
): Jwk {
  const entries: Array<[string, unknown]> = [
    ["key_ops", usageNames(usages)],
    ["ext", isExtractable],
    ["kty", kty],
  ];
  if (alg !== "") entries.push(["alg", alg]);
  for (const [name, value] of Object.entries(members))
    entries.push([name, typeof value === "string" ? value : encode(value)]);
  entries.sort(([a], [b]) => (a < b ? -1 : 1));
  return Object.fromEntries(entries);
}
