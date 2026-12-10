import { report } from "#web/events";

type Options = {
  childList: boolean;
  attributes: boolean;
  characterData: boolean;
  subtree: boolean;
  attributeOldValue: boolean;
  characterDataOldValue: boolean;
  attributeFilter: Array<string> | null;
};

type Registration = {
  observer: MutationObserver;
  options: Options;
  source: Registration | null;
};

type Init = {
  childList?: unknown;
  attributes?: unknown;
  characterData?: unknown;
  subtree?: unknown;
  attributeOldValue?: unknown;
  characterDataOldValue?: unknown;
  attributeFilter?: Iterable<unknown>;
};

type Callback = (
  records: Array<MutationRecord>,
  observer: MutationObserver,
) => void;

const registrations = new WeakMap<object, Array<Registration>>();
const pending = new Set<MutationObserver>();
const state = { count: 0, isQueued: false, sequence: 0 };

function parentOf(node: object): object | null {
  const parent: unknown = Reflect.get(node, "parentNode");
  return typeof parent === "object" ? parent : null;
}

function failure(message: string): TypeError {
  return new TypeError(
    `Failed to execute 'observe' on 'MutationObserver': ${message}`,
  );
}

function normalize(init: Init): Options {
  const attributeFilter =
    init.attributeFilter == null
      ? null
      : Array.from(init.attributeFilter, String);
  const isAttributes =
    init.attributes === undefined
      ? init.attributeOldValue !== undefined || attributeFilter != null
      : Boolean(init.attributes);
  const isCharacterData =
    init.characterData === undefined
      ? init.characterDataOldValue !== undefined
      : Boolean(init.characterData);
  const options: Options = {
    childList: Boolean(init.childList),
    attributes: isAttributes,
    characterData: isCharacterData,
    subtree: Boolean(init.subtree),
    attributeOldValue: Boolean(init.attributeOldValue),
    characterDataOldValue: Boolean(init.characterDataOldValue),
    attributeFilter,
  };
  if (options.attributeOldValue && !options.attributes)
    throw failure(
      "The options object may only set 'attributeOldValue' to true when 'attributes' is true or not present.",
    );
  if (attributeFilter != null && !options.attributes)
    throw failure(
      "The options object may only set 'attributeFilter' when 'attributes' is true or not present.",
    );
  if (options.characterDataOldValue && !options.characterData)
    throw failure(
      "The options object may only set 'characterDataOldValue' to true when 'characterData' is true or not present.",
    );
  if (!options.childList && !options.attributes && !options.characterData)
    throw failure(
      "The options object must set at least one of 'attributes', 'characterData', or 'childList' to true.",
    );
  return options;
}

function listOf(node: object): Array<Registration> {
  let list = registrations.get(node);
  if (list == null) {
    list = [];
    registrations.set(node, list);
  }
  return list;
}

function unregister(
  node: object,
  isRemoved: (registration: Registration) => boolean,
): void {
  const list = registrations.get(node);
  if (list == null) return;
  const kept = list.filter((registration) => !isRemoved(registration));
  state.count -= list.length - kept.length;
  registrations.set(node, kept);
}

function notify(): void {
  state.isQueued = false;
  const observers = [...pending].toSorted((a, b) => a.sequence - b.sequence);
  pending.clear();
  for (const observer of observers) {
    const records = observer.takeRecords();
    observer.dropTransients();
    if (records.length > 0) observer.deliver(records);
  }
}

export class MutationRecord {
  readonly type: string;
  readonly target: object;
  readonly addedNodes: Array<object>;
  readonly removedNodes: Array<object>;
  readonly previousSibling: object | null;
  readonly nextSibling: object | null;
  readonly attributeName: string | null;
  readonly attributeNamespace = null;
  readonly oldValue: string | null;

  constructor(
    type: string,
    target: object,
    fields: {
      addedNodes?: Array<object>;
      removedNodes?: Array<object>;
      previousSibling?: object | null;
      nextSibling?: object | null;
      attributeName?: string | null;
      oldValue?: string | null;
    },
  ) {
    this.type = type;
    this.target = target;
    this.addedNodes = fields.addedNodes ?? [];
    this.removedNodes = fields.removedNodes ?? [];
    this.previousSibling = fields.previousSibling ?? null;
    this.nextSibling = fields.nextSibling ?? null;
    this.attributeName = fields.attributeName ?? null;
    this.oldValue = fields.oldValue ?? null;
  }
}

export class MutationObserver {
  private readonly callback: Callback;
  private records: Array<MutationRecord> = [];
  private readonly nodes = new Set<WeakRef<object>>();
  readonly sequence: number;

