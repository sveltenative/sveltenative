import {
  createContext,
  flushSync,
  getContext,
  setContext,
  untrack,
} from "svelte";
import type { MenuEntry } from "./entries.ts";
import { entries, findById, Handlers } from "./entries.ts";

export type MenuKind = "dropdown" | "context" | "select";

export type Selected =
  | { keep: true; items: Array<MenuEntry> }
  | { keep: false };

export class Menu {
  private readonly handlers = new Handlers();
  private readonly readKind: () => MenuKind;
  private readonly read: () => boolean;
  private readonly write: (isOpen: boolean) => void;
  trigger = $state<Element | null>(null);
  container = $state<Element | null>(null);
  actions = $state<Array<string>>([]);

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

  register(
    id: string,
    shouldKeepOpen: (event: Event) => boolean,
    isAction: boolean,
  ): () => void {
    const unregister = this.handlers.register(id, shouldKeepOpen);
    if (isAction)
      untrack(() => {
        this.actions.push(id);
      });
    return () => {
      unregister();
      if (isAction)
        untrack(() => {
          this.actions = this.actions.filter((action) => action !== id);
        });
    };
  }

  build(): Array<MenuEntry> {
    return this.container == null ? [] : entries(this.container);
  }

  select(id: string): Selected {
    const shouldKeepOpen = this.handlers.get(id);
    const element =
      this.container == null ? null : findById(this.container, id);
    if (shouldKeepOpen == null || element == null) return { keep: false };
    const event = new CustomEvent("menuitemselect", {
      bubbles: true,
      cancelable: true,
    });
    element.dispatchEvent(event);
    if (!shouldKeepOpen(event)) return { keep: false };
    flushSync();
    return { keep: true, items: this.build() };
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
