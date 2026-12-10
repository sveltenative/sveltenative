import type { Host } from "#host";
import {
  beginFrame,
  didRequestClose,
  document,
  flush,
  html,
  nativeHost,
  onLayout,
  scrollToFragment,
  selection,
  SNComment,
  SNDocument,
  SNElement,
  SNFragment,
  SNNode,
  SNShadowRoot,
  SNText,
  SVGAnimatedString,
} from "#renderer";
import { ValidityState } from "#validity";
import { callHost, hasHostChannel, onHostEvent } from "#web/channel";
import {
  ClipboardEvent,
  ClipboardItem,
  DataTransfer,
  DataTransferItem,
  DataTransferItemList,
  installClipboard,
} from "#web/clipboard";
import {
  deserialize,
  markPlatform,
  serialize,
  serializeMessage,
} from "#web/clone";
import { hostDataStore, StorageManager } from "#web/data-store";
import {
  CustomEvent,
  dispatch,
  DOMException,
  ErrorEvent,
  Event,
  EventTarget,
  FocusEvent,
  HashChangeEvent,
  InputEvent,
  KeyboardEvent,
  makePassiveByDefault,
  MouseEvent,
  PageTransitionEvent,
  PointerEvent,
  PopStateEvent,
  SnapEvent,
  SubmitEvent,
  Touch,
  TouchEvent,
  TouchList,
  UIEvent,
  uncaughtEvent,
  userActivation,
  UserActivation,
  withEventHandlers,
} from "#web/events";
import { DOMRectReadOnly } from "#web/geometry";
import { fromCodeUnits } from "#web/keys";
import { installSharing } from "#web/share";
import { installAnimations } from "./animation.ts";
import { canvasWindowGlobals, installCanvas } from "./canvas.ts";
import { stagedHtml } from "./clipboard-html.ts";
import { installCollections } from "./collections.ts";
import { elementInterface, installCustomElements } from "./custom-elements.ts";
import { installDialogs } from "./dialog.ts";
import { installFonts } from "./fonts.ts";
import { installFrames } from "./frame.ts";
import { HTMLElement } from "./html-element.ts";
import { installMedia, mediaWindowGlobals } from "./media.ts";
import { MutationObserver, MutationRecord } from "./mutation.ts";
import { installScripts } from "./script.ts";
import { Range, Selection } from "./selection.ts";
import { computedStyle } from "./style.ts";
import { installStyleSheets } from "./stylesheet.ts";
import { installTraversal } from "./traversal.ts";
import { windowTarget } from "./window-target.ts";

type Entry = {
  url: URL;
  state: unknown;
  document: number;
  scrollRestoration: ScrollRestoration;
};
type Saved = {
  entries: Array<Omit<Entry, "url"> & { url: string }>;
  index: number;
  document: number;
};

const SESSION_HISTORY = "sveltenative:history";

function connected(): Host {
  const host = nativeHost();
  if (host == null) throw new Error("the DOM needs a connected host");
  return host;
}

function initialURL(): URL {
  const host = nativeHost();
  return new URL(host?.url ?? host?.baseURL ?? "about:blank");
}

const framed = new WeakSet<(callback: FrameRequestCallback) => number>();

function withoutHash(url: URL): string {
  return url.href.split("#", 1)[0] ?? url.href;
}

function fireOnWindow(event: Event): void {
  event.isTrusted = true;
  dispatch(windowTarget, event);
}

function followFragment(url: URL): void {
  const id = decodeURIComponent(url.hash.slice(1));
  const target =
    id === ""
      ? undefined
      : document.querySelectorAll("[id]").find((element) => element.id === id);
  scrollToFragment(target ?? null, id === "" || id === "top");
}

class History {
  entries: Array<Entry> = [];
  index = 0;
  document = 0;

  get current(): Entry {
    return (
      this.entries[this.index] ?? {
        url: initialURL(),
        state: null,
        document: this.document,
        scrollRestoration: "auto",
      }
    );
  }

  get length(): number {
    return this.entries.length;
  }

  get state(): unknown {
    return this.current.state;
  }

  get scrollRestoration(): ScrollRestoration {
    return this.current.scrollRestoration;
  }

  set scrollRestoration(value: string) {
    if (value !== "auto" && value !== "manual") return;
    this.current.scrollRestoration = value;
    this.save();
  }

