import { SNDocument } from "#renderer";
import { Attr, AttributeMap } from "./attributes.ts";

type TraversalNode = {
  readonly nodeType: number;
  readonly parentNode: TraversalNode | null;
  readonly firstChild: TraversalNode | null;
  readonly lastChild?: TraversalNode | null;
  readonly nextSibling?: TraversalNode | null;
  readonly previousSibling?: TraversalNode | null;
};

type Filter =
  | ((node: TraversalNode) => number)
  | { acceptNode: (node: TraversalNode) => number }
  | null;

const ACCEPT = 1;
const REJECT = 2;
const SKIP = 3;

export const NodeFilter = Object.freeze({
  FILTER_ACCEPT: ACCEPT,
  FILTER_REJECT: REJECT,
  FILTER_SKIP: SKIP,
  SHOW_ALL: 0xff_ff_ff_ff,
  SHOW_ELEMENT: 0x1,
  SHOW_ATTRIBUTE: 0x2,
  SHOW_TEXT: 0x4,
  SHOW_CDATA_SECTION: 0x8,
  SHOW_ENTITY_REFERENCE: 0x10,
  SHOW_ENTITY: 0x20,
  SHOW_PROCESSING_INSTRUCTION: 0x40,
  SHOW_COMMENT: 0x80,
  SHOW_DOCUMENT: 0x1_00,
  SHOW_DOCUMENT_TYPE: 0x2_00,
  SHOW_DOCUMENT_FRAGMENT: 0x4_00,
  SHOW_NOTATION: 0x8_00,
});

function firstOf(node: TraversalNode): TraversalNode | null {
  return node.firstChild ?? null;
}

function lastOf(node: TraversalNode): TraversalNode | null {
  return node.lastChild ?? null;
}

function nextOf(node: TraversalNode): TraversalNode | null {
  return node.nextSibling ?? null;
}

function previousOf(node: TraversalNode): TraversalNode | null {
  return node.previousSibling ?? null;
}

function following(
  node: TraversalNode,
  root: TraversalNode,
): TraversalNode | null {
  const child = firstOf(node);
  if (child != null) return child;
  for (
    let current: TraversalNode | null = node;
    current != null && current !== root;
    current = current.parentNode
  ) {
    const sibling = nextOf(current);
    if (sibling != null) return sibling;
  }
  return null;
}

function preceding(
  node: TraversalNode,
  root: TraversalNode,
): TraversalNode | null {
  if (node === root) return null;
  let sibling = previousOf(node);
  if (sibling == null) return node.parentNode;
  for (let child = lastOf(sibling); child != null; child = lastOf(sibling))
    sibling = child;
  return sibling;
}

class Traversal {
  private isActive = false;
  protected method = "";
  protected readonly owner: "NodeIterator" | "TreeWalker" = "TreeWalker";
  readonly root: TraversalNode;
  readonly whatToShow: number;
  readonly filter: Filter;

  constructor(root: TraversalNode, whatToShow: number, filter: Filter) {
    this.root = root;
    this.whatToShow = whatToShow >>> 0;
    this.filter = filter;
  }

  protected test(node: TraversalNode): number {
    if (this.isActive)
      throw new DOMException(
        `Failed to execute '${this.method}' on '${this.owner}': Filter function can't be recursive`,
        "InvalidStateError",
      );
    if ((this.whatToShow & (1 << (node.nodeType - 1))) === 0) return SKIP;
    const { filter } = this;
    if (filter == null) return ACCEPT;
    this.isActive = true;
    try {
      return Number(
        typeof filter === "function" ? filter(node) : filter.acceptNode(node),
      );
    } finally {
      this.isActive = false;
    }
  }
}

export class NodeIterator extends Traversal {
  protected override readonly owner = "NodeIterator";
  referenceNode: TraversalNode;
  pointerBeforeReferenceNode = true;

  constructor(root: TraversalNode, whatToShow: number, filter: Filter) {
    super(root, whatToShow, filter);
    this.referenceNode = root;
  }

  private traverse(isNext: boolean): TraversalNode | null {
    let node: TraversalNode | null = this.referenceNode;
    let isBefore = this.pointerBeforeReferenceNode;
    for (;;) {
      if (isNext && !isBefore) node = following(node, this.root);
      else if (!isNext && isBefore) node = preceding(node, this.root);
      if (node == null) return null;
      isBefore = !isNext;
      if (this.test(node) === ACCEPT) break;
    }
    this.referenceNode = node;
    this.pointerBeforeReferenceNode = isBefore;
    return node;
  }

  nextNode(): TraversalNode | null {
    this.method = "nextNode";
    return this.traverse(true);
  }

  previousNode(): TraversalNode | null {
    this.method = "previousNode";
    return this.traverse(false);
  }

  detach(): void {}
}

export class TreeWalker extends Traversal {
  private current: TraversalNode;

  constructor(root: TraversalNode, whatToShow: number, filter: Filter) {
    super(root, whatToShow, filter);
    this.current = root;
  }

