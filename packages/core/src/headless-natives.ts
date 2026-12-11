import type { HeadlessFrame } from "./headless-frames.ts";
import type { Host } from "./host.ts";
import type { MenuEntry } from "./native-types.ts";
import type {
  Descriptor,
  HeadlessNatives as SpecNatives,
} from "./native/types.ts";
import { FRAME_VIEW } from "./dom/frame-wire.ts";
import { FrameStub } from "./headless-frames.ts";
import { HeadlessMedia, MEDIA_VIEW } from "./headless-media.ts";
import {
  emitToObject,
  isObjectObserved,
  nativeObjectOf,
} from "./native/objects.ts";

type Props = Record<string, unknown>;

export type HeadlessSurface = {
  readonly name: string;
  readonly props: Record<string, unknown>;
  readonly phase: "idle" | "presenting" | "presented" | "dismissing";
  readonly items: Array<MenuEntry> | null;
};

type Surface = {
  -readonly [Key in keyof HeadlessSurface]: HeadlessSurface[Key];
} & { readonly handle: number };

export type HeadlessView = {
  readonly name: string;
  readonly element: HTMLElement;
  readonly props: Record<string, unknown>;
};

export type HeadlessViewContext = {
  readonly props: Record<string, unknown>;
  emit: (type: string, detail?: unknown) => unknown;
};

type CustomView = {
  readonly handle: number;
  readonly name: string;
  readonly element: HTMLElement;
  props: Record<string, unknown>;
};

type SpecView = HeadlessView & {
  props: Record<string, unknown>;
  size: { width: number; height: number };
};

export type HeadlessCall = {
  name: string;
  method: string;
  args: Array<unknown>;
};

export type HeadlessStub = Record<
  string,
  ((...args: Array<never>) => unknown) | (new (...args: Array<never>) => object)
>;

export type HeadlessNativeTools = {
  readonly log: Array<HeadlessCall>;
  view: (name: string) => HeadlessView;
  emit: (
    target: string | HeadlessView | object,
    type: string,
    detail?: unknown,
  ) => unknown;
  isObserved: (target: string | object, event: string) => boolean;
  resize: (view: HeadlessView, width: number, height: number) => void;
  frame: (target: Element) => HeadlessFrame;
};

type Reply = { value?: unknown; error?: string; pending?: boolean };

type WebObserve = (
  type: string,
  emit: (detail: unknown) => unknown,
) => () => void;

function webStub(web: unknown): HeadlessStub | null {
  if (typeof web !== "object" || web == null) return null;
  const implementation: unknown = Reflect.get(web, "default");
  if (typeof implementation !== "object" || implementation == null) return null;
  return new Proxy(implementation, {
    get: (target, key): unknown =>
      Reflect.get(Reflect.has(target, key) ? target : web, key),
    has: (target, key) => Reflect.has(target, key) || Reflect.has(web, key),
  }) as HeadlessStub;
}

function hasWebView(web: unknown): boolean {
  return (
    typeof web === "object" &&
    web != null &&
    typeof Reflect.get(web, "default") === "function"
  );
}

type SurfaceCore = {
  setSurface: (
    id: number,
    width?: number | null,
    insets?: Array<number> | null,
  ) => void;
};

type Screen = { width: number; height: number; safeArea?: Array<number> };

const KINDS = new Set(["sheet", "dialog", "alert", "popover", "menu"]);
const MARGIN = 16;
const SETTLE = "#settle";
const SIZE = "#size";

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return (
    typeof value === "object" &&
    value != null &&
    typeof Reflect.get(value, "then") === "function"
  );
}

function idOf(
  items: Array<MenuEntry> | null | undefined,
  title: string,
): string | null {
  const entries = items ?? [];
  for (const item of entries) {
    if (item.kind !== "section" && item.title === title) return item.id;
    const nested = "children" in item ? idOf(item.children, title) : null;
    if (nested != null) return nested;
  }
  return null;
}

type HeadlessElements = {
  byId: (node: number) => HTMLElement | null;
  idOf: (element: Element) => number;
};

