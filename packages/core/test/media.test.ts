import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import type { Headless } from "@sveltenative/core/headless";
import { installWindow } from "#dom/window";
import { render } from "@sveltenative/core/headless";
import Media from "./fixtures/media/Media.svelte";

installWindow();

const BASE = pathToFileURL(
  `${path.resolve(import.meta.dirname, "../../../apps/lab/public/media")}/`,
).href;
const session: { app: Headless | null } = { app: null };

afterEach(async () => {
  await session.app?.destroy();
  session.app = null;
});

async function event(target: EventTarget, type: string): Promise<void> {
  return new Promise((resolve) => {
    target.addEventListener(type, () => resolve(), { once: true });
  });
}

function video(src: string | null = `${BASE}clip.webm`): HTMLVideoElement {
  session.app = render(Media);
  const found: unknown = document.querySelector("#clip");
  if (!(found instanceof HTMLVideoElement)) throw new TypeError("no video");
  if (src != null) found.src = src;
  return found;
}

describe("hTMLMediaElement", () => {
  it("reflects attributes from the template", () => {
    const clip = video(null);
    expect([
      clip.muted,
      clip.defaultMuted,
      clip.autoplay,
      clip.controls,
      clip.playsInline,
    ]).toEqual([true, true, true, true, true]);
    expect(clip.poster).toMatch(/poster\.jpg$/);
    expect(clip.preload).toBe("metadata");
    expect([clip.networkState, clip.readyState, clip.paused]).toEqual([
      clip.NETWORK_EMPTY,
      clip.HAVE_NOTHING,
      true,
    ]);
    expect(clip.duration).toBeNaN();
  });

  it("answers canPlayType like the platform", () => {
    const clip = video();
    expect(clip.canPlayType("video/mp4")).toBe("maybe");
    expect(clip.canPlayType('video/mp4; codecs="avc1.42E01E, mp4a.40.2"')).toBe(
      "probably",
    );
    expect(clip.canPlayType('video/mp4; codecs="bogus"')).toBe("");
    expect(clip.canPlayType("video/webm")).toBe("maybe");
    expect(clip.canPlayType("video/x-unknown")).toBe("");
  });

  it("loads metadata, autoplays muted, and reports ranges", async () => {
    const clip = video();
    await event(clip, "playing");
    expect([clip.videoWidth, clip.videoHeight]).toEqual([320, 180]);
    expect(clip.duration).toBeCloseTo(4, 1);
    expect(clip.paused).toBe(false);
    expect(clip.buffered.length).toBe(1);
    expect(clip.seekable.end(0)).toBeCloseTo(4, 1);
    expect(() => clip.buffered.start(1)).toThrow(
      /IndexSizeError|maximum bound/,
    );
    await event(clip, "ended");
    expect([clip.ended, clip.paused, clip.currentTime]).toEqual([
      true,
      true,
      clip.duration,
    ]);
  });

  it("validates volume and time and fires change events", async () => {
    const clip = video();
    expect(() => {
      clip.volume = 2;
    }).toThrow(/outside the range/);
    expect(() => {
      clip.currentTime = NaN;
    }).toThrow(TypeError);
    const changed = event(clip, "volumechange");
    clip.volume = 0.25;
    await changed;
    const rate = event(clip, "ratechange");
    clip.playbackRate = 2;
    await rate;
    expect([clip.volume, clip.playbackRate]).toEqual([0.25, 2]);
  });

  it("rejects unmuted play without a user activation", async () => {
    const clip = video();
    clip.muted = false;
    await expect(clip.play()).rejects.toMatchObject({
      name: "NotAllowedError",
    });
  });

  it("calls video frame callbacks and enters fullscreen", async () => {
    const clip = video();
    await event(clip, "playing");
    const frame = await new Promise<VideoFrameCallbackMetadata>((resolve) => {
      clip.requestVideoFrameCallback((_now, metadata) => resolve(metadata));
    });
    expect([frame.width, frame.height]).toEqual([320, 180]);
    expect(frame.presentedFrames).toBe(1);
    const entered = event(document, "fullscreenchange");
    await clip.requestFullscreen();
    await entered;
    expect(document.fullscreenElement).toBe(clip);
    const left = event(document, "fullscreenchange");
    await document.exitFullscreen();
    await left;
    expect(document.fullscreenElement).toBeNull();
  });

  it("draws nothing from a video without a decoded frame", () => {
    const clip = video();
    const canvas = document.querySelector("#frame");
    if (!(canvas instanceof HTMLCanvasElement))
      throw new TypeError("no canvas");
    const ctx = canvas.getContext("2d");
    expect(() => ctx?.drawImage(clip, 0, 0)).not.toThrow();
  });

  it("plays detached audio from the Audio constructor", async () => {
    const audio = new Audio(`${BASE}tone.mp3`);
    expect(audio instanceof HTMLAudioElement).toBe(true);
    session.app = render(Media);
    audio.muted = true;
    await audio.play();
    expect(audio.paused).toBe(false);
    audio.pause();
    expect(audio.paused).toBe(true);
    expect(MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED).toBe(4);
  });
});
