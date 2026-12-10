const settle = async (): Promise<void> => {
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
};

const byId = (scope: ParentNode, id: string): HTMLElement | null =>
  [...scope.querySelectorAll<HTMLElement>("[id]")].find(
    (element) => element.id === id,
  ) ?? null;

const markup = (node: Element | ShadowRoot): string => {
  const value: unknown = Reflect.get(node, "innerHTML");
  return typeof value === "string" ? value : "";
};

const errorOf = (run: () => unknown): string => {
  try {
    run();
    return "none";
  } catch (error) {
    return error instanceof Error ? `${error.name}: ${error.message}` : "?";
  }
};

const describeNode = (node: EventTarget | null): string => {
  if (node == null) return "null";
  if (node === globalThis) return "window";
  if (node === document) return "document";
  if (node instanceof ShadowRoot) return `#shadow(${describeNode(node.host)})`;
  if (node instanceof Element)
    return node.id === "" ? node.localName : `${node.localName}#${node.id}`;
  if (node instanceof Text) return `"${node.data}"`;
  return String(node);
};

export const shadowHelpers = { settle, byId, markup, errorOf, describeNode };

export const shadowProbes: Record<string, () => unknown> = {
  attaching() {
    const host = document.createElement("div");
    const root = host.attachShadow({
      mode: "open",
      delegatesFocus: true,
      clonable: true,
    });
    const closedHost = document.createElement("x-closed");
    const closed = closedHost.attachShadow({ mode: "closed" });
    return [
      root.mode,
      root.host === host,
      host.shadowRoot === root,
      closedHost.shadowRoot,
      closed.mode,
      root.delegatesFocus,
      root.slotAssignment,
      root.clonable,
      root.serializable,
      root.nodeType,
      root.nodeName,
      root.parentNode,
      root instanceof DocumentFragment,
      root instanceof ShadowRoot,
      Object.prototype.toString.call(root.childNodes.length),
      errorOf(() => host.attachShadow({ mode: "open" })),
      errorOf(() =>
        document.createElement("input").attachShadow({ mode: "open" }),
      ),
      errorOf(() => {
        const div = document.createElement("div");
        const attach: unknown = Reflect.get(div, "attachShadow");
        if (typeof attach === "function")
          Reflect.apply(attach, div, [{ mode: "x" }]);
      }),
      document.createElement("my-element").attachShadow({ mode: "open" }).mode,
    ];
  },
  roots() {
    const host = document.createElement("section");
    const root = host.attachShadow({ mode: "open" });
    const inner = document.createElement("span");
    root.append(inner);
    const out: Array<unknown> = [
      inner.isConnected,
      inner.getRootNode() === root,
      inner.getRootNode({ composed: true }) === host,
    ];
    document.body.append(host);
    out.push(
      inner.isConnected,
      inner.getRootNode() === root,
      inner.getRootNode({ composed: true }) === document,
      host.contains(inner),
      root.contains(inner),
      document.contains(inner),
      inner.parentNode === root,
      inner.parentElement,
      document.querySelector("section span"),
      root.querySelector("span") === inner,
      byId(root, "missing"),
      typeof Reflect.get(root, "getElementById"),
    );
    inner.id = "inner";
    out.push(byId(root, "inner") === inner, byId(document, "inner"));
    host.remove();
    return out;
  },
  async slotting() {
    const host = document.createElement("div");
    host.innerHTML =
      '<p id="one" slot="a">1</p>text<b id="two">2</b><i id="three" slot="missing">3</i>';
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML =
      '<slot name="a" id="sa"></slot><slot id="sd"><em>fallback</em></slot><slot name="a" id="dup"></slot><slot name="z" id="sz"><u>z</u></slot>';
    document.body.append(host);
    const names = (nodes: Array<Node>): Array<string> =>
      nodes.map((node) => describeNode(node));
    const slot = (id: string): HTMLSlotElement => {
      const found = root.querySelector<HTMLSlotElement>(`#${id}`);
      if (found == null) throw new Error(`no slot ${id}`);
      return found;
    };
    const changes: Array<string> = [];
    root.addEventListener("slotchange", (event) => {
      changes.push(describeNode(event.target));
    });
    const out: Array<unknown> = [
      names(slot("sa").assignedNodes()),
      names(slot("sd").assignedNodes()),
      names(slot("sd").assignedElements()),
      names(slot("dup").assignedNodes()),
      names(slot("sz").assignedNodes()),
      names(slot("sz").assignedNodes({ flatten: true })),
      describeNode(host.querySelector("#one")?.assignedSlot ?? null),
      describeNode(host.querySelector("#three")?.assignedSlot ?? null),
    ];
    await settle();
    out.push([...changes]);
    changes.length = 0;
    host.querySelector("#three")?.setAttribute("slot", "z");
    host.querySelector("#one")?.removeAttribute("slot");
    out.push(
      names(slot("sa").assignedNodes()),
      names(slot("sz").assignedNodes()),
    );
    await settle();
    out.push(changes.toSorted((a, b) => a.localeCompare(b)));
    changes.length = 0;
    slot("sa").setAttribute("name", "z");
    out.push(
      names(slot("sa").assignedNodes()),
      names(slot("sz").assignedNodes()),
    );
    await settle();
    out.push(changes.toSorted((a, b) => a.localeCompare(b)));
    const outer = document.createElement("div");
    const outerRoot = outer.attachShadow({ mode: "open" });
    outerRoot.innerHTML = '<div id="inner-host"><slot id="pass"></slot></div>';
    const innerHost = byId(outerRoot, "inner-host");
    const innerRoot = innerHost?.attachShadow({ mode: "closed" });
    if (innerRoot != null) innerRoot.innerHTML = '<slot id="deep"></slot>';
    outer.innerHTML = "<span>light</span>";
    document.body.append(outer);
    const pass = outerRoot.querySelector<HTMLSlotElement>("#pass");
    const deep = innerRoot?.querySelector<HTMLSlotElement>("#deep");
    out.push(
      names(deep?.assignedNodes() ?? []),
      names(deep?.assignedNodes({ flatten: true }) ?? []),
      describeNode(pass?.assignedSlot ?? null),
      describeNode(outer.firstElementChild?.assignedSlot ?? null),
    );
    host.remove();
    outer.remove();
    return out;
  },
  async manualSlots() {
    const host = document.createElement("div");
    host.innerHTML = '<span id="x" slot="a">x</span><span id="y">y</span>';
    const root = host.attachShadow({ mode: "open", slotAssignment: "manual" });
    root.innerHTML =
      '<slot name="a" id="first"></slot><slot id="second"></slot>';
    document.body.append(host);
    const first = root.querySelector<HTMLSlotElement>("#first");
    const second = root.querySelector<HTMLSlotElement>("#second");
    const [x, y] = [...host.children];
    const out: Array<unknown> = [];
    if (first != null && second != null && x != null && y != null) {
      out.push(first.assignedNodes().length, second.assignedNodes().length);
      first.assign(y, x);
      out.push(first.assignedElements().map((element) => element.id));
      second.assign(x);
      out.push(
        first.assignedElements().map((element) => element.id),
        second.assignedElements().map((element) => element.id),
        describeNode(x.assignedSlot),
      );
      const stray = document.createElement("b");
      second.assign(stray, x);
      out.push(second.assignedNodes().length);
      host.append(stray);
      out.push(second.assignedElements().map((element) => element.localName));
    }
    await settle();
    host.remove();
    return out;
  },
  async retargeting() {
    const host = document.createElement("div");
    host.id = "host";
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML =
      '<div id="wrap"><button id="inner">go</button><slot></slot></div>';
    host.innerHTML = '<span id="light">light</span>';
    document.body.append(host);
    const log: Array<string> = [];
    const watch = (
      target: EventTarget,
      label: string,
      isCapture = false,
    ): void => {
      for (const type of ["click", "custom", "plain"])
        target.addEventListener(
          type,
          (event) => {
            log.push(
              `${type} ${label} ${event.eventPhase} ${describeNode(event.target)} [${event
                .composedPath()
                .map((node) => describeNode(node))
                .join(",")}]`,
            );
          },
          isCapture,
        );
    };
    watch(document, "document", true);
    watch(host, "host", true);
    watch(host, "host");
    watch(root, "root");
    const inner = byId(root, "inner");
    if (inner != null) watch(inner, "inner");
    inner?.click();
    inner?.dispatchEvent(
      new CustomEvent("custom", { bubbles: true, composed: false }),
    );
    inner?.dispatchEvent(
      new Event("plain", { bubbles: false, composed: true }),
    );
    const light = host.querySelector("#light");
    light?.dispatchEvent(
      new Event("custom", { bubbles: true, composed: false }),
    );
    const event = new Event("custom", { bubbles: true, composed: true });
    inner?.dispatchEvent(event);
    log.push(
      `after ${describeNode(event.target)} ${event.composedPath().length}`,
    );
    const lightEvent = new Event("custom", { bubbles: true });
    light?.dispatchEvent(lightEvent);
    log.push(`after ${describeNode(lightEvent.target)}`);
    await settle();
    host.remove();
    return log;
  },
  closedPaths() {
    const host = document.createElement("div");
    const root = host.attachShadow({ mode: "closed" });
    const inner = document.createElement("span");
    root.append(inner);
    document.body.append(host);
    const seen: Array<string> = [];
    const record =
      (label: string) =>
      (event: Event): void => {
        seen.push(
          `${label}:${event
            .composedPath()
            .map((node) => describeNode(node))
            .join(",")}`,
        );
      };
    inner.addEventListener("ping", record("inner"));
    root.addEventListener("ping", record("root"));
    document.body.addEventListener("ping", record("body"));
    inner.dispatchEvent(new Event("ping", { bubbles: true, composed: true }));
    host.remove();
    return seen;
  },
  focusing() {
    const host = document.createElement("div");
    host.id = "host";
    const root = host.attachShadow({ mode: "open", delegatesFocus: true });
    root.innerHTML = '<span>label</span><input id="a"><input id="b">';
    const outside = document.createElement("input");
    outside.id = "outside";
    document.body.append(outside, host);
    const log: Array<string> = [];
    for (const type of ["focus", "blur", "focusin", "focusout"]) {
      document.addEventListener(
        type,
        (event) => {
          log.push(
            `${type} doc ${describeNode(event.target)} ${describeNode((event as FocusEvent).relatedTarget)}`,
          );
        },
        { capture: true },
      );
      host.addEventListener(type, (event) => {
        log.push(
          `${type} host ${describeNode(event.target)} ${describeNode((event as FocusEvent).relatedTarget)}`,
        );
      });
    }
    outside.focus();
    host.focus();
    const out: Array<unknown> = [
      describeNode(document.activeElement),
      describeNode(root.activeElement),
      host.matches(":focus"),
      host.matches(":focus-within"),
      byId(root, "a")?.matches(":focus"),
    ];
    byId(root, "b")?.focus();
    out.push(
      describeNode(root.activeElement),
      describeNode(document.activeElement),
    );
    host.focus();
    out.push(describeNode(root.activeElement));
    outside.focus();
    out.push(describeNode(root.activeElement), host.matches(":focus"));
    outside.blur();
    host.remove();
    outside.remove();
    return [out, log];
  },
  styling() {
    const host = document.createElement("div");
    host.className = "host";
    host.innerHTML =
      '<p class="light" slot="s">slotted</p><p class="plain">plain</p>';
    const style = document.createElement("style");
    style.textContent =
      ".host { color: rgb(1, 1, 1); padding-top: 5px !important } .shadow-only { margin-top: 9px } .host::part(label) { margin-left: 7px } .host::part(deep) { margin-right: 4px } .light { width: 50px }";
    document.head.append(style);
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML =
      '<style>:host { padding-top: 1px !important; padding-left: 2px } :host(.host) { padding-right: 3px } ::slotted(p) { width: 20px; height: 6px } .shadow-only { margin-top: 2px } :host-context(body) .ctx { margin-bottom: 8px } span { color: inherit }</style><span class="shadow-only ctx" part="label">x</span><slot name="s"></slot><div id="nested"></div>';
    const nested = byId(root, "nested");
    const nestedRoot = nested?.attachShadow({ mode: "open" });
    if (nestedRoot != null) nestedRoot.innerHTML = '<b part="inner">deep</b>';
    nested?.setAttribute("exportparts", "inner:deep");
    document.body.append(host);
    const computed = (
      element: Element | null | undefined,
      ...properties: Array<string>
    ): Array<string> => {
      if (element == null) return ["missing"];
      const values = getComputedStyle(element);
      return properties.map((name) => values.getPropertyValue(name));
    };
    const out: Array<unknown> = [
      computed(host, "padding-top", "padding-left", "padding-right", "color"),
      computed(
        root.querySelector("span"),
        "margin-top",
        "margin-left",
        "margin-bottom",
        "color",
      ),
      computed(host.querySelector(".light"), "width", "height"),
      computed(host.querySelector(".plain"), "width", "height", "display"),
      computed(nestedRoot?.querySelector("b"), "margin-right"),
      computed(root.querySelector("slot"), "display"),
    ];
    const sheet = new CSSStyleSheet();
    sheet.replaceSync("span { margin-left: 30px; letter-spacing: 3px }");
    root.adoptedStyleSheets = [sheet];
    out.push(
      computed(root.querySelector("span"), "margin-left", "letter-spacing"),
    );
    sheet.insertRule("span { word-spacing: 6px }");
    out.push(
      computed(root.querySelector("span"), "word-spacing"),
      root.styleSheets.length,
      document.styleSheets.length > 0,
    );
    root.adoptedStyleSheets = [];
    out.push(computed(root.querySelector("span"), "letter-spacing"));
    host.remove();
    style.remove();
    return out;
  },
  states() {
    const host = document.createElement("div");
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML =
      "<style>:host(:focus-within) span { margin-top: 3px } span:defined { margin-left: 2px }</style><span>a</span><input>";
    document.body.append(host);
    const span = root.querySelector("span");
    const before = span == null ? "" : getComputedStyle(span).marginTop;
    root.querySelector("input")?.focus();
    const after = span == null ? "" : getComputedStyle(span).marginTop;
    const out = [
      before,
      after,
      span == null ? "" : getComputedStyle(span).marginLeft,
    ];
    host.remove();
    return out;
  },
  html() {
    const host = document.createElement("div");
    const root = host.attachShadow({
      mode: "open",
      serializable: true,
      clonable: true,
      delegatesFocus: true,
    });
    root.innerHTML = "<b>inner</b>";
    host.innerHTML = "<i>light</i>";
    const out: Array<unknown> = [
      markup(host),
      host.getHTML(),
      host.getHTML({ serializableShadowRoots: true }),
      markup(root),
    ];
    const copy = host.cloneNode(false) as HTMLElement;
    out.push(
      copy.shadowRoot == null ? null : markup(copy.shadowRoot),
      copy.childNodes.length,
      copy.shadowRoot?.delegatesFocus,
    );
    const parsed = document.createElement("div");
    parsed.setHTMLUnsafe(
      '<section><template shadowrootmode="open" shadowrootdelegatesfocus><slot></slot><em>shadow</em></template><span>light</span></section><article><template shadowrootmode="closed"><b>closed</b></template></article>',
    );
    const section = parsed.querySelector("section");
    out.push(
      section?.shadowRoot == null ? null : markup(section.shadowRoot),
      section?.shadowRoot?.delegatesFocus,
      section?.shadowRoot?.serializable,
      section == null ? null : markup(section),
      parsed.querySelector("article")?.shadowRoot,
      parsed.querySelector("article")?.childNodes.length,
    );
    const plain = document.createElement("div");
    plain.innerHTML =
      '<section><template shadowrootmode="open"><b>x</b></template></section>';
    out.push(
      plain.querySelector("section")?.shadowRoot ?? null,
      plain.querySelector("template") != null,
    );
    const imported = document.importNode(host, true) as HTMLElement;
    out.push(
      markup(imported),
      imported.shadowRoot == null ? null : markup(imported.shadowRoot),
    );
    return out;
  },
};
