type Run = () => unknown;

export const errorProbes: Record<
  string,
  (web: typeof globalThis) => Promise<Array<string>>
> = {
  async fetchErrors({
    Headers,
    ReadableStream,
    Request,
    Response,
  }: typeof globalThis) {
    const caught = async (run: Run): Promise<string> => {
      try {
        const value = await run();
        return value == null ? "no error" : `${typeof value} ${String(value)}`;
      } catch (error) {
        const { name, message } = error as { name: string; message: string };
        return `${name}: ${message}`;
      }
    };
    const url = "http://app.test/x";
    const read = new Response("a");
    await read.text();
    const locked = new Response("a");
    locked.body?.getReader();
    const used = new Request(url, { method: "POST", body: "a" });
    await used.text();
    return [
      await caught(async () => read.text()),
      await caught(async () => read.arrayBuffer()),
      await caught(() => read.clone()),
      await caught(async () => locked.text()),
      await caught(async () => used.json()),
      await caught(() => used.clone()),
      await caught(() => new Request(used)),
      await caught(
        () => new Request(url, { method: "POST", body: new ReadableStream() }),
      ),
      await caught(() => new Request(url, { body: "a" })),
      await caught(() => new Request(url, { method: "HEAD", body: "a" })),
      await caught(() => new Response("a", { status: 204 })),
      await caught(() => new Response("a", { status: 99 })),
      await caught(() => new Response("a", { status: 600 })),
      await caught(() => Response.redirect(url, 200)),
      await caught(() => new Headers({ "a b": "x" })),
      await caught(() => new Headers().append("", "x")),
      await caught(() => new Headers().set("a", "x\ny")),
      await caught(() => new Headers({ a: "x\ny" })),
      await caught(() => new Headers().get("a b")),
      await caught(() => new Headers().has("a b")),
      await caught(() => new Headers().delete("a b")),
      await caught(() => new Headers({ a: " \tx\u{A0} " }).get("a")?.length),
      await caught(() => Response.error().status),
      await caught(() => Response.redirect(url, 307).status),
      await caught(async () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue("x");
              controller.close();
            },
          }),
        ).text(),
      ),
      await caught(() => new Request("http://[")),
    ];
  },
  async eventErrors({
    AbortController,
    AbortSignal,
    CustomEvent,
    Event,
    EventTarget,
  }: typeof globalThis) {
    const caught = async (run: Run): Promise<string> => {
      try {
        await run();
        return "no error";
      } catch (error) {
        const { name, message } = error as { name: string; message: string };
        return `${name}: ${message}`;
      }
    };
    const target = new EventTarget();
    const event = new Event("x");
    let inner = "";
    target.addEventListener("x", () => {
      try {
        target.dispatchEvent(event);
        inner = "no error";
      } catch (error) {
        const { name, message } = error as { name: string; message: string };
        inner = `${name}: ${message}`;
      }
    });
    target.dispatchEvent(event);
    const controller = new AbortController();
    controller.abort();
    const reason = controller.signal.reason as {
      name: string;
      message: string;
    };
    const timeout = AbortSignal.timeout(0);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const timedOut = timeout.reason as { name: string; message: string };
    return [
      await caught(() => Reflect.construct(Event, [])),
      await caught(() => Reflect.construct(CustomEvent, [])),
      await caught(() =>
        Reflect.apply(EventTarget.prototype.dispatchEvent, target, [5]),
      ),
      inner,
      `${reason.name}: ${reason.message}`,
      `${timedOut.name}: ${timedOut.message}`,
      await caught(() => controller.signal.throwIfAborted()),
    ];
  },
  async animationErrors({ KeyframeEffect }: typeof globalThis) {
    const caught = async (run: Run): Promise<string> => {
      try {
        await run();
        return "no error";
      } catch (error) {
        const { name, message } = error as { name: string; message: string };
        return `${name}: ${message}`;
      }
    };
    const element = document.createElement("div");
    document.body.append(element);
    const frames = { opacity: [0, 1] };
    const animate = (keyframes: unknown, options?: unknown): Animation =>
      Reflect.apply(Element.prototype.animate, element, [
        keyframes,
        options,
      ]) as Animation;
    const out = [
      await caught(() => animate(frames, { duration: -1 })),
      await caught(() => animate(frames, { duration: "x" })),
      await caught(() => animate(frames, { iterations: -1 })),
      await caught(() => animate(frames, { iterations: NaN })),
      await caught(() => animate(frames, { iterationStart: -1 })),
      await caught(() => animate(frames, { delay: NaN })),
      await caught(() => animate(frames, { endDelay: Infinity })),
      await caught(() => animate(frames, { fill: "x" })),
      await caught(() => animate(frames, { direction: "x" })),
      await caught(() => animate(frames, { easing: "x" })),
      await caught(() => animate(frames, { composite: "x" })),
      await caught(() => animate(5)),
      await caught(() => animate([5])),
      await caught(() =>
        animate([
          { opacity: 0, offset: 0.8 },
          { opacity: 1, offset: 0.2 },
        ]),
      ),
      await caught(() => animate([{ opacity: 0, offset: 2 }])),
      await caught(() => animate([{ opacity: 0, offset: "a" }])),
      await caught(() => animate([{ opacity: 0, easing: "x" }])),
      await caught(() => animate([{ opacity: 0, composite: "x" }])),
    ];
    const endless = element.animate(frames, {
      duration: 1000,
      iterations: Infinity,
    });
    out.push(await caught(() => endless.finish()));
    endless.playbackRate = -1;
    out.push(
      await caught(() => endless.play()),
      await caught(() => {
        endless.playbackRate = 1;
        endless.reverse();
      }),
    );
    const still = element.animate(frames, 1000);
    still.playbackRate = 0;
    out.push(await caught(() => still.finish()));
    const running = element.animate(frames, 1000);
    out.push(
      await caught(() => {
        running.currentTime = null;
      }),
      await caught(() => running.effect?.updateTiming({ duration: -1 })),
      await caught(() =>
        Reflect.apply(
          KeyframeEffect.prototype.setKeyframes,
          running.effect,
          [5],
        ),
      ),
    );
    const { finished } = running;
    running.cancel();
    out.push(
      await caught(async () => finished),
      String(finished === running.finished),
      await caught(() => new KeyframeEffect(null, null, { duration: -1 })),
    );
    element.remove();
    return out;
  },
  async dialogErrors() {
    const caught = async (run: Run): Promise<string> => {
      try {
        await run();
        return "no error";
      } catch (error) {
        const { name, message } = error as { name: string; message: string };
        return `${name}: ${message}`;
      }
    };
    const attached = <Tag extends "dialog" | "div">(
      tag: Tag,
      popover: string | null,
    ): HTMLElementTagNameMap[Tag] => {
      const element = document.createElement(tag);
      if (popover != null) element.setAttribute("popover", popover);
      document.body.append(element);
      return element;
    };
    const modal = attached("dialog", null);
    modal.showModal();
    const plain = attached("dialog", null);
    plain.show();
    const popoverDialog = attached("dialog", "auto");
    popoverDialog.showPopover();
    const modalPopover = attached("dialog", "manual");
    modalPopover.showModal();
    const detached = document.createElement("div");
    detached.popover = "auto";
    const results = [
      await caught(() => modal.show()),
      await caught(() => plain.showModal()),
      await caught(() => popoverDialog.showModal()),
      await caught(() => popoverDialog.show()),
      await caught(() => document.createElement("dialog").showModal()),
      await caught(() => modalPopover.showPopover()),
      await caught(() => modalPopover.hidePopover()),
      await caught(() => attached("div", null).showPopover()),
      await caught(() => attached("div", null).hidePopover()),
      await caught(() => attached("div", null).togglePopover()),
      await caught(() => detached.showPopover()),
      await caught(() => detached.togglePopover()),
      await caught(() => detached.hidePopover()),
      await caught(() => attached("div", "auto").hidePopover()),
      await caught(() =>
        Reflect.apply(HTMLDialogElement.prototype.close, {}, []),
      ),
    ];
    for (const element of [modal, plain, popoverDialog, modalPopover])
      element.remove();
    return results;
  },
  async tokenListErrors() {
    const caught = async (run: Run): Promise<string> => {
      try {
        await run();
        return "no error";
      } catch (error) {
        const { name, message } = error as { name: string; message: string };
        return `${name}: ${message}`;
      }
    };
    const element = document.createElement("div");
    const link = document.createElement("a");
    return [
      await caught(() => element.classList.add("")),
      await caught(() => element.classList.add("a b")),
      await caught(() => element.classList.remove("")),
      await caught(() => element.classList.toggle("a b")),
      await caught(() => element.classList.replace("", "a")),
      await caught(() => element.classList.replace("a", "b c")),
      await caught(() => element.classList.supports("a")),
      await caught(() => link.relList.supports("x")),
    ];
  },
  async observerErrors({
    IntersectionObserver,
    MutationObserver,
  }: typeof globalThis) {
    const caught = async (run: Run): Promise<string> => {
      try {
        await run();
        return "no error";
      } catch (error) {
        const { name, message } = error as { name: string; message: string };
        return `${name}: ${message}`;
      }
    };
    const observer = new MutationObserver(() => {});
    const element = document.createElement("div");
    return [
      await caught(() => Reflect.construct(MutationObserver, [5])),
      await caught(() => observer.observe(element, {})),
      await caught(() =>
        observer.observe(element, {
          attributes: false,
          attributeOldValue: true,
        }),
      ),
      await caught(() =>
        observer.observe(element, {
          characterData: false,
          characterDataOldValue: true,
        }),
      ),
      await caught(() =>
        observer.observe(element, { attributes: false, attributeFilter: [] }),
      ),
      await caught(() => new IntersectionObserver(() => {}, { threshold: 2 })),
      await caught(
        () => new IntersectionObserver(() => {}, { threshold: [0.5, -1] }),
      ),
      await caught(
        () => new IntersectionObserver(() => {}, { rootMargin: "x" }),
      ),
      await caught(
        () => new IntersectionObserver(() => {}, { rootMargin: "1em" }),
      ),
      await caught(
        () =>
          new IntersectionObserver(() => {}, {
            rootMargin: "1px 2px 3px 4px 5px",
          }),
      ),
    ];
  },
  async messagingErrors({
    AbortController,
    BroadcastChannel,
    Event,
    EventTarget,
    FormData,
    MessagePort,
    structuredClone,
  }: typeof globalThis) {
    const caught = async (run: Run): Promise<string> => {
      try {
        await run();
        return "no error";
      } catch (error) {
        const { name, message } = error as { name: string; message: string };
        return `${name}: ${message}`;
      }
    };
    const channel = new BroadcastChannel("probe");
    channel.close();
    return [
      await caught(() => Reflect.construct(MessagePort, [])),
      await caught(() => Reflect.construct(BroadcastChannel, [])),
      await caught(() => channel.postMessage(1)),
      await caught(() => structuredClone(() => 1)),
      await caught(() => structuredClone(Symbol("x"))),
      await caught(() => structuredClone(1, { transfer: 5 as never })),
      await caught(() => structuredClone(1, { transfer: [5 as never] })),
      await caught(() => structuredClone({ a: document.body })),
      await caught(() => structuredClone(document.createTextNode("x"))),
      await caught(() => structuredClone(document.createDocumentFragment())),
      await caught(() => structuredClone(document.createElement("x-y"))),
      await caught(() => structuredClone(document.createElement("foo"))),
      await caught(() => structuredClone(document.createElement("section"))),
      await caught(() => structuredClone(document.createElement("thead"))),
      await caught(() =>
        structuredClone(
          document.createElementNS("http://www.w3.org/2000/svg", "svg"),
        ),
      ),
      await caught(() => structuredClone(new Event("x"))),
      await caught(() => structuredClone(new EventTarget())),
      await caught(() => structuredClone(new AbortController().signal)),
      await caught(() => structuredClone(document.body.style)),
      await caught(() => {
        throw new TypeError(
          ["nav", "thead", "foo", "x-y", "body"]
            .map((tag) =>
              Object.prototype.toString.call(document.createElement(tag)),
            )
            .join(" "),
        );
      }),
      await caught(() => structuredClone(1, { transfer: [{} as never] })),
      await caught(() => structuredClone(1, { transfer: "ab" as never })),
      await caught(() => Reflect.apply(structuredClone, globalThis, [])),
      await caught(() => {
        const buffer = new ArrayBuffer(1);
        structuredClone(buffer, { transfer: [buffer, buffer] });
      }),
      await caught(() => Reflect.construct(FormData, [5])),
      await caught(() =>
        Reflect.apply(FormData.prototype.append, new FormData(), [
          "a",
          "b",
          "c",
        ]),
      ),
    ];
  },
  async workerOriginErrors({ Worker }: typeof globalThis) {
    const out: Array<string> = [];
    for (const url of [
      "https://other.example/w.js",
      "http://app.test:81/w.js",
      "//other.example/w.js",
      "blob:https://other.example/1234",
      "javascript:1",
      "about:blank",
      "ftp://app.test/w.js",
      "file:///w.js",
    ])
      try {
        out.push(String(new Worker(url, { type: "module" })));
      } catch (error) {
        const { name, message } = error as DOMException;
        out.push(`${name}: ${message}`);
      }
    out.push(
      typeof navigator.hardwareConcurrency,
      String(navigator.hardwareConcurrency > 0),
    );
    return out;
  },
  async networkErrors({ WebSocket, XMLHttpRequest }: typeof globalThis) {
    const caught = async (run: Run): Promise<string> => {
      try {
        await run();
        return "no error";
      } catch (error) {
        const { name, message } = error as { name: string; message: string };
        return `${name}: ${message}`;
      }
    };
    const request = new XMLHttpRequest();
    const typed = new XMLHttpRequest();
    typed.open("GET", "http://app.test/x");
    typed.responseType = "json";
    return [
      await caught(() => Reflect.apply(request.open, request, ["GET"])),
      await caught(() => request.send()),
      await caught(() => request.setRequestHeader("a", "b")),
      await caught(() => typed.responseText),
      await caught(() => request.open("GET", "http://[")),
      await caught(() => request.open("bad method", "/x")),
      await caught(() => new WebSocket("http://[")),
      await caught(() => new WebSocket("ftp://app.test/")),
      await caught(() => new WebSocket("ws://app.test/#a")),
      await caught(() => new WebSocket("ws://app.test/", "a b")),
      await caught(() => new WebSocket("ws://app.test/", ["a", "a"])),
      await caught(() => Reflect.construct(WebSocket, [])),
      await caught(() => {
        const socket = new WebSocket("ws://app.test/");
        socket.send("x");
      }),
      await caught(() => {
        const socket = new WebSocket("ws://app.test/");
        socket.close(5);
      }),
      await caught(() => {
        const socket = new WebSocket("ws://app.test/");
        socket.close(1000, "x".repeat(124));
      }),
      await caught(() => {
        const socket = new WebSocket("ws://app.test/");
        Reflect.apply(socket.send, socket, []);
      }),
      await caught(() => history.pushState(null, "", "http://elsewhere.test/")),
      await caught(() =>
        history.replaceState(null, "", "http://elsewhere.test/"),
      ),
      await caught(() => history.pushState(() => 1, "")),
    ];
  },
  async styleErrors({ CSSStyleSheet }: typeof globalThis) {
    const caught = async (run: Run): Promise<string> => {
      try {
        await run();
        return "no error";
      } catch (error) {
        const { name, message } = error as { name: string; message: string };
        return `${name}: ${message}`;
      }
    };
    const sheet = new CSSStyleSheet();
    const filled = new CSSStyleSheet();
    filled.insertRule("a {}");
    const grouped = new CSSStyleSheet();
    grouped.replaceSync("@media print { a {} }");
    const media = grouped.cssRules[0] as CSSMediaRule;
    const computed = getComputedStyle(document.body);
    return [
      await caught(() => media.deleteRule(5)),
      await caught(() => media.deleteRule(-1)),
      await caught(() => media.insertRule("b {}", 5)),
      await caught(() => media.insertRule("garbage")),
      await caught(() => filled.deleteRule(-1)),
      await caught(() => sheet.deleteRule(-1)),
      await caught(() => Reflect.apply(sheet.deleteRule, sheet, [])),
      await caught(() => Reflect.apply(sheet.insertRule, sheet, [])),
      await caught(() => sheet.insertRule("a {} b {}")),
      await caught(() => sheet.insertRule("@import url(x.css);")),
      await caught(() => filled.addRule("x", "color: red", 9)),
      await caught(() => filled.removeRule(9)),
      await caught(() => sheet.removeRule(9)),
      await caught(() => sheet.insertRule("a {}", 5)),
      await caught(() => sheet.deleteRule(5)),
      await caught(() => filled.insertRule("b {}", 5)),
      await caught(() => filled.insertRule("b {}", -1)),
      await caught(() => filled.deleteRule(5)),
      await caught(() => sheet.insertRule("garbage")),
      await caught(() => {
        Reflect.set(document, "adoptedStyleSheets", [5]);
      }),
      await caught(() => computed.setProperty("color", "red")),
      await caught(() => computed.removeProperty("color")),
      await caught(() => computed.setProperty("COLOR", "")),
      await caught(() => computed.removeProperty("--x")),
      await caught(() => {
        computed.backgroundColor = "red";
      }),
      await caught(() => {
        computed.cssFloat = "left";
      }),
      await caught(() => {
        computed.cssText = "color: red";
      }),
    ];
  },

  async nodeErrors({ NodeFilter }: typeof globalThis) {
    const caught = async (run: Run): Promise<string> => {
      try {
        await run();
        return "no error";
      } catch (error) {
        const { name, message } = error as { name: string; message: string };
        return `${name}: ${message}`;
      }
    };
    const parent = document.createElement("div");
    const child = document.createElement("span");
    parent.append(child);
    const stranger = document.createElement("i");
    const detached = document.createElement("p");
    const number = document.createElement("input");
    number.type = "number";
    const file = document.createElement("input");
    file.type = "file";
    const textarea = document.createElement("textarea");
    const form = document.createElement("form");
    const outside = document.createElement("button");
    const walker = document.createTreeWalker(parent, NodeFilter.SHOW_ELEMENT, {
      acceptNode: () => {
        walker.nextNode();
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    return [
      await caught(() => child.append(parent)),
      await caught(() => child.appendChild(parent)),
      await caught(() => parent.insertBefore(stranger, detached)),
      await caught(() => parent.removeChild(stranger)),
      await caught(() => parent.replaceChild(stranger, detached)),
      await caught(() => {
        detached.outerHTML = "<b></b>";
      }),
      await caught(() =>
        detached.insertAdjacentHTML("middle" as InsertPosition, "<b></b>"),
      ),
      await caught(() => detached.insertAdjacentHTML("beforebegin", "<b></b>")),
      await caught(() => detached.insertAdjacentElement("afterend", stranger)),
      await caught(() => detached.before("x")),
      await caught(
        () =>
          detached.insertAdjacentElement(
            "afterBegin" as InsertPosition,
            document.createElement("u"),
          )?.localName,
      ),
      await caught(() => detached.outerHTML),
      await caught(() =>
        detached.insertAdjacentElement("middle" as InsertPosition, stranger),
      ),
      await caught(() =>
        detached.insertAdjacentText("middle" as InsertPosition, "x"),
      ),
      await caught(() =>
        child.insertAdjacentElement("afterend", 5 as unknown as Element),
      ),
      await caught(() =>
        child.insertAdjacentElement(
          "afterend",
          document.createTextNode("x") as unknown as Element,
        ),
      ),
      await caught(() => child.insertAdjacentElement("afterbegin", parent)),
      await caught(() =>
        document.documentElement.insertAdjacentHTML("beforebegin", "<i></i>"),
      ),
      await caught(() => {
        document.documentElement.outerHTML = "<i></i>";
      }),
      await caught(() => {
        const fragment = document.createDocumentFragment();
        const inner = document.createElement("div");
        fragment.append(inner);
        inner.append(fragment);
      }),
      await caught(() => {
        const text = document.createTextNode("x");
        parent.append(text);
        text.before(parent);
      }),
      await caught(() => child.replaceWith(parent)),
      await caught(() => child.replaceChildren(parent)),
      await caught(() => child.prepend(parent)),
      await caught(() => child.insertBefore(parent, null)),
      await caught(() => {
        const inner = document.createElement("i");
        child.append(inner);
        inner.replaceWith(parent);
      }),
      await caught(() => child.append("a", parent)),
      await caught(() => {
        const host = document.createElement("div");
        host.attachShadow({ mode: "open" }).append(host);
      }),
      await caught(() => number.setSelectionRange(0, 1)),
      await caught(() => number.select()),
      await caught(() => {
        number.selectionStart = 1;
      }),
      await caught(() => number.setRangeText("x")),
      await caught(() => {
        file.value = "x";
      }),
      await caught(() => textarea.setRangeText("a", 5, 2)),
      await caught(() => form.requestSubmit(outside)),
      await caught(() => parent.attributes.removeNamedItem("x")),
      await caught(() => walker.nextNode()),
    ];
  },
  async indexedDBErrors({ indexedDB, IDBKeyRange }: typeof globalThis) {
    const out: Array<string> = [];
    const describe = (error: unknown): string => {
      if (error == null) return String(error);
      const { name, message } = error as { name: string; message: string };
      return `${name}: ${message}`;
    };
    const attempt = (run: () => unknown): void => {
      try {
        run();
        out.push("no error");
      } catch (error) {
        out.push(describe(error));
      }
    };
    const settle = async (request: IDBRequest): Promise<unknown> =>
      new Promise((resolve) => {
        request.addEventListener("success", () => resolve(request.result));
        request.addEventListener("error", (event) => {
          event.preventDefault();
          resolve(request.error);
        });
      });
    const ended = async (transaction: IDBTransaction): Promise<string> =>
      new Promise((resolve) => {
        transaction.addEventListener("complete", () => resolve("complete"));
        transaction.addEventListener("abort", () =>
          resolve(
            transaction.error == null ? "abort" : describe(transaction.error),
          ),
        );
      });
    const name = "errors-probe";
    const invalid = {} as IDBValidKey;
    const missing = null as unknown as IDBValidKey;
    await settle(indexedDB.deleteDatabase(name));

    attempt(() => indexedDB.open(name, 0));
    attempt(() => indexedDB.open(name, -1));
    attempt(() => indexedDB.open(name, NaN));
    attempt(() => indexedDB.open(name, Infinity));
    attempt(() => indexedDB.cmp({}, 1));
    attempt(() => Reflect.apply(indexedDB.cmp, indexedDB, [1]));
    attempt(() => IDBKeyRange.bound(2, 1));
    attempt(() => IDBKeyRange.bound(1, 1, true, false));
    attempt(() => IDBKeyRange.bound({}, 1));
    attempt(() => IDBKeyRange.only({}));
    attempt(() => IDBKeyRange.lowerBound(NaN));
    attempt(() => IDBKeyRange.only(1).includes({}));

    const opening = indexedDB.open(name, 1);
    opening.addEventListener("upgradeneeded", () => {
      const db = opening.result;
      const upgrade = opening.transaction;
      const store = db.createObjectStore("items", { keyPath: "id" });
      store.createIndex("by_slug", "slug", { unique: true });
      db.createObjectStore("plain");
      db.createObjectStore("counter", { autoIncrement: true });
      db.createObjectStore("auto", { keyPath: "id", autoIncrement: true });
      attempt(() => db.createObjectStore("items"));
      attempt(() => db.createObjectStore("bad", { keyPath: "a b" }));
      attempt(() =>
        db.createObjectStore("bad", { keyPath: "", autoIncrement: true }),
      );
      attempt(() =>
        db.createObjectStore("bad", { keyPath: ["a"], autoIncrement: true }),
      );
      attempt(() => db.deleteObjectStore("missing"));
      attempt(() => store.createIndex("by_slug", "x"));
      attempt(() => store.createIndex("bad", "a b"));
      attempt(() => store.createIndex("bad", ["a", "b"], { multiEntry: true }));
      attempt(() => store.index("missing"));
      attempt(() => store.deleteIndex("missing"));
      attempt(() => {
        store.name = "plain";
      });
      attempt(() => {
        store.createIndex("other", "other");
        store.index("other").name = "by_slug";
      });
      const doomed = db.createObjectStore("doomed");
      const doomedIndex = doomed.createIndex("by_x", "x");
      db.deleteObjectStore("doomed");
      attempt(() => doomed.put(1, 1));
      attempt(() => doomed.index("by_x"));
      attempt(() => doomed.createIndex("y", "y"));
      attempt(() => doomedIndex.get(1));
      const gone = store.createIndex("gone", "gone");
      store.deleteIndex("gone");
      attempt(() => gone.count());
      attempt(() => {
        if (upgrade == null) throw new Error("no upgrade");
        return upgrade.objectStore("missing");
      });
    });
    const db = (await settle(opening)) as IDBDatabase;

    attempt(() => db.createObjectStore("late"));
    attempt(() => db.deleteObjectStore("items"));
    attempt(() => db.transaction("missing"));
    attempt(() => db.transaction([]));
    attempt(() => db.transaction("items", "bad" as IDBTransactionMode));
    attempt(() => db.transaction("items", "versionchange"));

    const read = db.transaction(["items", "plain", "counter", "auto"]);
    const items = read.objectStore("items");
    attempt(() => read.objectStore("missing"));
    attempt(() => items.put({ id: 1 }));
    attempt(() => items.add({ id: 1 }));
    attempt(() => items.delete(1));
    attempt(() => items.clear());
    attempt(() => Reflect.apply(items.get, items, []));
    attempt(() => items.get(invalid));
    attempt(() => items.get(missing));
    attempt(() => items.getAll(null, -1));
    attempt(() => items.getKey(invalid));
    attempt(() => items.count(invalid));
    attempt(() => items.getAll(invalid));
    attempt(() => items.openCursor(invalid));
    attempt(() => items.openCursor(null, "sideways" as IDBCursorDirection));
    attempt(() => items.index("by_slug").get(invalid));
    attempt(() => {
      items.name = "renamed";
    });
    attempt(() => items.createIndex("x", "x"));
    attempt(() => items.deleteIndex("by_slug"));
    const pending = items.get(1);
    attempt(() => pending.result);
    attempt(() => pending.error);
    await settle(pending);
    out.push(await ended(read));
    attempt(() => items.get(1));
    attempt(() => read.objectStore("items"));
    attempt(() => read.abort());
    attempt(() => read.commit());
    attempt(() => items.index("by_slug"));

    const write = db.transaction(
      ["items", "plain", "counter", "auto"],
      "readwrite",
    );
    const store = write.objectStore("items");
    const plain = write.objectStore("plain");
    attempt(() => store.put({ id: 1 }, 1));
    attempt(() => plain.put("value"));
    attempt(() => plain.put("value", invalid));
    attempt(() => store.put({ other: 1 }));
    attempt(() => store.put({ id: {} }));
    attempt(() => plain.put(new WeakMap(), 1));
    attempt(() => plain.put(Symbol("x"), 1));
    attempt(() => write.objectStore("counter").put(1, invalid));
    attempt(() => write.objectStore("auto").put(5));
    attempt(() => write.objectStore("auto").put({ id: undefined }));
    attempt(() => Reflect.apply(store.delete, store, []));
    attempt(() => store.delete(invalid));
    attempt(() => store.delete(missing));
    out.push(String(await settle(store.add({ id: 1, slug: "a" }))));
    out.push(describe(await settle(store.add({ id: 1, slug: "b" }))));
    out.push(describe(await settle(store.put({ id: 2, slug: "a" }))));
    plain.put("x", 1);
    plain.put("y", 2);
    const cursorRequest = plain.openCursor();
    const cursor = (await settle(cursorRequest)) as IDBCursorWithValue;
    attempt(() => cursor.continue(0));
    attempt(() => cursor.continue(invalid));
    attempt(() => cursor.advance(0));
    attempt(() => cursor.advance(-1));
    attempt(() => cursor.continuePrimaryKey(1, 1));
    attempt(() => cursor.update(new WeakMap()));
    cursor.continue();
    attempt(() => cursor.continue());
    attempt(() => cursor.advance(1));
    attempt(() => cursor.update("z"));
    attempt(() => cursor.delete());
    await settle(cursorRequest);
    const keyCursorRequest = plain.openKeyCursor();
    const keyCursor = (await settle(keyCursorRequest)) as IDBCursor;
    attempt(() =>
      Reflect.apply(
        Reflect.get(keyCursor, "update") as () => unknown,
        keyCursor,
        ["z"],
      ),
    );
    attempt(() =>
      Reflect.apply(
        Reflect.get(keyCursor, "delete") as () => unknown,
        keyCursor,
        [],
      ),
    );
    const storeCursorRequest = store.openCursor();
    const storeCursor = (await settle(
      storeCursorRequest,
    )) as IDBCursorWithValue;
    attempt(() => storeCursor.update({ id: 9 }));
    const indexCursorRequest = store.index("by_slug").openCursor();
    const indexCursor = (await settle(indexCursorRequest)) as IDBCursor;
    attempt(() => indexCursor.continuePrimaryKey("a", invalid));
    attempt(() => indexCursor.continuePrimaryKey("a", 0));
    const prevRequest = plain.openCursor(null, "prev");
    const prevCursor = (await settle(prevRequest)) as IDBCursor;
    attempt(() => prevCursor.continue(9));
    const uniqueRequest = store
      .index("by_slug")
      .openKeyCursor(null, "nextunique");
    const uniqueCursor = (await settle(uniqueRequest)) as IDBCursor;
    attempt(() => uniqueCursor.continuePrimaryKey("a", 1));
    out.push(await ended(write));

    const readCursor = db.transaction("plain");
    const readCursorRequest = readCursor.objectStore("plain").openCursor();
    const readOnlyCursor = (await settle(
      readCursorRequest,
    )) as IDBCursorWithValue;
    attempt(() => readOnlyCursor.update("z"));
    attempt(() => readOnlyCursor.delete());
    await ended(readCursor);
    attempt(() => readOnlyCursor.continue());

    const committed = db.transaction("plain", "readwrite");
    committed.commit();
    attempt(() => committed.commit());
    attempt(() => committed.objectStore("plain").get(1));
    await ended(committed);
    const aborting = db.transaction("plain", "readwrite");
    const lost = aborting.objectStore("plain").put("x", 5);
    aborting.abort();
    out.push(describe(await settle(lost)));
    out.push(await ended(aborting));
    attempt(() => aborting.abort());

    const failing = db.transaction("items", "readwrite");
    failing.objectStore("items").add({ id: 1, slug: "z" });
    out.push(await ended(failing));

    db.close();
    attempt(() => db.transaction("items"));

    const higher = indexedDB.open(name, 3);
    higher.addEventListener("upgradeneeded", () => {
      higher.transaction?.abort();
    });
    out.push(describe(await settle(higher)));
    const upgraded = (await settle(indexedDB.open(name, 2))) as IDBDatabase;
    upgraded.close();
    out.push(describe(await settle(indexedDB.open(name, 1))));
    await settle(indexedDB.deleteDatabase(name));

    const engine = "engine-errors-probe";
    await settle(indexedDB.deleteDatabase(engine));
    const engineOpening = indexedDB.open(engine, 1);
    engineOpening.addEventListener("upgradeneeded", () => {
      const engineDb = engineOpening.result;
      engineDb
        .createObjectStore("deep", { keyPath: "a.b" })
        .createIndex("by_c", "c");
      engineDb.createObjectStore("pair", { keyPath: ["a", "b"] });
      engineDb.createObjectStore("generated", {
        keyPath: "a.b",
        autoIncrement: true,
      });
      engineDb.createObjectStore("length", { keyPath: "length" });
    });
    const engineDb = (await settle(engineOpening)) as IDBDatabase;
    const stores = ["deep", "pair", "generated", "length"];
    const engineWrite = engineDb.transaction(stores, "readwrite");
    const deep = engineWrite.objectStore("deep");
    const pair = engineWrite.objectStore("pair");
    const generated = engineWrite.objectStore("generated");
    const cyclic: Array<unknown> = [];
    cyclic.push(cyclic);
    attempt(() => deep.put({ a: 1 }));
    attempt(() => deep.put({ a: { b: new Date(NaN) } }));
    attempt(() => deep.put({ a: { b: 1 }, f: Math.max }));
    attempt(() => pair.put({ a: 1, b: {} }));
    attempt(() => pair.put({ a: 1 }));
    attempt(() => generated.put({ a: 1 }));
    attempt(() => generated.put("x"));
    attempt(() => engineWrite.objectStore("length").put("abc"));
    attempt(() => deep.get(cyclic as IDBValidKey));
    attempt(() => deep.getAll(null, 2 ** 32));
    attempt(() =>
      engineDb.transaction("deep", "readonly", {
        durability: "nope" as IDBTransactionDurability,
      }),
    );
    deep.put({ a: { b: 1 }, c: "x" });
    deep.put({ a: { b: 2 }, c: "x" });
    deep.put({ a: { b: 3 }, c: "y" });
    const byC = deep.index("by_c");
    const nextRequest = byC.openCursor();
    const next = (await settle(nextRequest)) as IDBCursorWithValue;
    attempt(() => next.continuePrimaryKey("x", 1));
    attempt(() => next.continue("x"));
    attempt(() => next.update({ a: { b: 9 }, c: "x" }));
    next.continuePrimaryKey("x", 2);
    const moved = (await settle(nextRequest)) as IDBCursorWithValue;
    out.push(String(moved.primaryKey));
    attempt(() => moved.continuePrimaryKey("w", 5));
    const uniqueCursorRequest = byC.openCursor(null, "prevunique");
    const previous = (await settle(uniqueCursorRequest)) as IDBCursor;
    attempt(() => previous.continue("z"));
    attempt(() => previous.continue("y"));
    out.push(await ended(engineWrite));
    engineDb.close();
    await settle(indexedDB.deleteDatabase(engine));
    return out;
  },
  async rectClones({
    DOMRect,
    DOMRectReadOnly,
    structuredClone,
  }: typeof globalThis) {
    const describe = (value: unknown): string =>
      `${Object.prototype.toString.call(value)} ${String(value instanceof DOMRect)} ${JSON.stringify(value)}`;
    return [
      describe(structuredClone(new DOMRect(1, 2, 3, 4))),
      describe(structuredClone(new DOMRectReadOnly(5, 6, -7, 8))),
      describe(structuredClone({ rect: new DOMRect(9) }).rect),
    ];
  },
  async rectErrors({ DOMRectList, document }: typeof globalThis) {
    const caught = (run: Run): string => {
      try {
        run();
        return "no error";
      } catch (error) {
        const { name, message } = error as { name: string; message: string };
        return `${name}: ${message}`;
      }
    };
    const list = document.createElement("div").getClientRects();
    return [
      caught(() => Reflect.construct(DOMRectList, [])),
      caught(() => Reflect.apply(list.item, list, [])),
    ];
  },
  async formControlErrors() {
    const caught = (run: Run): string => {
      try {
        run();
        return "no error";
      } catch (error) {
        const { name, message } = error as { name: string; message: string };
        return `${name}: ${message}`;
      }
    };
    const input = (type: string): HTMLInputElement => {
      const element = document.createElement("input");
      element.type = type;
      return element;
    };
    const form = document.createElement("form");
    const other = document.createElement("form");
    const plain = document.createElement("button");
    plain.type = "button";
    const outsider = document.createElement("button");
    form.append(plain);
    document.body.append(form, other);
    other.append(outsider);
    const spent = input("text");
    caught(() => {
      spent.showPicker();
    });
    const results = [
      caught(() => {
        input("text").valueAsNumber = 1;
      }),
      caught(() => {
        input("number").valueAsNumber = Infinity;
      }),
      caught(() => {
        input("number").valueAsDate = new Date(0);
      }),
      caught(() => {
        input("datetime-local").valueAsDate = new Date(0);
      }),
      caught(() => {
        input("date").valueAsDate = 5 as unknown as Date;
      }),
      caught(() => {
        input("text").stepUp();
      }),
      caught(() => {
        input("number").stepDown();
      }),
      caught(() => {
        const element = input("number");
        element.step = "any";
        element.stepUp();
      }),
      caught(() => {
        input("number").setSelectionRange(0, 1);
      }),
      caught(() => {
        input("email").selectionStart = 1;
      }),
      caught(() => {
        input("color").setRangeText("x");
      }),
      caught(() => {
        input("checkbox").selectionDirection = "forward";
      }),
      caught(() => {
        form.requestSubmit(plain);
      }),
      caught(() => {
        form.requestSubmit(outsider);
      }),
      caught(() => {
        form.requestSubmit(document.createElement("div"));
      }),
      caught(() => new FormData(form, plain)),
      caught(() => new FormData(form, outsider)),
      caught(() => {
        document.createElement("progress").max = NaN;
      }),
      caught(() => {
        document.createElement("meter").min = NaN;
      }),
      caught(() => {
        spent.showPicker();
      }),
      caught(() => {
        const element = input("time");
        element.disabled = true;
        element.showPicker();
      }),
      caught(() => {
        const element = input("text");
        element.readOnly = true;
        element.showPicker();
      }),
      caught(() => {
        const element = input("color");
        element.readOnly = true;
        element.showPicker();
      }),
    ];
    form.remove();
    other.remove();
    return results;
  },
};
