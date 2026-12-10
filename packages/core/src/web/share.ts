import type { Host } from "#host";
import { DOMException } from "./events.ts";

type ShareData = {
  title?: string;
  text?: string;
  url?: string;
  files?: Array<File>;
};
type Shared = { title: string; text: string; url: string };
type Pending = { resolve: () => void; reject: (error: unknown) => void };

function shared(data: ShareData | undefined, base: string): Shared | null {
  if (data == null) return null;
  const { title, text, url, files } = data;
  if (files != null && files.length > 0) return null;
  if (title == null && text == null && url == null) return null;
  let href = "";
  if (url != null) {
    try {
      href = new URL(url, base).href;
    } catch {
      return null;
    }
  }
  return { title: title ?? "", text: text ?? "", url: href };
}

export function installSharing(
  host: Host | null,
  base: () => string,
): Record<string, unknown> {
  const extras: Record<string, unknown> = {};
  if (host?.share != null) {
    const share = host.share;
    const pending = new Map<number, Pending>();
    let nextId = 0;
    host.shared = (id, isDone) => {
      const waiter = pending.get(id);
      pending.delete(id);
      if (isDone) waiter?.resolve();
      else waiter?.reject(new DOMException("Share canceled", "AbortError"));
    };
    extras.canShare = (data?: ShareData) => shared(data, base()) != null;
    extras.share = async (data?: ShareData) => {
      if (pending.size > 0)
        throw new DOMException(
          "An earlier share has not yet completed.",
          "InvalidStateError",
        );
      const valid = shared(data, base());
      if (valid == null)
        throw new TypeError(
          "Failed to execute 'share' on 'Navigator': No known share data fields supplied.",
        );
      const id = ++nextId;
      return new Promise<void>((resolve, reject) => {
        pending.set(id, { resolve, reject });
        share(id, valid.title, valid.text, valid.url);
      });
    };
  }
  const { readClipboard, writeClipboard } = host ?? {};
  if (readClipboard != null && writeClipboard != null)
    extras.clipboard = {
      readText: async () => readClipboard(),
      writeText: async (text: string) => {
        writeClipboard(text);
      },
    };
  return extras;
}
