import type {
  EventMember,
  FunctionMember,
  PropertyMember,
  Slot,
  Spec,
  SpecType,
} from "./spec.ts";
import { isDeferred, isDirect } from "./generate-js.ts";
import { camel, pascal, slotsOf } from "./spec.ts";

const RESERVED = new Set(
  "associatedtype class deinit enum extension fileprivate func import init inout internal let open operator private precedencegroup protocol public rethrows static struct subscript typealias var break case catch continue default defer do else fallthrough for guard if in repeat return throw switch where while Any as await false is nil self Self super throws true try".split(
    " ",
  ),
);

function name(text: string): string {
  return RESERVED.has(text) ? `\`${text}\`` : text;
}

function caseName(value: string): string {
  return name(camel(value) || "empty");
}

function comment(doc: string, indent = ""): string {
  if (doc === "") return "";
  return `${doc
    .split("\n")
    .map((line) => `${indent}///${line === "" ? "" : ` ${line}`}`)
    .join("\n")}\n`;
}

export function swiftType(type: SpecType): string {
  switch (type.kind) {
    case "number": {
      return "Double";
    }
    case "int": {
      return "Int";
    }
    case "bigint": {
      return "Int64";
    }
    case "boolean": {
      return "Bool";
    }
    case "string": {
      return "String";
    }
    case "void": {
      return "Void";
    }
    case "unknown": {
      return "JSONValue";
    }
    case "date": {
      return "Date";
    }
    case "url": {
      return "URL";
    }
    case "blob":
    case "file": {
      return "BlobRef";
    }
    case "buffer": {
      return "Data";
    }
    case "enum":
    case "record":
    case "union":
    case "object": {
      return type.name;
    }
    case "array": {
      return `[${swiftType(type.item)}]`;
    }
    case "map": {
      return `[String: ${swiftType(type.value)}]`;
    }
    case "optional": {
      return `${swiftType(type.inner)}?`;
    }
    case "callback": {
      const [param] = type.params;
      return `JSFunction<${param == null ? "Void" : swiftType(param.type)}, ${swiftType(type.returns)}>`;
    }
    case "stream": {
      return `AsyncThrowingStream<${swiftType(type.item)}, Error>`;
    }
    case "signal": {
      return "Never";
    }
    default: {
      return "Never";
    }
  }
}

function read(type: SpecType): string {
  switch (type.kind) {
    case "number": {
      return `r.f64()`;
    }
    case "int": {
      return `r.int()`;
    }
    case "bigint": {
      return `r.i64()`;
    }
    case "boolean": {
      return `r.bool()`;
    }
    case "string": {
      return `r.string()`;
    }
    case "unknown": {
      return `r.json()`;
    }
    case "date": {
      return `r.date()`;
    }
    case "url": {
      return `r.url()`;
    }
    case "blob":
    case "file": {
      return `r.blob()`;
    }
    case "buffer": {
      return `r.buffer()`;
    }
    case "enum": {
      return `r.enumeration(${type.name}.self)`;
    }
    case "record":
    case "union": {
      return `${type.name}(reading: &r)`;
    }
    case "array": {
      return `r.array { (r: inout NativeReader) throws in try ${read(type.item)} }`;
    }
    case "map": {
      return `r.map { (r: inout NativeReader) throws in try ${read(type.value)} }`;
    }
    case "optional": {
      return `r.optional { (r: inout NativeReader) throws in try ${read(type.inner)} }`;
    }
    default: {
      return `r.unsupported()`;
    }
  }
}

function write(type: SpecType, value: string): string {
  switch (type.kind) {
    case "number": {
      return `w.f64(${value})`;
    }
    case "int": {
      return `try w.int(${value})`;
    }
    case "bigint": {
      return `w.i64(${value})`;
    }
    case "boolean": {
      return `w.bool(${value})`;
    }
    case "string": {
      return `w.string(${value})`;
    }
    case "void": {
      return "";
    }
    case "unknown": {
      return `w.json(${value})`;
    }
    case "date": {
      return `w.date(${value})`;
    }
    case "url": {
      return `w.url(${value})`;
    }
    case "blob":
    case "file": {
      return `w.blob(${value})`;
    }
    case "buffer": {
      return `w.buffer(${value})`;
    }
    case "enum": {
      return `w.enumeration(${value})`;
    }
    case "record":
    case "union": {
      return `try ${value}.write(to: &w)`;
    }
    case "array": {
      return `try w.array(${value}) { (w: inout NativeWriter, x) throws in ${write(type.item, "x")} }`;
    }
    case "map": {
      return `try w.map(${value}) { (w: inout NativeWriter, x) throws in ${write(type.value, "x")} }`;
    }
    case "optional": {
      return `try w.optional(${value}) { (w: inout NativeWriter, x) throws in ${write(type.inner, "x")} }`;
    }
    default: {
      return `w.unsupported()`;
    }
  }
}

function argument(type: SpecType, index: number): string {
  switch (type.kind) {
    case "number": {
      return `a.number(${index})`;
    }
    case "int": {
      return `a.int(${index})`;
    }
    case "boolean": {
      return `a.bool(${index})`;
    }
    case "string": {
      return `a.string(${index})`;
    }
    case "enum": {
      return `a.enumeration(${index}, ${type.name}.self)`;
    }
    case "buffer": {
      return `a.buffer(${index})`;
    }
    case "callback": {
      const [param] = type.params;
      const encode =
        param == null
          ? "{ _, _ in }"
          : `{ (w: inout NativeWriter, x) throws in ${write(param.type, "x")} }`;
      const decode =
        type.returns.kind === "void"
          ? "{ _ in }"
          : `{ (r: inout NativeReader) throws in try ${read(type.returns)} }`;
      return `a.callback(${index}, encode: ${encode}, decode: ${decode})`;
    }
    default: {
      return `a.unsupported(${index})`;
    }
  }
}

function result(type: SpecType, value: string): string {
  switch (type.kind) {
    case "void": {
      return `${value}\n      return .void`;
    }
    case "number": {
      return `return .number(${value})`;
    }
    case "int": {
      return `return .number(Double(${value}))`;
    }
    case "boolean": {
      return `return .bool(${value})`;
    }
    case "string": {
      return `return .string(${value})`;
    }
    case "enum": {
      return `return .number(Double(${value}.nativeIndex))`;
    }
    default: {
      return `let value = ${value}\n      var w = NativeWriter()\n      ${write(type, "value")}\n      return .bytes(w.bytes)`;
    }
  }
}

function decodeArguments(member: FunctionMember): {
  lines: Array<string>;
  call: string;
} {
  const lines: Array<string> = [];
  const labels: Array<string> = [];
  const isDeferredCall = isDeferred(member);
  let direct = isDeferredCall ? 1 : 0;
  const params = member.params.filter((param) => !isSignal(param.type));
  if (params.some((param) => !isDirect(param.type, isDeferredCall)))
    lines.push("var r = a.reader");
  for (const [index, param] of params.entries()) {
    const value = isDirect(param.type, isDeferredCall)
      ? argument(param.type, direct++)
      : read(param.type);
    lines.push(`let p${index} = try ${value}`);
    labels.push(`${param.name}: p${index}`);
  }
  return { lines, call: `self.${name(member.name)}(${labels.join(", ")})` };
}

function isSignal(type: SpecType): boolean {
  return (type.kind === "optional" ? type.inner : type).kind === "signal";
}

function slotCode(slot: Slot, spec: Spec): string {
  switch (slot.kind) {
    case "function": {
      const { lines, call } = decodeArguments(slot.member);
      const body = lines.map((line) => `      ${line}\n`).join("");
      const { returns } = slot.member;
      if (returns.kind === "stream")
        return `.stream { a in\n${body}      return NativeStream(try ${call}, latest: ${returns.latest}) { item in\n        ${result(returns.item, "item").replaceAll("\n      ", "\n        ")}\n      }\n    }`;
      if (slot.member.isAsync)
        return `.async { a in\n${body}      return {\n        ${result(slot.member.returns, `try await ${call}`).replaceAll("\n      ", "\n        ")}\n      }\n    }`;
      return `.sync { a in\n${body}      ${result(slot.member.returns, `try ${call}`)}\n    }`;
    }
    case "get": {
      return `.sync { _ in\n      ${result(slot.member.type, `self.${name(slot.member.name)}`)}\n    }`;
    }
    case "set": {
      const { type } = slot.member;
      const value = isDirect(type) ? argument(type, 0) : read(type);
      return `.sync { a in\n${isDirect(type) ? "" : "      var r = a.reader\n"}      self.${name(slot.member.name)} = try ${value}\n      return .void\n    }`;
    }
    case "event":
    case "observe": {
      return `.event { active in self.observe(.${caseName(slot.member.name)}, active: active) }`;
    }
    default: {
      return `.unsupported(${JSON.stringify(spec.name)})`;
    }
  }
}

function signature(member: FunctionMember): string {
  const params = member.params
    .filter((param) => !isSignal(param.type))
    .map((param) => `${param.name}: ${swiftType(param.type)}`)
    .join(", ");
  const effects = member.isAsync ? " async throws" : " throws";
  const returns =
    member.returns.kind === "void" ? "" : ` -> ${swiftType(member.returns)}`;
  return `${member.isAsync ? "@concurrent " : ""}func ${name(member.name)}(${params})${effects}${returns}`;
}

function requirement(member: FunctionMember | PropertyMember): string {
  if (member.kind === "function")
    return `${comment(member.doc, "  ")}  ${signature(member)}`;
  return `${comment(member.doc, "  ")}  var ${name(member.name)}: ${swiftType(member.type)} { get${member.isReadonly ? "" : " set"} }`;
}

function changer(property: PropertyMember, index: number): string {
  return `${comment(property.doc, "  ")}  public func ${property.name}DidChange() {\n    nativeEmit(${index}, nil)\n  }`;
}

function emitter(event: EventMember, index: number): string {
  const method = `emit${pascal(event.name)}`;
  const hasDetail = event.detail.kind !== "void";
  const param = hasDetail ? `_ detail: ${swiftType(event.detail)}` : "";
  const encode = hasDetail
    ? `    var w = NativeWriter()\n    do {\n      ${write(event.detail, "detail")}\n    } catch {\n      nativeFailed(error)\n      return\n    }\n    nativeEmit(${index}, w)`
    : `    nativeEmit(${index}, nil)`;
  return `${comment(event.doc, "  ")}  public func ${method}(${param}) {\n${encode}\n  }`;
}

function records(spec: Spec): Array<string> {
  const out: Array<string> = Array.from(
    spec.enums,
    (item) =>
      `${comment(item.doc)}public enum ${item.name}: String, NativeEnum {\n${item.values
        .map((value) => `  case ${caseName(value)} = ${JSON.stringify(value)}`)
        .join("\n")}\n}`,
  );
  for (const record of spec.records) {
    const fields = record.fields
      .map(
        (field) =>
          `${comment(field.doc, "  ")}  public var ${name(field.name)}: ${swiftType(field.type)}`,
      )
      .join("\n");
    const params = record.fields
      .map(
        (field) =>
          `${field.name}: ${swiftType(field.type)}${field.type.kind === "optional" ? " = nil" : ""}`,
      )
      .join(", ");
    const assigns = record.fields
      .map((field) => `    self.${name(field.name)} = ${name(field.name)}`)
      .join("\n");
    const reads = record.fields
      .map((field) => `    ${name(field.name)} = try ${read(field.type)}`)
      .join("\n");
    const writes = record.fields
      .map((field) => `    ${write(field.type, name(field.name))}`)
      .join("\n");
    out.push(
      `${comment(record.doc)}public struct ${record.name}: Sendable, Equatable {\n${fields}${fields === "" ? "" : "\n\n"}  public init(${params}) {\n${assigns}\n  }\n}`,
      `extension ${record.name}: NativeRecord {\n  public init(reading r: inout NativeReader) throws {\n${reads}\n  }\n\n  public func write(to w: inout NativeWriter) throws {\n${writes}\n  }\n}`,
    );
  }
  for (const union of spec.unions) {
    const cases = union.variants
      .map((variant) => `  case ${caseName(variant.value)}(${variant.record})`)
      .join("\n");
    const reads = union.variants
      .map(
        (variant, index) =>
          `    case ${index}: self = .${caseName(variant.value)}(try ${variant.record}(reading: &r))`,
      )
      .join("\n");
    const writes = union.variants
      .map(
        (variant, index) =>
          `    case .${caseName(variant.value)}(let value):\n      w.u8(${index})\n      try value.write(to: &w)`,
      )
      .join("\n");
    out.push(
      `${comment(union.doc)}public enum ${union.name}: Sendable, Equatable {\n${cases}\n}`,
      `extension ${union.name}: NativeRecord {\n  public init(reading r: inout NativeReader) throws {\n    switch try r.u8() {\n${reads}\n    default: throw DOMError.data(${JSON.stringify(`${union.name} has no such ${union.tag}`)})\n    }\n  }\n\n  public func write(to w: inout NativeWriter) throws {\n    switch self {\n${writes}\n    }\n  }\n}`,
    );
  }
  return out;
}

export function generateSwift(spec: Spec, source: string): string {
  const type = `${pascal(spec.name)}Spec`;
  const observable = spec.members.filter(
    (member) =>
      member.kind === "event" ||
      (member.kind === "property" && member.isObserved),
  );
  const observableType = `${pascal(spec.name)}Observable`;
  const requirements = spec.members
    .filter((member) => member.kind !== "event")
    .map((member) => requirement(member));
  if (observable.length > 0)
    requirements.push(
      `  func observe(_ member: ${observableType}, active: Bool)`,
    );
  const slots = slotsOf(spec.members);
  const extensions: Array<string> = [
    `  public static var nativeName: String { ${JSON.stringify(spec.name)} }`,
    `  public static var nativeHash: String { ${JSON.stringify(spec.hash)} }`,
  ];
  if (observable.length > 0)
    extensions.push(
      `  public func observe(_ member: ${observableType}, active: Bool) {}`,
    );
  for (const [index, slot] of slots.entries()) {
    if (slot.kind === "event") extensions.push(emitter(slot.member, index));
    else if (slot.kind === "observe")
      extensions.push(changer(slot.member, index));
  }
  extensions.push(
    `  public func nativeSlots() -> [NativeSlot] {\n    [\n    ${slots.map((slot) => slotCode(slot, spec)).join(",\n    ")},\n    ]\n  }`,
  );
  const parts = [
    `// Generated from ${source} by Svelte Native. Edits are overwritten.`,
    "import Foundation\nimport SvelteNative",
    ...records(spec),
  ];
  if (observable.length > 0)
    parts.push(
      `public enum ${observableType}: Sendable {\n${observable.map((member) => `  case ${caseName(member.name)}`).join("\n")}\n}`,
    );
  parts.push(
    `${comment(spec.doc)}@MainActor\npublic protocol ${type}: NativeModule {\n${requirements.join("\n")}\n}`,
    `extension ${type} {\n${extensions.join("\n\n")}\n}`,
  );
  return `${parts.join("\n\n")}\n`;
}
