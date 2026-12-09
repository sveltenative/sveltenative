import { createContext, getContext, setContext } from "svelte";
import type { MenuEntry } from "./entries.ts";
import { entries, findById, Handlers } from "./entries.ts";

export type MenuKind = "dropdown" | "context" | "select";

export class Menu {
  private readonly handlers = new Handlers();
  private readonly readKind: () => MenuKind;
  private readonly read: () => boolean;
  private readonly write: (isOpen: boolean) => void;
  trigger = $state<Element | null>(null);
  container = $state<Element | null>(null);

  constructor({
    kind,
    read,
    write,
  }: {
    kind: () => MenuKind;
    read: () => boolean;
    write: (isOpen: boolean) => void;
  }) {
    this.readKind = kind;
    this.read = read;
    this.write = write;
  }

  get kind(): MenuKind {
    return this.readKind();
  }

  get open(): boolean {
    return this.read();
  }

  set open(isOpen: boolean) {
    if (isOpen !== this.read()) this.write(isOpen);
  }

  register(id: string, handler: (event: Event) => void): () => void {
    return this.handlers.register(id, handler);
  }

  build(): Array<MenuEntry> {
    return this.container == null ? [] : entries(this.container);
  }

  select(id: string): void {
    const handler = this.handlers.get(id);
    if (handler == null || this.container == null) return;
    const element = findById(this.container, id);
    if (element == null) return;
    const event = new CustomEvent("menuitemselect", {
      bubbles: true,
      cancelable: true,
    });
    element.dispatchEvent(event);
    handler(event);
  }
}

export const [getMenu, setMenu] = createContext<Menu>();

export type Choice = {
  readonly isChecked: (value: string) => boolean;
  readonly choose: (value: string) => void;
};

const RADIO = Symbol("radio");
const CHECKBOXES = Symbol("checkboxes");

export function setRadioGroup(choice: Choice): void {
  setContext(RADIO, choice);
}

export function getRadioGroup(): Choice | undefined {
  return getContext<Choice | undefined>(RADIO);
}

export function setCheckboxGroup(choice: Choice): void {
  setContext(CHECKBOXES, choice);
}

export function getCheckboxGroup(): Choice | undefined {
  return getContext<Choice | undefined>(CHECKBOXES);
}
