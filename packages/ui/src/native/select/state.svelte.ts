import { createContext } from "svelte";
import { SvelteMap } from "svelte/reactivity";

export type SelectItem = { value: string; label: string; disabled?: boolean };

export class Selection {
  private readonly labels = new SvelteMap<string, string>();
  private readonly options: {
    type: () => "single" | "multiple";
    read: () => string | Array<string>;
    write: (value: string | Array<string>) => void;
    items: () => Array<SelectItem> | undefined;
    disabled: () => boolean;
  };

  constructor(options: Selection["options"]) {
    this.options = options;
  }

  get type(): "single" | "multiple" {
    return this.options.type();
  }

  get disabled(): boolean {
    return this.options.disabled();
  }

  get values(): Array<string> {
    const value = this.options.read();
    if (Array.isArray(value)) return value;
    return value === "" ? [] : [value];
  }

  get hasValue(): boolean {
    return this.values.length > 0;
  }

  set(value: string | Array<string>): void {
    this.options.write(value);
  }

  register(value: string, label: string): () => void {
    this.labels.set(value, label);
    return () => {
      if (this.labels.get(value) === label) this.labels.delete(value);
    };
  }

  label(value: string): string {
    return (
      this.options.items()?.find((item) => item.value === value)?.label ??
      this.labels.get(value) ??
      value
    );
  }
}

export const [getSelection, setSelection] = createContext<Selection>();
