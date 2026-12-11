import type {
  FunctionMember,
  PropertyMember,
  Slot,
  Spec,
  SpecType,
} from "./spec.ts";
import { isDeferred, isDirect } from "./generate-js.ts";
import { pascal, slotsOf } from "./spec.ts";

export const KOTLIN_PACKAGE = "dev.sveltenative.specs";

const RESERVED = new Set(
  "as break class continue do else false for fun if in interface is null object package return super this throw true try typealias typeof val var when while".split(
    " ",
  ),
);

function name(text: string): string {
  return RESERVED.has(text) ? `\`${text}\`` : text;
}

function comment(doc: string, indent = ""): string {
  if (doc === "") return "";
  const lines = doc.split("\n");
  if (lines.length === 1) return `${indent}/** ${doc} */\n`;
  return `${indent}/**\n${lines.map((line) => `${indent} *${line === "" ? "" : ` ${line}`}`).join("\n")}\n${indent} */\n`;
}

export function kotlinType(type: SpecType): string {
  switch (type.kind) {
    case "number": {
      return "Double";
    }
    case "int": {
      return "Int";
    }
    case "bigint": {
      return "Long";
    }
    case "boolean": {
      return "Boolean";
    }
    case "string": {
      return "String";
    }
    case "void": {
      return "Unit";
    }
    case "unknown": {
      return "JSONValue";
    }
    case "date": {
      return "java.util.Date";
    }
    case "url": {
      return "java.net.URI";
    }
    case "buffer": {
      return "ByteArray";
    }
    case "enum":
    case "record":
    case "union":
    case "object": {
      return type.name;
    }
    case "array": {
      return `List<${kotlinType(type.item)}>`;
    }
    case "map": {
      return `Map<String, ${kotlinType(type.value)}>`;
    }
    case "optional": {
      return `${kotlinType(type.inner)}?`;
    }
    case "callback": {
      const [param] = type.params;
      return `JSFunction<${param == null ? "Unit" : kotlinType(param.type)}, ${kotlinType(type.returns)}>`;
    }
    case "stream": {
      return `Flow<${kotlinType(type.item)}>`;
    }
    default: {
      return "Nothing";
    }
  }
}

function isSignal(type: SpecType): boolean {
  return (type.kind === "optional" ? type.inner : type).kind === "signal";
}

const nesting = { depth: 0 };

function read(type: SpecType, r = "r"): string {
  switch (type.kind) {
    case "number": {
      return `${r}.f64()`;
    }
    case "int": {
      return `${r}.int()`;
    }
    case "bigint": {
      return `${r}.i64()`;
    }
    case "boolean": {
      return `${r}.bool()`;
    }
    case "string": {
      return `${r}.string()`;
    }
    case "unknown": {
      return `${r}.json()`;
    }
    case "date": {
      return `${r}.date()`;
    }
    case "url": {
      return `${r}.url()`;
    }
    case "buffer": {
      return `${r}.buffer()`;
    }
    case "enum": {
      return `nativeEnum(${type.name}.entries, ${r}.u8())`;
    }
    case "record":
    case "union": {
      return `${type.name}.read(${r})`;
    }
    case "array": {
      return `${r}.array { ${read(type.item, "this")} }`;
    }
    case "map": {
      return `${r}.map { ${read(type.value, "this")} }`;
    }
    case "optional": {
      return `${r}.optional { ${read(type.inner, "this")} }`;
    }
    default: {
      return `${r}.unsupported()`;
    }
  }
}

function write(type: SpecType, value: string, w = "w"): string {
  switch (type.kind) {
    case "number": {
      return `${w}.f64(${value})`;
    }
    case "int": {
      return `${w}.int(${value})`;
    }
    case "bigint": {
      return `${w}.i64(${value})`;
    }
    case "boolean": {
      return `${w}.bool(${value})`;
    }
    case "string": {
      return `${w}.string(${value})`;
    }
    case "void": {
      return "";
    }
    case "unknown": {
      return `${w}.json(${value})`;
    }
    case "date": {
      return `${w}.date(${value})`;
    }
    case "url": {
      return `${w}.url(${value})`;
    }
    case "buffer": {
      return `${w}.buffer(${value})`;
    }
    case "enum": {
      return `${w}.u8(${value}.ordinal)`;
    }
    case "record": {
      return `${value}.write(${w})`;
    }
    case "union": {
      return `${value}.writeTagged(${w})`;
    }
    case "array":
    case "map":
    case "optional": {
      nesting.depth += 1;
      const item = `x${nesting.depth}`;
      const inner =
        type.kind === "array"
          ? type.item
          : type.kind === "map"
            ? type.value
            : type.inner;
      const body = write(inner, item, "this");
      nesting.depth -= 1;
      const method = type.kind === "optional" ? "optional" : type.kind;
      return `${w}.${method}(${value}) { ${item} -> ${body} }`;
    }
    default: {
      return `${w}.unsupported()`;
    }
  }
}

