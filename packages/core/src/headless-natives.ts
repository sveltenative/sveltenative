import type { Host } from "./host.ts";

type Phase = "idle" | "presenting" | "presented" | "dismissing";
type Props = Record<string, unknown>;

export type HeadlessNative = {
  handle: number;
  name: string;
  props: Props;
  phase: Phase;
  items: unknown;
};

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
  readonly views = new Map<number, HeadlessNative>();

  constructor(core: SurfaceCore, screen: () => Screen) {
    this.core = core;
    this.screen = screen;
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

  call(handle: number, name: string, method: string, json: string): string {
    if (method === "has") return String(KINDS.has(name));
    const props = (json === "" ? {} : JSON.parse(json)) as Props;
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
    view.phase = "dismissing";
    this.send(handle, "select", { id });
  }

  open(handle: number): void {
    const view = this.views.get(handle);
    if (view == null) return;
    const items = this.send(handle, "menu-request");
    view.items = items === "" ? null : (JSON.parse(items) as unknown);
    view.phase = "presented";
  }
}
