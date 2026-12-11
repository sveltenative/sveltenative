import { CustomView } from "#native-bridge";
import {
  childElements,
  document,
  interfaces,
  nativeHost,
  onFlush,
  setNaturalSize,
  slots,
  SNDocument,
  SNElement,
  watchAttributes,
  watchElements,
} from "#renderer";
import { addImageSource } from "#web/canvas";
import { DOMException, Event, userActivation } from "#web/events";
import { idl, slotted } from "#web/idl";
import { imageLoaded } from "#web/rendering";
import { presentation } from "./canvas.ts";

const MEDIA_VIEW = "#media";

const EMPTY = 0;
const IDLE = 1;
const LOADING = 2;
const NO_SOURCE = 3;
const NOTHING = 0;
const METADATA = 1;
const CURRENT = 2;
const FUTURE = 3;
const ENOUGH = 4;
const MEDIA_ERR_SRC_NOT_SUPPORTED = 4;

const CONSTANTS = {
  NETWORK_EMPTY: EMPTY,
  NETWORK_IDLE: IDLE,
  NETWORK_LOADING: LOADING,
  NETWORK_NO_SOURCE: NO_SOURCE,
  HAVE_NOTHING: NOTHING,
  HAVE_METADATA: METADATA,
  HAVE_CURRENT_DATA: CURRENT,
  HAVE_FUTURE_DATA: FUTURE,
  HAVE_ENOUGH_DATA: ENOUGH,
};

const COMMON_TYPES = new Set([
  "video/mp4",
  "audio/mp4",
  "audio/mpeg",
  "audio/mp3",
  "audio/aac",
  "audio/x-m4a",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "application/vnd.apple.mpegurl",
  "application/x-mpegurl",
]);
const OPEN_TYPES = new Set([
  "video/webm",
  "audio/webm",
  "video/ogg",
  "audio/ogg",
  "audio/flac",
]);
const APPLE_TYPES = new Set(["video/quicktime", "video/x-m4v"]);
const ANDROID_TYPES = new Set([
  "video/mp4",
  "audio/mp4",
  "audio/x-m4a",
  "video/x-m4v",
  "video/3gpp",
  "video/webm",
  "audio/webm",
  "video/x-matroska",
  "audio/x-matroska",
  "video/ogg",
  "audio/ogg",
  "application/ogg",
  "audio/mpeg",
  "audio/mp3",
  "audio/aac",
  "audio/wav",
  "audio/x-wav",
  "audio/flac",
  "application/vnd.apple.mpegurl",
  "application/x-mpegurl",
  "audio/mpegurl",
  "audio/x-mpegurl",
]);
const ANDROID_IMPLIED = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/aac",
  "audio/flac",
]);
const CODECS = [/^avc[13]\./, /^mp4a\./, /^mp3$/, /^flac$/, /^hvc1|^hev1/];
const OPEN_CODECS = [
  /^opus$/,
  /^vorbis$/,
  /^vp8(?:\.|$)/,
  /^vp0?9/,
  /^av01\./,
  /^1$/,
];

type Range = [number, number];
type Task = { media: Media; run: () => void };
type Waiter = { resolve: () => void; reject: (error: unknown) => void };
type Frame = { id: number; width: number; height: number };

const MEDIA = Symbol("media");
const mediaErrors = slotted<{ code: number; message: string }>();
const timeRanges = slotted<Array<Range>>();

function illegalConstructor(name: string): TypeError {
  return new TypeError(`Failed to construct '${name}': Illegal constructor`);
}

class MediaError {
  declare static readonly MEDIA_ERR_ABORTED: 1;
  declare static readonly MEDIA_ERR_NETWORK: 2;
  declare static readonly MEDIA_ERR_DECODE: 3;
  declare static readonly MEDIA_ERR_SRC_NOT_SUPPORTED: 4;
  declare readonly MEDIA_ERR_ABORTED: 1;
  declare readonly MEDIA_ERR_NETWORK: 2;
  declare readonly MEDIA_ERR_DECODE: 3;
  declare readonly MEDIA_ERR_SRC_NOT_SUPPORTED: 4;

  constructor(token?: symbol, code = 0, message = "") {
    if (token !== MEDIA) throw illegalConstructor("MediaError");
    mediaErrors.slots.set(this, { code, message });
  }

  get code(): number {
    return mediaErrors.slot(this).code;
  }