export class HeadlessNatives implements HeadlessNativeTools {
  private readonly core: SurfaceCore;
  private readonly screen: () => Screen;
  private host: Host | null = null;
  private readonly elements: HeadlessElements | undefined;
  private readonly stubs = new Map<string, HeadlessStub>();
  private readonly viewStubs = new Map<string, HeadlessStub>();
  private readonly webModules = new Set<string>();
  private readonly webObservers = new Map<string, () => void>();
  private readonly observed = new Map<string, Set<string>>();
  private readonly descriptors = new Map<string, Descriptor>();
  private readonly specViews = new Set<SpecView>();
  private readonly emitters = new Map<
    string,
    (event: string, detail: unknown) => unknown
  >();
  readonly views = new Map<number, Surface>();
  readonly custom = new Map<number, CustomView>();
  readonly frames = new Map<number, FrameStub>();
  readonly media = new Map<number, HeadlessMedia>();
  readonly log: Array<HeadlessCall> = [];
  readonly specs: SpecNatives = {
    bind: (name, descriptor, emit, web) => {
      this.emitters.set(name, emit);
      this.descriptors.set(name, descriptor);
      if (descriptor.view != null)
        return !this.viewStubs.has(name) && hasWebView(web);
      if (this.stubs.has(name)) return this.webModules.has(name);
      const stub = webStub(web);
      if (stub == null) return false;
      this.stubs.set(name, stub);
      this.webModules.add(name);
      return true;
    },
    call: (name, member, args) => {
      if (!name.startsWith("sn."))
        this.log.push({ name, method: member, args });
      const stub = this.stubs.get(name);
      const body: unknown =
        stub == null ? undefined : Reflect.get(stub, member);
      if (typeof body === "function")
        return Reflect.apply(body, stub, args) as unknown;
      if (this.webModules.has(name))
        throw new DOMException(
          `${name}.${member} isn't available on the web; give defineModule("${name}") a web implementation`,
          "NotSupportedError",
        );
    },
    get: (name, member) => {
      const stub = this.stubs.get(name);
      const value: unknown =
        stub == null ? undefined : Reflect.get(stub, member);
      return typeof value === "function" ? (value as () => unknown)() : value;
    },
    set: (name, member, value) => {
      this.log.push({ name, method: member, args: [value] });
      const stub = this.stubs.get(name);
      if (stub != null) Reflect.set(stub, member, value);
    },
    construct: (name, owner, args) => {
      const view = this.descriptors.get(name)?.view;
      if (view?.instance === owner)
        return this.specView(name, view.methods, args);
      this.log.push({ name, method: `new ${owner}`, args });
      const Stub: unknown = this.stubs.get(name)?.[owner];
      if (typeof Stub !== "function")
        throw new DOMException(
          `the headless stub for ${name} has no ${owner} class`,
          "NotSupportedError",
        );
      return Reflect.construct(Stub, args) as object;
    },
    observe: (name, member, isActive) => {
      if (!name.startsWith("sn."))
        this.log.push({
          name,
          method: isActive ? "observe" : "unobserve",
          args: [member],
        });
      const set = this.observed.get(name) ?? new Set<string>();
      if (isActive) set.add(member);
      else set.delete(member);
      this.observed.set(name, set);
      if (this.webModules.has(name)) this.observeWeb(name, member, isActive);
    },
  };

  constructor(
    core: SurfaceCore,
    screen: () => Screen,
    {
      modules = {},
      views = {},
      elements,
    }: {
      modules?: Record<string, HeadlessStub> | undefined;
      views?: Record<string, HeadlessStub> | undefined;
      elements?: HeadlessElements;
    } = {},
  ) {
    this.core = core;
    this.screen = screen;
    this.elements = elements;
    for (const [name, stub] of Object.entries(modules)) this.module(name, stub);
    for (const [name, stub] of Object.entries(views))
      this.viewStubs.set(name, stub);
  }

