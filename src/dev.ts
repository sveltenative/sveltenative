import {
  elementNames,
  elements,
  elementValues,
  markupElements,
  modifiers,
  modifierValues,
} from "./known.ts";
import { markupTags } from "./markup.ts";
import { loweredNames } from "./tailwind/lowered.ts";

const warned = new Set<string>();

export function isMarkup(name: string): boolean {
  return markupTags.has(name);
}

export function isNative(name: string): boolean {
  return !elementNames.has(name) && !loweredNames.has(name) && !isMarkup(name);
}

function distance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (const [row, left] of [...a].entries()) {
    const current = [row + 1];
    for (const [column, right] of [...b].entries()) {
      current.push(
        Math.min(
          (previous[column + 1] ?? 0) + 1,
          (current[column] ?? 0) + 1,
          (previous[column] ?? 0) + (left === right ? 0 : 1),
        ),
      );
    }
    previous = current;
  }
  return previous[b.length] ?? 0;
}

function closest(
  name: string,
  candidates: Iterable<string>,
  limit: number,
): string | null {
  let best: string | null = null;
  let bestDistance = limit + 1;
  for (const candidate of candidates) {
    const gap = distance(name, candidate);
    if (gap >= bestDistance) continue;
    best = candidate;
    bestDistance = gap;
  }
  return best;
}

export function warnOnce(
  key: string,
  message: string,
  context?: {
    element: string;
    attribute?: string;
    value?: string;
    location?: string;
  },
): void {
  if (warned.has(key)) return;
  warned.add(key);
  if (typeof __nativeDiagnostic === "function") {
    __nativeDiagnostic(JSON.stringify({ ...context, message }));
  } else {
    console.warn(message);
  }
}

export type Problem = {
  key: string;
  message: string;
  attribute?: string;
  value?: string;
};

function report(
  problems: Iterable<Problem>,
  element: string,
  location: string | undefined,
): void {
  for (const { key, message, attribute, value } of problems)
    warnOnce(key, message, { element, attribute, value, location });
}

export function elementProblems(
  name: string,
  natives: Iterable<string> = [],
): Array<Problem> {
  const names = [...natives];
  if (Object.hasOwn(elements, name) || isMarkup(name) || names.includes(name))
    return [];
  const suggestion = closest(
    name,
    [...Object.keys(elements), ...Object.keys(markupElements), ...names],
    1,
  );
  if (suggestion == null) return [];
  return [
    {
      key: `<${name}>`,
      message: `There's no element named <${name}>. Did you mean <${suggestion}>? If <${name}> is a native component, register it with SvelteView(components:).`,
    },
  ];
}

export function checkElement(name: string, location?: string): void {
  report(elementProblems(name), name, location);
}

export function attributeProblems(
  element: string,
  name: string,
): Array<Problem> {
  const key = `<${element}> ${name}`;
  if (element === "label" && name !== "for")
    return [
      {
        key,
        message: `<label> only holds the custom label of the element around it, so its "${name}" attribute does nothing. Put the attribute on an element inside the <label>.`,
        attribute: name,
      },
    ];
  if (
    markupElements[element] != null &&
    (name === "role" ||
      name === "xmlns" ||
      name.startsWith("data-") ||
      name.startsWith("aria-"))
  )
    return [];
  const own = elements[element] ?? markupElements[element];
  if (own == null || modifiers.has(name) || own.includes(name)) return [];
  const suggestion = closest(
    name,
    [...modifiers, ...own],
    Math.max(2, Math.floor(name.length / 3)),
  );
  return [
    {
      key,
      message: `<${element}> doesn't have an attribute named "${name}".${suggestion == null ? "" : ` Did you mean "${suggestion}"?`}`,
      attribute: name,
    },
  ];
}

export function checkAttribute(
  element: string,
  name: string,
  location?: string,
): void {
  report(attributeProblems(element, name), element, location);
}

export function fontProblems(
  element: string,
  font: unknown,
  size: unknown,
  fontname: unknown,
): Array<Problem> {
  if (font == null || size == null || fontname != null) return [];
  return [
    {
      key: `<${element}> font size`,
      message: `<${element}> has both font and size, so it ignores font="${String(font)}" and uses a fixed-size system font that doesn't follow Dynamic Type. Remove one of them, or set fontname to scale a custom font relative to that text style.`,
      attribute: "font",
      value: String(font),
    },
  ];
}

export function checkFont(
  element: string,
  font: unknown,
  size: unknown,
  fontname: unknown,
  location?: string,
): void {
  report(fontProblems(element, font, size, fontname), element, location);
}