  get message(): string {
    return mediaErrors.slot(this).message;
  }
}

idl(MediaError, {
  MEDIA_ERR_ABORTED: 1,
  MEDIA_ERR_NETWORK: 2,
  MEDIA_ERR_DECODE: 3,
  MEDIA_ERR_SRC_NOT_SUPPORTED: 4,
});

function rangeAt(ranges: TimeRanges, index: number, method: string): Range {
  const list = timeRanges.slot(ranges);
  const range = list[index];
  if (range == null)
    throw new DOMException(
      `Failed to execute '${method}' on 'TimeRanges': The index provided (${index}) is greater than or equal to the maximum bound (${list.length}).`,
      "IndexSizeError",
    );
  return range;
}

class TimeRanges {
  constructor(token?: symbol, ranges: Array<Range> = []) {
    if (token !== MEDIA) throw illegalConstructor("TimeRanges");
    timeRanges.slots.set(
      this,
      ranges.map(([start, end]): Range => [start, end]),
    );
  }

  get length(): number {
    return timeRanges.slot(this).length;
  }

  start(index: number): number {
    return rangeAt(this, index, "start")[0];
  }

  end(index: number): number {
    return rangeAt(this, index, "end")[1];
  }
}

idl(TimeRanges);

const tasks: Array<Task> = [];
const watched = [watchElements("video"), watchElements("audio")];
const states = new WeakMap<SNElement, Media>();
const released = new FinalizationRegistry<CustomView>((view) => {
  view.destroy();
});
const installed = { isDone: false, isScheduled: false };
const fullscreen: { element: SNElement | null } = { element: null };

function runTasks(): void {
  installed.isScheduled = false;
  const task = tasks.shift();
  if (tasks.length > 0) {
    installed.isScheduled = true;
    setTimeout(runTasks, 0);
  }
  task?.run();
}

function fire(target: SNElement, type: string, isBubbling = false): void {
  target.dispatchEvent(new Event(type, { bubbles: isBubbling }));
}

function resolved(url: string): string {
  try {
    return new URL(url, document.baseURI).href;
  } catch {
    return url;
  }
}

function isMedia(element: SNElement): boolean {
  return slots(element).tag === "video" || slots(element).tag === "audio";
}

function rangesOf(value: unknown): Array<Range> {
  if (!Array.isArray(value)) return [];
  const ranges: Array<Range> = [];
  for (const item of value as Array<unknown>)
    if (Array.isArray(item)) ranges.push([Number(item[0]), Number(item[1])]);
  return ranges;
}

function numberOf(detail: unknown, key: string): number {
  if (typeof detail !== "object" || detail == null) return NaN;
  return Number(Reflect.get(detail, key));
}

function stringOf(detail: unknown, key: string): string {
  if (typeof detail !== "object" || detail == null) return "";
  return String(Reflect.get(detail, key) ?? "");
}

function isKnownCodec(codec: string, isOpen: boolean): boolean {
  if (CODECS.some((pattern) => pattern.test(codec))) return true;
  return isOpen && OPEN_CODECS.some((pattern) => pattern.test(codec));
}

function playability(type: string): "" | "maybe" | "probably" {
  const [head = "", ...parameters] = type.toLowerCase().split(";");
  const mime = head.trim();
  const platform = nativeHost()?.platform ?? "headless";
  const isOpen = platform !== "ios";
  const isAndroid = platform === "android";
  const isKnown = isAndroid
    ? ANDROID_TYPES.has(mime)
    : COMMON_TYPES.has(mime) ||
      (isOpen && OPEN_TYPES.has(mime)) ||
      (!isOpen && APPLE_TYPES.has(mime));
  if (!isKnown) return "";
  let codecs: string | null = null;
  for (const parameter of parameters) {
    const [key = "", value = ""] = parameter.split("=", 2);
    if (key.trim() === "codecs") codecs = value.trim().replaceAll('"', "");
  }
  if (codecs == null)
    return isAndroid && ANDROID_IMPLIED.has(mime) ? "probably" : "maybe";
  const list = codecs.split(",").map((codec) => codec.trim());
  return list.every((codec) => isKnownCodec(codec, isOpen)) ? "probably" : "";
}