  private observeWeb(name: string, member: string, isActive: boolean): void {
    const key = `${name}.${member}`;
    this.webObservers.get(key)?.();
    this.webObservers.delete(key);
    const observe: unknown = this.stubs.get(name)?.observe;
    if (!isActive || typeof observe !== "function") return;
    this.webObservers.set(
      key,
      (observe as WebObserve).call(this.stubs.get(name), member, (detail) =>
        this.emitters.get(name)?.(member, detail),
      ),
    );
  }

  private specView(
    name: string,
    methods: Array<string>,
    [node, props]: Array<unknown>,
  ): SpecView {
    const { elements, log, specViews } = this;
    const stub = this.viewStubs.get(name);
    const created: SpecView = {
      name,
      get element() {
        const element = elements?.byId(Number(node));
        if (element == null)
          throw new Error(`the ${name} view's element is gone`);
        return element;
      },
      props: { ...(props as Props) },
      size: { width: 0, height: 0 },
    };
    const members: Record<string, (...args: Array<unknown>) => unknown> = {
      update: (changed, next) => {
        log.push({ name, method: "update", args: [changed, next] });
        created.props = { ...(next as Props) };
        return created.size;
      },
      close: () => {
        log.push({ name, method: "close", args: [] });
        specViews.delete(created);
      },
    };
    const context: HeadlessViewContext = {
      get props() {
        return created.props;
      },
      emit: (type, detail = {}) => this.emit(created, type, detail),
    };
    for (const method of methods)
      members[method] = (...args) => {
        this.log.push({ name, method, args });
        const body = stub?.[method] as
          | ((this: HeadlessViewContext, ...each: Array<unknown>) => unknown)
          | undefined;
        return body?.apply(context, args);
      };
    Object.assign(created, members);
    specViews.add(created);
    return created;
  }

  private invoke(
    handle: number,
    name: string,
    stub: HeadlessStub | undefined,
    props: Props,
  ): string {
    const fn = String(props.fn);
    const args = Array.isArray(props.args)
      ? (props.args as Array<unknown>)
      : [];
    this.log.push({ name, method: fn, args });
    return JSON.stringify(
      this.reply(handle, stub?.[fn], args, Number(props.id)),
    );
  }

  private reply(
    handle: number,
    body: HeadlessStub[string] | undefined,
    args: Array<unknown>,
    id: number,
  ): Reply {
    if (body == null) return { value: null };
    try {
      const value = (body as (...each: Array<unknown>) => unknown)(...args);
      if (!isThenable(value)) return { value: value ?? null };
      void this.settle(handle, id, value);
      return { pending: true };
    } catch (error) {
      return { error: message(error) };
    }
  }

  private async settle(
    handle: number,
    id: number,
    value: PromiseLike<unknown>,
  ): Promise<void> {
    try {
      this.send(handle, SETTLE, { id, value: (await value) ?? null });
    } catch (error) {
      this.send(handle, SETTLE, { id, error: message(error) });
    }
  }

  private customCall(
    handle: number,
    name: string,
    method: string,
    props: Props,
  ): string {
    switch (method) {
      case "create": {
        const node = Number(props.node);
        const { elements } = this;
        const created: CustomView = {
          handle,
          name,
          get element() {
            const element = elements?.byId(node);
            if (element == null)
              throw new Error(`the ${name} view's element is gone`);
            return element;
          },
          props: (props.props ?? {}) as Props,
        };
        this.custom.set(handle, created);
        this.log.push({ name, method, args: [created.props] });
        break;
      }
      case "update": {
        const view = this.custom.get(handle);
        if (view != null) view.props = { ...view.props, ...props };
        this.log.push({ name, method, args: [props] });
        break;
      }
      case "destroy": {
        this.custom.delete(handle);
        this.log.push({ name, method, args: [] });
        break;
      }
      case "call": {
        return this.invoke(handle, name, this.viewStubs.get(name), props);
      }
      default:
    }
    return "";
  }

