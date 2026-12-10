export const MEDIA_SCENARIOS = [
  "muted autoplay",
  "play, pause, and seek",
  "missing source",
  "source selection",
  "audio controls",
  "loop",
  "load and play rejection",
] as const;

export async function runMedia([name, base]: [string, string]): Promise<
  Array<string>
> {
  const EVENTS = [
    "abort",
    "canplay",
    "canplaythrough",
    "durationchange",
    "emptied",
    "ended",
    "error",
    "loadeddata",
    "loadedmetadata",
    "loadstart",
    "pause",
    "play",
    "playing",
    "ratechange",
    "resize",
    "seeked",
    "seeking",
    "timeupdate",
    "volumechange",
    "waiting",
  ];
  const log: Array<string> = [];
  const waiters = new Map<string, () => void>();
  const record = (element: HTMLMediaElement): void => {
    for (const type of EVENTS)
      element.addEventListener(type, () => {
        if (type !== "timeupdate" || log.at(-1) !== type) log.push(type);
        waiters.get(type)?.();
        waiters.delete(type);
      });
  };
  const until = async (type: string): Promise<void> =>
    new Promise((resolve) => {
      waiters.set(type, resolve);
    });
  switch (name) {
    case "muted autoplay": {
      const video = document.createElement("video");
      record(video);
      video.muted = true;
      video.autoplay = true;
      video.src = `${base}clip.webm`;
      document.body.append(video);
      await until("ended");
      video.remove();
      return log;
    }
    case "play, pause, and seek": {
      const video = document.createElement("video");
      record(video);
      video.preload = "auto";
      video.src = `${base}clip.webm`;
      document.body.append(video);
      await until("canplaythrough");
      video.muted = true;
      await video.play();
      log.push("resolved");
      video.pause();
      log.push(String(video.paused));
      video.currentTime = 3.5;
      log.push(String(video.seeking));
      await until("seeked");
      await video.play();
      await until("ended");
      log.push(String(video.ended), String(video.paused));
      video.remove();
      return log;
    }
    case "missing source": {
      const video = document.createElement("video");
      record(video);
      video.src = `${base}missing.webm`;
      document.body.append(video);
      await until("error");
      log.push(
        String(video.error?.code),
        String(video.networkState),
        String(video.readyState),
      );
      video.remove();
      return log;
    }
    case "source selection": {
      const video = document.createElement("video");
      record(video);
      const sources: Array<[string, string]> = [
        ["clip.mov", "video/x-unknown"],
        ["missing.webm", "video/webm"],
        ["clip.webm", "video/webm"],
      ];
      for (const [src, type] of sources) {
        const source = document.createElement("source");
        source.src = base + src;
        source.type = type;
        source.addEventListener("error", () => {
          log.push("source error");
        });
        video.append(source);
      }
      document.body.append(video);
      await until("loadedmetadata");
      log.push(video.currentSrc.slice(base.length));
      video.remove();
      return log;
    }
    case "audio controls": {
      const audio = new Audio(`${base}tone.mp3`);
      record(audio);
      await until("canplay");
      audio.volume = 0.5;
      audio.muted = true;
      audio.playbackRate = 2;
      await audio.play();
      await until("ended");
      log.push(
        audio.duration > 2.9 && audio.duration < 3.2
          ? "duration"
          : String(audio.duration),
      );
      return log;
    }
    case "loop": {
      const video = document.createElement("video");
      record(video);
      video.muted = true;
      video.loop = true;
      video.src = `${base}clip.webm`;
      document.body.append(video);
      await video.play();
      video.currentTime = 3.8;
      await until("seeked");
      await until("seeked");
      video.pause();
      await until("pause");
      log.push(String(video.ended));
      video.remove();
      return log;
    }
    case "load and play rejection": {
      const video = document.createElement("video");
      record(video);
      video.muted = true;
      video.src = `${base}clip.webm`;
      document.body.append(video);
      const first = video.play();
      video.load();
      try {
        await first;
      } catch (error) {
        log.push(
          `rejected ${error instanceof Error ? error.name : String(error)}`,
        );
      }
      await until("canplay");
      log.push(String(video.paused));
      video.remove();
      return log;
    }
    default: {
      throw new Error(`no media scenario is named ${name}`);
    }
  }
}
