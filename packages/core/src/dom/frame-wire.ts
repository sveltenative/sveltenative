export const FRAME_VIEW = "#iframe";

type Node = string | number | boolean | null | Array<unknown>;

const VIEWS = [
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
const ERRORS = [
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

const RELAY = String.raw`(() => {
  const VIEWS = ${JSON.stringify(VIEWS)};
  const ERRORS = ${JSON.stringify(ERRORS)};
  const bytesOf = (items) => Uint8Array.from(items).buffer;
  const encode = (root) => {
    const seen = new Map();
    const walk = (value) => {
      if (typeof value === "string" || typeof value === "boolean") return value;
      if (typeof value === "number")
        return Number.isFinite(value) && !Object.is(value, -0) ? value : ["n", Object.is(value, -0) ? "-0" : String(value)];
      if (typeof value === "bigint") return ["g", String(value)];
      if (value === undefined) return ["u"];
      if (value === null || typeof value !== "object") return null;
      if (seen.has(value)) return ["@", seen.get(value)];
      seen.set(value, seen.size);
      if (Array.isArray(value)) return ["a", Array.from(value, walk)];
      if (value instanceof Date) return ["d", value.getTime()];
      if (value instanceof RegExp) return ["r", value.source, value.flags];
      if (value instanceof Map) return ["m", Array.from(value, ([key, item]) => [walk(key), walk(item)])];
      if (value instanceof Set) return ["t", Array.from(value, walk)];
      if (value instanceof ArrayBuffer) return ["x", [...new Uint8Array(value)]];
      if (ArrayBuffer.isView(value))
        return ["v", value.constructor.name, [...new Uint8Array(value.buffer, value.byteOffset, value.byteLength)]];
      if (value instanceof Error) return ["e", value.name, value.message];
      return ["o", Object.keys(value).map((key) => [key, walk(value[key])])];
    };
    return JSON.stringify(walk(root));
  };
  const decode = (text) => {
    const refs = [];
    const walk = (node) => {
      if (!Array.isArray(node)) return node;
      const [tag, first, second] = node;
      if (tag === "u") return undefined;
      if (tag === "n") return Number(first);
      if (tag === "g") return BigInt(first);
      if (tag === "@") return refs[first];
      const index = refs.length;
      const keep = (value) => (refs[index] = value);
      refs.push(null);
      switch (tag) {
        case "a": { const out = keep([]); for (const item of first) out.push(walk(item)); return out; }
        case "o": {
          const out = keep({});
          for (const [key, item] of first)
            Object.defineProperty(out, key, { value: walk(item), writable: true, enumerable: true, configurable: true });
          return out;
        }
        case "m": { const out = keep(new Map()); for (const [key, item] of first) out.set(walk(key), walk(item)); return out; }
        case "t": { const out = keep(new Set()); for (const item of first) out.add(walk(item)); return out; }
        case "d": return keep(new Date(first));
        case "r": return keep(new RegExp(first, second));
        case "x": return keep(bytesOf(first));
        case "v": return keep(VIEWS.includes(first) ? new globalThis[first](bytesOf(second)) : new Uint8Array(bytesOf(second)));
        case "e": return keep(new (ERRORS.includes(first) ? globalThis[first] : Error)(second));
        default: return null;
      }
    };
    return walk(JSON.parse(text));
  };
  const config = JSON.parse(document.currentScript.dataset.config);
  const here = location.protocol + "//" + location.host;
  const swap = (url, from, to) =>
    here !== config.origin && typeof url === "string" && (url === from || url.startsWith(from + "/")) ? to + url.slice(from.length) : url;
  const inward = (url) => swap(url, config.origin, here);
  const outward = (url) => swap(url, here, config.origin);
  const native = window.webkit?.messageHandlers?.sveltenative ?? window.sveltenative;
  const send = (detail) => native.postMessage(JSON.stringify({ ...detail, key: config.key }));
  const frame = document.createElement("iframe");
  const assign = (name, value) =>
    value == null ? frame.removeAttribute(name) : frame.setAttribute(name, name === "src" ? inward(value) : value);
  for (const [name, value] of config.attributes) assign(name, value);
  frame.addEventListener("load", () => send({ type: "load" }));
  frame.addEventListener("focus", () => send({ type: "focus" }));
  window.addEventListener("message", (event) => {
    if (event.source == null || event.source !== frame.contentWindow) return;
    let data;
    try {
      data = encode(event.data);
    } catch {
      return;
    }
    send({ type: "message", data, origin: outward(event.origin) });
  });
  const ROLES = { A: "link", BUTTON: "button", SELECT: "combobox", TEXTAREA: "textbox", IMG: "image", SUMMARY: "button" };
  const INPUTS = { button: "button", submit: "button", reset: "button", image: "button", checkbox: "checkbox", radio: "radio", range: "slider", search: "searchbox" };
  const clean = (text) => (text ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  const roleOf = (element) => {
    const role = element.getAttribute("role");
    if (role != null) return role;
    if (/^H[1-6]$/.test(element.tagName)) return "heading";
    if (element.tagName !== "INPUT") return ROLES[element.tagName] ?? null;
    return element.type === "hidden" ? null : (INPUTS[element.type] ?? "textbox");
  };
  const nameOf = (element) => {
    const doc = element.ownerDocument;
    const labelled = (element.getAttribute("aria-labelledby") ?? "")
      .split(/\s+/)
      .map((id) => doc.getElementById(id)?.textContent)
      .filter((text) => text != null);
    const labels = [...(element.labels ?? [])].map((label) => label.textContent);
    const button = element.tagName === "INPUT" && INPUTS[element.type] === "button" ? element.value : null;
    const contents = element.tagName === "INPUT" || element.tagName === "SELECT" || element.tagName === "TEXTAREA" ? null : element.textContent;
    const found = [
      element.getAttribute("aria-label"),
      labelled.join(" "),
      element.getAttribute("alt"),
      labels.join(" "),
      button,
      contents,
      element.getAttribute("title"),
      element.getAttribute("placeholder"),
    ].find((text) => clean(text) !== "");
    return clean(found);
  };
  const read = () => {
    let doc = null;
    try {
      doc = frame.contentDocument;
    } catch {}
    const url = outward(doc?.URL ?? frame.getAttribute("src") ?? "about:blank");
    if (doc == null) return JSON.stringify({ url, isReadable: false });
    const elements = [];
    for (const element of doc.querySelectorAll("a[href], button, input, select, textarea, img, summary, h1, h2, h3, h4, h5, h6, [role]")) {
      const box = element.getBoundingClientRect();
      if (box.width === 0 || box.height === 0 || element.closest("[aria-hidden=true]") != null) continue;
      const role = roleOf(element);
      if (role == null || role === "none" || role === "presentation") continue;
      const entry = { role, label: nameOf(element), frame: [box.x, box.y, box.width, box.height] };
      if (role === "checkbox" || role === "radio") entry.checked = element.checked === true;
      else if (role === "textbox" || role === "searchbox" || role === "combobox") entry.value = element.value ?? "";
      elements.push(entry);
    }
    return JSON.stringify({ url, elements });
  };
  window.__sveltenative = {
    post: (data, origin) => frame.contentWindow?.postMessage(decode(data), inward(origin)),
    set: assign,
    navigate: (url) => frame.contentWindow?.location.replace(inward(url)),
    read,
  };
  document.body.append(frame);
  send({ type: "ready" });
})();`;

function escapeAttribute(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
}

export function shell(
  attributes: Array<[string, string]>,
  key: string,
  origin: string,
): string {
  const config = escapeAttribute(JSON.stringify({ attributes, key, origin }));
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent}iframe{display:block;box-sizing:border-box;border:0;width:100%;height:100%}</style></head><body><script data-config="${config}">${RELAY}</script></body></html>`;
}