  constructor(callback: Callback) {
    if (typeof callback !== "function")
      throw new TypeError(
        "Failed to construct 'MutationObserver': parameter 1 is not of type 'Function'.",
      );
    this.callback = callback;
    state.sequence += 1;
    this.sequence = state.sequence;
  }

  private *observed(): Generator<object> {
    for (const reference of this.nodes) {
      const node = reference.deref();
      if (node == null) this.nodes.delete(reference);
      else yield node;
    }
  }

  observe(target: object, init: Init = {}): void {
    if (
      typeof target !== "object" ||
      typeof Reflect.get(target, "nodeType") !== "number"
    )
      throw failure("parameter 1 is not of type 'Node'.");
    const options = normalize(init);
    const list = listOf(target);
    const existing = list.find(
      (registration) =>
        registration.observer === this && registration.source == null,
    );
    if (existing == null) {
      list.push({ observer: this, options, source: null });
      state.count += 1;
      this.nodes.add(new WeakRef(target));
      return;
    }
    for (const node of this.observed())
      unregister(node, (registration) => registration.source === existing);
    existing.options = options;
  }

  disconnect(): void {
    for (const node of this.observed())
      unregister(node, (registration) => registration.observer === this);
    this.nodes.clear();
    this.records = [];
  }

  takeRecords(): Array<MutationRecord> {
    const { records } = this;
    this.records = [];
    return records;
  }

  enqueue(record: MutationRecord): void {
    this.records.push(record);
    pending.add(this);
  }

  watch(node: object, source: Registration): void {
    listOf(node).push({ observer: this, options: source.options, source });
    state.count += 1;
    this.nodes.add(new WeakRef(node));
  }

  dropTransients(): void {
    for (const node of this.observed())
      unregister(
        node,
        (registration) =>
          registration.observer === this && registration.source != null,
      );
  }

  deliver(records: Array<MutationRecord>): void {
    try {
      this.callback(records, this);
    } catch (error) {
      report(error);
    }
  }
}

function isInterested(
  options: Options,
  type: string,
  name: string | null,
  isTarget: boolean,
): boolean {
  if (!isTarget && !options.subtree) return false;
  switch (type) {
    case "attributes": {
      return (
        options.attributes &&
        (options.attributeFilter == null ||
          (name != null && options.attributeFilter.includes(name)))
      );
    }
    case "characterData": {
      return options.characterData;
    }
    default: {
      return options.childList;
    }
  }
}

function* inclusiveAncestors(node: object): Generator<object> {
  let current: object | null = node;
  while (current != null) {
    yield current;
    current = parentOf(current);
  }
}

function isOldValueWanted(options: Options, type: string): boolean {
  return (
    (type === "attributes" && options.attributeOldValue) ||
    (type === "characterData" && options.characterDataOldValue)
  );
}

function queue(
  type: "attributes" | "characterData" | "childList",
  target: object,
  fields: ConstructorParameters<typeof MutationRecord>[2],
): void {
  const interested = new Map<MutationObserver, string | null>();
  const name = fields.attributeName ?? null;
  for (const node of inclusiveAncestors(target)) {
    const list = registrations.get(node) ?? [];
    for (const { observer, options } of list) {
      if (!isInterested(options, type, name, node === target)) continue;
      if (isOldValueWanted(options, type))
        interested.set(observer, fields.oldValue ?? null);
      else if (!interested.has(observer)) interested.set(observer, null);
    }
  }
  for (const [observer, oldValue] of interested)
    observer.enqueue(new MutationRecord(type, target, { ...fields, oldValue }));
  if (interested.size === 0 || state.isQueued) return;
  state.isQueued = true;
  queueMicrotask(notify);
}

export function queueAttribute(
  target: object,
  name: string,
  oldValue: string | null,
): void {
  if (state.count > 0)
    queue("attributes", target, { attributeName: name, oldValue });
}

export function queueCharacterData(target: object, oldValue: string): void {
  if (state.count > 0) queue("characterData", target, { oldValue });
}

export function queueChildList(
  target: object,
  addedNodes: Array<object>,
  removedNodes: Array<object>,
  previousSibling: object | null,
  nextSibling: object | null,
): void {
  if (state.count === 0) return;
  if (addedNodes.length === 0 && removedNodes.length === 0) return;
  queue("childList", target, {
    addedNodes,
    removedNodes,
    previousSibling,
    nextSibling,
  });
}

export function keepObserving(node: object, parent: object): void {
  if (state.count === 0) return;
  for (const ancestor of inclusiveAncestors(parent)) {
    const list = registrations.get(ancestor) ?? [];
    for (const registration of list) {
      if (registration.options.subtree)
        registration.observer.watch(node, registration);
    }
  }
}
