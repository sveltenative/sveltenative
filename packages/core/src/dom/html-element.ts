type Construct = (target: unknown) => object;

const late: { construct: Construct | null } = { construct: null };

export function bindConstruct(construct: Construct): void {
  late.construct = construct;
}

export function constructElement(target: unknown, name: string): object {
  if (target == null)
    throw new TypeError(
      `Failed to construct '${name}': Please use the 'new' operator, this DOM object constructor cannot be called as a function.`,
    );
  if (late.construct == null)
    throw new TypeError(`Failed to construct '${name}': Illegal constructor`);
  return late.construct(target);
}

function HTMLElementConstructor(): object {
  return constructElement(new.target, "HTMLElement");
}

export const HTMLElement: unknown = HTMLElementConstructor;

if (!("HTMLElement" in globalThis))
  Object.defineProperty(globalThis, "HTMLElement", {
    value: HTMLElement,
    writable: true,
    configurable: true,
  });
