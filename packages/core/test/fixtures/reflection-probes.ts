export const reflectionProbes: Record<string, () => unknown> = {
  reflection() {
    const members =
      "a.charset a.coords a.hreflang a.password a.ping a.rev a.shape a.username div.accessKey div.autocapitalize div.autocorrect div.contentEditable div.draggable div.enterKeyHint div.spellcheck div.translate div.virtualKeyboardPolicy div.writingSuggestions div.elementTiming q.cite col.align col.ch col.chOff col.span col.vAlign col.width del.cite del.dateTime dir.compact embed.align embed.height embed.name embed.src embed.type embed.width font.color font.face font.size frame.frameBorder frame.longDesc frame.marginHeight frame.marginWidth frame.name frame.noResize frame.scrolling frame.src frameset.cols frameset.rows h1.align pre.width marquee.behavior marquee.bgColor marquee.direction marquee.height marquee.hspace marquee.loop marquee.scrollAmount marquee.scrollDelay marquee.trueSpeed marquee.vspace marquee.width menu.compact object.align object.archive object.border object.code object.codeBase object.codeType object.data object.declare object.height object.hspace object.name object.standby object.type object.useMap object.vspace object.width param.valueType tbody.align tbody.ch tbody.chOff tbody.vAlign td.abbr td.align td.axis td.bgColor td.ch td.chOff td.colSpan td.headers td.height td.noWrap td.rowSpan td.scope td.vAlign td.width area.coords area.noHref area.password area.ping area.shape area.username video.disableRemotePlayback video.loading video.preservesPitch body.aLink body.background body.bgColor body.link body.vLink br.clear button.command canvas.content div.align dl.compact form.acceptCharset form.encoding hr.align hr.color hr.noShade hr.size hr.width html.version iframe.align iframe.allowPaymentRequest iframe.credentialless iframe.csp iframe.frameBorder iframe.height iframe.longDesc iframe.marginHeight iframe.marginWidth iframe.scrolling iframe.width img.align img.border img.decoding img.fetchPriority img.height img.hspace img.isMap img.loading img.longDesc img.lowsrc img.sizes img.srcset img.useMap img.vspace img.width input.align input.dirName input.height input.incremental input.size input.useMap input.webkitdirectory input.width legend.align link.as link.charset link.fetchPriority link.hreflang link.imageSizes link.imageSrcset link.integrity link.rev meta.content meta.httpEquiv meta.scheme ol.compact ol.reversed ol.start option.defaultSelected p.align script.async script.charset script.defer script.event script.fetchPriority script.integrity script.noModule select.size source.height source.sizes source.srcset source.width table.align table.bgColor table.border table.cellPadding table.cellSpacing table.frame table.rules table.summary table.width tr.align tr.bgColor tr.ch tr.chOff tr.vAlign caption.align template.htmlFor template.shadowRootClonable template.shadowRootCustomElementRegistry template.shadowRootDelegatesFocus template.shadowRootMode template.shadowRootSerializable template.shadowRootSlotAssignment textarea.cols textarea.dirName textarea.rows textarea.wrap time.dateTime track.default track.kind track.srclang ul.compact video.disablePictureInPicture video.height video.width".split(
        " ",
      );
    const attributeValues = [
      null,
      "",
      "abc",
      "7",
      " 7 ",
      "+7",
      "-3",
      "0",
      "1.9",
      "0x10",
      "2147483647",
      "2147483648",
      "4294967297",
      "-2147483649",
      "AUTO",
      "Lazy",
      "SYNC",
      "High",
      "Send",
      "Manual",
      "OPEN",
      "closed",
      "true",
      "FALSE",
      "plaintext-only",
      "on",
      "off",
      "default",
      "none",
      "yes",
      "words",
      "http://a/b c",
      "/x?y#z",
      "audio",
      "Image",
    ];
    const setValues: Array<unknown> = [
      "",
      "abc",
      " 9 ",
      0,
      -1,
      5,
      2_147_483_647,
      2_147_483_648,
      4_294_967_295,
      -2_147_483_649,
      1.5,
      Number.NaN,
      null,
      true,
      false,
      undefined,
      "AUTO",
    ];
    const show = (value: unknown): unknown =>
      typeof value === "number" && Number.isNaN(value) ? "NaN" : value;
    const out: Record<string, unknown> = {};
    for (const member of members) {
      const [tag = "", property = ""] = member.split(".", 2);
      const create = (): Element => document.createElement(tag);
      const probe = create();
      const initial = Reflect.get(probe, property) as unknown;
      try {
        Reflect.set(
          probe,
          property,
          typeof initial === "boolean"
            ? !initial
            : typeof initial === "number"
              ? 5
              : "true",
        );
      } catch {}
      const attribute = probe.getAttributeNames()[0] ?? null;
      const reads: Array<unknown> = [];
      if (attribute != null)
        for (const value of attributeValues) {
          const element = create();
          if (value != null) element.setAttribute(attribute, value);
          reads.push(show(Reflect.get(element, property)));
        }
      const writes: Array<unknown> = [];
      for (const value of setValues) {
        const element = create();
        try {
          Reflect.set(element, property, value);
          writes.push([
            attribute == null ? null : element.getAttribute(attribute),
            show(Reflect.get(element, property)),
          ]);
        } catch (error) {
          writes.push(`${(error as Error).name}: ${(error as Error).message}`);
        }
      }
      out[member] = { attribute, initial: show(initial), reads, writes };
    }
    return out;
  },
  reflectedSpecials() {
    const doc: Record<string, unknown> = {};
    for (const key of [
      "alinkColor",
      "bgColor",
      "designMode",
      "dir",
      "domain",
      "fgColor",
      "fullscreen",
      "linkColor",
      "vlinkColor",
      "xmlStandalone",
    ])
      doc[key] = Reflect.get(document, key);
    document.body.setAttribute("text", "red");
    doc.fgAfter = document.fgColor;
    Reflect.set(document, "vlinkColor", null);
    doc.vlinkAttribute = document.body.getAttribute("vlink");
    document.body.removeAttribute("text");
    document.body.removeAttribute("vlink");
    document.dir = "RTL";
    doc.dirAfter = [document.dir, document.documentElement.getAttribute("dir")];
    document.dir = "bogus";
    doc.dirBogus = [document.dir, document.documentElement.dir];
    document.documentElement.removeAttribute("dir");
    document.designMode = "ON";
    doc.designOn = document.designMode;
    document.designMode = "x";
    doc.designBogus = document.designMode;
    document.designMode = "off";
    for (const value of ["app.test", "test", "example.com"])
      try {
        Reflect.set(document, "domain", value);
        doc[`domain ${value}`] = Reflect.get(document, "domain");
      } catch (error) {
        doc[`domain ${value}`] =
          `${(error as Error).name}: ${(error as Error).message}`;
      }
    Reflect.set(document, "xmlStandalone", true);
    doc.standalone = Reflect.get(document, "xmlStandalone");
    Reflect.set(document, "xmlStandalone", false);
    const a = document.createElement("a");
    a.href = "http://u:p@h.test/x";
    const anchor: Array<unknown> = [a.username, a.password];
    a.username = "z z";
    a.password = "q@";
    anchor.push(a.href);
    const bare = document.createElement("a");
    bare.username = "x";
    anchor.push(bare.href, bare.getAttribute("href"));
    const mail = document.createElement("a");
    mail.href = "mailto:x@y";
    mail.username = "q";
    anchor.push(mail.href);
    const script = document.createElement("script");
    const asyncs: Array<unknown> = [script.async];
    script.async = false;
    asyncs.push(script.async, script.hasAttribute("async"));
    script.async = true;
    asyncs.push(script.getAttribute("async"));
    script.async = false;
    script.removeAttribute("async");
    asyncs.push(script.async);
    const holder = document.createElement("div");
    holder.innerHTML = "<script></script>";
    asyncs.push((holder.firstChild as HTMLScriptElement).async);
    const div = document.createElement("div");
    document.body.append(div);
    div.innerHTML = "a<b>b</b>c";
    const outer: Array<unknown> = [div.outerText];
    const bold = div.querySelector("b");
    if (bold != null) bold.outerText = "x\ny";
    outer.push(div.innerHTML, div.childNodes.length);
    try {
      document.createElement("i").outerText = "q";
      outer.push("ok");
    } catch (error) {
      outer.push(`${(error as Error).name}: ${(error as Error).message}`);
    }
    div.remove();
    const code = document.createElement("script");
    code.append("a", document.createComment("c"), "b");
    const texts: Array<unknown> = [code.text, code.innerText, code.textContent];
    code.text = "z";
    texts.push(code.childNodes.length);
    const title = document.createElement("title");
    const inner = document.createElement("b");
    inner.append("x");
    title.append("a", inner);
    texts.push(title.text);
    const link = document.createElement("a");
    link.innerHTML = "x<b>y</b>";
    texts.push(link.text);
    link.text = "q";
    texts.push(link.innerHTML);
    const body = document.createElement("body");
    Reflect.set(body, "text", "red");
    texts.push(body.getAttribute("text"), Reflect.get(body, "text"));
    const hyperlink = document.createElement("a");
    hyperlink.href = "/x";
    const drag = [
      document.createElement("img").draggable,
      document.createElement("a").draggable,
      hyperlink.draggable,
    ];
    const parent = document.createElement("div");
    parent.setAttribute("spellcheck", "false");
    parent.setAttribute("translate", "no");
    parent.setAttribute("writingsuggestions", "false");
    const child = document.createElement("span");
    parent.append(child);
    const inherit: Array<unknown> = [
      child.spellcheck,
      child.translate,
      Reflect.get(child, "writingSuggestions"),
    ];
    const form = document.createElement("form");
    form.setAttribute("autocapitalize", "words");
    form.setAttribute("autocorrect", "off");
    const input = document.createElement("input");
    const span = document.createElement("span");
    form.append(input, span);
    inherit.push(
      input.autocapitalize,
      Reflect.get(input, "autocorrect"),
      span.autocapitalize,
      Reflect.get(span, "autocorrect"),
      form.autocapitalize,
    );
    const editable = document.createElement("div");
    editable.contentEditable = "TRUE";
    const editing: Array<unknown> = [
      editable.getAttribute("contenteditable"),
      editable.contentEditable,
    ];
    editable.contentEditable = "inherit";
    editing.push(editable.hasAttribute("contenteditable"));
    const handlers: Array<unknown> = [];
    const listener = (): void => {};
    document.body.onresize = listener;
    handlers.push(
      globalThis.onresize === listener,
      document.body.onresize === listener,
    );
    globalThis.onresize = null;
    handlers.push(document.body.onresize);
    const frameset = document.createElement("frameset");
    Reflect.set(frameset, "onpopstate", listener);
    handlers.push(globalThis.onpopstate === listener);
    globalThis.onpopstate = null;
    Reflect.set(document.body, "onload", "text");
    handlers.push(globalThis.onload);
    const image = document.createElement("img");
    image.setAttribute("width", "40");
    image.style.cssText =
      "display: block; width: 30px; padding: 2px; border: 1px solid";
    const sizes: Array<unknown> = [image.width, image.height];
    document.body.append(image);
    sizes.push(image.width, image.height);
    image.remove();
    const button = document.createElement("input");
    button.type = "image";
    button.setAttribute("width", "12");
    sizes.push(button.width, document.createElement("input").width);
    return {
      doc,
      anchor,
      asyncs,
      outer,
      texts,
      drag,
      inherit,
      editing,
      handlers,
      sizes,
    };
  },
  cssNamedProperties() {
    const box = document.createElement("div");
    document.body.append(box);
    const { style } = box;
    style.color = "red";
    const loose = style as unknown as Record<string, unknown>;
    loose.fooBar = 1;
    const names = Object.getOwnPropertyNames(style);
    const result: Record<string, unknown> = {
      computed: [...getComputedStyle(box)],
      names: names.length,
      head: names.slice(0, 3),
      tail: names.slice(-3),
      hidden: names.filter(
        (name) => Object.getOwnPropertyDescriptor(style, name) == null,
      ),
      keys: Object.keys(style).length,
      color: Object.getOwnPropertyDescriptor(style, "color"),
      dashed: Object.getOwnPropertyDescriptor(style, "background-color"),
      index: Object.getOwnPropertyDescriptor(style, "0"),
      has: [
        "color" in style,
        "Color" in style,
        "fooBaz" in style,
        "-webkit-appearance" in style,
        "float" in style,
        "epubCaptionSide" in style,
        "0" in style,
        "1" in style,
      ],
      reads: [
        loose.fooBaz,
        loose["background-color"],
        loose.fooBar,
        loose.epubCaptionSide,
      ],
    };
    try {
      (getComputedStyle(box) as unknown as Record<string, unknown>).color =
        "blue";
    } catch (error) {
      result.computedSet = `${(error as Error).name}: ${(error as Error).message}`;
    }
    box.remove();
    return result;
  },
};
