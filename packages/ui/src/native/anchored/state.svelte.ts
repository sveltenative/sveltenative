import { createContext } from "svelte";

export type AnchoredKind = "popover" | "tooltip" | "link-preview";

export class Anchored {
  private readonly readKind: () => AnchoredKind;
  private readonly read: () => boolean;
  private readonly write: (isOpen: boolean) => void;
  trigger = $state<Element | null>(null);
  hasArrow = $state(false);
  readonly contentId: string;
  readonly isDisabled: () => boolean;

  constructor({
    kind,
    contentId,
    read,
    write,
    isDisabled = () => false,
  }: {
    kind: () => AnchoredKind;
    contentId: string;
    read: () => boolean;
    write: (isOpen: boolean) => void;
    isDisabled?: () => boolean;
  }) {
    this.readKind = kind;
    this.contentId = contentId;
    this.read = read;
    this.write = write;
    this.isDisabled = isDisabled;
  }

  get kind(): AnchoredKind {
    return this.readKind();
  }

  get open(): boolean {
    return this.read();
  }

  set open(isOpen: boolean) {
    if (isOpen && this.isDisabled()) return;
    if (isOpen !== this.read()) this.write(isOpen);
  }
}

export const [getAnchored, setAnchored] = createContext<Anchored>();
