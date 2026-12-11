export type LexToken = {
  type:
    | "OPEN"
    | "CLOSE"
    | "REGEX"
    | "NAME"
    | "CHAR"
    | "ESCAPED_CHAR"
    | "OTHER_MODIFIER"
    | "ASTERISK"
    | "END"
    | "INVALID_CHAR";
  index: number;
  value: string;
};

export const Modifier = {
  kZeroOrMore: 0,
  kOptional: 1,
  kOneOrMore: 2,
  kNone: 3,
} as const;
export type ModifierValue = (typeof Modifier)[keyof typeof Modifier];

export const PartType = {
  kFullWildcard: 0,
  kSegmentWildcard: 1,
  kRegex: 2,
  kFixed: 3,
} as const;
export type PartTypeValue = (typeof PartType)[keyof typeof PartType];

export class Part {
  type: PartTypeValue;
  name: string | number;
  prefix: string;
  value: string;
  suffix: string;
  modifier: ModifierValue;

  constructor(
    type: PartTypeValue,
    name: string | number,
    prefix: string,
    value: string,
    suffix: string,
    modifier: ModifierValue,
  ) {
    this.type = type;
    this.name = name;
    this.prefix = prefix;
    this.value = value;
    this.suffix = suffix;
    this.modifier = modifier;
  }

  hasCustomName(): boolean {
    return this.name !== "" && typeof this.name !== "number";
  }
}

const regexIdentifierStart = /[$_\p{ID_Start}]/u;
export const regexIdentifierPart = /[$\u{200C}\u{200D}\p{ID_Continue}]/u;
export const kFullWildcardRegex = ".*";

export function lexer(str: string, isLenient = false): Array<LexToken> {
  const tokens: Array<LexToken> = [];
  const at = (index: number): string => str[index] ?? "";
  let i = 0;
  const errorOrInvalid = (message: string): void => {
    if (!isLenient) throw new TypeError(message);
    tokens.push({ type: "INVALID_CHAR", index: i, value: at(i++) });
  };
  while (i < str.length) {
    const char = at(i);
    if (char === "*") {
      tokens.push({ type: "ASTERISK", index: i, value: at(i++) });
      continue;
    }
    if (char === "+" || char === "?") {
      tokens.push({ type: "OTHER_MODIFIER", index: i, value: at(i++) });
      continue;
    }
    if (char === "\\") {
      tokens.push({ type: "ESCAPED_CHAR", index: i++, value: at(i++) });
      continue;
    }
    if (char === "{") {
      tokens.push({ type: "OPEN", index: i, value: at(i++) });
      continue;
    }
    if (char === "}") {
      tokens.push({ type: "CLOSE", index: i, value: at(i++) });
      continue;
    }
    if (char === ":") {
      let name = "";
      let j = i + 1;
      while (j < str.length) {
        const code = String.fromCodePoint(str.codePointAt(j) ?? 0);
        if (
          (j === i + 1 && regexIdentifierStart.test(code)) ||
          (j !== i + 1 && regexIdentifierPart.test(code))
        ) {
          name += code;
          j += code.length;
          continue;
        }
        break;
      }
      if (name === "") {
        errorOrInvalid(`Missing parameter name at ${i}`);
        continue;
      }
      tokens.push({ type: "NAME", index: i, value: name });
      i = j;
      continue;
    }
    if (char === "(") {
      let j = i + 1;
      if (at(j) === "?") {
        errorOrInvalid(`Pattern cannot start with "?" at ${j}`);
        continue;
      }
      let count = 1;
      let pattern = "";
      let isError = false;
      while (j < str.length) {
        if (at(j) > "\u{7F}") {
          errorOrInvalid(`Invalid character '${at(j)}' at ${j}.`);
          isError = true;
          break;
        }
        if (at(j) === "\\") {
          pattern += at(j++) + at(j++);
          continue;
        }
        if (at(j) === ")") {
          count--;
          if (count === 0) {
            j++;
            break;
          }
        } else if (at(j) === "(") {
          count++;
          if (at(j + 1) !== "?") {
            errorOrInvalid(`Capturing groups are not allowed at ${j}`);
            isError = true;
            break;
          }
        }
        pattern += at(j++);
      }
      if (isError) continue;
      if (count !== 0) {
        errorOrInvalid(`Unbalanced pattern at ${i}`);
        continue;
      }
      if (pattern === "") {
        errorOrInvalid(`Missing pattern at ${i}`);
        continue;
      }
      tokens.push({ type: "REGEX", index: i, value: pattern });
      i = j;
      continue;
    }
    tokens.push({ type: "CHAR", index: i, value: at(i++) });
  }
  tokens.push({ type: "END", index: i, value: "" });
  return tokens;
}

