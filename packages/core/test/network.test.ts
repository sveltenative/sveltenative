import type { AddressInfo } from "node:net";
import { EventSource } from "eventsource";
import { Buffer } from "node:buffer";
import { createServer } from "node:http";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { TransformStream } from "web-streams-polyfill";
import { WebSocketServer } from "ws";
import type { Host } from "#host";
import type { CloseEvent } from "#web/events";
import { HeadlessWeb, transfer } from "#headless-web";
import { attachChannel } from "#web/channel";
import { createFetch, Headers, Request, Response } from "#web/fetch";
import { WebSocket } from "#web/websocket";
import { XMLHttpRequest } from "#web/xhr";

const received: Array<string> = [];
const lastEventIds: Array<string> = [];
const server = createServer((request, response) => {
  if (request.url === "/upload") {
    request.setEncoding("utf8");
    request.on("data", (chunk: string) => {
      received.push(chunk);
    });
    request.on("end", () => {
      response.end(received.join(""));
    });
    return;
  }
  if (request.url === "/events") {
    lastEventIds.push(String(request.headers["last-event-id"] ?? ""));
    response.writeHead(200, { "content-type": "text/event-stream" });
    const count = lastEventIds.length;
    response.end(
      count === 1
        ? "retry: 10\nid: 1\ndata: first\n\nevent: note\ndata: second\n\n"
        : `id: ${count}\ndata: again\n\n`,
    );
    return;
  }
  if (request.url === "/json") {
    response.writeHead(200, {
      "content-type": "application/json",
      "x-extra": "yes",
    });
    response.end('{"ok":true}');
    return;
  }
  if (request.url === "/echo") {
    const chunks: Array<Buffer> = [];
    request.on("data", (chunk: Buffer) => {
      chunks.push(chunk);
    });
    request.on("end", () => {
      response.writeHead(200, {
        "content-type": request.headers["content-type"] ?? "",
      });
      response.end(Buffer.concat(chunks));
    });
    return;
  }
  if (request.url === "/slow") {
    setTimeout(() => response.end("late"), 500);
    return;
  }
  response.writeHead(404);
  response.end();
});
const sockets = new WebSocketServer({
  server,
  handleProtocols: (protocols) => (protocols.has("chat") ? "chat" : false),
});
sockets.on("connection", (socket) => {
  socket.on("message", (data, isBinary) => {
    if (!isBinary && data.toString() === "close")
      socket.close(4001, "asked to close");
    else socket.send(data, { binary: isBinary });
  });
});

const web = new HeadlessWeb();
const requests = new Map<number, AbortController>();
const host: Host = {
  apply: () => {},
  request: (id, method, url, headers, body, hasCredentials) => {
    const controller = new AbortController();
    requests.set(id, controller);
    void transfer(
      host,
      id,
      url,
      { method, headers, body },
      controller.signal,
      hasCredentials ? web.cookies : null,
    );
  },
  cancelRequest: (id) => {
    requests.get(id)?.abort();
    web.cancel(id);
  },
  web: (op, id, json, data) => web.call(op, id, json, data),
};
attachChannel(host);
web.connect(host);
const fetch = createFetch(host);
await new Promise<void>((resolve) => server.listen(0, resolve));
const origin = `127.0.0.1:${(server.address() as AddressInfo).port}`;
host.baseURL = `http://${origin}/`;

beforeAll(() => {
  vi.stubGlobal("fetch", fetch);
  vi.stubGlobal("Request", Request);
  vi.stubGlobal("Response", Response);
  vi.stubGlobal("Headers", Headers);
});

afterAll(async () => {
  vi.unstubAllGlobals();
  sockets.close();
  await new Promise((resolve) => server.close(resolve));
});

it("streams a request body to the server while it is being written", async () => {
  const encoder = new TextEncoder();
  const chunks = new TransformStream<string, Uint8Array>({
    transform: (chunk, controller) => {
      controller.enqueue(encoder.encode(chunk));
    },
  });
  const writer = chunks.writable.getWriter();
  const pending = fetch(`http://${origin}/upload`, {
    method: "POST",
    body: chunks.readable,
    duplex: "half",
  });
  void writer.write("one ");
  await vi.waitFor(() => expect(received).toEqual(["one "]));
  void writer.write("two");
  void writer.close();
  const response = await pending;
  expect(await response.text()).toBe("one two");
});

it("talks to a WebSocket server with text, binary, and a clean close", async () => {
  const socket = new WebSocket(`ws://${origin}/`, ["chat", "other"]);
  const log: Array<string> = [];
  socket.binaryType = "arraybuffer";
  socket.addEventListener("open", () => {
    log.push(`open ${socket.protocol}`);
  });
  socket.onmessage = (event) => {
    const { data } = event;
    log.push(
      typeof data === "string"
        ? `text ${data}`
        : `binary ${[...new Uint8Array(data as ArrayBuffer)].join(",")}`,
    );
  };
  socket.onclose = ({ code, reason, wasClean }) => {
    log.push(`close ${code} ${reason} ${wasClean}`);
  };
  expect(socket.readyState).toBe(WebSocket.CONNECTING);
  expect(() => socket.send("early")).toThrow("Still in CONNECTING state.");
  await vi.waitFor(() => expect(socket.readyState).toBe(WebSocket.OPEN));
  socket.send("hello");
  socket.send(new Uint8Array([1, 2, 3]));
  expect(socket.bufferedAmount).toBe(8);
  await vi.waitFor(() => expect(log).toHaveLength(3));
  expect(socket.bufferedAmount).toBe(0);
  socket.send("close");
  await vi.waitFor(() => expect(socket.readyState).toBe(WebSocket.CLOSED));
  expect(log).toEqual([
    "open chat",
    "text hello",
    "binary 1,2,3",
    "close 4001 asked to close true",
  ]);
});

