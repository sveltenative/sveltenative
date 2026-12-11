import type {
  FunctionMember,
  ParsedSpec,
  Slot,
  Spec,
  SpecType,
} from "./spec.ts";
import { slotsOf } from "./spec.ts";

export function isDeferred(member: FunctionMember): boolean {
  return member.isAsync || member.returns.kind === "stream";
}

export function isDirect(type: SpecType, isAsync = false): boolean {
  switch (type.kind) {
    case "number":
    case "int":
    case "boolean":
    case "string":
    case "enum":
    case "callback": {
      return true;
    }
    case "buffer": {
      return !isAsync;
    }
    default: {
      return false;
    }
  }
}

export function isDirectResult(type: SpecType): boolean {
  return type.kind === "void" || (type.kind !== "buffer" && isDirect(type));
}

const locals = { next: 0 };

function local(): string {
  locals.next += 1;
  return `x${locals.next}`;
}

export function encode(type: SpecType, value: string, w = "w"): string {
  switch (type.kind) {
    case "number": {
      return `${w}.f64(${value});`;
    }
    case "int": {
      return `${w}.i32(${value});`;
    }
    case "bigint": {
      return `${w}.i64(${value});`;
    }
    case "boolean": {
      return `${w}.bool(${value});`;
    }
    case "string": {
      return `${w}.str(${value});`;
    }
    case "void": {
      return "";
    }
    case "unknown": {
      return `${w}.json(${value});`;
    }
    case "date": {
      return `${w}.f64(${value}.getTime());`;
    }
    case "url": {
      return `${w}.str(String(${value}));`;
    }
    case "buffer": {
      return `${w}.buf(${value});`;
    }
    case "blob":
    case "file": {
      return `${w}.blob(${value});`;
    }
    case "enum": {
      return `${w}.u8(${w}.index(${type.name}$, ${value}));`;
    }
    case "record":
    case "union": {
      return `e$${type.name}(${w}, ${value});`;
    }
    case "array": {
      const item = local();
      return `${w}.arr(${value}, (${w}, ${item}) => { ${encode(type.item, item, w)} });`;
    }
    case "map": {
      const item = local();
      return `${w}.dict(${value}, (${w}, ${item}) => { ${encode(type.value, item, w)} });`;
    }
    case "optional": {
      const item = local();
      return `${w}.opt(${value}, (${w}, ${item}) => { ${encode(type.inner, item, w)} });`;
    }
    default: {
      return `${w}.handle(${value});`;
    }
  }
}

export function decode(type: SpecType, r = "r"): string {
  switch (type.kind) {
    case "number": {
      return `${r}.f64()`;
    }
    case "int": {
      return `${r}.i32()`;
    }
    case "bigint": {
      return `${r}.i64()`;
    }
    case "boolean": {
      return `${r}.bool()`;
    }
    case "string": {
      return `${r}.str()`;
    }
    case "void": {
      return "undefined";
    }
    case "unknown": {
      return `${r}.json()`;
    }
    case "date": {
      return `new Date(${r}.f64())`;
    }
    case "url": {
      return `new URL(${r}.str())`;
    }
    case "buffer": {
      return `${r}.buf(${JSON.stringify(type.view)})`;
    }
    case "blob":
    case "file": {
      return `${r}.blob(${JSON.stringify(type.kind)})`;
    }
    case "enum": {
      return `${type.name}$[${r}.u8()]`;
    }
    case "record":
    case "union": {
      return `d$${type.name}(${r})`;
    }
    case "array": {
      return `${r}.arr((${r}) => ${decode(type.item, r)})`;
    }
    case "map": {
      return `${r}.dict((${r}) => ${decode(type.value, r)})`;
    }
    case "optional": {
      return `${r}.opt((${r}) => ${decode(type.inner, r)}, ${type.isNull ? "null" : "undefined"})`;
    }
    default: {
      return `${r}.handle()`;
    }
  }
}

