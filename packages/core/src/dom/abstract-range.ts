import { DOMException } from "#web/events";
import { idl, illegal } from "#web/idl";

export type Bounds = {
  startContainer: object | null;
  startOffset: number;
  endContainer: object | null;
  endOffset: number;
};

export const RANGE_TOKEN = Symbol("range");
const bounds = new WeakMap<object, Bounds>();

export function setBounds(range: object, value: Bounds): void {
  bounds.set(range, value);
}

export function boundsOf(range: object): Bounds {
  const found = bounds.get(range);
  if (found == null) throw illegal();
  return found;
}

export class AbstractRange {
  constructor(...args: [token?: symbol]) {
    if (args[0] !== RANGE_TOKEN)
      throw new TypeError(
        `Failed to construct '${new.target.name}': Illegal constructor`,
      );
  }

  get startOffset(): number {
    return boundsOf(this).startOffset;
  }

  get endOffset(): number {
    return boundsOf(this).endOffset;
  }

  get collapsed(): boolean {
    const { startContainer, startOffset, endContainer, endOffset } =
      boundsOf(this);
    return startContainer === endContainer && startOffset === endOffset;
  }
}

export class NodeRange<
  Container extends object | null = object | null,
> extends AbstractRange {
  get startContainer(): Container {
    return boundsOf(this).startContainer as Container;
  }

  get endContainer(): Container {
    return boundsOf(this).endContainer as Container;
  }
}

type StaticRangeInit = {
  startContainer: object;
  startOffset: number;
  endContainer: object;
  endOffset: number;
};

const DOCUMENT_TYPE = 10;
const ATTRIBUTE = 2;

function member(init: object, key: keyof StaticRangeInit): unknown {
  const value: unknown = Reflect.get(init, key);
  if (value === undefined)
    throw new TypeError(
      `Failed to construct 'StaticRange': Failed to read the '${key}' property from 'StaticRangeInit': Required member is undefined.`,
    );
  return value;
}

function container(init: object, key: keyof StaticRangeInit): object {
  const value = member(init, key);
  if (
    typeof value !== "object" ||
    value == null ||
    typeof Reflect.get(value, "nodeType") !== "number"
  )
    throw new TypeError(
      `Failed to construct 'StaticRange': Failed to read the '${key}' property from 'StaticRangeInit': Failed to convert value to 'Node'.`,
    );
  return value;
}

export class StaticRange extends NodeRange<object> {
  constructor(init: StaticRangeInit) {
    if (arguments.length === 0)
      throw new TypeError(
        "Failed to construct 'StaticRange': 1 argument required, but only 0 present.",
      );
    super(RANGE_TOKEN);
    const given: unknown = init;
    if (given != null && typeof given !== "object")
      throw new TypeError(
        "Failed to construct 'StaticRange': The provided value is not of type 'StaticRangeInit'.",
      );
    const dictionary: object = given ?? {};
    const endContainer = container(dictionary, "endContainer");
    const endOffset = Number(member(dictionary, "endOffset")) >>> 0;
    const startContainer = container(dictionary, "startContainer");
    const startOffset = Number(member(dictionary, "startOffset")) >>> 0;
    for (const node of [startContainer, endContainer]) {
      const type: unknown = Reflect.get(node, "nodeType");
      if (type === DOCUMENT_TYPE || type === ATTRIBUTE)
        throw new DOMException(
          "Failed to construct 'StaticRange': Neither startContainer nor endContainer can be a DocumentType or Attribute node.",
          "InvalidNodeTypeError",
        );
    }
    bounds.set(this, { startContainer, startOffset, endContainer, endOffset });
  }
}

for (const type of [AbstractRange, NodeRange, StaticRange]) idl(type);
