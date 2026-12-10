function collect(root: ParentNode, out: Array<Element>): void {
  for (const child of root.children) {
    out.push(child);
    if (child.shadowRoot != null) collect(child.shadowRoot, out);
    collect(child, out);
  }
}

export function shadowIncluding(): Array<Element> {
  const out: Array<Element> = [];
  collect(document.body, out);
  return out;
}

export function deepElementFromPoint(x: number, y: number): Element | null {
  let target = document.elementFromPoint(x, y);
  while (target?.shadowRoot != null) {
    const inner = target.shadowRoot.elementFromPoint(x, y);
    if (inner == null || inner === target) break;
    target = inner;
  }
  return target;
}

function pseudoStyles(
  at: number,
  type: string,
  properties: ReadonlyArray<string>,
): Record<string, string> {
  const target = shadowIncluding()[at];
  if (target == null) return {};
  const computed = getComputedStyle(target, `::${type}`);
  return Object.fromEntries(
    properties.map((name) => [name, computed.getPropertyValue(name)]),
  );
}

function isIn3dContext(element: Element): boolean {
  for (
    let cursor: Element | null = element;
    cursor != null;
    cursor = cursor.parentElement
  ) {
    if (getComputedStyle(cursor).transformStyle === "preserve-3d") return true;
  }
  return false;
}

function paintHits(points: ReadonlyArray<[number, number]>): {
  hits: Array<Array<number>>;
  sorted: Array<boolean>;
} {
  const all = shadowIncluding();
  for (const [index, element] of all.entries()) {
    if (
      element instanceof HTMLElement ||
      element instanceof SVGElement ||
      element instanceof MathMLElement
    )
      element.dataset.paint = String(index);
  }
  const positions = new Map<Element, number>(
    all.map((element, index) => [element, index]),
  );
  const hits = points.map(([x, y]) => {
    const target = deepElementFromPoint(x, y);
    return [target == null ? -1 : (positions.get(target) ?? -1)];
  });
  return { hits, sorted: all.map((element) => isIn3dContext(element)) };
}

function focused(): string | null {
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement != null)
    active = active.shadowRoot.activeElement;
  if (active == null || active === document.body) return null;
  const index = shadowIncluding().indexOf(active);
  return `${index} <${active.localName}>`;
}

export const probes = { shadowIncluding, pseudoStyles, paintHits, focused };
