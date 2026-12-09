import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Host } from "#host";
import { AbortController } from "#web/events";
import { createFetch, Headers, Request, Response } from "#web/fetch";

type Sent = {
  id: number;
  method: string;
  url: string;
  headers: Array<[string, string]>;
  body: string | null;
};

function transport() {
  const sent: Array<Sent> = [];
  const canceled: Array<number> = [];
  const native: Host = {
    apply: () => {},
    request: (id, method, url, headers, body) => {
      sent.push({
        id,
        method,
        url,
        headers,
        body: body == null ? null : new TextDecoder().decode(body),
      });
    },
    cancelRequest: (id) => {
      canceled.push(id);
    },
  };
  const fetch = createFetch(native);
  const respond = (
    id: number,
    status: number,
    url: string,
    headers: Array<[string, string]> = [],
  ): void => {
    native.responded?.(id, status, status === 200 ? "OK" : "", url, headers);
  };
  const receive = (id: number, text: string): void => {
    native.received?.(id, new TextEncoder().encode(text).buffer);
  };
  const complete = (id: number, error: string | null = null): void => {
    native.completed?.(id, error);
  };
  return { fetch, sent, canceled, respond, receive, complete };
}

beforeEach(() => {
  vi.stubGlobal("location", { href: "http://localhost:5173/feed/" });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it("sends resolved requests and streams the response body", async () => {
  const { fetch, sent, respond, receive, complete } = transport();
  const pending = fetch("api/posts.json", {
    method: "post",
    headers: { "X-Token": " abc " },
    body: JSON.stringify({ page: 1 }),
  });
  expect(sent).toEqual([
    {
      id: 1,
      method: "POST",
      url: "http://localhost:5173/feed/api/posts.json",
      headers: [
        ["content-type", "text/plain;charset=UTF-8"],
        ["x-token", "abc"],
      ],
      body: '{"page":1}',
    },
  ]);

  respond(1, 200, "http://localhost:5173/feed/api/posts.json", [
    ["content-type", "application/json"],
  ]);
  const response = await pending;
  expect(response.ok).toBe(true);
  expect(response.redirected).toBe(false);
  expect(response.headers.get("Content-Type")).toBe("application/json");
  const copy = response.clone();
  receive(1, '{"posts":');
  receive(1, "[1,2]}");
  complete(1);
  expect(await response.json()).toEqual({ posts: [1, 2] });
  expect(await copy.text()).toBe('{"posts":[1,2]}');
  await expect(response.text()).rejects.toThrow(TypeError);
});

it("marks redirects and keeps error statuses as responses", async () => {
  const { fetch, respond, complete } = transport();
  const pending = fetch("/old");
  respond(1, 404, "http://localhost:5173/new");
  complete(1);
  const response = await pending;
  expect(response.ok).toBe(false);
  expect(response.status).toBe(404);
  expect(response.redirected).toBe(true);
  expect(response.url).toBe("http://localhost:5173/new");
});

it("rejects with a TypeError when the network fails", async () => {
  const { fetch, respond, complete } = transport();
  const before = fetch("/a");
  complete(1, "offline");
  await expect(before).rejects.toThrow(TypeError);

  const during = fetch("/b");
  respond(2, 200, "http://localhost:5173/b");
  const response = await during;
  complete(2, "reset");
  await expect(response.text()).rejects.toThrow(
    "Network request failed: reset",
  );
});

it("aborts before and after the response arrives", async () => {
  const { fetch, sent, canceled, respond, complete } = transport();
  const early = new AbortController();
  early.abort();
  await expect(fetch("/x", { signal: early.signal })).rejects.toMatchObject({
    name: "AbortError",
  });
  expect(sent).toHaveLength(0);

  const controller = new AbortController();
  const pending = fetch("/y", { signal: controller.signal });
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  expect(canceled).toEqual([1]);

  const late = new AbortController();
  const streaming = fetch("/z", { signal: late.signal });
  respond(2, 200, "http://localhost:5173/z");
  const response = await streaming;
  late.abort(new Error("stop"));
  complete(2);
  await expect(response.text()).rejects.toThrow("stop");
  expect(canceled).toEqual([1, 2]);
});

it("follows the Fetch rules for headers, requests, and responses", async () => {
  const headers = new Headers([
    ["Accept", "a"],
    ["accept", "b"],
    ["Set-Cookie", "one=1"],
    ["Set-Cookie", "two=2"],
  ]);
  expect(headers.get("ACCEPT")).toBe("a, b");
  expect(headers.getSetCookie()).toEqual(["one=1", "two=2"]);
  expect([...headers.keys()]).toEqual(["accept", "set-cookie", "set-cookie"]);

  const getWithBody = { body: "nope" };
  expect(() => new Request("/x", getWithBody)).toThrow(TypeError);
  const form = new Request("/x", {
    method: "PUT",
    body: new URLSearchParams({ q: "a b" }),
  });
  expect(form.headers.get("content-type")).toBe(
    "application/x-www-form-urlencoded;charset=UTF-8",
  );
  expect(await form.text()).toBe("q=a+b");

  const json = Response.json({ a: 1 }, { status: 201 });
  expect(json.status).toBe(201);
  expect(await json.json()).toEqual({ a: 1 });
  expect(Response.redirect("/next").headers.get("location")).toBe(
    "http://localhost:5173/next",
  );
  expect(Response.error().type).toBe("error");
});
