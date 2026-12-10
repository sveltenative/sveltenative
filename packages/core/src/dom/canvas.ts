import { CustomView } from "#native-bridge";
import {
  document,
  flush,
  hostFailed,
  hostLoaded,
  nativeHost,
  onFlush,
  SNElement,
  watchAttributes,
  watchElements,
} from "#renderer";
import {
  addImageSource,
  canvasGlobals,
  CanvasRenderingContext2D,
  dataURLBytes,
  decodeImage,
  OffscreenCanvas,
  Surface,
} from "#web/canvas";
import { commands, OP } from "#web/canvas-commands";
import { DOMException } from "#web/events";

export const CANVAS_VIEW = "#canvas";

type Decoded = {
  src: string;
  state: "loading" | "done" | "broken";
  id: number;
  width: number;
  height: number;
};

const byId = new Map<number, CanvasElement>();

class CanvasElement {
  private sent = "";
  readonly element: SNElement;
  readonly surface: Surface;
  view: CustomView | null = null;
  isTransferred = false;

  constructor(element: SNElement) {
    this.element = element;
    this.surface = new Surface(
      dimension(element, "width"),
      dimension(element, "height"),
      {
        fontBase: () =>
          Number(/^[\d.]+/.exec(computed(element, "font-size"))?.[0] ?? 10),
        direction: () =>
          computed(element, "direction") === "rtl" ? "rtl" : "ltr",
        color: () => computed(element, "color") || "black",
      },
    );
    this.surface.element = element;
  }

  sync(): void {
    const { element } = this;
    const id = this.surface.id;
    if (
      id === 0 ||
      element.isDestroyed ||
      !element.isConnected ||
      nativeHost()?.native == null
    ) {
      this.view?.destroy();
      this.view = null;
      return;
    }
    const look = presentation(element);
    const key = JSON.stringify(look);
    if (this.view != null) {
      if (key !== this.sent) this.view.update(look);
      this.sent = key;
      return;
    }
    byId.set(id, this);
    this.sent = key;
    this.view = new CustomView(
      CANVAS_VIEW,
      element.nodeId,
      { canvas: id, live: this.isTransferred, ...look },
      () => null,
    );
  }

  draw(): void {
    this.view?.invoke("draw", []);
  }
}

const canvases = new WeakMap<SNElement, CanvasElement>();
const elements = watchElements("canvas");
const decoded = new WeakMap<SNElement, Decoded>();
const installed = { isDone: false };

function computed(element: SNElement, property: string): string {
  if (!element.isConnected) return "";
  flush();
  return nativeHost()?.computed?.(element.nodeId, property) ?? "";
}

function fraction(token: string | undefined): number {
  if (token == null) return 0.5;
  if (token.endsWith("%")) return Number(token.slice(0, -1)) / 100;
  if (token === "left" || token === "top") return 0;
  if (token === "right" || token === "bottom") return 1;
  return Number(/^-?[\d.]+/.exec(token)?.[0] ?? 0) === 0 ? 0 : 0.5;
}

export function presentation(element: SNElement): {
  fit: string;
  position: Array<number>;
  rendering: string;
} {
  const [x, y] = computed(element, "object-position").split(/\s+/, 2);
  return {
    fit: computed(element, "object-fit") || "fill",
    position: [fraction(x), fraction(y)],
    rendering: computed(element, "image-rendering") || "auto",
  };
}

function dimension(element: SNElement, name: "width" | "height"): number {
  const fallback = name === "width" ? 300 : 150;
  const text = element.getAttribute(name);
  if (text == null) return fallback;
  const match = /^\s*(\d+)/.exec(text);
  return match == null ? fallback : Number(match[1]);
}

function canvasOf(element: SNElement): CanvasElement {
  const found = canvases.get(element);
  if (found != null) return found;
  const created = new CanvasElement(element);
  canvases.set(element, created);
  return created;
}

function resized(element: SNElement): void {
  const canvas = canvases.get(element);
  if (canvas == null || canvas.isTransferred) return;
  canvas.surface.resize(
    dimension(element, "width"),
    dimension(element, "height"),
  );
}

function syncCanvases(): void {
  for (const element of elements) canvases.get(element)?.sync();
  for (const [id, canvas] of byId)
    if (canvas.element.isDestroyed) {
      canvas.view?.destroy();
      byId.delete(id);
    }
}

async function bytesOf(src: string): Promise<Uint8Array> {
  const inline = dataURLBytes(src);
  if (inline != null) return inline;
  const response = await fetch(src);
  if (!response.ok) throw new Error(String(response.status));
  return new Uint8Array(await response.arrayBuffer());
}

function decodeElement(element: SNElement): Decoded {
  const { src } = element;
  const known = decoded.get(element);
  if (known?.src === src) return known;
  if (known != null && known.id !== 0) commands.push(OP.release, known.id);
  const entry: Decoded = {
    src,
    state: src === "" ? "broken" : "loading",
    id: 0,
    width: 0,
    height: 0,
  };
  decoded.set(element, entry);
  if (src === "") return entry;
  void bytesOf(src)
    .then((bytes) => decodeImage(bytes))
    .catch(() => null)
    .then((image) => {
      if (decoded.get(element) !== entry) {
        if (image != null) commands.push(OP.release, image.id);
        return;
      }
      if (image == null) entry.state = "broken";
      else Object.assign(entry, image, { state: "done" });
      if (element.isConnected) return;
      if (image == null) hostFailed(element.nodeId);
      else hostLoaded(element.nodeId, image.width, image.height);
    });
  return entry;
}