function jni(type: SpecType): string {
  switch (type.kind) {
    case "number": {
      return "D";
    }
    case "int":
    case "enum": {
      return "I";
    }
    case "boolean": {
      return "Z";
    }
    case "string": {
      return "Ljava/lang/String;";
    }
    case "buffer": {
      return "[B";
    }
    case "void": {
      return "V";
    }
    case "callback": {
      return "D";
    }
    default: {
      return "[B";
    }
  }
}

function jvm(type: SpecType): string {
  if (type.kind === "callback") return "Double";
  return type.kind === "enum" ? "Int" : kotlinType(type);
}

function argument(type: SpecType, value: string): string {
  if (type.kind === "callback") {
    const [param] = type.params;
    const encode =
      param == null ? "{}" : `{ x -> ${write(param.type, "x", "this")} }`;
    const decode =
      type.returns.kind === "void" ? "{}" : `{ ${read(type.returns, "this")} }`;
    return `${kotlinType(type).replace("JSFunction", "nativeCallback")}(${value}, ${encode}, ${decode})`;
  }
  return type.kind === "enum"
    ? `nativeEnum(${type.name}.entries, ${value})`
    : value;
}

function result(
  type: SpecType,
  value: string,
): { returns: string; body: string } {
  switch (type.kind) {
    case "void": {
      return { returns: "", body: value };
    }
    case "number":
    case "int":
    case "boolean":
    case "string": {
      return { returns: `: ${kotlinType(type)}`, body: `return ${value}` };
    }
    case "enum": {
      return { returns: ": Int", body: `return ${value}.ordinal` };
    }
    default: {
      return {
        returns: ": ByteArray",
        body: `val value = ${value}\n    val w = NativeWriter()\n    ${write(type, "value")}\n    return w.bytes()`,
      };
    }
  }
}

function asyncResult(type: SpecType, value: string): string {
  switch (type.kind) {
    case "void": {
      return `${value}\n      NativeResult.Void`;
    }
    case "number": {
      return `NativeResult.Number(${value})`;
    }
    case "int": {
      return `NativeResult.Number(${value}.toDouble())`;
    }
    case "boolean": {
      return `NativeResult.Bool(${value})`;
    }
    case "string": {
      return `NativeResult.Text(${value})`;
    }
    case "enum": {
      return `NativeResult.Number(${value}.ordinal.toDouble())`;
    }
    default: {
      return `val value = ${value}\n      val w = NativeWriter()\n      ${write(type, "value")}\n      NativeResult.Bytes(w.bytes())`;
    }
  }
}

function functionThunk(
  member: FunctionMember,
  index: number,
): { thunk: string; signature: string } {
  const params: Array<string> = [];
  const descriptors: Array<string> = [];
  const lines: Array<string> = [];
  const labels: Array<string> = [];
  const isDeferredCall = isDeferred(member);
  if (isDeferredCall) {
    params.push("call: Double");
    descriptors.push("D");
  }
  const kept = member.params.filter((param) => !isSignal(param.type));
  if (kept.some((param) => !isDirect(param.type, isDeferredCall)))
    lines.push("val r = nativeReader()");
  for (const [position, param] of kept.entries()) {
    if (isDirect(param.type, isDeferredCall)) {
      params.push(`a${position}: ${jvm(param.type)}`);
      descriptors.push(jni(param.type));
      labels.push(argument(param.type, `a${position}`));
    } else {
      lines.push(`val a${position} = ${read(param.type)}`);
      labels.push(`a${position}`);
    }
  }
  const call = `${name(member.name)}(${labels.join(", ")})`;
  const head = lines.map((line) => `    ${line}\n`).join("");
  const { returns: produced } = member;
  if (produced.kind === "stream")
    return {
      signature: `(${descriptors.join("")})V`,
      thunk: `  @Keep\n  protected fun __sn${index}(${params.join(", ")}) {\n${head}    nativeStream(call, ${call}, ${produced.latest}) { item ->\n      ${asyncResult(produced.item, "item")}\n    }\n  }`,
    };
  if (member.isAsync)
    return {
      signature: `(${descriptors.join("")})V`,
      thunk: `  @Keep\n  protected fun __sn${index}(${params.join(", ")}) {\n${head}    nativeLaunch(call) {\n      ${asyncResult(member.returns, call)}\n    }\n  }`,
    };
  const { returns, body } = result(member.returns, call);
  return {
    signature: `(${descriptors.join("")})${member.returns.kind === "void" ? "V" : jni(member.returns)}`,
    thunk: `  @Keep\n  protected fun __sn${index}(${params.join(", ")})${returns} {\n${head}    ${body}\n  }`,
  };
}

