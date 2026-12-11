import { CookieJar } from "tough-cookie";
import type { Host } from "./host.ts";
import type { ClipboardEntry } from "./web/clipboard.ts";
import type { Entry } from "./web/data-store.ts";
import type { DeviceSystem } from "./web/user-agent.ts";
import { directionOf } from "./dom/selection.ts";
import { dataStore, HeadlessData } from "./headless-data.ts";
import { decodeClipboard, encodeClipboard } from "./web/clipboard.ts";
import { decodeEntries, decodeWrite, encodeEntries } from "./web/data-store.ts";

export type HeadlessBubble = { id: number; message: string; limit: number };
export type HeadlessFile = {
  name: string;
  type?: string;
  lastModified?: number;
  data: Uint8Array | string;
};
export type HeadlessPick = { id: number; accept: string; isMultiple: boolean };
export type HeadlessPicker = {
  id: number;
  type: string;
  value: string;
  min: string;
  max: string;
  step: string;
};
type Detail = Record<string, unknown>;
type Upload = {
  controller: ReadableStreamDefaultController<Uint8Array>;
  abort: AbortController;
};

const NodeWebSocket = WebSocket;
export const nodeFetch = fetch;
const encoder = new TextEncoder();

function slice(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
}

export async function transfer(
  host: Host,
  id: number,
  url: string,
  init: RequestInit,
  signal: AbortSignal,
  jar: CookieJar | null,
): Promise<void> {
  try {
    const headers = new Headers(init.headers);
    const cookie = jar?.getCookieStringSync(url) ?? "";
    if (cookie !== "") headers.set("cookie", cookie);
    const response = await nodeFetch(url, {
      ...init,
      headers,
      redirect: "manual",
      signal,
    });
    if (jar != null)
      for (const line of response.headers.getSetCookie())
        jar.setCookieSync(line, url, { loose: true, ignoreError: true });
    host.responded?.(id, response.status, response.statusText, response.url, [
      ...response.headers.entries(),
    ]);
    const chunks = response.body ?? [];
    for await (const chunk of chunks) host.received?.(id, slice(chunk));
    host.completed?.(id, null);
  } catch (error) {
    if (!signal.aborted)
      host.completed?.(
        id,
        error instanceof Error ? error.message : String(error),
      );
  }
}

export class HeadlessWeb {
  private host: Host | null = null;
  private readonly uploads = new Map<number, Upload>();
  private readonly sockets = new Map<number, WebSocket>();
  private readonly session: Map<string, Map<string, string>>;
  readonly data: HeadlessData;
  readonly cookies = new CookieJar();
  readonly selections = new Map<
    number,
    { start: number; end: number; direction: string }
  >();

  readonly bubbles: Array<HeadlessBubble> = [];
  readonly downloads: Array<{ name: string; type: string; data: Uint8Array }> =
    [];
  textSelection: Detail | null = null;
  editor: Detail | null = null;
  clipboard: Array<ClipboardEntry> | null = null;
  isPasteDenied = false;
  isOnline = true;
  bubble: HeadlessBubble | null = null;
  pick: HeadlessPick | null = null;
  picker: HeadlessPicker | null = null;
  suggestions: {
    id: number;
    options: Array<{ value: string; label: string }>;
  } | null = null;
  scale = 3;
  storeLatency = 0;
  system: Partial<Record<"android" | "ios", DeviceSystem>> = {};

  constructor(
    session = new Map<string, Map<string, string>>(),
    data = new HeadlessData(),
  ) {
    this.session = session;
    this.data = data;
  }

  private store(detail: Detail): Map<string, string> {
    const origin = String(detail.origin);
    const items = this.session.get(origin) ?? new Map<string, string>();
    this.session.set(origin, items);
    return items;
  }

  private readStore(
    id: number,
    detail: Detail,
    data: ArrayBuffer | null,
  ): void {
    const entries: Array<Entry> = [];
    const ranges = decodeEntries(new Uint8Array(data ?? []));
    for (const [index, [lower, upper]] of ranges.entries()) {
      if (index > 0) entries.push([new Uint8Array(0), new Uint8Array(0)]);
      const rows = dataStore(this.data).read(
        String(detail.origin),
        lower,
        upper,
        typeof detail.limit === "number" ? detail.limit : -1,
        detail.reverse === true,
      );
      for (const row of rows) entries.push(row);
    }
    setTimeout(
      () => this.emit("store.done", id, {}, encodeEntries(entries).buffer),
      this.storeLatency,
    );
  }

  private handlePicker(op: string, id: number, detail: Detail): unknown {
    if (op === "picker.open") {
      this.picker = {
        id,
        type: String(detail.type),
        value: String(detail.value),
        min: String(detail.min),
        max: String(detail.max),
        step: String(detail.step),
      };
      return undefined;
    }
    if (this.picker == null) return false;
    this.choosePicked(typeof detail.value === "string" ? detail.value : null);
    return true;
  }

