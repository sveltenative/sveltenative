export const styleMapProbes: Record<string, () => unknown> = {
  computedStyleMap() {
    const box = document.createElement("div");
    box.style.cssText = "width: 40px; opacity: 0.5; display: flex";
    document.body.append(box);
    const map = box.computedStyleMap();
    const result = {
      isCached: map === box.computedStyleMap(),
      type: Object.prototype.toString.call(map),
      isReadOnly: "set" in map,
      width: String(map.get("width")),
      opacity: String(map.get("opacity")),
      display: String(map.get("display")),
      hasColor: map.has("color"),
      isLarge: map.size > 100,
    };
    box.style.width = "60px";
    result.width += ` ${String(map.get("width"))}`;
    box.remove();
    return result;
  },
  styleMapInterfaces() {
    const names = [
      "StylePropertyMapReadOnly",
      "StylePropertyMap",
      "CSSStyleValue",
      "CSSNumericValue",
      "CSSUnitValue",
      "CSSNumericArray",
      "CSSMathValue",
      "CSSMathSum",
      "CSSMathProduct",
      "CSSMathNegate",
      "CSSMathInvert",
      "CSSMathMin",
      "CSSMathMax",
      "CSSMathClamp",
      "CSSKeywordValue",
      "CSSUnparsedValue",
      "CSSVariableReferenceValue",
      "CSSImageValue",
      "CSSPositionValue",
      "CSSTransformValue",
      "CSSTransformComponent",
      "CSSTranslate",
      "CSSRotate",
      "CSSScale",
      "CSSSkew",
      "CSSSkewX",
      "CSSSkewY",
      "CSSPerspective",
      "CSSMatrixComponent",
    ];
    const shape = (target: object): Array<string> =>
      Reflect.ownKeys(target)
        .filter((key) => key !== "prototype")
        .map((key) => {
          const descriptor = Object.getOwnPropertyDescriptor(target, key);
          const value: unknown = descriptor?.value;
          const kind =
            typeof value === "function"
              ? `fn${(value as () => void).length}`
              : descriptor?.get == null
                ? typeof value
                : `${descriptor.get.length}g${descriptor.set == null ? "" : "s"}`;
          const flags = `${descriptor?.writable === true ? "W" : ""}${descriptor?.enumerable === true ? "E" : ""}${descriptor?.configurable === true ? "C" : ""}`;
          return `${String(key)}:${kind}:${flags}`;
        })
        .sort();
    return names.map((name) => {
      const type = Reflect.get(globalThis, name) as new (
        ...args: Array<unknown>
      ) => object;
      let construct = "ok";
      try {
        Reflect.construct(type, []);
      } catch (error) {
        construct = `${(error as Error).name}: ${(error as Error).message}`;
      }
      return {
        name,
        parent: (Object.getPrototypeOf(type) as { name: string }).name,
        statics: shape(type),
        members: shape(type.prototype as object),
        tag: Object.prototype.toString.call(type.prototype),
        construct,
      };
    });
  },
  styleMapElements() {
    const attempt = (run: () => unknown): string => {
      try {
        return String(run());
      } catch (error) {
        return `${(error as Error).name}: ${(error as Error).message}`;
      }
    };
    const describe = (target: object): Array<unknown> => {
      const descriptor = Object.getOwnPropertyDescriptor(
        target,
        "attributeStyleMap",
      );
      return descriptor == null
        ? ["none"]
        : [
            descriptor.get?.name,
            descriptor.get?.length,
            descriptor.set === undefined,
            descriptor.enumerable,
            descriptor.configurable,
          ];
    };
    const div = document.createElement("div");
    const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    const mi = document.createElementNS(
      "http://www.w3.org/1998/Math/MathML",
      "mi",
    );
    const getter = (type: object): (() => unknown) =>
      Reflect.get(
        Object.getOwnPropertyDescriptor(type, "attributeStyleMap") ?? {},
        "get",
      ) as () => unknown;
    const html = getter(HTMLElement.prototype);
    const svg = getter(SVGElement.prototype);
    const map = div.attributeStyleMap;
    rect.attributeStyleMap.set("fill-opacity", CSS.number(0.5));
    mi.attributeStyleMap.set("math-depth", CSS.number(2));
    const reused = document.createElement("div");
    reused.setAttribute("style", "width: 1px");
    const kept = reused.attributeStyleMap;
    reused.removeAttribute("style");
    const sizeAfterRemoval = kept.size;
    kept.set("height", "2px");
    return {
      html: describe(HTMLElement.prototype),
      svg: describe(SVGElement.prototype),
      mathml: describe(MathMLElement.prototype),
      element: describe(Element.prototype),
      same: map === div.attributeStyleMap,
      tag: Object.prototype.toString.call(map),
      own: Reflect.ownKeys(map).map(String),
      isMap: map instanceof StylePropertyMap,
      wrongThis: attempt(() => Reflect.apply(html, {}, [])),
      htmlOnSvg: attempt(() => Reflect.apply(html, rect, [])),
      svgOnHtml: attempt(() => Reflect.apply(svg, div, [])),
      rect: rect.getAttribute("style"),
      mi: mi.getAttribute("style"),
      sizeAfterRemoval,
      sameAfterRemoval: kept === reused.attributeStyleMap,
      rewritten: reused.getAttribute("style"),
      bare: div.hasAttribute("style"),
    };
  },
  styleMapReads() {
    const CSSPositionValue = Reflect.get(
      globalThis,
      "CSSPositionValue",
    ) as new (...args: Array<unknown>) => {
      x: CSSNumericValue;
      y: CSSNumericValue;
    };
    const show = (value: unknown): unknown => {
      if (value === undefined) return "undefined";
      if (Array.isArray(value)) return value.map((item) => show(item));
      if (typeof value !== "object" || value == null) return value;
      const type = (value as { constructor: { name: string } }).constructor
        .name;
      const text = String(value);
      if (value instanceof CSSUnitValue)
        return `${type} ${value.value} ${value.unit}`;
      if (value instanceof CSSUnparsedValue)
        return [
          type,
          text,
          [...value].map((item) =>
            typeof item === "string"
              ? item
              : `var ${item.variable} ${item.fallback == null ? "null" : JSON.stringify([...item.fallback].map(String))}`,
          ),
        ];
      if (value instanceof CSSTransformValue)
        return [
          type,
          text,
          value.is2D,
          [...value].map(
            (item) =>
              `${(item as { constructor: { name: string } }).constructor.name} ${String(item.is2D)}`,
          ),
        ];
      if (value instanceof CSSPositionValue)
        return [type, text, show(value.x), show(value.y)];
      if (value instanceof CSSMathValue) return [type, text, value.operator];
      return `${type} ${text}`;
    };
    const cases: Array<[string, string]> = [
      ["width", "10px"],
      ["width", "0"],
      ["width", "50%"],
      ["width", "1.5em"],
      ["width", "AUTO"],
      ["width", "inherit"],
      ["width", "calc(1px + 1px)"],
      ["width", "calc(1in)"],
      ["width", "calc(100% - 10px - 5px)"],
      ["width", "calc(1px + 2em)"],
      ["width", "min(1px, 2em)"],
      ["width", "max(1px, 2px)"],
      ["width", "calc((1px + 2em) * 2)"],
      ["width", "calc(1px - -2em)"],
      ["width", "calc(pi * 1px)"],
      ["width", "clamp(1px, 2em, 3px)"],
      ["width", "calc(2 * min(1px, 2em))"],
      ["width", "calc(-5px)"],
      ["transition-duration", "calc(1ms)"],
      ["transition-duration", "1500ms"],
      ["width", "calc(var(--a) + 1px)"],
      ["width", "var(--a, 10px)"],
      ["width", "var(--a,)"],
      ["width", "var(--a, )"],
      ["width", "var( --a )"],
      ["height", "1e3px"],
      ["opacity", "0.5"],
      ["opacity", "50%"],
      ["z-index", "5"],
      ["line-height", "1.5"],
      ["display", "BLOCK"],
      ["color", "red"],
      ["color", "currentcolor"],
      ["--x", "  a  ,  b  "],
      ["--x", "a/**/b"],
      ["--x", "'q'"],
      ["--x", "foo(1, 2)"],
      ["transform", "translateX(5px)"],
      ["transform", "translate(0)"],
      ["transform", "scale(2) rotate(0)"],
      ["transform", "scale(50%)"],
      ["transform", "scaleX(2) scaleZ(4)"],
      ["transform", "skew(10deg)"],
      ["transform", "skewX(1deg) skewY(2deg)"],
      ["transform", "rotateZ(5deg)"],
      ["transform", "rotateX(1deg) rotateY(2deg)"],
      ["transform", "rotate3d(1, 2, 3, 4deg)"],
      ["transform", "translateZ(3px)"],
      ["transform", "translate3d(1px, 2%, 3px)"],
      ["transform", "perspective(5px)"],
      ["transform", "matrix(1, 2, 3, 4, 5, 6)"],
      ["transform", "none"],
      ["background-image", "url(a.png)"],
      ["background-image", "url( 'a b.png' )"],
      ["background-image", "url(a.png), none"],
      ["transition-duration", "1s, 2s"],
      ["transition-property", "opacity, transform"],
      ["transition-property", "none"],
      ["rotate", "10deg"],
      ["will-change", "transform"],
      ["object-position", "left top"],
      ["object-position", "center"],
      ["object-position", "10px"],
      ["object-position", "right 10px bottom 5px"],
    ];
    return cases.map(([name, text]) => {
      const element = document.createElement("div");
      element.setAttribute("style", `${name}: ${text}`);
      const map = element.attributeStyleMap;
      return [name, text, show(map.get(name)), show(map.getAll(name))];
    });
  },
  styleMapLookups() {
    const attempt = (run: () => unknown): string => {
      try {
        const value = run();
        return value === undefined ? "undefined" : String(value);
      } catch (error) {
        return `${(error as Error).name}: ${(error as Error).message}`;
      }
    };
    const element = document.createElement("div");
    element.setAttribute(
      "style",
      "width: 2px; --x: b; opacity: 0.5; -webkit-bogus: 1px",
    );
    const map = element.attributeStyleMap;
    const call = (method: string, ...args: Array<unknown>): string =>
      attempt(() =>
        Reflect.apply(
          Reflect.get(map, method) as (...rest: Array<unknown>) => unknown,
          map,
          args,
        ),
      );
    const names = [
      "width",
      "WIDTH",
      "bogus",
      "",
      "-",
      "--",
      "--*",
      "--x",
      "--X",
      "height",
      "-webkit-opacity",
      "word-wrap",
    ];
    const readOnly = StylePropertyMapReadOnly.prototype;
    return {
      reads: names.map((name) => [
        name,
        call("get", name),
        call("getAll", name),
        call("has", name),
      ]),
      missing: [
        "get",
        "getAll",
        "has",
        "forEach",
        "set",
        "append",
        "delete",
      ].map((method) => call(method)),
      forEach: call("forEach", 5),
      brand: [
        attempt(() =>
          Reflect.apply(Reflect.get(readOnly, "get") as () => unknown, {}, [
            "width",
          ]),
        ),
        attempt(() => Reflect.get(readOnly, "size", {})),
        attempt(() =>
          Reflect.apply(
            Reflect.get(StylePropertyMap.prototype, "clear"),
            {},
            [],
          ),
        ),
      ],
      sameList: [map.getAll("width")].includes(map.getAll("width")),
      sameValue: [map.get("width")].includes(map.get("width")),
    };
  },
  styleMapIteration() {
    const element = document.createElement("div");
    element.setAttribute(
      "style",
      "width: 1px; --b: 2; height: 3px; --a: 1; opacity: 0.5; transition-duration: 1s, 2s; bogus: 1px",
    );
    const map = element.attributeStyleMap;
    const seen: Array<unknown> = [];
    map.forEach(function (this: unknown, values, key, owner) {
      seen.push([key, values.map(String), owner === map, String(this)]);
    }, "context");
    const entries = map.entries();
    const prototype = Object.getPrototypeOf(entries) as object;
    const first = entries.next();
    const snapshot = map.keys();
    map.set("color", "red");
    const afterSet = [...snapshot];
    const exhausted = map.values();
    seen.push([...exhausted].length);
    const done = exhausted.next();
    let next = "ok";
    try {
      Reflect.apply(Reflect.get(prototype, "next") as () => unknown, {}, []);
    } catch (error) {
      next = (error as Error).message;
    }
    return {
      size: map.size,
      keys: [...map.keys()],
      values: [...map.values()].map((values) => [...values].map(String)),
      entries: [...map].map(([key, values]) => [
        key,
        Array.isArray(values),
        [...values].map(String),
      ]),
      iterator: map[Symbol.iterator] === map.entries,
      seen,
      tag: Object.prototype.toString.call(entries),
      prototype: Reflect.ownKeys(prototype).map(String),
      nextShape: Object.getOwnPropertyDescriptor(prototype, "next")?.enumerable,
      iteratorPrototype:
        Object.getPrototypeOf(prototype) ===
        Object.getPrototypeOf(Object.getPrototypeOf([][Symbol.iterator]())),
      first: [Object.keys(first), first.done, String(first.value?.[0])],
      afterSet,
      done: [Object.keys(done), done.done, done.value],
      next,
    };
  },
  styleMapSet() {
    const CSSPositionValue = Reflect.get(
      globalThis,
      "CSSPositionValue",
    ) as new (...args: Array<unknown>) => {
      x: CSSNumericValue;
      y: CSSNumericValue;
    };
    const attempt = (run: () => unknown): string => {
      try {
        run();
        return "ok";
      } catch (error) {
        return `${(error as Error).name}: ${(error as Error).message}`;
      }
    };
    const G = globalThis as unknown as Record<
      | "CSSMathSum"
      | "CSSMathProduct"
      | "CSSMathNegate"
      | "CSSMathInvert"
      | "CSSMathMin"
      | "CSSMathMax"
      | "CSSMathClamp",
      new (...args: Array<unknown>) => CSSStyleValue
    >;
    const px = (value: number): CSSUnitValue => CSS.px(value);
    const cases: Array<[string, () => Array<unknown>]> = [
      ["width", () => ["10px"]],
      ["width", () => ["  10px  "]],
      ["width", () => [px(10)]],
      ["width", () => [new CSSKeywordValue("auto")]],
      ["width", () => [new CSSKeywordValue("AUTO")]],
      ["width", () => [new CSSKeywordValue("bogus")]],
      ["width", () => ["red"]],
      ["width", () => [CSS.s(1)]],
      ["width", () => [CSS.number(5)]],
      ["width", () => [CSS.number(0)]],
      ["width", () => ["0"]],
      ["width", () => [CSS.percent(5)]],
      ["width", () => ["10px", "20px"]],
      ["width", () => []],
      ["width", () => [5]],
      ["width", () => [null]],
      ["width", () => [{}]],
      ["width", () => ["10px !important"]],
      ["width", () => [""]],
      ["width", () => ["calc(1px+2px)"]],
      ["width", () => ["1px, 2px"]],
      ["width", () => [px(-5)]],
      ["width", () => [CSS.percent(-1)]],
      ["width", () => ["calc(1px + 1px)"]],
      ["width", () => ["max(1px, 2px)"]],
      ["width", () => ["calc(1px*2em/1em)"]],
      ["width", () => ["calc(1px + 2px * 2em / 1em)"]],
      ["width", () => ["calc(min(1em,2px)*2)"]],
      ["width", () => ["calc(1px + 2em)"]],
      ["width", () => ["calc(100% - 10px - 5px)"]],
      ["width", () => ["calc(-5px)"]],
      ["width", () => ["calc((1px + 2em) * 2)"]],
      ["width", () => ["min(1px, 2em)"]],
      ["width", () => [new G.CSSMathMax(px(1), px(2))]],
      ["width", () => [new G.CSSMathSum(px(1), CSS.em(1), px(2))]],
      ["width", () => [new G.CSSMathSum(px(1), px(2))]],
      ["width", () => [new G.CSSMathProduct(px(1), 2)]],
      ["width", () => [new G.CSSMathProduct(px(2), new G.CSSMathInvert(4))]],
      ["width", () => [new G.CSSMathProduct(2, 3, px(1))]],
      ["width", () => [new G.CSSMathProduct(px(1), 2, 3)]],
      [
        "width",
        () => [new G.CSSMathSum(px(1), new G.CSSMathProduct(px(2), 3))],
      ],
      [
        "width",
        () => [new G.CSSMathSum(px(1), new G.CSSMathMin(px(2), CSS.em(3)))],
      ],
      [
        "width",
        () => [new G.CSSMathMax(px(1), new G.CSSMathSum(px(1), CSS.em(1)))],
      ],
      ["width", () => [new G.CSSMathNegate(px(-1))]],
      [
        "width",
        () => [new G.CSSMathNegate(new G.CSSMathSum(px(1), CSS.em(1)))],
      ],
      [
        "width",
        () => [
          new G.CSSMathSum(
            px(1),
            new G.CSSMathNegate(new G.CSSMathSum(px(1), CSS.em(1))),
          ),
        ],
      ],
      ["width", () => [new G.CSSMathInvert(new G.CSSMathInvert(px(1)))]],
      ["width", () => [new G.CSSMathSum(px(1))]],
      ["width", () => [new G.CSSMathSum(new CSSUnitValue(1, "in"), px(1))]],
      ["width", () => [new G.CSSMathMin(new CSSUnitValue(1, "in"), px(1))]],
      ["width", () => [new G.CSSMathMin(CSS.em(1), CSS.em(2))]],
      ["width", () => [new G.CSSMathClamp(px(1), px(5), px(3))]],
      ["width", () => [new G.CSSMathClamp(px(1), CSS.em(2), px(3))]],
      ["width", () => [new G.CSSMathSum(CSS.percent(1), CSS.percent(2))]],
      ["width", () => [new G.CSSMathSum(px(-1), CSS.em(1))]],
      [
        "width",
        () => [new G.CSSMathSum(px(1), new G.CSSMathNegate(CSS.em(2)))],
      ],
      ["width", () => [px(1).add(CSS.percent(2))]],
      ["width", () => [new G.CSSMathProduct(px(1), px(1))]],
      [
        "width",
        () => [new CSSUnparsedValue([new CSSVariableReferenceValue("--a")])],
      ],
      ["width", () => [CSSStyleValue.parse("width", "1px")]],
      ["opacity", () => [CSS.number(0.5)]],
      ["opacity", () => [CSS.number(-1)]],
      ["opacity", () => [CSS.number(2)]],
      ["opacity", () => [CSS.percent(50)]],
      ["opacity", () => [px(1)]],
      ["opacity", () => ["0.25"]],
      ["-webkit-opacity", () => ["0.5"]],
      ["z-index", () => [CSS.number(2.5)]],
      ["z-index", () => [CSS.number(-2)]],
      ["z-index", () => ["2.5"]],
      ["font-weight", () => [CSS.number(2000)]],
      ["font-weight", () => [CSS.number(0.5)]],
      ["font-weight", () => [CSS.number(700)]],
      ["flex-grow", () => [CSS.number(-1)]],
      ["order", () => [CSS.number(1.5)]],
      ["line-height", () => [CSS.number(-1)]],
      ["line-height", () => [px(-1)]],
      ["margin-left", () => [px(-5)]],
      ["width", () => [px(1e-7)]],
      ["width", () => [px(1e21)]],
      ["width", () => [px(1_234_567)]],
      ["width", () => [px(0.1 + 0.2)]],
      ["width", () => [px(123.4567)]],
      ["width", () => [px(-0)]],
      ["width", () => [CSS.Q(1)]],
      ["display", () => ["flex"]],
      ["display", () => [new CSSKeywordValue("flex")]],
      ["display", () => [new CSSKeywordValue("inherit")]],
      ["display", () => ["inherit", "inherit"]],
      ["Width", () => ["10px"]],
      ["bogus", () => ["10px"]],
      ["", () => ["1"]],
      ["color", () => ["red"]],
      ["color", () => [new CSSKeywordValue("red")]],
      ["color", () => [new CSSKeywordValue("currentcolor")]],
      ["animation-name", () => [new CSSKeywordValue("Foo")]],
      ["--x", () => ["  a  "]],
      ["--x", () => [px(3)]],
      ["--x", () => [new CSSKeywordValue("foo")]],
      ["--x", () => [new CSSUnparsedValue(["a", "b"])]],
      [
        "--x",
        () => [
          new CSSUnparsedValue([
            "a ",
            new CSSVariableReferenceValue("--y"),
            " b",
          ]),
        ],
      ],
      ["--x", () => ["a", "b"]],
      ["margin", () => ["1px 2px"]],
      ["margin", () => [px(3)]],
      ["margin", () => [new CSSKeywordValue("inherit")]],
      ["margin", () => [new CSSUnparsedValue(["1px"])]],
      ["margin", () => [CSSStyleValue.parse("margin", "1px 2px")]],
      ["margin", () => [CSSStyleValue.parse("padding", "1px 2px")]],
      ["transition-duration", () => ["1s, 2s"]],
      ["transition-duration", () => [CSS.s(1), CSS.s(2)]],
      ["transition-duration", () => ["1s", "2s"]],
      ["transition-duration", () => ["inherit", "1s"]],
      ["transition-duration", () => [CSS.ms(5)]],
      [
        "transform",
        () => [new CSSTransformValue([new CSSTranslate(px(1), px(2))])],
      ],
      ["transform", () => ["rotate(10deg)"]],
      [
        "transform",
        () => [
          new CSSTransformValue([
            new CSSRotate(CSS.deg(10)),
            new CSSScale(2, 3),
            new CSSSkew(CSS.deg(1), CSS.deg(0)),
            new CSSSkewX(CSS.deg(2)),
            new CSSPerspective(px(5)),
            new CSSTranslate(px(1), CSS.percent(2), px(3)),
          ]),
        ],
      ],
      ["transform", () => [px(1)]],
      ["background-image", () => ["url(a.png)"]],
      ["object-position", () => [new CSSPositionValue(px(1), CSS.percent(2))]],
      ["object-position", () => [px(1)]],
    ];
    return cases.map(([name, values]) => {
      const element = document.createElement("div");
      let result = "ok";
      let args: Array<unknown> = [];
      try {
        args = values();
      } catch (error) {
        result = `build ${(error as Error).message}`;
      }
      if (result === "ok")
        result = attempt(() =>
          element.attributeStyleMap.set(name, ...(args as Array<string>)),
        );
      return [name, result, element.getAttribute("style")];
    });
  },
  styleMapMutations() {
    const attempt = (run: () => unknown): string => {
      try {
        run();
        return "ok";
      } catch (error) {
        return `${(error as Error).name}: ${(error as Error).message}`;
      }
    };
    const fresh = (style: string | null): HTMLElement => {
      const element = document.createElement("div");
      if (style != null) element.setAttribute("style", style);
      return element;
    };
    const appends: Array<[string, string, Array<unknown>]> = [
      ["transition-duration: 5s", "transition-duration", ["1s"]],
      ["transition-duration: 5s", "transition-duration", [CSS.s(3)]],
      ["transition-duration: 5s", "transition-duration", ["1s, 2s"]],
      ["transition-duration: 5s", "transition-duration", []],
      ["transition-duration: 5s", "transition-duration", [CSS.px(1)]],
      ["transition-duration: 5s", "transition-duration", ["red"]],
      ["transition-duration: 5s", "transition-duration", ["inherit"]],
      ["transition-duration: 5s", "transition-duration", ["var(--a)"]],
      ["transition-duration: inherit", "transition-duration", ["1s"]],
      ["transition-duration: var(--a)", "transition-duration", ["1s"]],
      ["width: 1px", "transition-duration", ["1s"]],
      ["width: 1px", "width", ["10px"]],
      ["width: 1px", "--x", ["a"]],
      ["width: 1px", "bogus", ["a"]],
      ["width: 1px", "margin", ["1px"]],
      ["width: 1px", "transition-property", ["opacity"]],
      ["width: 1px", "background-image", ["url(a.png)"]],
      ["transition-duration: 1s !important", "transition-duration", ["2s"]],
    ];
    const deletes = [
      "width",
      "WIDTH",
      "--x",
      "--X",
      "bogus",
      "",
      "-webkit-opacity",
      "transition-duration",
    ];
    const important = fresh("width: 1px !important; height: 2px");
    important.attributeStyleMap.set("width", "3px");
    const last = fresh("width: 1px");
    last.attributeStyleMap.delete("width");
    const bare = fresh(null);
    bare.attributeStyleMap.delete("width");
    const cleared = fresh("width: 2px; --x: b");
    cleared.attributeStyleMap.clear();
    const clearedBare = fresh(null);
    clearedBare.attributeStyleMap.clear();
    const failed = fresh("width: 1px");
    attempt(() => failed.attributeStyleMap.set("width", "red"));
    return {
      appends: appends.map(([style, name, values]) => {
        const element = fresh(style);
        const result = attempt(() =>
          element.attributeStyleMap.append(name, ...(values as Array<string>)),
        );
        return [style, name, result, element.getAttribute("style")];
      }),
      deletes: deletes.map((name) => {
        const element = fresh(
          "width: 2px; --x: b; opacity: 1; transition-duration: 1s",
        );
        const result = attempt(() => element.attributeStyleMap.delete(name));
        return [name, result, element.getAttribute("style")];
      }),
      important: important.getAttribute("style"),
      last: [last.getAttribute("style"), last.hasAttribute("style")],
      bare: bare.hasAttribute("style"),
      cleared: [cleared.getAttribute("style"), cleared.attributeStyleMap.size],
      clearedBare: clearedBare.hasAttribute("style"),
      failed: failed.getAttribute("style"),
    };
  },
  styleMapParse() {
    const attempt = (run: () => unknown): string => {
      try {
        const value = run();
        const show = (item: unknown): string =>
          `${(item as { constructor: { name: string } }).constructor.name} ${String(item)}`;
        return Array.isArray(value)
          ? value.map((item) => show(item)).join(" | ")
          : show(value);
      } catch (error) {
        return `${(error as Error).name}: ${(error as Error).message}`;
      }
    };
    const parse = (...args: Array<unknown>): unknown =>
      Reflect.apply(
        Reflect.get(CSSStyleValue, "parse") as () => unknown,
        CSSStyleValue,
        args,
      );
    const parseAll = (...args: Array<unknown>): unknown =>
      Reflect.apply(
        Reflect.get(CSSStyleValue, "parseAll") as () => unknown,
        CSSStyleValue,
        args,
      );
    const numeric = (...args: Array<unknown>): unknown =>
      Reflect.apply(
        Reflect.get(CSSNumericValue, "parse") as () => unknown,
        CSSNumericValue,
        args,
      );
    return {
      parse: [
        ["width", "10px"],
        ["WIDTH", "red"],
        ["-webkit-opacity", "0.5"],
        ["-webkit-opacity", "red"],
        ["width", ""],
        ["width", "1px, 2px"],
        ["--x", ""],
        ["--x", " a "],
        ["bogus", "1px"],
        ["margin", "1px 2px"],
        ["margin", "var(--a)"],
        ["color", "red"],
        ["transition-duration", "1s, 2s"],
        ["transform", "translate(1px, 2px)"],
      ].map(([name, text]) => [
        attempt(() => parse(name, text)),
        attempt(() => parseAll(name, text)),
      ]),
      missing: [attempt(() => parse("width")), attempt(() => parseAll())],
      numeric: [
        "calc(2 * 3px)",
        "min(1px, 2em)",
        "  5  ",
        "12.5deg",
        "calc(1px + 2em)",
        "1px 2px",
        "red",
      ].map((text) => attempt(() => numeric(text))),
    };
  },
  styleMapNumeric() {
    const attempt = (run: () => unknown): unknown => {
      try {
        const value = run();
        return typeof value === "object" && value != null
          ? `${(value as { constructor: { name: string } }).constructor.name} ${String(value)}`
          : value;
      } catch (error) {
        return `${(error as Error).name}: ${(error as Error).message}`;
      }
    };
    const G = globalThis as unknown as Record<
      | "CSSMathSum"
      | "CSSMathProduct"
      | "CSSMathNegate"
      | "CSSMathInvert"
      | "CSSMathMin"
      | "CSSMathMax"
      | "CSSMathClamp",
      new (...args: Array<unknown>) => CSSNumericValue
    >;
    const px = (value: number): CSSUnitValue => CSS.px(value);
    const sum = new G.CSSMathSum(px(1), CSS.em(2)) as CSSMathSum;
    return {
      strings: [
        () => sum,
        () => new G.CSSMathNegate(px(1)),
        () => new G.CSSMathNegate(sum),
        () => new G.CSSMathInvert(px(2)),
        () => new G.CSSMathProduct(sum, 2),
        () => new G.CSSMathProduct(px(1), sum),
        () => new G.CSSMathMax(px(1), sum),
        () => new G.CSSMathSum(px(1), new G.CSSMathNegate(CSS.em(1))),
        () => new G.CSSMathProduct(px(1), new G.CSSMathInvert(CSS.em(1))),
        () => new G.CSSMathSum(sum, px(3)),
        () => new G.CSSMathClamp(px(1), CSS.em(2), px(3)),
        () => new G.CSSMathSum(),
        () => new G.CSSMathMin(),
        () => new G.CSSMathSum(px(1), CSS.s(1)),
        () => new G.CSSMathSum(px(1), "a"),
        () => new G.CSSMathNegate(),
        () => new G.CSSMathClamp(px(1), px(2)),
      ].map((run) => attempt(run)),
      arithmetic: [
        () => px(1).add(px(2)),
        () => px(1).add(CSS.em(2)),
        () => sum.add(px(3)),
        () => px(1).add(CSS.s(1)),
        () => px(1).add(NaN),
        () => px(1).sub(CSS.em(3)),
        () => px(2).mul(3, 4),
        () => px(2).mul(px(3)),
        () => px(6).div(3),
        () => px(6).div(0),
        () => px(6).div(px(2)),
        () => px(1).min(px(3)),
        () => px(1).max(CSS.em(3)),
        () => px(1).add(CSS.percent(2)).type(),
        () => px(1).mul(px(1)).type(),
        () => new G.CSSMathInvert(CSS.s(1)).type(),
        () => CSS.fr(1).type(),
        () => CSS.number(1).type(),
        () => px(1).equals(px(1), px(1)),
        () => px(1).equals(CSS.em(1)),
        () => sum.equals(new G.CSSMathSum(px(1), CSS.em(2))),
        () => new G.CSSMathSum(px(1), new CSSUnitValue(1, "in")).to("px"),
        () => CSS.ms(1500).to("s"),
        () => px(1).to("em"),
        () => px(1).to("bogus"),
        () => px(1).toSum("bogus"),
        () => new G.CSSMathSum(px(4), CSS.em(2)).toSum(),
        () =>
          new G.CSSMathSum(px(4), CSS.em(2), new CSSUnitValue(1, "in")).toSum(
            "px",
            "em",
          ),
        () => new G.CSSMathSum(px(4), CSS.em(2)).toSum("px"),
        () => px(1).mul(px(1)).toSum(),
      ].map((run) => attempt(run)),
      units: [
        () => CSS.Q(1).unit,
        () => String(CSS.Q(1)),
        () => String(CSS.Hz(1)),
        () => String(CSS.kHz(1)),
        () => new CSSUnitValue(1, "PX").unit,
        () => new CSSUnitValue(1, "%").unit,
        () => new CSSUnitValue(1, ""),
        () => new CSSUnitValue(1, "bogus"),
        () => new CSSUnitValue(Infinity, "px"),
        (): unknown => Reflect.construct(CSSUnitValue, [1]),
        () => {
          const value = px(1);
          value.value = NaN;
          return value;
        },
      ].map((run) => attempt(run)),
      values: [
        [sum.values].includes(sum.values),
        Object.prototype.toString.call(sum.values),
        sum.values.length,
        String(sum.values[1]),
        sum.operator,
        attempt(
          () =>
            new (class {
              constructor() {
                (sum.values as unknown as Array<unknown>)[0] = px(5);
              }
            })(),
        ),
      ],
    };
  },
  styleMapValues() {
    const attempt = (run: () => unknown): unknown => {
      try {
        const value = run();
        return typeof value === "object" && value != null
          ? `${(value as { constructor: { name: string } }).constructor.name} ${String(value)}`
          : value;
      } catch (error) {
        return `${(error as Error).name}: ${(error as Error).message}`;
      }
    };
    const keyword = new CSSKeywordValue("Foo");
    const unparsed = new CSSUnparsedValue(["a"]);
    return [
      () => new CSSKeywordValue(""),
      () => {
        keyword.value = "";
      },
      () => new CSSKeywordValue("a b"),
      () => new CSSKeywordValue("5"),
      () => new CSSKeywordValue("1px"),
      () => new CSSKeywordValue("AUTO"),
      () => keyword,
      () => new CSSUnparsedValue(5 as unknown as Array<string>),
      () => new CSSUnparsedValue(["a", "b"]),
      () => new CSSUnparsedValue(["a", new CSSVariableReferenceValue("--x")]),
      () =>
        new CSSUnparsedValue([
          "a",
          new CSSVariableReferenceValue("--x", new CSSUnparsedValue(["b"])),
        ]),
      () => new CSSUnparsedValue([1, 2] as unknown as Array<string>),
      () => new CSSUnparsedValue(["1", "px"]),
      () => {
        unparsed[1] = "b";
        return [unparsed.length, String(unparsed)];
      },
      () => {
        unparsed[5] = "c";
      },
      () => Object.keys(unparsed),
      () => new CSSVariableReferenceValue("x"),
      () => new CSSVariableReferenceValue("--"),
      () => new CSSVariableReferenceValue("--x", "a" as unknown as undefined),
      () => {
        const value = new CSSVariableReferenceValue("--x");
        value.variable = "y";
      },
      () => new CSSVariableReferenceValue("--x").fallback,
    ].map((run) => attempt(run));
  },
  styleMapTransforms() {
    const CSSPositionValue = Reflect.get(
      globalThis,
      "CSSPositionValue",
    ) as new (...args: Array<unknown>) => {
      x: CSSNumericValue;
      y: CSSNumericValue;
    };
    const attempt = (run: () => unknown): unknown => {
      try {
        const value = run();
        if (value instanceof DOMMatrixReadOnly)
          return [
            value.is2D,
            [...value.toFloat64Array()].map(
              (item) => Math.round(item * 1e6) / 1e6 + 0,
            ),
          ];
        return typeof value === "object" && value != null
          ? `${(value as { constructor: { name: string } }).constructor.name} ${String(value)}`
          : value;
      } catch (error) {
        return `${(error as Error).name}: ${(error as Error).message}`;
      }
    };
    const px = (value: number): CSSUnitValue => CSS.px(value);
    const deg = (value: number): CSSUnitValue => CSS.deg(value);
    const translate = new CSSTranslate(px(1), px(2));
    const rotate = new CSSRotate(deg(1));
    const scale = new CSSScale(2, 3);
    const source = new DOMMatrix([1, 2, 3, 4, 5, 6]);
    const matrix = new CSSMatrixComponent(source);
    const list = new CSSTransformValue([translate, rotate]);
    return [
      () => translate,
      () => new CSSTranslate(px(1), CSS.percent(2), px(3)),
      () => new CSSTranslate(CSS.s(1), px(1)),
      () => new CSSTranslate(px(1), px(1), CSS.percent(1)),
      () => new CSSTranslate(1 as unknown as CSSUnitValue, px(1)),
      () => {
        translate.x = CSS.s(1);
      },
      () => {
        translate.z = CSS.percent(1);
      },
      () => {
        translate.y = 5 as unknown as CSSUnitValue;
      },
      () => {
        translate.is2D = false;
        return translate;
      },
      () => {
        translate.is2D = true;
        return translate.toMatrix();
      },
      () => rotate,
      () => new CSSRotate(px(1)),
      (): unknown => Reflect.construct(CSSRotate, [1, 2]),
      () => new CSSRotate(px(1), 0, 1, deg(1)),
      () => new CSSRotate(0, 0, 1, deg(30)),
      () => new CSSRotate(0, 0, 1, deg(30)).is2D,
      () => rotate.z,
      () => {
        rotate.x = px(1);
      },
      () => {
        rotate.angle = px(1);
      },
      () => {
        rotate.is2D = false;
        return rotate;
      },
      () => new CSSRotate(deg(90)).toMatrix(),
      () => new CSSRotate(1, 2, 3, deg(40)).toMatrix(),
      () => scale,
      () => new CSSScale(px(1), 1),
      () => new CSSScale(2, 3, 1),
      () => {
        scale.x = px(1);
      },
      () => {
        scale.is2D = false;
        return scale;
      },
      () => new CSSSkew(deg(1), deg(0)),
      () => new CSSSkew(deg(1), CSS.rad(0)),
      () => new CSSSkew(deg(1), deg(2)),
      () => new CSSSkew(px(1), deg(2)),
      () => new CSSSkew(deg(10), deg(20)).toMatrix(),
      () => {
        const skew = new CSSSkew(deg(1), deg(2));
        skew.ax = px(1);
      },
      () => {
        const skew = new CSSSkew(deg(1), deg(2));
        skew.is2D = false;
        return [skew.is2D, String(skew)];
      },
      () => new CSSSkewX(px(1)),
      () => new CSSSkewY(deg(3)),
      () => new CSSPerspective(px(5)),
      () => new CSSPerspective("none"),
      () => new CSSPerspective(new CSSKeywordValue("none")),
      () => new CSSPerspective(px(-5)),
      () => new CSSPerspective(deg(1)),
      () => new CSSPerspective(px(5)).is2D,
      () => new CSSPerspective(px(4)).toMatrix(),
      () => matrix,
      () => {
        source.a = 9;
        return [String(matrix), [matrix.matrix].includes(matrix.matrix)];
      },
      () => new CSSMatrixComponent(source, { is2D: false }),
      () => new CSSMatrixComponent({} as DOMMatrixReadOnly),
      () => {
        matrix.matrix = {} as DOMMatrix;
      },
      () => list,
      () => [list.length, list.is2D, String(list[1])],
      () => list.toMatrix(),
      () => new CSSTransformValue([]),
      () => new CSSTransformValue([1] as unknown as Array<CSSTranslate>),
      () => new CSSTransformValue("a" as unknown as Array<CSSTranslate>),
      () => {
        list[5] = rotate;
      },
      () => {
        (list as unknown as Array<unknown>)[0] = 1;
      },
      () =>
        new CSSTransformValue([new CSSTranslate(CSS.em(1), px(1))]).toMatrix(),
      () => new CSSTranslate(CSS.em(1), px(1)).toMatrix(),
      () => new CSSPositionValue(px(1), CSS.percent(2)),
      () => new CSSPositionValue(CSS.s(1), px(1)),
      () => new CSSPositionValue(px(1), CSS.s(1)),
      (): unknown => Reflect.construct(CSSPositionValue, [px(1)]),
      () => {
        const position = new CSSPositionValue(px(1), px(2));
        position.x = CSS.s(1);
      },
      () => {
        const position = new CSSPositionValue(px(1), px(2));
        position.y = 1 as unknown as CSSUnitValue;
      },
    ].map((run) => attempt(run));
  },
};