  pushState(state: unknown, _unused: string, url?: string | URL | null): void {
    this.add(state, url, false);
  }

  replaceState(
    state: unknown,
    _unused: string,
    url?: string | URL | null,
  ): void {
    this.add(state, url, true);
  }

  add(
    state: unknown,
    url: string | URL | null | undefined,
    isReplace: boolean,
  ): void {
    const prefix = `Failed to execute '${isReplace ? "replaceState" : "pushState"}' on 'History': `;
    const { bytes } = serializeMessage(state, [], prefix);
    const next =
      url == null ? this.current.url : URL.parse(String(url), this.current.url);
    if (next?.origin !== this.current.url.origin)
      throw new DOMException(
        `${prefix}A history state object with URL '${next?.href ?? String(url)}' cannot be created in a document with origin '${this.current.url.origin}' and URL '${this.current.url.href}'.`,
        "SecurityError",
      );
    this.put(
      {
        url: next,
        state: deserialize(bytes, []),
        document: this.document,
        scrollRestoration: this.current.scrollRestoration,
      },
      isReplace,
    );
  }

  put(entry: Entry, isReplace: boolean): void {
    if (isReplace) this.entries[this.index] = entry;
    else {
      this.entries.splice(this.index + 1, Infinity, entry);
      this.index += 1;
    }
    this.save();
  }

  load(url: URL): void {
    this.document = 1;
    const saved = callHost("session.load", 0, { origin: SESSION_HISTORY }) as {
      history?: string;
    } | null;
    if (saved?.history != null) {
      const { entries, index, document } = deserialize(
        Uint8Array.from(
          atob(saved.history),
          (unit) => unit.codePointAt(0) ?? 0,
        ),
      ) as Saved;
      this.document = document + 1;
      this.entries = entries.map((entry) => ({
        ...entry,
        url: new URL(entry.url),
      }));
      this.index = index;
      if (this.current.url.href === url.href) {
        this.current.document = this.document;
        this.save();
        return;
      }
    }
    this.put(
      { url, state: null, document: this.document, scrollRestoration: "auto" },
      this.entries.length === 0,
    );
  }

  save(): void {
    const saved: Saved = {
      entries: this.entries.map((entry) => ({ ...entry, url: entry.url.href })),
      index: this.index,
      document: this.document,
    };
    callHost("session.set", 0, {
      origin: SESSION_HISTORY,
      key: "history",
      value: btoa(fromCodeUnits(serialize(saved))),
    });
  }

  back(): void {
    this.go(-1);
  }

  forward(): void {
    this.go(1);
  }

  go(delta = 0): void {
    if (delta === 0) {
      unload(this.current.url, () => {});
      return;
    }
    setTimeout(() => {
      const index = this.index + delta;
      const target = this.entries[index];
      if (target == null) return;
      if (target.document !== this.document) {
        unload(target.url, () => {
          this.index = index;
          this.save();
        });
        return;
      }
      const previous = this.current.url;
      this.index = index;
      this.save();
      fireOnWindow(new PopStateEvent("popstate", { state: target.state }));
      if (
        withoutHash(previous) === withoutHash(target.url) &&
        previous.hash !== target.url.hash
      )
        queueHashChange(previous, target.url);
    }, 0);
  }
}

const history = new History();

function queueHashChange(oldURL: URL, newURL: URL): void {
  setTimeout(() => {
    fireOnWindow(
      new HashChangeEvent("hashchange", {
        oldURL: oldURL.href,
        newURL: newURL.href,
      }),
    );
  }, 0);
}

function unload(url: URL, commit: () => void): void {
  fireOnWindow(new Event("beforeunload", { cancelable: true }));
  commit();
  fireOnWindow(new PageTransitionEvent("pagehide", { persisted: false }));
  connected().reload?.(url.href);
}

function navigate(href: string, isReplace: boolean): void {
  const current = history.current.url;
  const next = new URL(href, current);
  if (next.origin !== current.origin) {
    connected().openURL?.(next.href);
    return;
  }
  if (withoutHash(next) === withoutHash(current) && next.hash !== "") {
    history.add(null, next, isReplace);
    followFragment(next);
    fireOnWindow(new PopStateEvent("popstate", { state: null }));
    if (next.hash !== current.hash) queueHashChange(current, next);
    return;
  }
  unload(next, () => {
    history.put(
      { url: next, state: null, document: 0, scrollRestoration: "auto" },
      isReplace,
    );
  });
}