  private children(isFirst: boolean): TraversalNode | null {
    let node = isFirst ? firstOf(this.current) : lastOf(this.current);
    while (node != null) {
      const result = this.test(node);
      if (result === ACCEPT) return this.accept(node);
      const child = isFirst ? firstOf(node) : lastOf(node);
      if (result === SKIP && child != null) {
        node = child;
        continue;
      }
      node = this.climb(node, isFirst);
    }
    return null;
  }

  private climb(start: TraversalNode, isFirst: boolean): TraversalNode | null {
    for (let node = start; ;) {
      const sibling = isFirst ? nextOf(node) : previousOf(node);
      if (sibling != null) return sibling;
      const parent = node.parentNode;
      if (parent == null || parent === this.root || parent === this.current)
        return null;
      node = parent;
    }
  }

  private scan(
    from: TraversalNode,
    isNext: boolean,
  ): { node: TraversalNode; isFound: boolean } {
    let node = from;
    let sibling = isNext ? nextOf(node) : previousOf(node);
    while (sibling != null) {
      node = sibling;
      const result = this.test(node);
      if (result === ACCEPT) return { node: this.accept(node), isFound: true };
      sibling = isNext ? firstOf(node) : lastOf(node);
      if (result === REJECT || sibling == null)
        sibling = isNext ? nextOf(node) : previousOf(node);
    }
    return { node, isFound: false };
  }

  private siblings(isNext: boolean): TraversalNode | null {
    let node = this.current;
    if (node === this.root) return null;
    for (;;) {
      const scanned = this.scan(node, isNext);
      if (scanned.isFound) return scanned.node;
      const parent = scanned.node.parentNode;
      if (
        parent == null ||
        parent === this.root ||
        this.test(parent) === ACCEPT
      )
        return null;
      node = parent;
    }
  }

  private after(start: TraversalNode): TraversalNode | null {
    for (
      let node: TraversalNode | null = start;
      node != null;
      node = node.parentNode
    ) {
      if (node === this.root) return null;
      const sibling = nextOf(node);
      if (sibling != null) return sibling;
    }
    return null;
  }

  private accept(node: TraversalNode): TraversalNode {
    this.current = node;
    return node;
  }

  get currentNode(): TraversalNode {
    return this.current;
  }

  set currentNode(node: TraversalNode) {
    this.current = node;
  }

  parentNode(): TraversalNode | null {
    this.method = "parentNode";
    let node: TraversalNode | null = this.current;
    while (node != null && node !== this.root) {
      node = node.parentNode;
      if (node != null && this.test(node) === ACCEPT) return this.accept(node);
    }
    return null;
  }

  firstChild(): TraversalNode | null {
    this.method = "firstChild";
    return this.children(true);
  }

  lastChild(): TraversalNode | null {
    this.method = "lastChild";
    return this.children(false);
  }

  nextSibling(): TraversalNode | null {
    this.method = "nextSibling";
    return this.siblings(true);
  }

  previousSibling(): TraversalNode | null {
    this.method = "previousSibling";
    return this.siblings(false);
  }

  previousNode(): TraversalNode | null {
    this.method = "previousNode";
    let node = this.current;
    while (node !== this.root) {
      let sibling = previousOf(node);
      while (sibling != null) {
        node = sibling;
        let result = this.test(node);
        for (
          let child = lastOf(node);
          result !== REJECT && child != null;
          child = lastOf(node)
        ) {
          node = child;
          result = this.test(node);
        }
        if (result === ACCEPT) return this.accept(node);
        sibling = previousOf(node);
      }
      const parent = node.parentNode;
      if (parent == null || node === this.root) return null;
      node = parent;
      if (this.test(node) === ACCEPT) return this.accept(node);
    }
    return null;
  }

  nextNode(): TraversalNode | null {
    this.method = "nextNode";
    let node = this.current;
    let result = ACCEPT;
    for (;;) {
      for (
        let child = firstOf(node);
        result !== REJECT && child != null;
        child = firstOf(node)
      ) {
        node = child;
        result = this.test(node);
        if (result === ACCEPT) return this.accept(node);
      }
      const sibling = this.after(node);
      if (sibling == null) return null;
      node = sibling;
      result = this.test(node);
      if (result === ACCEPT) return this.accept(node);
    }
  }
}

export function installTraversal(): Record<string, unknown> {
  Object.defineProperties(SNDocument.prototype, {
    createNodeIterator: {
      configurable: true,
      writable: true,
      value(
        root: TraversalNode,
        whatToShow = NodeFilter.SHOW_ALL,
        filter: Filter = null,
      ) {
        return new NodeIterator(root, whatToShow, filter);
      },
    },
    createTreeWalker: {
      configurable: true,
      writable: true,
      value(
        root: TraversalNode,
        whatToShow = NodeFilter.SHOW_ALL,
        filter: Filter = null,
      ) {
        return new TreeWalker(root, whatToShow, filter);
      },
    },
  });
  return {
    Attr,
    NamedNodeMap: AttributeMap,
    NodeFilter,
    NodeIterator,
    TreeWalker,
  };
}
