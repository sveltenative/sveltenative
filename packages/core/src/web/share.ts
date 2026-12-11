import { DOMException } from "./events.ts";
import Share from "./share.native.ts";

type ShareData = {
  title?: string;
  text?: string;
  url?: string;
  files?: Array<File>;
};
type Shared = { title: string; text: string; url: string; files: Array<File> };

const MAX_FILES = 10;
const MAX_BYTES = 50 * 1024 * 1024;
const EXTENSIONS = new Set(
  "avif bmp css csv ehtml flac gif htm html ico jfif jpeg jpg m4a m4v mp3 mp4 mpeg mpg oga ogg ogm ogv opus pdf pjp pjpeg png shtm shtml svg svgz text tif tiff txt wav weba webm webp xbm".split(
    " ",
  ),
);
const TYPES = new Set([
  "application/pdf",
  "audio/flac",
  "audio/mp3",
  "audio/mpeg",
  "audio/ogg",
  "audio/wav",
  "audio/webm",
  "audio/x-m4a",
  "image/avif",
  "image/bmp",
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/svg+xml",
  "image/tiff",
  "image/webp",
  "image/x-icon",
  "image/x-ms-bmp",
  "image/x-xbitmap",
  "text/comma-separated-values",
  "text/css",
  "text/csv",
  "text/html",
  "text/plain",
  "video/mp4",
  "video/mpeg",
  "video/ogg",
  "video/webm",
]);

function isPermitted(file: File): boolean {
  const { name } = file;
  const dot = name.lastIndexOf(".");
  return (
    name !== "" &&
    name === name.trim() &&
    !name.endsWith(".") &&
    !name.includes("..") &&
    !name.includes("/") &&
    !name.includes("\\") &&
    dot > 0 &&
    EXTENSIONS.has(name.slice(dot + 1).toLowerCase()) &&
    TYPES.has(file.type)
  );
}

function isAllowed(files: Array<File>): boolean {
  let bytes = 0;
  for (const file of files) bytes += file.size;
  return (
    files.length <= MAX_FILES &&
    bytes <= MAX_BYTES &&
    files.every((file) => isPermitted(file))
  );
}

function shared(data: ShareData | undefined, base: string): Shared | null {
  if (data == null) return null;
  const { title, text, url } = data;
  const files = [...(data.files ?? [])];
  if (title == null && text == null && url == null && files.length === 0)
    return null;
  let href = "";
  if (url != null) {
    try {
      href = new URL(url, base).href;
    } catch {
      return null;
    }
  }
  return { title: title ?? "", text: text ?? "", url: href, files };
}

const state: { pending: Shared | null } = { pending: null };

export function pendingShares(): Array<{
  title: string;
  text: string;
  url: string;
}> {
  const { pending } = state;
  return pending == null
    ? []
    : [{ title: pending.title, text: pending.text, url: pending.url }];
}

export function dismissShare(): void {
  Share.dismiss();
}

export function installSharing(base: () => string): Record<string, unknown> {
  if (!Share.supported) return {};
  return {
    canShare: (data?: ShareData) => shared(data, base()) != null,
    share: async (data?: ShareData) => {
      if (state.pending != null)
        throw new DOMException(
          "An earlier share has not yet completed.",
          "InvalidStateError",
        );
      const valid = shared(data, base());
      if (valid == null)
        throw new TypeError(
          "Failed to execute 'share' on 'Navigator': No known share data fields supplied.",
        );
      if (!isAllowed(valid.files))
        throw new DOMException("Permission denied", "NotAllowedError");
      state.pending = valid;
      try {
        const isDone = await Share.share(
          valid.title,
          valid.text,
          valid.url,
          valid.files,
        );
        if (!isDone) throw new DOMException("Share canceled", "AbortError");
      } finally {
        state.pending = null;
      }
    },
  };
}
