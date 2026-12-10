export const methodProbes: Record<string, () => unknown> = {
  documentNodeMembers() {
    const documentErrors: Array<string> = [];
    const attempt = (run: () => unknown): unknown => {
      try {
        return run();
      } catch (error) {
        const { name, message } = error as Error;
        documentErrors.push(name);
        return `${name}: ${message}`;
      }
    };
    const { doctype } = document;
    const html = document.documentElement;
    const names = (): Array<string> =>
      [...document.childNodes].map((node) => node.nodeName);
    const out: Record<string, unknown> = {
      own: [
        "baseURI",
        "childNodes",
        "firstChild",
        "nodeType",
        "parentNode",
        "textContent",
      ].map((name) => Object.hasOwn(Document.prototype, name)),
      document: [
        document.nodeType,
        document.nodeName,
        document.parentNode,
        document.parentElement,
        document.ownerDocument,
        document.isConnected,
        document.textContent,
        document.nodeValue,
        document.firstChild === doctype,
        document.lastChild === html,
        document.hasChildNodes(),
        document.childNodes.length,
        Object.is(document.childNodes, document.childNodes),
        document.getRootNode() === document,
        document.contains(document.body),
        document.contains(document.createElement("p")),
        document.contains(doctype),
        document.baseURI === location.href,
      ],
      doctype: [
        doctype?.name,
        doctype?.publicId,
        doctype?.systemId,
        doctype?.nodeType,
        doctype?.nodeName,
        doctype?.textContent,
        doctype?.parentNode === document,
        doctype?.nextSibling === html,
        html.previousSibling === doctype,
        html.parentNode === document,
        doctype?.isConnected,
        doctype?.getRootNode() === document,
        Object.prototype.toString.call(doctype),
        Object.getOwnPropertyNames(DocumentType.prototype).toSorted(
          (left, right) => left.localeCompare(right),
        ),
      ],
      positions: [
        document.compareDocumentPosition(document.body),
        document.body.compareDocumentPosition(document),
        doctype?.compareDocumentPosition(html),
        html.compareDocumentPosition(doctype!),
        document.head.compareDocumentPosition(document.body),
        document.body.compareDocumentPosition(document.head),
        document.compareDocumentPosition(document),
        document.body.compareDocumentPosition(document.createElement("p")) & ~6,
      ],
      inserts: [
        attempt(() => document.append("x")),
        attempt(() => document.append(document.createElement("p"))),
        attempt(() => document.append("x", document.createComment("c"))),
        attempt(() => document.prepend(document.createDocumentFragment())),
        attempt(() =>
          Reflect.apply(
            Reflect.get(document, "appendChild") as (
              ...args: Array<unknown>
            ) => unknown,
            document,
            [document.createTextNode("x")],
          ),
        ),
        attempt(() => document.append(document.createAttribute("x"))),
        attempt(() =>
          document.append(
            document.implementation.createDocumentType("x", "", ""),
          ),
        ),
        attempt(() =>
          document.prepend(
            document.implementation.createDocumentType("x", "", ""),
          ),
        ),
      ],
    };
    const before = document.createComment("before");
    const after = document.createComment("after");
    document.prepend(before);
    document.append(after);
    out.added = [
      names(),
      before.parentNode === document,
      before.nextSibling === doctype,
      after.previousSibling === html,
      document.lastChild === after,
      after.compareDocumentPosition(html),
    ];
    const replacement = document.createComment("replacement");
    after.replaceWith(replacement);
    before.remove();
    replacement.remove();
    doctype?.after(document.createComment("between"));
    out.edited = names();
    document.childNodes[1]?.remove();
    out.restored = names();
    out.thrown = documentErrors.length;
    return out;
  },
  nodeMethods() {
    const nodeErrors: Array<string> = [];
    const attempt = (run: () => unknown): unknown => {
      try {
        return run();
      } catch (error) {
        const { name, message } = error as Error;
        nodeErrors.push(name);
        return `${name}: ${message}`;
      }
    };
    const paragraph = document.createElement("p");
    paragraph.append("a", "", "b", document.createElement("i"), "", "c", "d");
    const range = document.createRange();
    range.setStart(paragraph.childNodes[2] as Node, 1);
    range.setEnd(paragraph, 7);
    paragraph.normalize();
    const xml = document.createElementNS("urn:x", "p:thing");
    const child = document.createElementNS("urn:y", "child");
    xml.append(child);
    xml.setAttributeNS("http://www.w3.org/2000/xmlns/", "xmlns:q", "urn:q");
    const other = document.createElement("p");
    other.append("ab", document.createElement("i"), "cd");
    return {
      thrown: nodeErrors.length,
      normalized: [...paragraph.childNodes].map(
        (node) => `${node.nodeName}:${node.nodeValue ?? ""}`,
      ),
      range: [
        range.startContainer === paragraph.firstChild,
        range.startOffset,
        range.endContainer === paragraph,
        range.endOffset,
      ],
      equal: [
        attempt(() =>
          Reflect.apply(
            Reflect.get(Node.prototype, "isEqualNode") as (
              ...args: Array<unknown>
            ) => unknown,
            paragraph,
            [],
          ),
        ),
        paragraph.isEqualNode(null),
        paragraph.isEqualNode(paragraph.cloneNode(true)),
        paragraph.isEqualNode(other),
        document.isEqualNode(document),
        document.doctype?.isEqualNode(
          document.implementation.createDocumentType("html", "", ""),
        ),
        document
          .createElement("a")
          .isEqualNode(
            document.createElementNS("http://www.w3.org/1999/xhtml", "a"),
          ),
        document.createTextNode("x").isEqualNode(document.createComment("x")),
      ],
      names: [xml.prefix, xml.localName, xml.tagName, xml.nodeName],
      lookups: [
        xml.lookupPrefix("urn:x"),
        child.lookupPrefix("urn:q"),
        child.lookupNamespaceURI("q"),
        child.lookupNamespaceURI("p"),
        child.lookupNamespaceURI(null),
        child.lookupNamespaceURI(""),
        child.isDefaultNamespace("urn:y"),
        child.lookupNamespaceURI("xml"),
        child.lookupNamespaceURI("xmlns"),
        document.lookupNamespaceURI(null),
        document.body.lookupNamespaceURI(null),
        document.body.isDefaultNamespace("http://www.w3.org/1999/xhtml"),
        document.body.isDefaultNamespace(""),
        document.doctype?.lookupNamespaceURI(null),
        document.createTextNode("x").lookupNamespaceURI(null),
        document.lookupPrefix("http://www.w3.org/1999/xhtml"),
        attempt(() =>
          Reflect.apply(
            Reflect.get(Node.prototype, "lookupPrefix") as (
              ...args: Array<unknown>
            ) => unknown,
            child,
            [],
          ),
        ),
        attempt(() =>
          Reflect.apply(
            Reflect.get(Node.prototype, "lookupNamespaceURI") as (
              ...args: Array<unknown>
            ) => unknown,
            child,
            [],
          ),
        ),
        attempt(() =>
          Reflect.apply(
            Reflect.get(Node.prototype, "isDefaultNamespace") as (
              ...args: Array<unknown>
            ) => unknown,
            child,
            [],
          ),
        ),
      ],
      serialized: xml.outerHTML,
      baseURI: [paragraph.baseURI, document.createTextNode("").baseURI],
      lengths: [
        Reflect.get(Reflect.get(Node.prototype, "isEqualNode"), "length"),
        Reflect.get(Reflect.get(Node.prototype, "normalize"), "length"),
        Reflect.get(Reflect.get(Node.prototype, "lookupPrefix"), "length"),
      ],
    };
  },
  characterData() {
    const characterErrors: Array<string> = [];
    const attempt = (run: () => unknown): unknown => {
      try {
        return run();
      } catch (error) {
        const { name, message } = error as Error;
        characterErrors.push(name);
        return `${name}: ${message}`;
      }
    };
    const text = document.createTextNode("hello");
    const range = document.createRange();
    range.setStart(text, 1);
    range.setEnd(text, 5);
    text.replaceData(0, 2, "XYZ");
    const out: Array<unknown> = [text.data, range.startOffset, range.endOffset];
    text.deleteData(1, 100);
    out.push(text.data, range.startOffset, range.endOffset);
    Reflect.apply(
      Reflect.get(text, "insertData") as (...args: Array<unknown>) => unknown,
      text,
      [0, null],
    );
    Reflect.apply(
      Reflect.get(text, "appendData") as (...args: Array<unknown>) => unknown,
      text,
      [undefined],
    );
    out.push(
      text.data,
      text.substringData(0, 4_294_967_296),
      text.substringData(1, -1),
    );
    const failures = [
      () => text.substringData(99, 1),
      () => text.substringData(-1, 2),
      () => text.deleteData(99, 1),
      () => text.insertData(99, "x"),
      () => text.replaceData(99, 1, "x"),
      () =>
        Reflect.apply(
          Reflect.get(CharacterData.prototype, "appendData") as (
            ...args: Array<unknown>
          ) => unknown,
          text,
          [],
        ),
      () =>
        Reflect.apply(
          Reflect.get(CharacterData.prototype, "insertData") as (
            ...args: Array<unknown>
          ) => unknown,
          text,
          [1],
        ),
      () =>
        Reflect.apply(
          Reflect.get(CharacterData.prototype, "deleteData") as (
            ...args: Array<unknown>
          ) => unknown,
          text,
          [1],
        ),
      () =>
        Reflect.apply(
          Reflect.get(CharacterData.prototype, "replaceData") as (
            ...args: Array<unknown>
          ) => unknown,
          text,
          [1, 1],
        ),
      () =>
        Reflect.apply(
          Reflect.get(CharacterData.prototype, "substringData") as (
            ...args: Array<unknown>
          ) => unknown,
          text,
          [1],
        ),
    ].map((run) => attempt(run));
    Reflect.set(text, "data", null);
    const comment = document.createComment("note");
    comment.appendData("!");
    return {
      thrown: characterErrors.length,
      out,
      failures,
      cleared: text.data,
      comment: comment.data,
      lengths: [
        Reflect.get(
          Reflect.get(CharacterData.prototype, "substringData"),
          "length",
        ),
        Reflect.get(
          Reflect.get(CharacterData.prototype, "replaceData"),
          "length",
        ),
      ],
    };
  },
  splitText() {
    const splitErrors: Array<string> = [];
    const attempt = (run: () => unknown): unknown => {
      try {
        return run();
      } catch (error) {
        const { name, message } = error as Error;
        splitErrors.push(name);
        return `${name}: ${message}`;
      }
    };
    const paragraph = document.createElement("p");
    paragraph.append("hello", "x");
    const text = paragraph.firstChild as Text;
    const range = document.createRange();
    range.setStart(text, 4);
    range.setEnd(paragraph, 1);
    const created = text.splitText(2);
    const loose = document.createTextNode("ab");
    const tail = loose.splitText(1);
    return [
      splitErrors.length,
      text.data,
      created.data,
      paragraph.childNodes.length,
      range.startContainer === created,
      range.startOffset,
      range.endContainer === paragraph,
      range.endOffset,
      created.previousSibling === text,
      text.wholeText,
      created.wholeText,
      tail.data,
      tail.parentNode,
      loose.data,
      attempt(() => text.splitText(10)),
      attempt(() =>
        Reflect.apply(
          Reflect.get(Text.prototype, "splitText") as (
            ...args: Array<unknown>
          ) => unknown,
          text,
          [],
        ),
      ),
    ];
  },
  attributeNodes() {
    const attributeErrors: Array<string> = [];
    const attempt = (run: () => unknown): unknown => {
      try {
        return run();
      } catch (error) {
        const { name, message } = error as Error;
        attributeErrors.push(name);
        return `${name}: ${message}`;
      }
    };
    const element = document.createElement("div");
    element.setAttributeNS("urn:x", "p:Foo", "1");
    element.setAttributeNS(null, "Bar", "2");
    element.setAttribute("Baz", "3");
    const out: Record<string, unknown> = {
      names: element.getAttributeNames(),
      reads: [
        element.getAttributeNS("urn:x", "Foo"),
        element.getAttributeNS("urn:x", "p:Foo"),
        element.getAttribute("p:Foo"),
        element.getAttribute("p:foo"),
        element.getAttributeNS(null, "Bar"),
        element.getAttribute("bar"),
        element.getAttributeNS("", "baz"),
        element.hasAttributeNS("urn:x", "Foo"),
        element.outerHTML,
      ],
    };
    element.setAttributeNS("urn:x", "q:Foo", "9");
    out.updated = [element.getAttributeNames(), element.getAttribute("p:Foo")];
    element.removeAttributeNS("urn:x", "Foo");
    const node = element.getAttributeNode("BAZ");
    out.node = [
      element.getAttributeNames(),
      node?.name,
      node?.value,
      element.getAttributeNode("nope"),
      element.getAttributeNodeNS(null, "Bar")?.name,
    ];
    const first = document.createAttribute("x");
    first.value = "v";
    const second = document.createAttribute("X");
    second.value = "w";
    const set = [element.setAttributeNode(first)];
    const old = element.setAttributeNode(second);
    out.set = [
      set,
      old === first,
      first.ownerElement,
      first.value,
      element.getAttribute("x"),
      second.ownerElement === element,
      attempt(() => document.createElement("span").setAttributeNode(second)),
      attempt(() => element.removeAttributeNode(first)),
      element.removeAttributeNode(second) === second,
      second.ownerElement,
      element.hasAttribute("x"),
    ];
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.innerHTML = '<use xlink:href="#a" xml:lang="en"/>';
    const use = svg.firstChild as Element;
    const link = use.attributes[0]!;
    out.parsed = [
      link.name,
      link.localName,
      link.prefix,
      link.namespaceURI,
      use.getAttributeNS("http://www.w3.org/1999/xlink", "href"),
      use.getAttribute("xlink:href"),
      use.getAttribute("href"),
    ];
    out.created = [
      ["a b", "a>b", "", "a=b", "A", "1", ":x", "x:"].map((name) =>
        attempt(() => {
          const attribute = document.createAttribute(name);
          return [attribute.name, attribute.localName, attribute.prefix];
        }),
      ),
      (
        [
          ["urn:x", "a:b"],
          [null, "a:b"],
          ["urn:x", "xml:b"],
          ["http://www.w3.org/XML/1998/namespace", "xml:b"],
          ["urn:x", "xmlns"],
          ["http://www.w3.org/2000/xmlns/", "xmlns"],
          ["http://www.w3.org/2000/xmlns/", "x:y"],
          ["urn:x", ":b"],
          ["urn:x", "a:"],
          ["urn:x", ""],
          ["urn:x", "a b"],
          ["urn:x", "a:b:c"],
          ["", "B"],
        ] as Array<[string | null, string]>
      ).map(([namespace, name]) =>
        attempt(() => {
          const attribute = document.createAttributeNS(namespace, name);
          return [
            attribute.name,
            attribute.localName,
            attribute.prefix,
            attribute.namespaceURI,
          ];
        }),
      ),
      [
        () => element.setAttributeNS("urn:x", "a b", "1"),
        () => element.setAttributeNS(null, "a:b", "1"),
        () => element.setAttributeNS("urn:x", "xmlns:x", "1"),
        () => element.setAttributeNS("urn:x", "", "1"),
        () =>
          Reflect.apply(
            Reflect.get(Element.prototype, "setAttributeNS") as (
              ...args: Array<unknown>
            ) => unknown,
            element,
            [],
          ),
        () =>
          Reflect.apply(
            Reflect.get(Element.prototype, "removeAttributeNS") as (
              ...args: Array<unknown>
            ) => unknown,
            element,
            ["x"],
          ),
        () =>
          Reflect.apply(
            Reflect.get(Element.prototype, "getAttributeNodeNS") as (
              ...args: Array<unknown>
            ) => unknown,
            element,
            [],
          ),
        () =>
          Reflect.apply(
            Reflect.get(Element.prototype, "setAttributeNode") as (
              ...args: Array<unknown>
            ) => unknown,
            element,
            [{}],
          ),
      ].map((run) => attempt(run)),
    ];
    const copy = document.createAttributeNS("urn:x", "p:q");
    copy.value = "v";
    const clone = copy.cloneNode() as Attr;
    element.setAttribute("y", "1");
    const live = element.getAttributeNode("y")!;
    out.attr = [
      clone.name,
      clone.namespaceURI,
      clone.prefix,
      clone.value,
      copy.isEqualNode(clone),
      Object.getPrototypeOf(Attr.prototype) === Node.prototype,
      Object.getOwnPropertyNames(Attr.prototype).toSorted((left, right) =>
        left.localeCompare(right),
      ),
      live.nodeType,
      live.nodeName,
      live.nodeValue,
      live.textContent,
      live.childNodes.length,
      live.parentNode,
      live.isConnected,
      live.getRootNode() === live,
      live.ownerDocument === document,
      live.compareDocumentPosition(element),
      element.compareDocumentPosition(live),
      element.getAttributeNode("y") === live,
      attempt(() =>
        Reflect.apply(
          Reflect.get(live, "appendChild") as (
            ...args: Array<unknown>
          ) => unknown,
          live,
          [document.createTextNode("x")],
        ),
      ),
      Object.prototype.toString.call(live),
    ];
    live.textContent = "changed";
    out.written = element.getAttribute("y");
    out.thrown = attributeErrors.length;
    return out;
  },
};