it("closes a WebSocket from the client with a code and a reason", async () => {
  const socket = new WebSocket(`http://${origin}/`);
  expect(socket.url).toBe(`ws://${origin}/`);
  const closed = new Promise<CloseEvent>((resolve) => {
    socket.onclose = resolve;
  });
  await vi.waitFor(() => expect(socket.readyState).toBe(WebSocket.OPEN));
  expect(() => socket.close(1001)).toThrow("1001 is neither.");
  socket.close(3000, "done");
  expect(socket.readyState).toBe(WebSocket.CLOSING);
  const event = await closed;
  expect([event.code, event.reason, event.wasClean]).toEqual([
    3000,
    "done",
    true,
  ]);
});

it("reports a failed WebSocket connection with error and close events", async () => {
  const socket = new WebSocket("ws://127.0.0.1:1/");
  const events: Array<string> = [];
  socket.onerror = () => {
    events.push("error");
  };
  socket.onclose = (event) => {
    events.push(`close ${event.code}`);
  };
  await vi.waitFor(() => expect(events).toEqual(["error", "close 1006"]));
});

it("reconnects an EventSource with Last-Event-ID after the retry delay", async () => {
  const source = new EventSource(`http://${origin}/events`);
  const log: Array<string> = [];
  source.addEventListener("message", (event) => {
    log.push(`${event.lastEventId} ${event.data}`);
  });
  source.addEventListener("note", (event) => {
    log.push(`note ${event.data}`);
  });
  await vi.waitFor(() => expect(log.length).toBeGreaterThanOrEqual(3));
  source.close();
  expect(log.slice(0, 3)).toEqual(["1 first", "note second", "2 again"]);
  expect(lastEventIds.slice(0, 2)).toEqual(["", "1"]);
});

it("loads JSON with XMLHttpRequest and reports each state", async () => {
  const xhr = new XMLHttpRequest();
  const log: Array<string> = [];
  xhr.onreadystatechange = () => {
    log.push(`state ${xhr.readyState}`);
  };
  for (const type of ["loadstart", "progress", "load", "loadend"])
    xhr.addEventListener(type, () => {
      log.push(type);
    });
  xhr.open("get", `http://${origin}/json`);
  xhr.responseType = "json";
  xhr.send();
  await vi.waitFor(() => expect(log.at(-1)).toBe("loadend"));
  expect(xhr.status).toBe(200);
  expect(xhr.response).toEqual({ ok: true });
  expect(xhr.getResponseHeader("X-Extra")).toBe("yes");
  expect(xhr.getAllResponseHeaders()).toContain("x-extra: yes\r\n");
  expect(() => xhr.responseText).toThrow("(was 'json')");
  expect(log).toEqual([
    "state 1",
    "loadstart",
    "state 2",
    "state 3",
    "progress",
    "state 4",
    "progress",
    "load",
    "loadend",
  ]);
});

it("posts a body with XMLHttpRequest and reports upload progress", async () => {
  const xhr = new XMLHttpRequest();
  const uploads: Array<string> = [];
  xhr.upload.onload = (event) => {
    uploads.push(`load ${event.loaded}`);
  };
  xhr.open("POST", `http://${origin}/echo`);
  xhr.setRequestHeader("Content-Type", "text/plain");
  xhr.send("payload");
  await vi.waitFor(() => expect(xhr.readyState).toBe(XMLHttpRequest.DONE));
  expect(xhr.responseText).toBe("payload");
  expect(uploads).toEqual(["load 7"]);
});

it("aborts and times out XMLHttpRequests", async () => {
  const aborted = new XMLHttpRequest();
  const events: Array<string> = [];
  aborted.onabort = () => {
    events.push("abort");
  };
  aborted.open("GET", `http://${origin}/slow`);
  aborted.send();
  aborted.abort();
  expect([aborted.readyState, aborted.status, events]).toEqual([
    XMLHttpRequest.UNSENT,
    0,
    ["abort"],
  ]);
  const late = new XMLHttpRequest();
  late.timeout = 50;
  late.ontimeout = () => {
    events.push("timeout");
  };
  late.open("GET", `http://${origin}/slow`);
  late.send();
  await vi.waitFor(() => expect(events).toEqual(["abort", "timeout"]));
  expect(late.readyState).toBe(XMLHttpRequest.DONE);
  const failed = new XMLHttpRequest();
  failed.onerror = () => {
    events.push("error");
  };
  failed.open("GET", "http://127.0.0.1:1/");
  failed.send();
  await vi.waitFor(() => expect(events.at(-1)).toBe("error"));
});