class Location {
  private get url(): URL {
    return history.current.url;
  }

  get href(): string {
    return this.url.href;
  }

  set href(value: string) {
    navigate(value, false);
  }

  get origin(): string {
    return this.url.origin;
  }

  get protocol(): string {
    return this.url.protocol;
  }

  get host(): string {
    return this.url.host;
  }

  get hostname(): string {
    return this.url.hostname;
  }

  get port(): string {
    return this.url.port;
  }

  get pathname(): string {
    return this.url.pathname;
  }

  set pathname(value: string) {
    const next = new URL(this.url);
    next.pathname = value;
    navigate(next.href, false);
  }

  get search(): string {
    return this.url.search;
  }

  set search(value: string) {
    const next = new URL(this.url);
    next.search = value;
    navigate(next.href, false);
  }

  get hash(): string {
    return this.url.hash;
  }

  set hash(value: string) {
    const next = new URL(this.url);
    next.hash = value;
    navigate(next.href, false);
  }

  get ancestorOrigins(): Array<string> {
    return [];
  }

  assign(url: string | URL): void {
    navigate(String(url), false);
  }

  replace(url: string | URL): void {
    navigate(String(url), true);
  }

  reload(): void {
    history.go(0);
  }

  toString(): string {
    return this.href;
  }
}

const location = new Location();

const reporting = { isActive: false };

function logUncaught(error: unknown): void {
  const log: unknown = Reflect.get(console, "error");
  if (typeof log === "function")
    Reflect.apply(log, console, ["Uncaught", error]);
}

function reportError(error: unknown): void {
  if (reporting.isActive) {
    logUncaught(error);
    return;
  }
  reporting.isActive = true;
  try {
    const event = uncaughtEvent(error, location.href);
    fireOnWindow(event);
    if (!event.defaultPrevented) logUncaught(error);
  } finally {
    reporting.isActive = false;
  }
}

type MediaListener = (event: Event) => void;

class MediaQueryList extends EventTarget {
  readonly media: string;
  matches: boolean;
  onchange: MediaListener | null = null;

  constructor(media: string) {
    super();
    this.media = media;
    this.matches = doesMediaMatch(media);
  }

  addListener(listener: MediaListener): void {
    this.addEventListener("change", listener);
  }

  removeListener(listener: MediaListener): void {
    this.removeEventListener("change", listener);
  }
}

function doesMediaMatch(media: string): boolean {
  return nativeHost()?.mediaMatches?.(media) ?? false;
}

const mediaLists = new Set<WeakRef<MediaQueryList>>();

function matchMedia(media: string): MediaQueryList {
  const list = new MediaQueryList(media);
  mediaLists.add(new WeakRef(list));
  return list;
}

const screenScale: { value: number | null } = { value: null };

onHostEvent("scale", (_, { scale }) => {
  screenScale.value = Number(scale) || 1;
  refreshMedia();
});

function refreshMedia(): void {
  for (const reference of mediaLists) {
    const list = reference.deref();
    if (list == null) {
      mediaLists.delete(reference);
      continue;
    }
    const isMatches = doesMediaMatch(list.media);
    if (isMatches === list.matches) continue;
    list.matches = isMatches;
    const event = new Event("change");
    Object.assign(event, { matches: isMatches, media: list.media });
    list.dispatchEvent(event);
  }
}

type Size = { inlineSize: number; blockSize: number };
type ResizeEntry = {
  target: SNElement;
  contentRect: DOMRectReadOnly;
  borderBoxSize: Array<Size>;
  contentBoxSize: Array<Size>;
  devicePixelContentBoxSize: Array<Size>;
};

const resizeObservers = new Set<ResizeObserver>();

class ResizeObserver {
  private readonly callback: (
    entries: Array<ResizeEntry>,
    observer: ResizeObserver,
  ) => void;

  private readonly sizes = new Map<SNElement, string | null>();

  constructor(
    callback: (entries: Array<ResizeEntry>, observer: ResizeObserver) => void,
  ) {
    this.callback = callback;
  }

  observe(target: SNElement): void {
    if (!this.sizes.has(target)) this.sizes.set(target, null);
    resizeObservers.add(this);
    queueMicrotask(() => {
      this.check();
    });
  }