class Media {
  private view: CustomView | null = null;
  private sent = "";
  private generation = 0;
  private candidates: Array<SNElement> | null = null;
  private candidate: SNElement | null = null;
  private stamp = 0;
  private nativeLevel = NOTHING;
  private hasLoadedData = false;
  private canAutoplay = true;
  private wasConnected = false;
  private target = 0;
  private startPosition = 0;
  private frameImage = 0;
  private frameCallbacks = new Map<
    number,
    (now: number, metadata: object) => void
  >();
  private nextFrameCallback = 0;
  private presentedFrames = 0;
  private lastFrameTime = -1;
  private isFrameScheduled = false;
  private waiters: Array<Waiter> = [];
  readonly element: SNElement;
  networkState = EMPTY;
  readyState = NOTHING;
  paused = true;
  seeking = false;
  duration = NaN;
  position = 0;
  volume = 1;
  muted: boolean;
  playbackRate = 1;
  defaultPlaybackRate = 1;
  error: MediaError | null = null;
  buffered: Array<Range> = [];
  seekable: Array<Range> = [];
  played: Array<Range> = [];
  videoWidth = 0;
  videoHeight = 0;
  showPoster = true;
  posterSize: { width: number; height: number } | null = null;

  constructor(element: SNElement) {
    this.element = element;
    this.muted = element.hasAttribute("muted");
  }

  private queue(run: () => void): void {
    tasks.push({ media: this, run });
    if (installed.isScheduled) return;
    installed.isScheduled = true;
    setTimeout(runTasks, 0);
  }

  private queueEvent(type: string): void {
    this.queue(() => fire(this.element, type));
  }

  private settle(error?: DOMException): void {
    const waiting = this.waiters.splice(0);
    if (waiting.length === 0) return;
    this.queue(() => {
      for (const waiter of waiting)
        if (error == null) waiter.resolve();
        else waiter.reject(error);
    });
  }

  private get isMarching(): boolean {
    return (
      !this.paused &&
      !this.seeking &&
      this.readyState >= FUTURE &&
      !this.hasEndedPlayback
    );
  }

  private get hasEndedPlayback(): boolean {
    return (
      this.readyState >= METADATA &&
      Number.isFinite(this.duration) &&
      this.position >= this.duration &&
      !this.element.hasAttribute("loop")
    );
  }

  private freeze(): void {
    this.position = this.currentTime;
    this.stamp = performance.now();
  }

  private props(): Record<string, unknown> {
    const { element } = this;
    const poster = element.getAttribute("poster");
    return {
      kind: slots(element).tag,
      src: this.currentSrc,
      controls: element.hasAttribute("controls"),
      poster:
        poster != null && poster !== "" && slots(element).tag === "video"
          ? resolved(poster)
          : "",
      showPoster: this.showPoster,
      playing: !this.paused && !this.hasEndedPlayback,
      muted: this.muted,
      volume: this.volume,
      rate: this.playbackRate,
      preload: element.getAttribute("preload") ?? "auto",
      ...(slots(element).tag === "video" &&
        element.isConnected &&
        presentation(element)),
    };
  }

  private receive(type: string, detail: unknown): null {
    switch (type) {
      case "metadata": {
        this.metadata(detail);
        break;
      }
      case "poster": {
        this.posterLoaded(detail);
        break;
      }
      case "ready": {
        this.nativeLevel = numberOf(detail, "level");
        if (!this.seeking && this.readyState >= METADATA)
          this.setReadyState(this.nativeLevel);
        break;
      }
      case "buffered": {
        this.buffered = rangesOf(Reflect.get(new Object(detail), "buffered"));
        this.seekable = rangesOf(Reflect.get(new Object(detail), "seekable"));
        if (
          this.networkState === LOADING &&
          stringOf(detail, "done") === "true"
        )
          this.networkState = IDLE;
        break;
      }
      case "time": {
        this.position = numberOf(detail, "time");
        this.stamp = performance.now();
        if (this.isMarching) this.queueEvent("timeupdate");
        break;
      }
      case "seeked": {
        this.seeked(numberOf(detail, "time"));
        break;
      }
      case "ended": {
        this.ended();
        break;
      }
      case "error": {
        this.failed(numberOf(detail, "code"), stringOf(detail, "message"));
        break;
      }
      case "user": {
        if (stringOf(detail, "action") === "play")
          void this.play().catch(() => null);
        else this.pause();
        break;
      }
      case "volume": {
        this.setVolume(
          numberOf(detail, "volume"),
          stringOf(detail, "muted") === "true",
        );
        break;
      }
      case "seek": {
        this.seek(numberOf(detail, "time"), false);
        break;
      }
      case "fullscreen": {
        this.fullscreen(stringOf(detail, "active") === "true");
        break;
      }
      default:
    }
    return null;
  }

