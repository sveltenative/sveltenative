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
};