  private frameCall(handle: number, method: string, props: Props): string {
    switch (method) {
      case "create": {
        const page = (props.props as Props | undefined)?.page;
        this.frames.set(
          handle,
          new FrameStub(handle, Number(props.node), page, (type, detail) =>
            this.send(handle, type, detail),
          ),
        );
        break;
      }
      case "call": {
        const args: Array<unknown> = Array.isArray(props.args)
          ? props.args
          : [];
        const [script] = args;
        this.frames.get(handle)?.run(String(script));
        return JSON.stringify({ value: null });
      }
      case "destroy": {
        this.frames.get(handle)?.close();
        this.frames.delete(handle);
        break;
      }
      default:
    }
    return "";
  }

  private mediaCall(handle: number, method: string, props: Props): string {
    switch (method) {
      case "create": {
        this.media.set(
          handle,
          new HeadlessMedia(
            handle,
            Number(props.node),
            (props.props ?? {}) as Props,
            (type, detail) => this.send(handle, type, detail),
          ),
        );
        break;
      }
      case "update": {
        this.media.get(handle)?.update(props);
        break;
      }
      case "call": {
        const args: Array<unknown> = Array.isArray(props.args)
          ? props.args
          : [];
        this.media.get(handle)?.call(String(props.fn), args);
        return JSON.stringify({ value: null });
      }
      case "destroy": {
        this.media.get(handle)?.close();
        this.media.delete(handle);
        break;
      }
      default:
    }
    return "";
  }

  private create(handle: number, name: string, props: Props): void {
    const created: Surface = {
      handle,
      name,
      props,
      phase: name === "menu" ? "idle" : "presenting",
      items: null,
    };
    this.views.set(handle, created);
    this.place(created);
  }

  private change(view: Surface, method: string, props: Props): void {
    switch (method) {
      case "update": {
        view.props = { ...view.props, ...props };
        this.place(view);
        break;
      }
      case "present": {
        view.items =
          (props.items as Array<MenuEntry> | undefined) ?? view.items;
        if (view.phase === "idle") view.phase = "presented";
        break;
      }
      case "dismiss": {
        if (view.phase !== "idle") view.phase = "dismissing";
        break;
      }
      case "destroy": {
        this.views.delete(view.handle);
        const surface = this.surfaceOf(view);
        if (surface != null) this.core.setSurface(surface, null, null);
        break;
      }
      default: {
        break;
      }
    }
  }

  private user(view: Surface, method: string, props: Props): string {
    switch (method) {
      case "user-dismiss": {
        return String(
          this.dismiss(view.handle, String(props.reason ?? "outside")),
        );
      }
      case "user-select": {
        if (typeof props.id === "string") this.select(view.handle, props.id);
        else this.selectTitle(view.handle, String(props.title ?? ""));
        return "";
      }
      case "user-open": {
        this.open(view.handle);
        return "";
      }
      default: {
        return "";
      }
    }
  }

  private surfaceOf(view: Surface): number | null {
    return typeof view.props.surface === "number" ? view.props.surface : null;
  }

  private place(view: Surface): void {
    const surface = this.surfaceOf(view);
    if (surface == null) return;
    const { width, safeArea = [0, 0, 0, 0] } = this.screen();
    const bottom = safeArea[2] ?? 0;
    switch (view.name) {
      case "sheet":
      case "dialog": {
        this.core.setSurface(surface, width, [0, 0, bottom, 0]);
        break;
      }
      case "alert": {
        this.core.setSurface(surface, Math.min(width - 3 * MARGIN, 400), null);
        break;
      }
      default: {
        this.core.setSurface(surface, width - 2 * MARGIN, null);
      }
    }
  }

  private send(handle: number, type: string, detail: Props = {}): string {
    return this.host?.nativeEvent?.(handle, type, JSON.stringify(detail)) ?? "";
  }

  private handleOfView(view: HeadlessView): number {
    for (const [handle, each] of this.custom) if (each === view) return handle;
    throw new Error(`the ${view.name} view isn't mounted`);
  }

  isBound(name: string): boolean {
    return this.emitters.has(name);
  }

  module(name: string, stub: HeadlessStub): void {
    this.stubs.set(name, stub);
  }

  view(name: string): HeadlessView {
    for (const view of this.specViews) if (view.name === name) return view;
    for (const view of this.custom.values())
      if (view.name === name) return view;
    throw new Error(`no native view named ${name} is mounted`);
  }