  private posterLoaded(detail: unknown): void {
    const width = numberOf(detail, "width");
    const height = numberOf(detail, "height");
    this.posterSize = { width, height };
    if (!this.showPoster) return;
    this.resize();
    const poster = this.element.getAttribute("poster");
    if (poster == null || poster === "") return;
    imageLoaded(
      this.element,
      slots(this.element).nodeId,
      resolved(poster),
      width,
      height,
      "video",
    );
  }

  private resize(): void {
    const size =
      this.showPoster && this.posterSize != null
        ? this.posterSize
        : { width: this.videoWidth, height: this.videoHeight };
    if (size.width > 0 && size.height > 0)
      setNaturalSize(slots(this.element).nodeId, size.width, size.height);
  }

  private hidePoster(): void {
    this.showPoster = false;
    if (this.posterSize != null) this.resize();
  }

  private metadata(detail: unknown): void {
    if (this.readyState !== NOTHING) return;
    const duration = numberOf(detail, "duration");
    const isLive = stringOf(detail, "live") === "true";
    this.duration = isLive ? Infinity : duration;
    this.queueEvent("durationchange");
    const width = numberOf(detail, "width");
    const height = numberOf(detail, "height");
    if (slots(this.element).tag === "video" && width > 0 && height > 0) {
      this.videoWidth = width;
      this.videoHeight = height;
      this.resize();
      this.queueEvent("resize");
    }
    this.readyState = METADATA;
    this.candidates = null;
    this.queueEvent("loadedmetadata");
    if (this.startPosition <= 0) return;
    this.seek(this.startPosition, true);
    this.startPosition = 0;
  }

  private setReadyState(next: number): void {
    const previous = this.readyState;
    if (next === previous || previous === NOTHING) return;
    this.readyState = next;
    if (
      previous >= FUTURE &&
      next <= CURRENT &&
      !this.paused &&
      !this.hasEndedPlayback
    ) {
      this.freeze();
      this.queueEvent("waiting");
      return;
    }
    if (next >= CURRENT && previous < CURRENT && !this.hasLoadedData) {
      this.hasLoadedData = true;
      this.queueEvent("loadeddata");
    }
    if (next >= FUTURE && previous <= CURRENT) {
      this.stamp = performance.now();
      this.queueEvent("canplay");
      if (!this.paused) this.notifyPlaying();
    }
    if (next === ENOUGH) {
      this.queueEvent("canplaythrough");
      this.autoplay();
    }
    this.scheduleFrame();
  }

  private autoplay(): void {
    if (
      !this.canAutoplay ||
      !this.paused ||
      !this.element.hasAttribute("autoplay") ||
      !this.isAllowed
    )
      return;
    this.paused = false;
    this.hidePoster();
    this.stamp = performance.now();
    this.queueEvent("play");
    this.notifyPlaying();
    this.push();
  }

  private notifyPlaying(): void {
    this.queueEvent("playing");
    this.settle();
  }

  private get isAllowed(): boolean {
    return (
      this.muted || userActivation.hasBeenActive || userActivation.isActive
    );
  }

  private seeked(time: number): void {
    if (!this.seeking) return;
    this.seeking = false;
    this.position = Number.isFinite(time) ? time : this.target;
    this.stamp = performance.now();
    this.queueEvent("timeupdate");
    this.queueEvent("seeked");
    this.setReadyState(Math.max(this.nativeLevel, CURRENT));
  }

  private ended(): void {
    if (Number.isFinite(this.duration)) this.position = this.duration;
    if (this.element.hasAttribute("loop")) {
      this.seek(0, true);
      return;
    }
    this.queueEvent("timeupdate");
    if (!this.paused) {
      this.paused = true;
      this.queueEvent("pause");
    }
    this.queueEvent("ended");
    this.push();
  }

  private failed(code: number, message: string): void {
    const { candidate } = this;
    if (candidate != null && this.readyState === NOTHING) {
      this.queue(() => fire(candidate, "error"));
      this.nextCandidate(this.generation);
      return;
    }
    if (this.readyState === NOTHING) {
      this.failSource(message);
      return;
    }
    this.error = new MediaError(MEDIA, code, message);
    this.networkState = IDLE;
    this.queueEvent("error");
  }