  unobserve(target: SNElement): void {
    this.sizes.delete(target);
  }

  disconnect(): void {
    this.sizes.clear();
    resizeObservers.delete(this);
  }

  check(): void {
    const entries: Array<ResizeEntry> = [];
    for (const [target, previous] of this.sizes) {
      const rect = target.getBoundingClientRect();
      const key = `${rect.width}x${rect.height}`;
      if (key === previous) continue;
      this.sizes.set(target, key);
      const size = [{ inlineSize: rect.width, blockSize: rect.height }];
      entries.push({
        target,
        contentRect: new DOMRectReadOnly(0, 0, rect.width, rect.height),
        borderBoxSize: size,
        contentBoxSize: size,
        devicePixelContentBoxSize: size,
      });
    }
    if (entries.length > 0) this.callback(entries, this);
  }
}

const rendering = { isQueued: false };

onLayout(() => {
  if (rendering.isQueued) return;
  rendering.isQueued = true;
  queueMicrotask(() => {
    rendering.isQueued = false;
    refreshMedia();
    for (const observer of resizeObservers) observer.check();
  });
});

const HIGHLIGHTED = ["color", "background-color"];

export function getComputedStyle(
  element: SNElement,
  pseudo?: string | null,
): ReturnType<typeof computedStyle> {
  const isSelection = pseudo?.toLowerCase() === "::selection";
  return computedStyle((name) => {
    flush();
    const slot = HIGHLIGHTED.indexOf(name);
    if (isSelection && slot !== -1) {
      const result = nativeHost()?.text?.(
        JSON.stringify({ op: "highlight", node: element.nodeId }),
      );
      const colors =
        result == null ? null : (JSON.parse(result) as Array<string> | null);
      return colors?.[slot] ?? null;
    }
    return nativeHost()?.computed?.(element.nodeId, name) ?? null;
  });
}

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
const HTML_NAMESPACE = "http://www.w3.org/1999/xhtml";
const MATHML_NAMESPACE = "http://www.w3.org/1998/Math/MathML";

const SVG_INTERFACES: Record<string, string> = {
  a: "SVGAElement SVGGraphicsElement",
  animate: "SVGAnimateElement SVGAnimationElement",
  animateMotion: "SVGAnimateMotionElement SVGAnimationElement",
  animateTransform: "SVGAnimateTransformElement SVGAnimationElement",
  circle: "SVGCircleElement SVGGeometryElement SVGGraphicsElement",
  clipPath: "SVGClipPathElement",
  defs: "SVGDefsElement SVGGraphicsElement",
  desc: "SVGDescElement",
  ellipse: "SVGEllipseElement SVGGeometryElement SVGGraphicsElement",
  feBlend: "SVGFEBlendElement",
  feColorMatrix: "SVGFEColorMatrixElement",
  feComponentTransfer: "SVGFEComponentTransferElement",
  feComposite: "SVGFECompositeElement",
  feConvolveMatrix: "SVGFEConvolveMatrixElement",
  feDiffuseLighting: "SVGFEDiffuseLightingElement",
  feDisplacementMap: "SVGFEDisplacementMapElement",
  feDistantLight: "SVGFEDistantLightElement",
  feDropShadow: "SVGFEDropShadowElement",
  feFlood: "SVGFEFloodElement",
  feFuncA: "SVGFEFuncAElement SVGComponentTransferFunctionElement",
  feFuncB: "SVGFEFuncBElement SVGComponentTransferFunctionElement",
  feFuncG: "SVGFEFuncGElement SVGComponentTransferFunctionElement",
  feFuncR: "SVGFEFuncRElement SVGComponentTransferFunctionElement",
  feGaussianBlur: "SVGFEGaussianBlurElement",
  feImage: "SVGFEImageElement",
  feMerge: "SVGFEMergeElement",
  feMergeNode: "SVGFEMergeNodeElement",
  feMorphology: "SVGFEMorphologyElement",
  feOffset: "SVGFEOffsetElement",
  fePointLight: "SVGFEPointLightElement",
  feSpecularLighting: "SVGFESpecularLightingElement",
  feSpotLight: "SVGFESpotLightElement",
  feTile: "SVGFETileElement",
  feTurbulence: "SVGFETurbulenceElement",
  filter: "SVGFilterElement",
  foreignObject: "SVGForeignObjectElement SVGGraphicsElement",
  g: "SVGGElement SVGGraphicsElement",
  image: "SVGImageElement SVGGraphicsElement",
  line: "SVGLineElement SVGGeometryElement SVGGraphicsElement",
  linearGradient: "SVGLinearGradientElement SVGGradientElement",
  marker: "SVGMarkerElement",
  mask: "SVGMaskElement",
  metadata: "SVGMetadataElement",
  mpath: "SVGMPathElement",
  path: "SVGPathElement SVGGeometryElement SVGGraphicsElement",
  pattern: "SVGPatternElement",
  polygon: "SVGPolygonElement SVGGeometryElement SVGGraphicsElement",
  polyline: "SVGPolylineElement SVGGeometryElement SVGGraphicsElement",
  radialGradient: "SVGRadialGradientElement SVGGradientElement",
  rect: "SVGRectElement SVGGeometryElement SVGGraphicsElement",
  script: "SVGScriptElement",
  set: "SVGSetElement SVGAnimationElement",
  stop: "SVGStopElement",
  style: "SVGStyleElement",
  svg: "SVGSVGElement SVGGraphicsElement",
  switch: "SVGSwitchElement SVGGraphicsElement",
  symbol: "SVGSymbolElement SVGGraphicsElement",
  text: "SVGTextElement SVGTextPositioningElement SVGTextContentElement SVGGraphicsElement",
  textPath: "SVGTextPathElement SVGTextContentElement SVGGraphicsElement",
  title: "SVGTitleElement",
  tspan:
    "SVGTSpanElement SVGTextPositioningElement SVGTextContentElement SVGGraphicsElement",
  use: "SVGUseElement SVGGraphicsElement",
  view: "SVGViewElement",
};