  resize(view: HeadlessView, width: number, height: number): void {
    const object = nativeObjectOf(view);
    if (object == null) {
      this.send(this.handleOfView(view), SIZE, { width, height });
      return;
    }
    (view as SpecView).size = { width, height };
    emitToObject(object, "resize", { width, height });
  }

  isObserved(target: string | object, event: string): boolean {
    if (typeof target === "string")
      return this.observed.get(target)?.has(event) === true;
    const object = nativeObjectOf(target);
    if (object == null) throw new TypeError("expected a native object");
    return isObjectObserved(object, event);
  }

  emit(
    target: string | HeadlessView | object,
    type: string,
    detail: unknown = {},
  ): unknown {
    const object = nativeObjectOf(target);
    if (object != null) return emitToObject(object, type, detail) ?? null;
    if (typeof target === "string") {
      const emit = this.emitters.get(target);
      if (emit == null)
        throw new Error(`nothing uses the native module ${target}`);
      return emit(type, detail) ?? null;
    }
    const handle = this.handleOfView(target as HeadlessView);
    const result = this.send(handle, type, detail as Props);
    return result === "" ? null : (JSON.parse(result) as unknown);
  }

  frame(target: Element): HeadlessFrame {
    if (this.elements == null) throw new Error("this host has no elements");
    const id = this.elements.idOf(target);
    for (const frame of this.frames.values())
      if (frame.node === id) return frame;
    throw new Error("the element has no loaded frame");
  }

  call(handle: number, name: string, method: string, json: string): string {
    if (method === "has") return "true";
    const props = (json === "" ? {} : JSON.parse(json)) as Props;
    if (name === FRAME_VIEW) return this.frameCall(handle, method, props);
    if (name === MEDIA_VIEW) return this.mediaCall(handle, method, props);
    if (this.custom.has(handle) || (method === "create" && !KINDS.has(name)))
      return this.customCall(handle, name, method, props);
    if (method === "create") {
      this.create(handle, name, props);
      return "";
    }
    const view = this.views.get(handle);
    if (view == null) return "";
    if (method.startsWith("user-")) return this.user(view, method, props);
    this.change(view, method, props);
    return "";
  }

  connect(host: Host): void {
    this.host = host;
  }

  step(): boolean {
    let isChanged = false;
    for (const view of this.views.values()) {
      if (view.phase === "presenting") {
        view.phase = "presented";
        isChanged = true;
      } else if (view.phase === "dismissing") {
        view.phase = "idle";
        isChanged = true;
        this.send(view.handle, "dismissed");
      }
    }
    return isChanged;
  }

  presented(): Array<Surface> {
    return [...this.views.values()].filter(
      (view) => view.phase === "presented" || view.phase === "presenting",
    );
  }

  top(): Surface | null {
    return this.presented().at(-1) ?? null;
  }

  dismiss(handle: number, reason: string): boolean {
    const view = this.views.get(handle);
    if (view == null || view.phase === "idle") return false;
    const isAllowed =
      this.send(handle, "dismiss-request", { reason }) !== "false";
    if (isAllowed) view.phase = "dismissing";
    return isAllowed;
  }

  selectTitle(handle: number, title: string): void {
    const id = idOf(this.views.get(handle)?.items, title);
    if (id == null) throw new Error(`no menu item is titled ${title}`);
    this.select(handle, id);
  }

  select(handle: number, id: string): void {
    const view = this.views.get(handle);
    if (view == null) return;
    const reply = this.send(handle, "select", { id });
    const selected =
      reply === ""
        ? null
        : (JSON.parse(reply) as { keep?: boolean; items?: Array<MenuEntry> });
    if (selected?.keep === true) view.items = selected.items ?? view.items;
    else view.phase = "dismissing";
  }

  open(handle: number): void {
    const view = this.views.get(handle);
    if (view == null) return;
    const items = this.send(handle, "menu-request");
    view.items = items === "" ? null : (JSON.parse(items) as Array<MenuEntry>);
    view.phase = "presented";
  }
}