function slotThunk(
  slot: Slot,
  index: number,
): { thunk: string | null; signature: string } {
  switch (slot.kind) {
    case "function": {
      return functionThunk(slot.member, index);
    }
    case "get": {
      const { type } = slot.member;
      const { returns, body } = result(type, name(slot.member.name));
      return {
        signature: `()${jni(type)}`,
        thunk: `  @Keep\n  protected fun __sn${index}()${returns} {\n    ${body}\n  }`,
      };
    }
    case "set": {
      const { type } = slot.member;
      const target = name(slot.member.name);
      if (isDirect(type))
        return {
          signature: `(${jni(type)})V`,
          thunk: `  @Keep\n  protected fun __sn${index}(value: ${jvm(type)}) {\n    ${target} = ${argument(type, "value")}\n  }`,
        };
      return {
        signature: "()V",
        thunk: `  @Keep\n  protected fun __sn${index}() {\n    val r = nativeReader()\n    ${target} = ${read(type)}\n  }`,
      };
    }
    default: {
      return { signature: "", thunk: null };
    }
  }
}

function signatureOf(member: FunctionMember): string {
  const params = member.params
    .filter((param) => !isSignal(param.type))
    .map((param) => `${name(param.name)}: ${kotlinType(param.type)}`)
    .join(", ");
  const returns =
    member.returns.kind === "void" ? "" : `: ${kotlinType(member.returns)}`;
  return `abstract ${member.isAsync ? "suspend " : ""}fun ${name(member.name)}(${params})${returns}`;
}

function types(spec: Spec): Array<string> {
  const out: Array<string> = Array.from(
    spec.enums,
    (item) =>
      `${comment(item.doc)}enum class ${item.name}(val value: String) {\n${item.values
        .map(
          (value) => `  ${pascal(value) || "Empty"}(${JSON.stringify(value)})`,
        )
        .join(",\n")},\n}`,
  );
  const variantOf = new Map<string, { union: string; index: number }>();
  for (const union of spec.unions)
    for (const [index, variant] of union.variants.entries())
      variantOf.set(variant.record, { union: union.name, index });
  for (const record of spec.records) {
    const variant = variantOf.get(record.name);
    const fields = record.fields
      .map(
        (field) =>
          `${comment(field.doc, "  ")}  val ${name(field.name)}: ${kotlinType(field.type)}${field.type.kind === "optional" ? " = null" : ""},`,
      )
      .join("\n");
    const writes = record.fields
      .map((field) => `    ${write(field.type, name(field.name))}`)
      .join("\n");
    const reads = record.fields
      .map((field) => `${name(field.name)} = ${read(field.type)}`)
      .join(", ");
    const supertypes = variant == null ? "NativeRecord" : variant.union;
    const tag =
      variant == null
        ? ""
        : `\n  override val nativeTag: Int get() = ${variant.index}\n`;
    const head =
      record.fields.length === 0
        ? `class ${record.name} : ${supertypes} {`
        : `data class ${record.name}(\n${fields}\n) : ${supertypes} {`;
    out.push(
      `${comment(record.doc)}${head}${tag}\n  override fun write(w: NativeWriter) {\n${writes}\n  }\n\n  companion object {\n    fun read(r: NativeReader): ${record.name} = ${record.name}(${reads})\n  }\n}`,
    );
  }
  for (const union of spec.unions)
    out.push(
      `${comment(union.doc)}sealed interface ${union.name} : NativeRecord {\n  val nativeTag: Int\n\n  fun writeTagged(w: NativeWriter) {\n    w.u8(nativeTag)\n    write(w)\n  }\n\n  companion object {\n    fun read(r: NativeReader): ${union.name} =\n      when (r.u8()) {\n${union.variants
        .map(
          (variant, index) => `        ${index} -> ${variant.record}.read(r)`,
        )
        .join(
          "\n",
        )}\n        else -> throw DOMException.data(${JSON.stringify(`${union.name} has no such ${union.tag}`)})\n      }\n  }\n}`,
    );
  return out;
}