function svgChain(element: SNElement): Array<string> {
  if (element.namespaceURI !== SVG_NAMESPACE) return [];
  return [...(SVG_INTERFACES[element.tag]?.split(" ") ?? []), "SVGElement"];
}

const SVG_NAMES = new Set(
  Object.values(SVG_INTERFACES).flatMap((chain) => chain.split(" ")),
);

const INTERFACES: Record<string, Array<string>> = {
  HTMLAnchorElement: ["a"],
  HTMLAreaElement: ["area"],
  HTMLAudioElement: ["audio"],
  HTMLBaseElement: ["base"],
  HTMLBodyElement: ["body"],
  HTMLBRElement: ["br"],
  HTMLButtonElement: ["button"],
  HTMLCanvasElement: ["canvas"],
  HTMLDataElement: ["data"],
  HTMLDataListElement: ["datalist"],
  HTMLDetailsElement: ["details"],
  HTMLDialogElement: ["dialog"],
  HTMLDirectoryElement: ["dir"],
  HTMLDivElement: ["div"],
  HTMLDListElement: ["dl"],
  HTMLFieldSetElement: ["fieldset"],
  HTMLFontElement: ["font"],
  HTMLFormElement: ["form"],
  HTMLFrameSetElement: ["frameset"],
  HTMLHeadElement: ["head"],
  HTMLHeadingElement: ["h1", "h2", "h3", "h4", "h5", "h6"],
  HTMLHRElement: ["hr"],
  HTMLHtmlElement: ["html"],
  HTMLIFrameElement: ["iframe"],
  HTMLImageElement: ["img"],
  HTMLInputElement: ["input"],
  HTMLLabelElement: ["label"],
  HTMLLegendElement: ["legend"],
  HTMLLIElement: ["li"],
  HTMLLinkElement: ["link"],
  HTMLMapElement: ["map"],
  HTMLMarqueeElement: ["marquee"],
  HTMLMediaElement: ["audio", "video"],
  HTMLMenuElement: ["menu"],
  HTMLMetaElement: ["meta"],
  HTMLMeterElement: ["meter"],
  HTMLModElement: ["del", "ins"],
  HTMLOListElement: ["ol"],
  HTMLOptGroupElement: ["optgroup"],
  HTMLOptionElement: ["option"],
  HTMLOutputElement: ["output"],
  HTMLParagraphElement: ["p"],
  HTMLParamElement: ["param"],
  HTMLPictureElement: ["picture"],
  HTMLPreElement: ["listing", "pre", "xmp"],
  HTMLProgressElement: ["progress"],
  HTMLQuoteElement: ["blockquote", "q"],
  HTMLScriptElement: ["script"],
  HTMLSelectedContentElement: ["selectedcontent"],
  HTMLSelectElement: ["select"],
  HTMLSlotElement: ["slot"],
  HTMLSourceElement: ["source"],
  HTMLSpanElement: ["span"],
  HTMLStyleElement: ["style"],
  HTMLTableCaptionElement: ["caption"],
  HTMLTableCellElement: ["td", "th"],
  HTMLTableColElement: ["col", "colgroup"],
  HTMLTableElement: ["table"],
  HTMLTableRowElement: ["tr"],
  HTMLTableSectionElement: ["tbody", "tfoot", "thead"],
  HTMLTemplateElement: ["template"],
  HTMLTextAreaElement: ["textarea"],
  HTMLTimeElement: ["time"],
  HTMLTitleElement: ["title"],
  HTMLTrackElement: ["track"],
  HTMLUListElement: ["ul"],
  HTMLVideoElement: ["video"],
};