function types(spec: Spec): Array<string> {
  const lines: Array<string> = Array.from(
    spec.enums,
    (item) => `const ${item.name}$ = ${JSON.stringify(item.values)};`,
  );
  for (const record of spec.records) {
    const writes = record.fields
      .map((field) => encode(field.type, `v[${JSON.stringify(field.name)}]`))
      .join(" ");
    lines.push(
      `function e$${record.name}(w, v) { ${writes} }`,
      `function d$${record.name}(r) { const o = {}; ${record.fields
        .map((field) =>
          field.type.kind === "optional" && !field.type.isNull
            ? `{ const x = ${decode(field.type)}; if (x !== undefined) o[${JSON.stringify(field.name)}] = x; }`
            : `o[${JSON.stringify(field.name)}] = ${decode(field.type)};`,
        )
        .join(" ")} return o; }`,
    );
  }
  for (const union of spec.unions) {
    const tag = JSON.stringify(union.tag);
    lines.push(
      `function e$${union.name}(w, v) { switch (v[${tag}]) { ${union.variants
        .map(
          (variant, index) =>
            `case ${JSON.stringify(variant.value)}: w.u8(${index}); e$${variant.record}(w, v); return;`,
        )
        .join(
          " ",
        )} default: throw new TypeError(${JSON.stringify(`${union.name}.${union.tag} must be `)} + ${JSON.stringify(union.variants.map((variant) => variant.value).join(", "))}); } }`,
      `function d$${union.name}(r) { switch (r.u8()) { ${union.variants
        .map(
          (variant, index) =>
            `case ${index}: return { ${tag}: ${JSON.stringify(variant.value)}, ...d$${variant.record}(r) };`,
        )
        .join(" ")} default: return r.bad(); } }`,
    );
  }
  return lines;
}

function settle(type: SpecType): string {
  if (type.kind === "enum") return `(v) => ${type.name}$[v]`;
  if (isDirectResult(type)) return "null";
  return `(v) => n.decode(v, (r) => ${decode(type)})`;
}

function result(type: SpecType, call: string): string {
  if (type.kind === "void") return `void ${call}`;
  if (type.kind === "enum") return `${type.name}$[${call}]`;
  if (isDirectResult(type)) return call;
  return `n.read(${call}, (r) => ${decode(type)})`;
}

function callbackArgument(type: SpecType, name: string): string {
  if (type.kind !== "callback") return name;
  const [param] = type.params;
  const decoder = param == null ? "null" : `(r) => ${decode(param.type)}`;
  const encoder =
    type.returns.kind === "void"
      ? "null"
      : `(w, v) => { ${encode(type.returns, "v")} }`;
  return `n.callback(${name}, ${decoder}, ${encoder})`;
}

function functionMake(member: FunctionMember): string {
  const { params, returns } = member;
  const isDeferredCall = isDeferred(member);
  const names = params.map((_, index) => `a${index}`);
  const direct: Array<string> = [];
  const writes: Array<string> = [];
  let signal = "";
  for (const [index, param] of params.entries()) {
    const name = names[index] ?? "";
    const type = param.type.kind === "optional" ? param.type.inner : param.type;
    if (type.kind === "signal") signal = `, ${name}`;
    else if (type.kind === "callback")
      direct.push(callbackArgument(type, name));
    else if (param.type.kind === "enum")
      direct.push(`n.index(${param.type.name}$, ${name})`);
    else if (isDirect(param.type, isDeferredCall)) direct.push(name);
    else writes.push(encode(param.type, name));
  }
  const prefix =
    writes.length === 0 ? "" : `const w = n.w(); ${writes.join(" ")} `;
  const list = names.join(", ");
  if (isDeferredCall) {
    const args = ["id", "c", ...direct].join(", ");
    const start = `(c) => { ${prefix}h.nativeCall(${args}); }`;
    return returns.kind === "stream"
      ? `(n, id) => { const h = n.h; return (${list}) => n.stream(${start}, ${settle(returns.item)}${signal}); }`
      : `(n, id) => { const h = n.h; return (${list}) => n.async(${start}, ${settle(returns)}${signal}); }`;
  }
  const args = ["id", ...direct].join(", ");
  const body = result(returns, `h.nativeCall(${args})`);
  return `(n, id) => { const h = n.h; return (${list}) => { ${prefix}return ${body}; }; }`;
}