  private failSource(message: string): void {
    this.error = new MediaError(
      MEDIA,
      MEDIA_ERR_SRC_NOT_SUPPORTED,
      message === "" ? "MEDIA_ELEMENT_ERROR: Format error" : message,
    );
    this.networkState = NO_SOURCE;
    this.currentSrc = "";
    this.showPoster = true;
    this.queueEvent("error");
    this.settle(
      new DOMException(
        "Failed to load because no supported source was found.",
        "NotSupportedError",
      ),
    );
    this.push();
  }

  private fullscreen(isActive: boolean): void {
    const previous = fullscreen.element;
    fullscreen.element = isActive ? this.element : null;
    if (previous !== fullscreen.element)
      this.queue(() => {
        fire(this.element, "fullscreenchange", true);
      });
  }

  private select(): void {
    this.generation += 1;
    const generation = this.generation;
    this.networkState = NO_SOURCE;
    this.showPoster = true;
    queueMicrotask(() => {
      if (generation !== this.generation) return;
      const { element } = this;
      const hasSrc = element.hasAttribute("src");
      const sources = childElements(element).filter(
        (child) => slots(child).tag === "source",
      );
      if (!hasSrc && sources.length === 0) {
        this.networkState = EMPTY;
        return;
      }
      this.networkState = LOADING;
      this.queueEvent("loadstart");
      if (hasSrc) {
        this.candidate = null;
        const src = element.getAttribute("src") ?? "";
        if (src === "") {
          this.failSource("MEDIA_ELEMENT_ERROR: Empty src attribute");
          return;
        }
        this.currentSrc = element.src;
        this.push();
        return;
      }
      this.candidates = sources;
      this.nextCandidate(generation);
    });
  }

  private nextCandidate(generation: number): void {
    if (generation !== this.generation) return;
    const list = this.candidates ?? [];
    for (;;) {
      const source = list.shift();
      if (source == null) {
        this.candidate = null;
        this.currentSrc = "";
        this.networkState = NO_SOURCE;
        this.push();
        return;
      }
      const type = source.getAttribute("type");
      const src = source.getAttribute("src");
      if (
        src != null &&
        src !== "" &&
        (type == null || playability(type) !== "")
      ) {
        this.candidate = source;
        this.currentSrc = source.src;
        this.push();
        return;
      }
      this.queue(() => fire(source, "error"));
    }
  }

  private scheduleFrame(): void {
    if (this.isFrameScheduled || this.frameCallbacks.size === 0) return;
    this.isFrameScheduled = true;
    requestAnimationFrame((now) => {
      this.isFrameScheduled = false;
      const time = this.currentTime;
      if (
        this.readyState >= CURRENT &&
        !this.seeking &&
        time !== this.lastFrameTime
      ) {
        this.lastFrameTime = time;
        this.presentedFrames += 1;
        const callbacks = [...this.frameCallbacks.values()];
        this.frameCallbacks.clear();
        const metadata = {
          presentationTime: now,
          expectedDisplayTime: now + 1000 / 60,
          width: this.videoWidth,
          height: this.videoHeight,
          mediaTime: time,
          presentedFrames: this.presentedFrames,
          processingDuration: 0,
        };
        for (const callback of callbacks) callback(now, metadata);
      }
      this.scheduleFrame();
    });
  }

  get currentSrc(): string {
    return slots(this.element).sourceURL;
  }

  set currentSrc(src: string) {
    slots(this.element).sourceURL = src;
  }

  get currentTime(): number {
    if (this.seeking) return this.target;
    if (!this.isMarching) return this.position;
    const elapsed =
      ((performance.now() - this.stamp) / 1000) * this.playbackRate;
    const time = this.position + Math.max(0, elapsed);
    return Number.isFinite(this.duration)
      ? Math.min(time, this.duration)
      : time;
  }

  get hasEnded(): boolean {
    return this.hasEndedPlayback && this.playbackRate >= 0;
  }

  push(): void {
    const props = this.props();
    const key = JSON.stringify(props);
    if (key === this.sent) return;
    this.sent = key;
    if (this.view == null) {
      if (this.currentSrc === "" && slots(this.element).tag === "audio") return;
      if (nativeHost()?.native == null) return;
      const media = new WeakRef(this);
      this.view = new CustomView(
        MEDIA_VIEW,
        slots(this.element).nodeId,
        props,
        (type, detail) => media.deref()?.receive(type, detail),
      );
      released.register(this, this.view);
      return;
    }
    this.view.update(props);
  }