function listed(items: ReadonlyArray<string>): string {
  if (items.length < 3) return items.join(" or ");
  return `${items.slice(0, -1).join(", ")}, or ${items.at(-1)}`;
}

const customPattern = "--*";

const transitionAttributes = new Set(["transition", "in", "out"]);
const edges = new Set<unknown>(["top", "bottom", "leading", "trailing"]);

function isTransitionPart(part: unknown): boolean {
  if (typeof part === "string")
    return modifierValues.transition?.includes(part) === true;
  if (typeof part !== "object" || part == null) return false;
  const entries = Object.entries(part);
  const [key, value] = entries[0] ?? [];
  if (entries.length !== 1) return false;
  if (key === "scale") return typeof value === "number" && value >= 0;
  return (key === "move" || key === "push") && edges.has(value);
}

function transitionProblems(
  element: string,
  name: string,
  value: unknown,
): Array<Problem> {
  const parts: Array<unknown> = Array.isArray(value) ? value : [value];
  const problems: Array<Problem> = [];
  for (const part of parts) {
    if (isTransitionPart(part)) continue;
    const shown = JSON.stringify(part);
    problems.push({
      key: `<${element}> ${name}=${shown}`,
      message: `<${element}> ${name} has a part, ${shown}, that isn't a transition, so that part doesn't play. Use "opacity", "scale", "slide", "blur", "move", "push", { move: edge }, { push: edge }, or { scale: size }, where edge is "top", "bottom", "leading", or "trailing", and size is a number such as 0.95. To play parts together, pass an array such as ["scale", "opacity"].`,
      attribute: name,
      value: shown,
    });
  }
  return problems;
}

const numberFormatKeys = new Set([
  "style",
  "currency",
  "minimumFractionDigits",
  "maximumFractionDigits",
]);
const numberFormatStyles = new Set(["decimal", "percent", "currency"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value != null && !Array.isArray(value);
}

function numberFormatProblems(
  element: string,
  format: Record<string, unknown>,
): Array<Problem> {
  const problems: Array<Problem> = [];
  for (const [key, entry] of Object.entries(format)) {
    if (!numberFormatKeys.has(key)) {
      problems.push({
        key: `<${element}> format.${key}`,
        message: `<${element}> format.${key} isn't supported, so it has no effect. Use style, currency, minimumFractionDigits, or maximumFractionDigits.`,
        attribute: "format",
      });
      continue;
    }
    if (key === "style" && !numberFormatStyles.has(String(entry)))
      problems.push({
        key: `<${element}> format.style=${String(entry)}`,
        message: `<${element}> format.style="${String(entry)}" isn't supported, so it has no effect. Use "decimal", "percent", or "currency".`,
        attribute: "format",
        value: String(entry),
      });
  }
  return problems;
}

export function valueProblems(
  element: string,
  name: string,
  value: unknown,
): Array<Problem> {
  if (value != null && transitionAttributes.has(name))
    return transitionProblems(element, name, value);
  if (name === "format" && isRecord(value))
    return numberFormatProblems(element, value);
  if (Array.isArray(value)) {
    const problems: Array<Problem> = [];
    for (const item of value)
      problems.push(...valueProblems(element, name, item));
    return problems;
  }
  if (typeof value !== "string" || value === "") return [];
  const allowed = elementValues[element]?.[name] ?? modifierValues[name];
  if (allowed == null || allowed.includes(value)) return [];
  const canBeCustom = allowed.includes(customPattern);
  if (canBeCustom && value.length > 2 && value.startsWith("--")) return [];
  const names = allowed.filter((entry) => entry !== customPattern);
  const problem = `<${element}> ${name}="${value}" isn't a value ${name} accepts, so it has no effect.`;
  const suggestion = closest(
    value,
    names,
    Math.max(2, Math.floor(value.length / 3)),
  );
  let advice =
    "The reference in documentation/docs/98-reference lists the values it takes.";
  if (suggestion != null) advice = `Did you mean "${suggestion}"?`;
  else if (names.length <= 12) {
    const quoted = names.map((entry) => `"${entry}"`);
    if (canBeCustom) quoted.push("a custom name that starts with --");
    advice = `Use ${listed(quoted)}.`;
  }
  return [
    {
      key: `<${element}> ${name}=${value}`,
      message: `${problem} ${advice}`,
      attribute: name,
      value,
    },
  ];
}

export function checkValue(
  element: string,
  name: string,
  value: unknown,
  location?: string,
): void {
  report(valueProblems(element, name, value), element, location);
}
