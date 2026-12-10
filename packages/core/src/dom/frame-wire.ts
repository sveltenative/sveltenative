export const FRAME_VIEW = "#iframe";

type Node = string | number | boolean | null | Array<unknown>;

export const VIEWS = [
  "Int8Array",
  "Uint8Array",
  "Uint8ClampedArray",
  "Int16Array",
  "Uint16Array",
  "Int32Array",
  "Uint32Array",
  "Float32Array",
  "Float64Array",
  "BigInt64Array",
  "BigUint64Array",
  "DataView",
];
export const ERRORS = [
  "Error",
  "EvalError",
  "RangeError",
  "ReferenceError",
  "SyntaxError",
  "TypeError",
  "URIError",
];

function bytesOf(items: unknown): ArrayBuffer {
  return Uint8Array.from(Array.isArray(items) ? (items as Array<number>) : [])
    .buffer;
}

function create(name: string, buffer: ArrayBuffer): unknown {
  const type: unknown = VIEWS.includes(name)
    ? Reflect.get(globalThis, name)
    : null;
  if (typeof type !== "function") return new Uint8Array(buffer);
  return Reflect.construct(type, [buffer]);
}

function errorOf(name: string, message: string): unknown {
  const type: unknown = ERRORS.includes(name)
    ? Reflect.get(globalThis, name)
    : null;
  if (typeof type !== "function") return new Error(message);
  return Reflect.construct(type, [message]);
}

function primitive(value: unknown): Node {
  switch (typeof value) {
    case "string":
    case "boolean": {
      return value;
    }
    case "number": {
      if (Number.isFinite(value) && !Object.is(value, -0)) return value;
      return ["n", Object.is(value, -0) ? "-0" : String(value)];
    }
    case "bigint": {
      return ["g", String(value)];
    }
    case "undefined": {
      return ["u"];
    }
    default: {
      return null;
    }
  }
}

function leaf(value: object): Node {
  if (value instanceof Date) return ["d", value.getTime()];
  if (value instanceof RegExp) return ["r", value.source, value.flags];
  if (value instanceof ArrayBuffer) return ["x", [...new Uint8Array(value)]];
  if (ArrayBuffer.isView(value))
    return [
      "v",
      value.constructor.name,
      [...new Uint8Array(value.buffer, value.byteOffset, value.byteLength)],
    ];
  if (value instanceof Error) return ["e", value.name, value.message];
  return null;
}

export function encode(root: unknown): string {
  const seen = new Map<object, number>();
  const walk = (value: unknown): Node => {
    if (typeof value !== "object" || value === null) return primitive(value);
    const index = seen.get(value);
    if (index != null) return ["@", index];
    seen.set(value, seen.size);
    const found = leaf(value);
    if (found != null) return found;
    if (Array.isArray(value)) return ["a", Array.from(value, walk)];
    if (value instanceof Map)
      return ["m", Array.from(value, ([key, item]) => [walk(key), walk(item)])];
    if (value instanceof Set) return ["t", Array.from(value, walk)];
    return [
      "o",
      Object.keys(value).map((key) => [key, walk(Reflect.get(value, key))]),
    ];
  };
  return JSON.stringify(walk(root));
}

const SCALARS = new Map<string, (first: unknown) => unknown>([
  ["u", () => {}],
  ["n", Number],
  ["g", (first) => BigInt(String(first))],
]);

const LEAVES = new Map<string, (first: unknown, second: unknown) => unknown>([
  ["d", (first) => new Date(Number(first))],
  ["r", (first, second) => new RegExp(String(first), String(second))],
  ["x", (first) => bytesOf(first)],
  ["v", (first, second) => create(String(first), bytesOf(second))],
  ["e", (first, second) => errorOf(String(first), String(second))],
]);

function container(tag: string): object {
  if (tag === "a") return [];
  if (tag === "m") return new Map();
  if (tag === "t") return new Set();
  return {};
}

function fill(
  out: object,
  items: Array<unknown>,
  walk: (node: unknown) => unknown,
): void {
  for (const item of items) {
    const pair: Array<unknown> = Array.isArray(item) ? item : [];
    const [key, value] = pair;
    if (out instanceof Map) out.set(walk(key), walk(value));
    else if (out instanceof Set) out.add(walk(item));
    else if (Array.isArray(out)) out.push(walk(item));
    else
      Object.defineProperty(out, String(key), {
        value: walk(value),
        writable: true,
        enumerable: true,
        configurable: true,
      });
  }
}

export function decode(text: string): unknown {
  const refs: Array<unknown> = [];
  const walk = (node: unknown): unknown => {
    if (!Array.isArray(node)) return node;
    const [tag, first, second] = node as [string, unknown, unknown];
    if (tag === "@") return refs[Number(first)];
    const scalar = SCALARS.get(tag);
    if (scalar != null) return scalar(first);
    const index = refs.length;
    const build = LEAVES.get(tag);
    if (build != null) {
      refs.push(build(first, second));
      return refs[index];
    }
    const out = container(tag);
    refs.push(out);
    fill(out, Array.isArray(first) ? (first as Array<unknown>) : [], walk);
    return out;
  };
  return walk(JSON.parse(text));
}