  sync(): void {
    const { element } = this;
    if (this.wasConnected && !element.isConnected) this.pause();
    this.wasConnected = element.isConnected;
    if (
      this.networkState === EMPTY &&
      element.isConnected &&
      hasSources(element)
    )
      this.select();
    if (this.view != null || element.isConnected) this.push();
  }

  load(): void {
    this.generation += 1;
    for (let index = tasks.length - 1; index >= 0; index -= 1)
      if (tasks[index]?.media === this) tasks.splice(index, 1);
    this.settle(
      new DOMException(
        "The play() request was interrupted by a new load request. https://goo.gl/LdLk22",
        "AbortError",
      ),
    );
    if (this.networkState === LOADING || this.networkState === IDLE)
      this.queueEvent("abort");
    if (this.networkState !== EMPTY) {
      this.queueEvent("emptied");
      this.currentSrc = "";
      this.candidate = null;
      this.candidates = null;
      this.networkState = EMPTY;
      this.readyState = NOTHING;
      this.nativeLevel = NOTHING;
      this.paused = true;
      this.seeking = false;
      this.position = 0;
      if (!Number.isNaN(this.duration)) {
        this.duration = NaN;
        this.queueEvent("durationchange");
      }
      this.buffered = [];
      this.seekable = [];
      this.videoWidth = 0;
      this.videoHeight = 0;
    }
    this.hasLoadedData = false;
    this.playbackRate = this.defaultPlaybackRate;
    this.error = null;
    this.canAutoplay = true;
    this.push();
    this.select();
  }

  async play(): Promise<void> {
    if (!this.isAllowed) {
      throw new DOMException(
        "play() failed because the user didn't interact with the document first. https://goo.gl/xX8pDD",
        "NotAllowedError",
      );
    }
    if (this.error?.code === MEDIA_ERR_SRC_NOT_SUPPORTED)
      throw new DOMException(
        "The element has no supported sources.",
        "NotSupportedError",
      );
    const promise = new Promise<void>((resolve, reject) => {
      this.waiters.push({ resolve, reject });
    });
    if (this.networkState === EMPTY) this.select();
    if (this.hasEnded) this.seek(0, true);
    this.canAutoplay = false;
    if (this.paused) {
      this.paused = false;
      this.hidePoster();
      this.stamp = performance.now();
      this.queueEvent("play");
      if (this.readyState <= CURRENT) this.queueEvent("waiting");
      else this.notifyPlaying();
    } else if (this.readyState >= FUTURE) {
      this.settle();
    }
    this.push();
    this.scheduleFrame();
    return promise;
  }

  pause(): void {
    if (this.networkState === EMPTY) this.select();
    this.canAutoplay = false;
    if (this.paused) return;
    this.freeze();
    this.paused = true;
    this.queueEvent("timeupdate");
    this.queueEvent("pause");
    this.settle(
      new DOMException(
        "The play() request was interrupted by a call to pause(). https://goo.gl/LdLk22",
        "AbortError",
      ),
    );
    this.push();
  }

  seek(time: number, isOwn: boolean): void {
    if (this.readyState === NOTHING) {
      this.startPosition = time;
      return;
    }
    const end = Number.isFinite(this.duration) ? this.duration : Infinity;
    const clamped = Math.max(0, Math.min(time, end));
    this.seeking = true;
    this.hidePoster();
    this.target = clamped;
    this.position = clamped;
    this.queueEvent("seeking");
    const previous = this.readyState;
    this.readyState = METADATA;
    if (previous >= FUTURE && !this.paused) this.queueEvent("waiting");
    if (isOwn) this.view?.invoke("seek", [clamped]);
    this.push();
  }

  setVolume(volume: number, isMuted: boolean): void {
    if (volume === this.volume && isMuted === this.muted) return;
    this.volume = volume;
    this.muted = isMuted;
    this.queueEvent("volumechange");
    this.push();
  }

  setRate(rate: number, isDefault: boolean): void {
    if (isDefault) {
      if (rate === this.defaultPlaybackRate) return;
      this.defaultPlaybackRate = rate;
    } else {
      if (rate === this.playbackRate) return;
      this.freeze();
      this.playbackRate = rate;
    }
    this.queueEvent("ratechange");
    this.push();
  }

