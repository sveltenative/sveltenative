export type Behavior =
  | "close"
  | "ignore"
  | "defer-otherwise-close"
  | "defer-otherwise-ignore";

export type Dismissal = {
  onInteractOutside?: ((event: PointerEvent) => void) | undefined;
  onEscapeKeydown?: ((event: KeyboardEvent) => void) | undefined;
  interactOutsideBehavior?: Behavior | undefined;
  escapeKeydownBehavior?: Behavior | undefined;
};

export function nodeId(element: Element | null): number | null {
  const id: unknown = element == null ? null : Reflect.get(element, "nodeId");
  return typeof id === "number" ? id : null;
}

function isCloseAllowed(behavior: Behavior | undefined): boolean {
  return (
    behavior == null ||
    behavior === "close" ||
    behavior === "defer-otherwise-close"
  );
}

export function shouldDismiss(reason: string, dismissal: Dismissal): boolean {
  if (reason === "escape") {
    const event = new KeyboardEvent("keydown", {
      key: "Escape",
      cancelable: true,
    });
    dismissal.onEscapeKeydown?.(event);
    return (
      !event.defaultPrevented && isCloseAllowed(dismissal.escapeKeydownBehavior)
    );
  }
  const event = new PointerEvent("pointerdown", {
    cancelable: true,
    pointerType: "touch",
  });
  dismissal.onInteractOutside?.(event);
  return (
    !event.defaultPrevented && isCloseAllowed(dismissal.interactOutsideBehavior)
  );
}