export type ParseOptions = {
  delimiter?: string;
  prefixes?: string;
  encodePart?: (value: string) => string;
};

export type Options = {
  ignoreCase?: boolean;
  sensitive?: boolean;
  strict?: boolean;
  end?: boolean;
  start?: boolean;
  delimiter?: string;
  endsWith?: string;
};

function modifierOf(token: string | undefined): ModifierValue {
  switch (token) {
    case "?": {
      return Modifier.kOptional;
    }
    case "*": {
      return Modifier.kZeroOrMore;
    }
    case "+": {
      return Modifier.kOneOrMore;
    }
    default: {
      return Modifier.kNone;
    }
  }
}

export function parse(str: string, options: ParseOptions = {}): Array<Part> {
  const tokens = lexer(str);
  const delimiter = options.delimiter ?? "/#?";
  const prefixes = options.prefixes ?? "./";
  const encodePart = options.encodePart ?? ((value: string): string => value);
  const segmentWildcardRegex = `[^${escapeString(delimiter)}]+?`;
  const result: Array<Part> = [];
  const nameSet = new Set<string | number>();
  let key = 0;
  let i = 0;
  let pendingFixedValue = "";
  const tryConsume = (type: LexToken["type"]): string | undefined => {
    const token = tokens[i];
    if (token?.type !== type) return undefined;
    i++;
    return token.value;
  };
  const tryConsumeModifier = (): string | undefined =>
    tryConsume("OTHER_MODIFIER") ?? tryConsume("ASTERISK");
  const mustConsume = (type: LexToken["type"]): string => {
    const value = tryConsume(type);
    if (value !== undefined) return value;
    const next = tokens[i];
    throw new TypeError(
      `Unexpected ${next?.type} at ${next?.index}, expected ${type}`,
    );
  };
  const consumeText = (): string => {
    let text = "";
    let value = tryConsume("CHAR") ?? tryConsume("ESCAPED_CHAR");
    while (value != null && value !== "") {
      text += value;
      value = tryConsume("CHAR") ?? tryConsume("ESCAPED_CHAR");
    }
    return text;
  };
  const maybeAddPartFromPendingFixedValue = (): void => {
    if (pendingFixedValue === "") return;
    result.push(
      new Part(
        PartType.kFixed,
        "",
        "",
        encodePart(pendingFixedValue),
        "",
        Modifier.kNone,
      ),
    );
    pendingFixedValue = "";
  };
  const addPart = (
    prefix: string,
    nameToken: string,
    regexOrWildcardToken: string,
    suffix: string,
    modifierToken: string | undefined,
  ): void => {
    const modifier = modifierOf(modifierToken);
    if (
      nameToken === "" &&
      regexOrWildcardToken === "" &&
      modifier === Modifier.kNone
    ) {
      pendingFixedValue += prefix;
      return;
    }
    maybeAddPartFromPendingFixedValue();
    if (nameToken === "" && regexOrWildcardToken === "") {
      if (prefix === "") return;
      result.push(
        new Part(PartType.kFixed, "", "", encodePart(prefix), "", modifier),
      );
      return;
    }
    let regexValue =
      regexOrWildcardToken === ""
        ? segmentWildcardRegex
        : regexOrWildcardToken === "*"
          ? kFullWildcardRegex
          : regexOrWildcardToken;
    let type: PartTypeValue = PartType.kRegex;
    if (regexValue === segmentWildcardRegex) {
      type = PartType.kSegmentWildcard;
      regexValue = "";
    } else if (regexValue === kFullWildcardRegex) {
      type = PartType.kFullWildcard;
      regexValue = "";
    }
    const name = nameToken === "" ? key++ : nameToken;
    if (nameSet.has(name)) throw new TypeError(`Duplicate name '${name}'.`);
    nameSet.add(name);
    result.push(
      new Part(
        type,
        name,
        encodePart(prefix),
        regexValue,
        encodePart(suffix),
        modifier,
      ),
    );
  };
  while (i < tokens.length) {
    const charToken = tryConsume("CHAR");
    const nameToken = tryConsume("NAME") ?? "";
    let regexOrWildcardToken = tryConsume("REGEX") ?? "";
    if (nameToken === "" && regexOrWildcardToken === "")
      regexOrWildcardToken = tryConsume("ASTERISK") ?? "";
    if (nameToken !== "" || regexOrWildcardToken !== "") {
      let prefix = charToken ?? "";
      if (!prefixes.includes(prefix)) {
        pendingFixedValue += prefix;
        prefix = "";
      }
      maybeAddPartFromPendingFixedValue();
      addPart(
        prefix,
        nameToken,
        regexOrWildcardToken,
        "",
        tryConsumeModifier(),
      );
      continue;
    }
    const value = charToken ?? tryConsume("ESCAPED_CHAR");
    if (value != null && value !== "") {
      pendingFixedValue += value;
      continue;
    }
    if (tryConsume("OPEN") != null) {
      const prefix = consumeText();
      const groupName = tryConsume("NAME") ?? "";
      let groupRegex = tryConsume("REGEX") ?? "";
      if (groupName === "" && groupRegex === "")
        groupRegex = tryConsume("ASTERISK") ?? "";
      const suffix = consumeText();
      mustConsume("CLOSE");
      addPart(prefix, groupName, groupRegex, suffix, tryConsumeModifier());
      continue;
    }
    maybeAddPartFromPendingFixedValue();
    mustConsume("END");
  }
  return result;
}