function make(slot: Slot): string {
  switch (slot.kind) {
    case "function": {
      return functionMake(slot.member);
    }
    case "get": {
      return `(n, id) => { const h = n.h; return () => ${result(slot.member.type, "h.nativeCall(id)")}; }`;
    }
    case "set": {
      const { type } = slot.member;
      if (isDirect(type))
        return `(n, id) => { const h = n.h; return (v) => { h.nativeCall(id, ${type.kind === "enum" ? `n.index(${type.name}$, v)` : "v"}); }; }`;
      return `(n, id) => { const h = n.h; return (v) => { const w = n.w(); ${encode(type, "v")} h.nativeCall(id); }; }`;
    }
    case "event": {
      const { detail, result: answer } = slot.member;
      const decoder = `(r) => ${decode(detail)}`;
      return answer.kind === "void"
        ? `{ decode: ${decoder} }`
        : `{ decode: ${decoder}, answer: (w, v) => { ${encode(answer, "v")} } }`;
    }
    default: {
      return "null";
    }
  }
}

function slotEntry(slot: Slot): string {
  const member = slot.member;
  if (slot.kind === "observe")
    return `{"k":"o","name":${JSON.stringify(member.name)}}`;
  const kind = { function: "f", get: "g", set: "s", event: "e" }[slot.kind];
  const info: Record<string, unknown> = { k: kind, name: member.name };
  if (member.kind === "function") {
    info.async = member.isAsync;
    info.params = member.params;
    info.returns = member.returns;
    info.requires = member.requires;
  } else if (member.kind === "property") {
    info.type = member.type;
    info.observed = member.isObserved;
  } else {
    info.detail = member.detail;
    info.result = member.result;
  }
  const json = JSON.stringify(info, (key, value: unknown) =>
    key === "doc" ? undefined : value,
  ).slice(0, -1);
  return slot.kind === "event"
    ? `${json}, ...${make(slot)} }`
    : `${json}, make: ${make(slot)} }`;
}

export function descriptor(
  spec: Spec,
  isDev = true,
): { prelude: string; value: string } {
  locals.next = 0;
  const slots = slotsOf(spec.members).map((slot) => slotEntry(slot));
  const table = JSON.stringify(
    {
      enums: Object.fromEntries(
        spec.enums.map((item) => [item.name, item.values]),
      ),
      records: Object.fromEntries(
        spec.records.map((item) => [item.name, item.fields]),
      ),
      unions: Object.fromEntries(spec.unions.map((item) => [item.name, item])),
    },
    (key, value: unknown) => (key === "doc" ? undefined : value),
  );
  return {
    prelude: types(spec).join("\n"),
    value: `{ name: ${JSON.stringify(spec.name)}, hash: ${JSON.stringify(spec.hash)}, isDev: ${isDev}, permissions: ${JSON.stringify(spec.permissions)}, types: ${table}, slots: [\n  ${slots.join(",\n  ")}\n] }`,
  };
}

export function transformSpec(
  code: string,
  spec: ParsedSpec,
  environment: "native" | "web",
  isDev = true,
): string {
  const { prelude, value } = descriptor(spec, isDev);
  const { web } = spec.call;
  let head = code.slice(0, spec.call.start);
  let call = code.slice(spec.call.start, spec.call.end);
  if (web != null) {
    const start = web.start - spec.call.start;
    const end = web.end - spec.call.start;
    const source = code.slice(web.start, web.end);
    const target = /import\(\s*(["'][^"']+["'])\s*\)/.exec(source)?.[1];
    let replacement = "undefined";
    if (environment === "web")
      if (target == null) replacement = source;
      else {
        head = `import * as web$ from ${target};\n${head}`;
        replacement = "web$";
      }
    call = call.slice(0, start) + replacement + call.slice(end);
  }
  const close = call.lastIndexOf(")");
  const args = call.slice(0, close).trimEnd();
  const hasOptions = !/\(\s*["'][^"']*["']\s*$/.test(args);
  const withDescriptor = `${args}${hasOptions ? "" : ", {}"}, desc$())`;
  return `${head}${withDescriptor}${code.slice(spec.call.end)}\n${prelude}\nfunction desc$() {\n  return ${value};\n}\n`;
}