function changer(property: PropertyMember, index: number): string {
  return `${comment(property.doc, "  ")}  fun ${property.name}DidChange() {\n    nativeEmit(${index}, null)\n  }`;
}

export function generateKotlin(spec: Spec, source: string): string {
  const type = `${pascal(spec.name)}Spec`;
  const observableType = `${pascal(spec.name)}Observable`;
  const events = spec.members.filter(
    (member) =>
      member.kind === "event" ||
      (member.kind === "property" && member.isObserved),
  );
  const slots = slotsOf(spec.members);
  const body: Array<string> = [];
  for (const member of spec.members) {
    if (member.kind === "function")
      body.push(`${comment(member.doc, "  ")}  ${signatureOf(member)}`);
    else if (member.kind === "property")
      body.push(
        `${comment(member.doc, "  ")}  abstract ${member.isReadonly ? "val" : "var"} ${name(member.name)}: ${kotlinType(member.type)}`,
      );
  }
  if (events.length > 0)
    body.push(
      `  open fun observe(member: ${observableType}, active: Boolean) {}`,
    );
  const signatures: Array<string> = [];
  const thunks: Array<string> = [];
  const observed: Array<string> = [];
  for (const [index, slot] of slots.entries()) {
    const { signature, thunk } = slotThunk(slot, index);
    signatures.push(JSON.stringify(signature));
    if (thunk != null) thunks.push(thunk);
    if (slot.kind !== "event" && slot.kind !== "observe") continue;
    observed.push(
      `      ${index} -> observe(${observableType}.${pascal(slot.member.name)}, active)`,
    );
    if (slot.kind === "observe") {
      body.push(changer(slot.member, index));
      continue;
    }
    const member = slot.member;
    const method = `emit${pascal(member.name)}`;
    body.push(
      member.detail.kind === "void"
        ? `${comment(member.doc, "  ")}  fun ${method}() {\n    nativeEmit(${index}, null)\n  }`
        : `${comment(member.doc, "  ")}  fun ${method}(detail: ${kotlinType(member.detail)}) {\n    val w = NativeWriter()\n    try {\n      ${write(member.detail, "detail")}\n    } catch (error: Exception) {\n      nativeFailed(error)\n      return\n    }\n    nativeEmit(${index}, w)\n  }`,
    );
  }
  body.push(
    `  final override val nativeSignatures: Array<String> = arrayOf(${signatures.join(", ")})`,
  );
  if (observed.length > 0)
    body.push(
      `  final override fun nativeObserve(slot: Int, active: Boolean) {\n    when (slot) {\n${observed.join("\n")}\n    }\n  }`,
    );
  body.push(...thunks);
  const parts = [
    `// Generated from ${source} by Svelte Native. Edits are overwritten.\npackage ${KOTLIN_PACKAGE}`,
    "import androidx.annotation.Keep\nimport dev.sveltenative.DOMException\nimport dev.sveltenative.JSFunction\nimport dev.sveltenative.JSONValue\nimport dev.sveltenative.NativeModule\nimport dev.sveltenative.NativeReader\nimport dev.sveltenative.NativeRecord\nimport dev.sveltenative.NativeResult\nimport dev.sveltenative.NativeWriter\nimport dev.sveltenative.nativeEnum\nimport kotlinx.coroutines.flow.Flow",
    ...types(spec),
  ];
  if (events.length > 0)
    parts.push(
      `enum class ${observableType} {\n${events.map((member) => `  ${pascal(member.name)},`).join("\n")}\n}`,
    );
  parts.push(
    `${comment(spec.doc)}abstract class ${type} : NativeModule(${JSON.stringify(spec.name)}, ${JSON.stringify(spec.hash)}) {\n${body.join("\n\n")}\n}`,
  );
  return `${parts.join("\n\n")}\n`;
}