  frame(): Frame | null {
    if (this.readyState < CURRENT || this.view == null) return null;
    const found = this.view.invoke("frame", [this.frameImage]);
    if (typeof found !== "object" || found == null) return null;
    const id = numberOf(found, "id");
    if (Number.isNaN(id) || id <= 0) return null;
    this.frameImage = id;
    return {
      id,
      width: numberOf(found, "width"),
      height: numberOf(found, "height"),
    };
  }

  requestFrame(callback: (now: number, metadata: object) => void): number {
    this.nextFrameCallback += 1;
    this.frameCallbacks.set(this.nextFrameCallback, callback);
    this.scheduleFrame();
    return this.nextFrameCallback;
  }

  cancelFrame(id: number): void {
    this.frameCallbacks.delete(id);
  }

  async requestFullscreen(): Promise<void> {
    if (this.view == null || slots(this.element).tag !== "video")
      throw new TypeError("Fullscreen request denied");
    this.view.invoke("fullscreen", [true]);
  }

  exitFullscreen(): void {
    this.view?.invoke("fullscreen", [false]);
  }
}

function mediaOf(element: SNElement): Media {
  const found = states.get(element);
  if (found != null) return found;
  const created = new Media(element);
  states.set(element, created);
  return created;
}

function defineMedia(
  properties: Record<
    string,
    {
      get?: (media: Media) => unknown;
      set?: (media: Media, value: unknown) => void;
      value?: (media: Media, ...args: Array<never>) => unknown;
    }
  >,
): void {
  const descriptors: PropertyDescriptorMap = {};
  for (const [name, property] of Object.entries(properties)) {
    if (property.value != null) {
      const body = property.value;
      descriptors[name] = {
        configurable: true,
        writable: true,
        value(this: SNElement, ...args: Array<never>) {
          if (!isMedia(this)) throw new TypeError(`${name} is not a function`);
          return body(mediaOf(this), ...args);
        },
      };
      continue;
    }
    const { get, set } = property;
    descriptors[name] = {
      configurable: true,
      get(this: SNElement) {
        return get != null && isMedia(this) ? get(mediaOf(this)) : undefined;
      },
      set(this: SNElement, value: unknown) {
        if (set != null && isMedia(this)) set(mediaOf(this), value);
      },
    };
  }
  interfaces.define(descriptors);
}

function reflectBoolean(name: string): {
  get: (media: Media) => boolean;
  set: (media: Media, value: unknown) => void;
} {
  return {
    get: (media) => media.element.hasAttribute(name),
    set: (media, value) => {
      if (value === true || (value !== false && Boolean(value)))
        media.element.setAttribute(name, "");
      else media.element.removeAttribute(name);
    },
  };
}

function finite(value: unknown, method: string): number {
  const number = Number(value);
  if (!Number.isFinite(number))
    throw new TypeError(
      `Failed to set the '${method}' property on 'HTMLMediaElement': The provided double value is non-finite.`,
    );
  return number;
}

function defineConstants(): void {
  const type = interfaces.named("HTMLMediaElement");
  for (const target of [type, type.prototype])
    for (const [name, value] of Object.entries(CONSTANTS))
      Object.defineProperty(target, name, { value, enumerable: true });
}