const INTERFACE_OF = new Map<string, string>(
  Object.entries(INTERFACES).flatMap(([name, tags]) =>
    name === "HTMLMediaElement" ? [] : tags.map((tag) => [tag, name] as const),
  ),
);

const PLAIN_ELEMENTS = new Set([
  "abbr",
  "acronym",
  "address",
  "article",
  "aside",
  "b",
  "basefont",
  "bdi",
  "bdo",
  "big",
  "center",
  "cite",
  "code",
  "dd",
  "dfn",
  "dt",
  "em",
  "figcaption",
  "figure",
  "footer",
  "header",
  "hgroup",
  "i",
  "kbd",
  "main",
  "mark",
  "nav",
  "nobr",
  "noembed",
  "noframes",
  "noscript",
  "plaintext",
  "rb",
  "rp",
  "rt",
  "rtc",
  "ruby",
  "s",
  "samp",
  "search",
  "section",
  "small",
  "strike",
  "strong",
  "sub",
  "summary",
  "sup",
  "tt",
  "u",
  "var",
  "wbr",
]);

const UNSUPPORTED_ELEMENTS = new Set(["embed", "frame", "object"]);

function interfaceNameOf(element: SNElement): string {
  if (element.namespaceURI === SVG_NAMESPACE)
    return svgChain(element)[0] ?? "SVGElement";
  if (element.namespaceURI === MATHML_NAMESPACE) return "MathMLElement";
  if (element.namespaceURI !== HTML_NAMESPACE) return "Element";
  const found = INTERFACE_OF.get(element.tag);
  if (found != null) return found;
  if (UNSUPPORTED_ELEMENTS.has(element.tag)) return "HTMLUnknownElement";
  return PLAIN_ELEMENTS.has(element.tag) || element.tag.includes("-")
    ? "HTMLElement"
    : "HTMLUnknownElement";
}

function neverInstance(): object {
  return elementInterface(() => false);
}

function interfaces(): Record<string, unknown> {
  const found: Record<string, unknown> = {
    Node: SNNode,
    Element: SNElement,
    CharacterData: SNText,
    Text: SNText,
    Comment: SNComment,
    DocumentFragment: SNFragment,
    Document: SNDocument,
    HTMLDocument: SNDocument,
    HTMLElement: elementInterface(
      (element) => element.namespaceURI === HTML_NAMESPACE,
      HTMLElement,
    ),
    HTMLUnknownElement: elementInterface(
      (element) => interfaceNameOf(element) === "HTMLUnknownElement",
    ),
    SVGElement: elementInterface(
      (element) => element.namespaceURI === SVG_NAMESPACE,
    ),
    MathMLElement: elementInterface(
      (element) => element.namespaceURI === MATHML_NAMESPACE,
    ),
    SVGAnimatedString,
    ShadowRoot: SNShadowRoot,
    HTMLObjectElement: neverInstance(),
    HTMLEmbedElement: neverInstance(),
    HTMLFrameElement: neverInstance(),
  };
  for (const [name, tags] of Object.entries(INTERFACES))
    found[name] = elementInterface(
      (element) =>
        element.namespaceURI === HTML_NAMESPACE && tags.includes(element.tag),
    );
  for (const name of SVG_NAMES)
    found[name] = elementInterface((element) =>
      svgChain(element).includes(name),
    );
  return found;
}

