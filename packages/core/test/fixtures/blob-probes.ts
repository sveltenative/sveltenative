export const blobProbes: Record<string, () => Promise<unknown>> = {
  async objectURLs() {
    const hide = (text: string): string =>
      text
        .replace(location.origin, "ORIGIN")
        .replaceAll(
          /[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}/g,
          "UUID",
        );
    const caught = async (run: () => unknown): Promise<unknown> => {
      try {
        return await run();
      } catch (error) {
        return [(error as Error).name, hide((error as Error).message)];
      }
    };
    const describe = async (
      response: Response,
      isRead = true,
    ): Promise<Array<unknown>> => [
      response.status,
      response.statusText,
      response.type,
      hide(response.url),
      response.redirected,
      [...response.headers],
      isRead ? await response.text() : null,
    ];
    const text = new Blob(["hello world"], {
      type: "Text/Plain;charset=UTF-8",
    });
    const url = URL.createObjectURL(text);
    const plain = URL.createObjectURL(new Blob(["x"]));
    const file = URL.createObjectURL(
      new File(["abc"], "a.txt", { type: "text/csv" }),
    );
    const bytes = URL.createObjectURL(new Blob([new Uint8Array([0, 1, 255])]));
    const captured = new Request(bytes);
    const out: Array<unknown> = [
      hide(url),
      url === URL.createObjectURL(text),
      [new URL(url).protocol, new URL(url).origin === location.origin],
      [URL.createObjectURL.length, URL.revokeObjectURL.length],
      [URL.createObjectURL.name, URL.revokeObjectURL.name],
      await caught(async () => describe(await fetch(url))),
      await caught(async () => describe(await fetch(`${url}#part`))),
      await caught(async () => describe(await fetch(url, { method: "HEAD" }))),
      await caught(async () =>
        describe(await fetch(url, { method: "POST", body: "x" })),
      ),
    ];
    for (const range of [
      "bytes=2-4",
      "bytes=-3",
      "bytes=6-",
      "bytes=6-100",
      "bytes=0-0",
      "bytes=50-60",
      "bytes=1-2,4-5",
      "bytes=4-2",
      "bytes=-0",
      "bytes=-",
      "items=1-2",
    ])
      out.push(
        await caught(async () =>
          describe(await fetch(url, { headers: { Range: range } })),
        ),
      );
    out.push(
      await caught(async () => describe(await fetch(plain))),
      await caught(async () => describe(await fetch(file))),
      await caught(async () => {
        const response = await fetch(bytes);
        return [...new Uint8Array(await response.arrayBuffer())];
      }),
      await caught(async () => {
        const response = await fetch(bytes);
        const blob = await response.blob();
        return blob.size;
      }),
    );
    URL.revokeObjectURL(bytes);
    out.push(
      await caught(async () => describe(await fetch(captured), false)),
      await caught(async () => describe(await fetch(bytes))),
      await caught(async () =>
        describe(await fetch(`blob:${location.origin}/missing`)),
      ),
      await caught(async () => {
        const controller = new AbortController();
        controller.abort();
        return describe(await fetch(plain, { signal: controller.signal }));
      }),
    );
    const xhr = async (
      target: string,
      method = "GET",
    ): Promise<Array<unknown>> =>
      new Promise((resolve) => {
        const request = new XMLHttpRequest();
        request.open(method, target);
        request.addEventListener("load", () => {
          resolve([
            request.status,
            request.statusText,
            request.responseText,
            request.getAllResponseHeaders(),
            hide(request.responseURL),
          ]);
        });
        request.addEventListener("error", () => {
          resolve(["error", request.status, request.readyState]);
        });
        request.send(method === "GET" ? null : "a");
      });
    out.push(await xhr(plain), await xhr(bytes), await xhr(plain, "POST"));
    for (const target of [plain, bytes])
      out.push(
        await caught(() => {
          const request = new XMLHttpRequest();
          request.open("GET", target, false);
          request.send();
          return [request.status, request.responseText];
        }),
      );
    const create = Reflect.get(URL, "createObjectURL") as (
      ...args: Array<unknown>
    ) => string;
    const revoke = Reflect.get(URL, "revokeObjectURL") as (
      ...args: Array<unknown>
    ) => void;
    for (const run of [
      () => create(),
      () => create("text"),
      () => create({}),
      () => create(null),
      () => {
        revoke();
      },
      () => {
        revoke(1);
        return "revoked";
      },
      () => {
        URL.revokeObjectURL("not a URL");
        return "revoked";
      },
    ])
      out.push(await caught(run));
    URL.revokeObjectURL(url);
    URL.revokeObjectURL(plain);
    URL.revokeObjectURL(file);
    return out;
  },
  async blobWorkers() {
    const run = async (source: string): Promise<unknown> => {
      const url = URL.createObjectURL(
        new Blob([source], { type: "text/javascript" }),
      );
      return new Promise((resolve) => {
        const worker = new Worker(url);
        worker.addEventListener("message", (event) => {
          resolve(event.data);
          worker.terminate();
          URL.revokeObjectURL(url);
        });
        worker.addEventListener("error", () => {
          resolve("error");
          worker.terminate();
        });
      });
    };
    const shared = URL.createObjectURL(new Blob(["shared"]));
    const helper = URL.createObjectURL(
      new Blob(["self.helped = 'yes';"], { type: "text/javascript" }),
    );
    const out: Array<unknown> = [
      await run(
        "postMessage([typeof navigator.hardwareConcurrency, navigator.hardwareConcurrency > 0, location.protocol])",
      ),
      await run(
        `fetch(${JSON.stringify(shared)}).then((r) => r.text()).then((t) => postMessage(t), (e) => postMessage(e.name))`,
      ),
      await run(
        `importScripts(${JSON.stringify(helper)}); postMessage(self.helped)`,
      ),
      await run(
        "const url = URL.createObjectURL(new Blob(['made'])); fetch(url).then((r) => r.text()).then((t) => postMessage([t, url.startsWith('blob:')]))",
      ),
      await run(
        "postMessage(String(new Worker('data:text/javascript,postMessage(1)') instanceof Worker))",
      ),
    ];
    for (const target of [
      "https://other.example/w.js",
      "blob:https://other.example/1234",
      "javascript:1",
      "about:blank",
    ])
      try {
        out.push(new Worker(target) instanceof Worker);
      } catch (error) {
        const { name, message } = error as DOMException;
        out.push([name, message.replace(location.origin, "ORIGIN")]);
      }
    URL.revokeObjectURL(shared);
    URL.revokeObjectURL(helper);
    return out;
  },
};