function escapeString(value: string): string {
  return value.replaceAll(/([.+*?^${}()[\]|/\\])/g, String.raw`\$1`);
}

function flags(options: Options): string {
  return options.ignoreCase === true ? "vi" : "v";
}

export function stringToRegexp(
  path: string,
  names: Array<string | number> | undefined,
  options: Options & ParseOptions,
): RegExp {
  return partsToRegexp(parse(path, options), names, options);
}

export function modifierToString(modifier: ModifierValue): string {
  switch (modifier) {
    case Modifier.kZeroOrMore: {
      return "*";
    }
    case Modifier.kOptional: {
      return "?";
    }
    case Modifier.kOneOrMore: {
      return "+";
    }
    case Modifier.kNone: {
      return "";
    }
  }
}

export function partsToRegexp(
  parts: Array<Part>,
  names: Array<string | number> | undefined,
  options: Options = {},
): RegExp {
  const delimiter = options.delimiter ?? "/#?";
  const isStrict = options.strict ?? false;
  let result = (options.start ?? true) ? "^" : "";
  for (const part of parts) {
    if (part.type === PartType.kFixed) {
      result +=
        part.modifier === Modifier.kNone
          ? escapeString(part.value)
          : `(?:${escapeString(part.value)})${modifierToString(part.modifier)}`;
      continue;
    }
    names?.push(part.name);
    const regexValue =
      part.type === PartType.kSegmentWildcard
        ? `[^${escapeString(delimiter)}]+?`
        : part.type === PartType.kFullWildcard
          ? kFullWildcardRegex
          : part.value;
    const isSingle =
      part.modifier === Modifier.kNone || part.modifier === Modifier.kOptional;
    if (part.prefix === "" && part.suffix === "") {
      result += isSingle
        ? `(${regexValue})${modifierToString(part.modifier)}`
        : `((?:${regexValue})${modifierToString(part.modifier)})`;
      continue;
    }
    const prefix = escapeString(part.prefix);
    const suffix = escapeString(part.suffix);
    if (isSingle) {
      result += `(?:${prefix}(${regexValue})${suffix})${modifierToString(part.modifier)}`;
      continue;
    }
    result += `(?:${prefix}((?:${regexValue})(?:${suffix}${prefix}(?:${regexValue}))*)${suffix})`;
    if (part.modifier === Modifier.kZeroOrMore) result += "?";
  }
  const delimiterClass = `[${escapeString(delimiter)}]`;
  if (options.end ?? true) {
    if (!isStrict) result += `${delimiterClass}?`;
    return new RegExp(`${result}$`, flags(options));
  }
  if (!isStrict) result += `(?:${delimiterClass}(?=[]|$))?`;
  return new RegExp(`${result}(?=${delimiterClass}|[]|$)`, flags(options));
}