function scrollPosition(axis: "x" | "y"): number {
  return html.scrollPosition[axis];
}

class VisualViewport extends EventTarget {
  keyboard = 0;
  onresize: ((event: Event) => void) | null = null;
  onscroll: ((event: Event) => void) | null = null;

  get width(): number {
    return nativeHost()?.viewport?.()[0] ?? 0;
  }

  get height(): number {
    return Math.max(0, (nativeHost()?.viewport?.()[1] ?? 0) - this.keyboard);
  }

  get offsetLeft(): number {
    return 0;
  }

  get offsetTop(): number {
    return 0;
  }

  get pageLeft(): number {
    return scrollPosition("x");
  }

  get pageTop(): number {
    return scrollPosition("y");
  }

  get scale(): number {
    return 1;
  }
}

const visualViewport = new VisualViewport();

export function hasHistoryEntry(delta: number): boolean {
  return history.entries[history.index + delta] != null;
}

export function keyboardChanged(inset: number): void {
  if (inset === visualViewport.keyboard) return;
  visualViewport.keyboard = inset;
  const event = new Event("resize");
  event.isTrusted = true;
  dispatch(visualViewport, event);
}

export function viewportResized(): void {
  fireOnWindow(new Event("resize"));
  const event = new Event("resize");
  event.isTrusted = true;
  dispatch(visualViewport, event);
}

function windowScroll(
  x: number | { left?: number; top?: number; behavior?: string } = {},
  y = 0,
): void {
  html.scrollTo(x, y);
}

function installStorageManager(): { storage?: StorageManager } {
  const store = hostDataStore(location.origin);
  if (store == null) return {};
  Object.defineProperty(globalThis, "StorageManager", {
    value: StorageManager,
    writable: true,
    configurable: true,
  });
  return { storage: new StorageManager(store) };
}

function installInterfaceTags(): void {
  for (const [type, name] of [
    [SNText, "Text"],
    [SNComment, "Comment"],
    [SNFragment, "DocumentFragment"],
    [SNShadowRoot, "ShadowRoot"],
    [SNDocument, "HTMLDocument"],
  ] as const)
    Object.defineProperty(type.prototype, Symbol.toStringTag, {
      configurable: true,
      value: name,
    });
  Object.defineProperty(SNElement.prototype, Symbol.toStringTag, {
    configurable: true,
    get(this: SNElement): string {
      return interfaceNameOf(this);
    },
  });
}

