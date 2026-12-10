import type { Host } from "./host.ts";
import { FRAME_VIEW } from "./dom/frame-wire.ts";
import { HeadlessFrame } from "./headless-frames.ts";
import { HeadlessMedia, MEDIA_VIEW } from "./headless-media.ts";

type Phase = "idle" | "presenting" | "presented" | "dismissing";
type Props = Record<string, unknown>;

export type HeadlessNative = {
  handle: number;
  name: string;
  props: Props;
  phase: Phase;
  items: unknown;
};

export type HeadlessView = {
  handle: number;
  name: string;
  node: number;
  props: Props;
};

export type HeadlessCall = {
  name: string;
  method: string;
  args: Array<unknown>;
};

export type ModuleStub = Record<string, (...args: Array<never>) => unknown>;

function handleOf(modules: Map<number, string>, name: string): number {
  let found: number | null = null;
  for (const [handle, each] of modules) if (each === name) found = handle;
  if (found == null) throw new Error(`nothing uses the native module ${name}`);
  return found;
}

type Reply = { value?: unknown; error?: string; pending?: boolean };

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

function idOf(items: unknown, title: string): string | null {
  if (!Array.isArray(items)) return null;
  for (const item of items as Array<Props>) {
    if (item.title === title && typeof item.id === "string") return item.id;
    const nested = idOf(item.children, title);
    if (nested != null) return nested;
  }
  return null;
}

export class HeadlessNatives {
  private readonly core: SurfaceCore;
  private readonly screen: () => Screen;
  private host: Host | null = null;
  private readonly stubs = new Map<string, ModuleStub>();
  private readonly viewStubs = new Map<string, ModuleStub>();
  private readonly modules = new Map<number, string>();
  private readonly observed = new Map<string, Set<string>>();
  readonly views = new Map<number, HeadlessNative>();
  readonly custom = new Map<number, HeadlessView>();
  readonly frames = new Map<number, HeadlessFrame>();
  readonly media = new Map<number, HeadlessMedia>();
  readonly log: Array<HeadlessCall> = [];

  constructor(
    core: SurfaceCore,
    screen: () => Screen,
    modules: Record<string, ModuleStub> = {},
    views: Record<string, ModuleStub> = {},
  ) {
    this.core = core;
    this.screen = screen;
    for (const [name, stub] of Object.entries(modules)) this.module(name, stub);
    for (const [name, stub] of Object.entries(views))
      this.viewStubs.set(name, stub);
  }

  private moduleCall(
    handle: number,
    name: string,
    method: string,
    props: Props,
  ): string {
    switch (method) {
      case "module": {
        this.modules.set(handle, name);
        return "true";
      }
      case "observe":
      case "unobserve": {
        const event = String(props.event);
        this.log.push({ name, method, args: [event] });
        const set = this.observed.get(name) ?? new Set<string>();
        if (method === "observe") set.add(event);
        else set.delete(event);
        this.observed.set(name, set);
        return "";
      }
      default: {
        return this.invoke(handle, name, this.stubs.get(name), props);
      }
    }
  }

  private invoke(
    handle: number,
    name: string,
    stub: ModuleStub | undefined,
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
    body: ModuleStub[string] | undefined,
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
        const created: HeadlessView = {
          handle,
          name,
          node: Number(props.node),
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
          new HeadlessFrame(handle, Number(props.node), page, (type, detail) =>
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
    const created: HeadlessNative = {
      handle,
      name,
      props,
      phase: name === "menu" ? "idle" : "presenting",
      items: null,
    };
    this.views.set(handle, created);
    this.place(created);
  }

  private change(view: HeadlessNative, method: string, props: Props): void {
    switch (method) {
      case "update": {
        view.props = { ...view.props, ...props };
        this.place(view);
        break;
      }
      case "present": {
        view.items = props.items ?? view.items;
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

  private user(view: HeadlessNative, method: string, props: Props): string {
    switch (method) {
      case "user-dismiss": {
        return String(
          this.dismiss(view.handle, String(props.reason ?? "outside")),
        );
      }
      case "user-select": {
        const id =
          typeof props.id === "string"
            ? props.id
            : idOf(view.items, String(props.title ?? ""));
        if (id == null)
          throw new Error(`no menu item is titled ${String(props.title)}`);
        this.select(view.handle, id);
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

  private surfaceOf(view: HeadlessNative): number | null {
    return typeof view.props.surface === "number" ? view.props.surface : null;
  }

  private place(view: HeadlessNative): void {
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

  module(name: string, stub: ModuleStub): void {
    this.stubs.set(name, stub);
  }

  view(name: string): HeadlessView {
    for (const view of this.custom.values())
      if (view.name === name) return view;
    throw new Error(`no native view named ${name} is mounted`);
  }

  resize(view: HeadlessView, width: number, height: number): void {
    this.send(view.handle, SIZE, { width, height });
  }

  isObserved(name: string, event: string): boolean {
    return this.observed.get(name)?.has(event) === true;
  }

  emit(
    target: string | HeadlessView,
    type: string,
    detail: Props = {},
  ): unknown {
    const handle =
      typeof target === "string"
        ? handleOf(this.modules, target)
        : target.handle;
    const result = this.send(handle, type, detail);
    return result === "" ? null : (JSON.parse(result) as unknown);
  }

  frame(node: number | { nodeId: number }): HeadlessFrame {
    const id = typeof node === "number" ? node : node.nodeId;
    for (const frame of this.frames.values())
      if (frame.node === id) return frame;
    throw new Error(`no frame is loaded for node ${id}`);
  }

  call(handle: number, name: string, method: string, json: string): string {
    if (method === "has" || method === "hasModule") return "true";
    const props = (json === "" ? {} : JSON.parse(json)) as Props;
    if (name === FRAME_VIEW) return this.frameCall(handle, method, props);
    if (name === MEDIA_VIEW) return this.mediaCall(handle, method, props);
    if (method === "module" || this.modules.has(handle))
      return this.moduleCall(handle, name, method, props);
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

  presented(): Array<HeadlessNative> {
    return [...this.views.values()].filter(
      (view) => view.phase === "presented" || view.phase === "presenting",
    );
  }

  top(): HeadlessNative | null {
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

  select(handle: number, id: string): void {
    const view = this.views.get(handle);
    if (view == null) return;
    const reply = this.send(handle, "select", { id });
    const selected =
      reply === ""
        ? null
        : (JSON.parse(reply) as { keep?: boolean; items?: unknown });
    if (selected?.keep === true) view.items = selected.items ?? view.items;
    else view.phase = "dismissing";
  }

  open(handle: number): void {
    const view = this.views.get(handle);
    if (view == null) return;
    const items = this.send(handle, "menu-request");
    view.items = items === "" ? null : (JSON.parse(items) as unknown);
    view.phase = "presented";
  }
}