  private drive(detail: Detail): void {
    switch (detail.key) {
      case "Backspace": {
        this.emit("editor.key", 0, { key: "Backspace", shift: false });
        return;
      }
      case "Undo": {
        this.emit("editor.undo", 0, {});
        return;
      }
      case "Redo": {
        this.emit("editor.redo", 0, {});
        return;
      }
    }
    const marked = Array.isArray(detail.marked) ? detail.marked : [];
    for (const step of marked) {
      const length = String(step).length;
      this.emit("editor.mark", 0, { text: step, start: length, end: length });
    }
    const text = String(detail.text);
    const parts = marked.length > 0 ? [text] : [...text];
    for (const part of parts) this.emit("editor.insert", 0, { text: part });
  }

  private handle(
    op: string,
    id: number,
    detail: Detail,
    data: ArrayBuffer | null,
  ): unknown {
    switch (op) {
      case "download.save": {
        this.downloads.push({
          name: String(detail.name),
          type: String(detail.type),
          data: new Uint8Array(data ?? new ArrayBuffer(0)),
        });
        return undefined;
      }
      case "scale": {
        return this.scale;
      }
      case "network": {
        return this.isOnline;
      }
      case "system": {
        return detail.profile === "ios" || detail.profile === "android"
          ? this.system[detail.profile]
          : undefined;
      }
      case "session.load": {
        return Object.fromEntries(this.store(detail));
      }
      case "session.set": {
        const items = this.store(detail);
        if (typeof detail.value === "string")
          items.set(String(detail.key), detail.value);
        else items.delete(String(detail.key));
        return undefined;
      }
      case "session.clear": {
        this.store(detail).clear();
        return undefined;
      }
      case "store.read": {
        this.readStore(id, detail, data);
        return undefined;
      }
      case "store.write": {
        let reply: Detail = {};
        try {
          dataStore(this.data).write(
            String(detail.origin),
            decodeWrite(new Uint8Array(data ?? [])),
          );
        } catch (error) {
          reply = { error: String(error) };
        }
        setTimeout(() => this.emit("store.done", id, reply), this.storeLatency);
        return undefined;
      }
      case "store.estimate": {
        return dataStore(this.data).estimate(String(detail.origin));
      }
      case "selection.set": {
        this.selections.set(id, {
          start: Number(detail.start),
          end: Number(detail.end),
          direction: String(detail.direction),
        });
        return undefined;
      }
      case "editor.focus": {
        this.editor = detail;
        return undefined;
      }
      case "editor.state": {
        this.editor = { ...this.editor, ...detail };
        return undefined;
      }
      case "editor.blur": {
        this.editor = null;
        return undefined;
      }
      case "editor.drive": {
        this.drive(detail);
        return undefined;
      }
      case "text.selection": {
        this.textSelection = Object.keys(detail).length === 0 ? null : detail;
        return undefined;
      }
      case "clipboard.write": {
        this.clipboard = decodeClipboard(detail, data);
        return undefined;
      }
      case "clipboard.read": {
        const entries = this.clipboard ?? [];
        setTimeout(() => {
          if (this.isPasteDenied)
            this.emit("clipboard.read", id, { denied: true });
          else {
            const { detail: reply, data: bytes } = encodeClipboard(entries);
            this.emit("clipboard.read", id, reply, bytes);
          }
        }, 0);
        return undefined;
      }
      case "bubble.show": {
        this.bubble = {
          id,
          message: String(detail.message),
          limit: Number(detail.limit),
        };
        this.bubbles.push(this.bubble);
        return undefined;
      }
      case "bubble.hide": {
        this.bubble = null;
        return undefined;
      }
      case "datalist.show": {
        this.suggestions = {
          id,
          options: detail.options as Array<{ value: string; label: string }>,
        };
        return undefined;
      }
      case "datalist.hide": {
        this.suggestions = null;
        return undefined;
      }
      case "picker.open":
      case "picker.complete": {
        return this.handlePicker(op, id, detail);
      }
      case "file.pick": {
        this.pick = {
          id,
          accept: String(detail.accept ?? ""),
          isMultiple: detail.multiple === true,
        };
        return undefined;
      }
      case "file.complete": {
        if (this.pick == null) return false;
        const bytes = new Uint8Array(data ?? new ArrayBuffer(0));
        const files: Array<HeadlessFile> = [];
        let offset = 0;
        for (const file of detail.files as Array<{
          name: string;
          size: number;
        }>) {
          files.push({
            name: file.name,
            data: bytes.slice(offset, offset + file.size),
          });
          offset += file.size;
        }
        this.choose(files);
        return true;
      }
      default: {
        return this.network(op, id, detail, data);
      }
    }
  }