function defineProperties(): void {
  defineConstants();
  defineMedia({
    networkState: { get: (media) => media.networkState },
    readyState: { get: (media) => media.readyState },
    error: { get: (media) => media.error },
    paused: { get: (media) => media.paused },
    ended: { get: (media) => media.hasEnded },
    seeking: { get: (media) => media.seeking },
    duration: { get: (media) => media.duration },
    buffered: { get: (media) => new TimeRanges(MEDIA, media.buffered) },
    seekable: { get: (media) => new TimeRanges(MEDIA, media.seekable) },
    played: { get: (media) => new TimeRanges(MEDIA, media.played) },
    videoWidth: { get: (media) => media.videoWidth },
    videoHeight: { get: (media) => media.videoHeight },
    srcObject: { get: () => null, set: () => {} },
    autoplay: reflectBoolean("autoplay"),
    loop: reflectBoolean("loop"),
    controls: reflectBoolean("controls"),
    defaultMuted: reflectBoolean("muted"),
    playsInline: reflectBoolean("playsinline"),
    poster: {
      get: (media) => {
        const poster = media.element.getAttribute("poster");
        return poster == null || poster === "" ? "" : resolved(poster);
      },
      set: (media, value) =>
        media.element.setAttribute("poster", String(value)),
    },
    currentTime: {
      get: (media) => media.currentTime,
      set: (media, value) => media.seek(finite(value, "currentTime"), true),
    },
    volume: {
      get: (media) => media.volume,
      set: (media, value) => {
        const volume = finite(value, "volume");
        if (volume < 0 || volume > 1)
          throw new DOMException(
            `Failed to set the 'volume' property on 'HTMLMediaElement': The volume provided (${volume}) is outside the range [0, 1].`,
            "IndexSizeError",
          );
        media.setVolume(volume, media.muted);
      },
    },
    muted: {
      get: (media) => media.muted,
      set: (media, value) => media.setVolume(media.volume, Boolean(value)),
    },
    playbackRate: {
      get: (media) => media.playbackRate,
      set: (media, value) =>
        media.setRate(finite(value, "playbackRate"), false),
    },
    defaultPlaybackRate: {
      get: (media) => media.defaultPlaybackRate,
      set: (media, value) =>
        media.setRate(finite(value, "defaultPlaybackRate"), true),
    },
    load: { value: (media) => media.load() },
    play: { value: async (media) => media.play() },
    pause: { value: (media) => media.pause() },
    canPlayType: { value: (_media, type: string) => playability(type) },
    requestVideoFrameCallback: {
      value: (media, callback: (now: number, metadata: object) => void) =>
        media.requestFrame(callback),
    },
    cancelVideoFrameCallback: {
      value: (media, id: number) => media.cancelFrame(id),
    },
  });
  Object.defineProperty(SNElement.prototype, "requestFullscreen", {
    configurable: true,
    writable: true,
    async value(this: SNElement): Promise<void> {
      if (slots(this).tag !== "video")
        throw new TypeError("Fullscreen request denied");
      return mediaOf(this).requestFullscreen();
    },
  });
}

function defineDocument(): void {
  Object.defineProperties(SNDocument.prototype, {
    fullscreenElement: { configurable: true, get: () => fullscreen.element },
    fullscreenEnabled: { configurable: true, get: () => true },
    exitFullscreen: {
      configurable: true,
      writable: true,
      async value(): Promise<void> {
        const { element } = fullscreen;
        if (element == null) throw new TypeError("Document not active");
        mediaOf(element).exitFullscreen();
      },
    },
  });
}

function Audio(src?: string): SNElement {
  const element = document.createElement("audio");
  element.setAttribute("preload", "auto");
  if (src !== undefined) element.setAttribute("src", src);
  return element;
}

Audio.prototype = interfaces.named("HTMLAudioElement").prototype;

export function installMedia(): void {
  if (installed.isDone) return;
  installed.isDone = true;
  defineProperties();
  defineDocument();
  addImageSource((value) => {
    if (!(value instanceof SNElement) || slots(value).tag !== "video") return;
    const frame = mediaOf(value).frame();
    return frame == null ? null : { kind: "image", ...frame };
  });
  watchAttributes("video", attributeChanged);
  watchAttributes("audio", attributeChanged);
  watchAttributes("source", (element, name) => {
    const { parent } = slots(element);
    if (name !== "src" || !(parent instanceof SNElement) || !isMedia(parent))
      return;
    const media = mediaOf(parent);
    if (media.networkState === EMPTY && !parent.hasAttribute("src"))
      media.load();
  });
  onFlush(syncMedia);
}

function hasSources(element: SNElement): boolean {
  return childElements(element).some((child) => slots(child).tag === "source");
}

function attributeChanged(element: SNElement, name: string): void {
  if (name === "src") {
    mediaOf(element).load();
    return;
  }
  const media = states.get(element);
  if (media == null) return;
  if (name === "muted" && media.networkState === EMPTY)
    media.muted = element.hasAttribute("muted");
  media.push();
}

function syncMedia(): void {
  for (const elements of watched)
    for (const element of elements) {
      const media =
        states.get(element) ??
        (element.isConnected && hasSources(element) ? mediaOf(element) : null);
      media?.sync();
    }
}

export const mediaWindowGlobals = { Audio, MediaError, TimeRanges };
