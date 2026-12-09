import { addStyle, document, removeStyle } from "#renderer";
import { DOMException } from "#web/events";

const adopted = new Set<CSSStyleSheet>();

export class CSSStyleSheet {
  private rules: Array<string> = [];
  private id: number | null = null;

  private refresh(): void {
    if (!adopted.has(this)) return;
    this.detach();
    this.attach();
  }
  get cssText(): string {
    return this.rules.join("\n");
  }

  replaceSync(text: string): void {
    this.rules = [text];
    this.refresh();
  }

  async replace(text: string): Promise<this> {
    this.replaceSync(text);
    return this;
  }

  insertRule(rule: string, index = 0): number {
    if (index < 0 || index > this.rules.length)
      throw new DOMException(
        `The index provided (${index}) is larger than the maximum index (${this.rules.length}).`,
        "IndexSizeError",
      );
    this.rules.splice(index, 0, rule);
    this.refresh();
    return index;
  }

  deleteRule(index: number): void {
    if (index < 0 || index >= this.rules.length)
      throw new DOMException(
        `The index provided (${index}) is larger than the maximum index (${this.rules.length - 1}).`,
        "IndexSizeError",
      );
    this.rules.splice(index, 1);
    this.refresh();
  }

  attach(): void {
    if (this.id != null) return;
    const css = this.cssText;
    if (css.trim() !== "") this.id = addStyle(css);
  }

  detach(): void {
    if (this.id == null) return;
    removeStyle(this.id);
    this.id = null;
  }
}

function adopt(sheets: Array<unknown>): void {
  const list = sheets.filter(
    (sheet): sheet is CSSStyleSheet => sheet instanceof CSSStyleSheet,
  );
  if (list.length !== sheets.length)
    throw new TypeError(
      "Failed to set the 'adoptedStyleSheets' property on 'Document': Failed to convert value to 'CSSStyleSheet'.",
    );
  for (const sheet of adopted) sheet.detach();
  adopted.clear();
  for (const sheet of list) adopted.add(sheet);
  for (const sheet of adopted) sheet.attach();
}

function observed(sheets: Array<CSSStyleSheet>): Array<CSSStyleSheet> {
  return new Proxy(sheets, {
    set(target, key, value: unknown) {
      const isSet = Reflect.set(target, key, value);
      adopt(target.filter(Boolean));
      return isSet;
    },
    deleteProperty(target, key) {
      const isDeleted = Reflect.deleteProperty(target, key);
      adopt(target.filter(Boolean));
      return isDeleted;
    },
  });
}

export function installStyleSheets(): Record<string, unknown> {
  let current = observed([]);
  Object.defineProperty(document, "adoptedStyleSheets", {
    get: () => current,
    set: (sheets: Iterable<CSSStyleSheet>) => {
      const list = [...sheets];
      adopt(list);
      current = observed(list);
    },
    configurable: true,
  });
  return { CSSStyleSheet };
}