  private network(
    op: string,
    id: number,
    detail: Detail,
    data: ArrayBuffer | null,
  ): unknown {
    switch (op) {
      case "upload.start": {
        this.startUpload(id, detail);
        return undefined;
      }
      case "upload.chunk": {
        if (data != null)
          this.uploads.get(id)?.controller.enqueue(new Uint8Array(data));
        return undefined;
      }
      case "upload.end": {
        this.uploads.get(id)?.controller.close();
        this.uploads.delete(id);
        return undefined;
      }
      case "ws.open": {
        this.openSocket(id, detail);
        return undefined;
      }
      case "ws.send": {
        this.sockets
          .get(id)
          ?.send(data == null ? String(detail.text) : new Uint8Array(data));
        const size =
          data == null
            ? encoder.encode(String(detail.text)).byteLength
            : data.byteLength;
        setTimeout(() => this.emit("ws.sent", id, { size }), 0);
        return undefined;
      }
      case "ws.close": {
        const socket = this.sockets.get(id);
        const { code, reason } = detail;
        setTimeout(() => {
          if (typeof code === "number") socket?.close(code, String(reason));
          else socket?.close();
        }, 0);
        return undefined;
      }
      default: {
        return undefined;
      }
    }
  }

  private startUpload(id: number, detail: Detail): void {
    const host = this.host;
    if (host == null) return;
    const abort = new AbortController();
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => {
        this.uploads.set(id, { controller, abort });
      },
    });
    void transfer(
      host,
      id,
      String(detail.url),
      {
        method: String(detail.method),
        headers: detail.headers as Array<[string, string]>,
        body,
        duplex: "half",
      } as RequestInit,
      abort.signal,
      detail.credentials === false ? null : this.cookies,
    );
  }

  private openSocket(id: number, detail: Detail): void {
    const protocols = detail.protocols as Array<string>;
    const socket = new NodeWebSocket(String(detail.url), protocols);
    socket.binaryType = "arraybuffer";
    this.sockets.set(id, socket);
    socket.addEventListener("open", () => {
      this.emit("ws.open", id, {
        protocol: socket.protocol,
        extensions: socket.extensions,
      });
    });
    socket.addEventListener("message", (event: MessageEvent<unknown>) => {
      if (typeof event.data === "string")
        this.emit("ws.message", id, { text: event.data });
      else this.emit("ws.message", id, {}, event.data as ArrayBuffer);
    });
    socket.addEventListener("error", () => {
      this.emit("ws.error", id);
    });
    socket.addEventListener("close", (event) => {
      this.sockets.delete(id);
      this.emit("ws.close", id, {
        code: event.code,
        reason: event.reason,
        wasClean: event.wasClean,
      });
    });
  }

  connect(host: Host): void {
    this.host = host;
  }

  emit(
    op: string,
    id: number,
    detail: Detail = {},
    data: ArrayBuffer | null = null,
  ): unknown {
    const result = this.host?.webEvent?.(op, id, JSON.stringify(detail), data);
    return result == null || result === ""
      ? null
      : (JSON.parse(result) as unknown);
  }

  setScale(scale: number): void {
    this.scale = scale;
    this.emit("scale", 0, { scale });
  }

  selectRange(id: number, anchor: number, focus: number): void {
    this.selections.set(id, {
      start: Math.min(anchor, focus),
      end: Math.max(anchor, focus),
      direction: directionOf(anchor, focus),
    });
    this.emit("selection", id, { anchor, focus });
  }

  choose(files: Array<HeadlessFile>): void {
    const pick = this.pick;
    if (pick == null) throw new Error("no file picker is open");
    this.pick = null;
    const parts = files.map((file) =>
      typeof file.data === "string" ? encoder.encode(file.data) : file.data,
    );
    let length = 0;
    for (const part of parts) length += part.byteLength;
    const data = new Uint8Array(length);
    let offset = 0;
    for (const part of parts) {
      data.set(part, offset);
      offset += part.byteLength;
    }
    this.emit(
      "file.picked",
      pick.id,
      {
        files: files.map((file, index) => ({
          name: file.name,
          type: file.type ?? "",
          lastModified: file.lastModified ?? 0,
          size: parts[index]?.byteLength ?? 0,
        })),
      },
      slice(data),
    );
  }

  suggest(value: string): void {
    const suggestions = this.suggestions;
    if (suggestions == null) throw new Error("no suggestions are shown");
    this.emit("datalist.picked", suggestions.id, { value });
  }

  choosePicked(value: string | null): void {
    const picker = this.picker;
    if (picker == null) throw new Error("no picker is open");
    this.picker = null;
    this.emit("picker.picked", picker.id, { value });
  }

  cancelPick(): void {
    const pick = this.pick;
    if (pick == null) throw new Error("no file picker is open");
    this.pick = null;
    this.emit("file.picked", pick.id, { files: null });
  }

  cancel(id: number): void {
    this.uploads.get(id)?.abort.abort();
    this.uploads.delete(id);
  }

  call(op: string, id: number, json: string, data: ArrayBuffer | null): string {
    const detail = (json === "" ? {} : JSON.parse(json)) as Detail;
    const result = this.handle(op, id, detail, data);
    return result === undefined ? "" : JSON.stringify(result);
  }
}