function loadDetached(element: SNElement): void {
  if (element.isConnected) return;
  element.complete = false;
  decodeElement(element);
}

export function Image(width?: number, height?: number): SNElement {
  const element = document.createElement("img");
  if (width !== undefined) element.setAttribute("width", String(width));
  if (height !== undefined) element.setAttribute("height", String(height));
  return element;
}

Object.defineProperty(Image, Symbol.hasInstance, {
  value: (value: unknown) => value instanceof SNElement && value.tag === "img",
});

function reflectDimension(name: "width" | "height"): PropertyDescriptor {
  return {
    configurable: true,
    get(this: SNElement) {
      if (this.tag === "canvas") return dimension(this, name);
    },
    set(this: SNElement, value: unknown) {
      if (this.tag !== "canvas") {
        Object.defineProperty(this, name, {
          value,
          writable: true,
          enumerable: true,
          configurable: true,
        });
        return;
      }
      const number = Math.trunc(Number(value));
      this.setAttribute(
        name,
        String(Number.isFinite(number) && number >= 0 ? number : 0),
      );
      resized(this);
    },
  };
}

export function installCanvas(): void {
  if (installed.isDone) return;
  installed.isDone = true;
  addImageSource((value) => {
    if (!(value instanceof SNElement)) return;
    if (value.tag === "canvas") {
      return canvasOf(value).surface.source();
    }
    if (value.tag !== "img") return;
    const entry = decodeElement(value);
    if (entry.state === "broken")
      throw new DOMException(
        "The HTMLImageElement provided is in the 'broken' state.",
        "InvalidStateError",
      );
    if (entry.state === "loading") return null;
    return {
      kind: "image",
      id: entry.id,
      width: entry.width,
      height: entry.height,
    };
  });
  watchAttributes("canvas", (element, name) => {
    if (name === "width" || name === "height") resized(element);
  });
  watchAttributes("img", (element, name) => {
    if (name === "src") loadDetached(element);
  });
  commands.onFlush((touched) => {
    for (const id of touched) byId.get(id)?.draw();
  });
  Object.defineProperties(SNElement.prototype, {
    width: reflectDimension("width"),
    height: reflectDimension("height"),
    getContext: {
      configurable: true,
      value(
        this: SNElement,
        type: string,
        options: Record<string, unknown> = {},
      ): CanvasRenderingContext2D | null {
        const canvas = canvasOf(this);
        if (canvas.isTransferred)
          throw new DOMException(
            "Failed to execute 'getContext' on 'HTMLCanvasElement': Cannot get context from a canvas that has transferred its control to offscreen.",
            "InvalidStateError",
          );
        if (type !== "2d") return null;
        const { surface } = canvas;
        surface.context ??= new CanvasRenderingContext2D(
          surface,
          options,
          "CanvasRenderingContext2D",
        );
        surface.ensure();
        canvas.sync();
        return surface.context as CanvasRenderingContext2D;
      },
    },
    toDataURL: {
      configurable: true,
      value(this: SNElement, type?: string, quality?: number): string {
        const canvas = canvasOf(this);
        if (canvas.isTransferred)
          throw new DOMException(
            "Failed to execute 'toDataURL' on 'HTMLCanvasElement': Cannot get data URL from a canvas that has transferred its control to offscreen.",
            "InvalidStateError",
          );
        return canvas.surface.dataURL(type ?? "image/png", quality);
      },
    },
    toBlob: {
      configurable: true,
      value(
        this: SNElement,
        callback: (blob: Blob | null) => void,
        type?: string,
        quality?: number,
      ): void {
        if (typeof callback !== "function")
          throw new TypeError(
            "Failed to execute 'toBlob' on 'HTMLCanvasElement': parameter 1 is not of type 'Function'.",
          );
        const canvas = canvasOf(this);
        if (canvas.isTransferred)
          throw new DOMException(
            "Failed to execute 'toBlob' on 'HTMLCanvasElement': Cannot call toBlob on a canvas that has transferred its control to offscreen.",
            "InvalidStateError",
          );
        const blob = canvas.surface.blob(type ?? "image/png", quality);
        setTimeout(() => {
          callback(blob as Blob | null);
        }, 0);
      },
    },
    transferControlToOffscreen: {
      configurable: true,
      value(this: SNElement): OffscreenCanvas {
        const canvas = canvasOf(this);
        if (canvas.surface.context != null || canvas.isTransferred)
          throw new DOMException(
            "Failed to execute 'transferControlToOffscreen' on 'HTMLCanvasElement': Cannot transfer control from a canvas that has a rendering context.",
            "InvalidStateError",
          );
        const { surface } = canvas;
        const id = surface.ensure();
        canvas.isTransferred = true;
        canvas.view?.destroy();
        canvas.view = null;
        canvas.sync();
        return new OffscreenCanvas(surface.width, surface.height, id);
      },
    },
  });
  onFlush(syncCanvases);
}

export const canvasWindowGlobals = { ...canvasGlobals, Image };