export function installWindow(): void {
  const host = nativeHost();
  installInterfaceTags();
  history.load(initialURL());
  installFrames();
  installCanvas();
  installMedia();
  installScripts();
  const define = (name: string, value: unknown): void => {
    markPlatform(name, value);
    Object.defineProperty(globalThis, name, {
      value,
      writable: true,
      configurable: true,
    });
  };
  const getter = (name: string, get: () => unknown): void => {
    Object.defineProperty(globalThis, name, { get, configurable: true });
  };
  for (const name of ["window", "self", "parent", "top"])
    define(name, globalThis);
  define("frameElement", null);
  define("document", document);
  define("location", location);
  define("history", history);
  const languages = Object.freeze(
    host?.languages != null && host.languages.length > 0
      ? [...host.languages]
      : ["en-US"],
  );
  define("navigator", {
    userAgent: `Mozilla/5.0 (${host?.platform ?? "native"}) SvelteNative`,
    language: languages[0],
    languages,
    onLine: true,
    cookieEnabled: true,
    maxTouchPoints: 5,
    hardwareConcurrency: host?.hardwareConcurrency ?? 1,
    platform: host?.platform ?? "",
    vendor: "",
    webdriver: false,
    userActivation,
    ...installSharing(host, () => location.href),
    ...(hasHostChannel() &&
      installClipboard({
        platform: host?.platform ?? "",
        hasFocus: () => document.hasFocus(),
        baseURL: () => document.baseURI,
        stage: stagedHtml,
      })),
    ...installStorageManager(),
  });
  define("screen", {
    get width() {
      return nativeHost()?.viewport?.()[0] ?? 0;
    },
    get height() {
      return nativeHost()?.viewport?.()[1] ?? 0;
    },
  });
  Object.defineProperty(globalThis, "devicePixelRatio", {
    get: () => {
      screenScale.value ??= Number(callHost("scale")) || null;
      return screenScale.value ?? 1;
    },
    set: (value: unknown) => {
      define("devicePixelRatio", value);
    },
    configurable: true,
  });
  if (!("requestAnimationFrame" in globalThis)) {
    define("requestAnimationFrame", (callback: (time: number) => void) =>
      setTimeout(() => {
        callback(performance.now());
      }, 16),
    );
    define("cancelAnimationFrame", (handle: ReturnType<typeof setTimeout>) => {
      clearTimeout(handle);
    });
  }
  const frame = requestAnimationFrame;
  if (!framed.has(frame)) {
    const startingFrame = (callback: FrameRequestCallback): number =>
      frame((time) => {
        beginFrame();
        callback(time);
      });
    framed.add(startingFrame);
    define("requestAnimationFrame", startingFrame);
  }
  define("matchMedia", matchMedia);
  define("getComputedStyle", getComputedStyle);
  define("getSelection", () => selection);
  define("Selection", Selection);
  define("Range", Range);
  define("ResizeObserver", ResizeObserver);
  define("MutationObserver", MutationObserver);
  define("MutationRecord", MutationRecord);
  define("MediaQueryList", MediaQueryList);
  define("Location", Location);
  define("History", History);
  define("scrollTo", windowScroll);
  define("scroll", windowScroll);
  define(
    "scrollBy",
    (x: number | { left?: number; top?: number } = {}, y = 0) => {
      html.scrollBy(x, y);
    },
  );
  define("reportError", reportError);
  define("open", (url: string) => {
    connected().openURL?.(new URL(url, location.href).href);
    return null;
  });
  for (const [name, axis] of [
    ["scrollX", "x"],
    ["pageXOffset", "x"],
    ["scrollY", "y"],
    ["pageYOffset", "y"],
  ] as const)
    getter(name, () => scrollPosition(axis));
  for (const [name, index] of [
    ["innerWidth", 0],
    ["outerWidth", 0],
    ["innerHeight", 1],
    ["outerHeight", 1],
  ] as const)
    getter(name, () => nativeHost()?.viewport?.()[index] ?? 0);
  define("visualViewport", visualViewport);
  define("VisualViewport", VisualViewport);
  for (const root of [windowTarget, document, html, document.body])
    makePassiveByDefault(root);
  define("addEventListener", windowTarget.addEventListener.bind(windowTarget));
  define(
    "removeEventListener",
    windowTarget.removeEventListener.bind(windowTarget),
  );
  define("dispatchEvent", windowTarget.dispatchEvent.bind(windowTarget));
  const globals = {
    ...interfaces(),
    Event,
    CustomEvent,
    UIEvent,
    MouseEvent,
    PointerEvent,
    Touch,
    TouchEvent,
    TouchList,
    KeyboardEvent,
    FocusEvent,
    InputEvent,
    SnapEvent,
    SubmitEvent,
    ValidityState,
    PopStateEvent,
    HashChangeEvent,
    PageTransitionEvent,
    ErrorEvent,
    EventTarget,
    UserActivation,
    ...canvasWindowGlobals,
    ...mediaWindowGlobals,
    ClipboardEvent,
    ClipboardItem,
    DataTransfer,
    DataTransferItem,
    DataTransferItemList,
    ...installAnimations(),
    ...installFonts(),
    ...installStyleSheets(),
    ...installTraversal(),
    ...installCustomElements(),
    ...installDialogs(),
    ...installCollections(),
  };
  for (const [name, value] of Object.entries(globals)) define(name, value);
  if (host == null) return;
  host.back = () => {
    if (didRequestClose()) return true;
    if (history.index === 0) return false;
    history.back();
    return true;
  };
  host.keyboard = keyboardChanged;
  host.resized = viewportResized;
  host.visibility = (isHidden) => {
    document.visibilityState = isHidden ? "hidden" : "visible";
    const event = new Event("visibilitychange", { bubbles: true });
    event.isTrusted = true;
    dispatch(document, event);
    fireOnWindow(
      new PageTransitionEvent(isHidden ? "pagehide" : "pageshow", {
        persisted: true,
      }),
    );
  };
}

withEventHandlers(MediaQueryList);
withEventHandlers(VisualViewport);
