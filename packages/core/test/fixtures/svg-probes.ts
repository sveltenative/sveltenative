export const svgProbes: Record<string, () => unknown> = {
  svgValueTypes() {
    const attempt = (run: () => unknown): unknown => {
      try {
        return run();
      } catch (error) {
        const { name, message } = error as Error;
        return `${name}: ${message}`;
      }
    };
    const names = [
      "SVGAngle",
      "SVGAnimatedAngle",
      "SVGAnimatedBoolean",
      "SVGAnimatedEnumeration",
      "SVGAnimatedInteger",
      "SVGAnimatedLength",
      "SVGAnimatedLengthList",
      "SVGAnimatedNumber",
      "SVGAnimatedNumberList",
      "SVGAnimatedPreserveAspectRatio",
      "SVGAnimatedRect",
      "SVGAnimatedString",
      "SVGAnimatedTransformList",
      "SVGLength",
      "SVGLengthList",
      "SVGMatrix",
      "SVGNumber",
      "SVGNumberList",
      "SVGPoint",
      "SVGPointList",
      "SVGPreserveAspectRatio",
      "SVGRect",
      "SVGStringList",
      "SVGTransform",
      "SVGTransformList",
      "SVGUnitTypes",
    ];
    const out: Record<string, unknown> = {};
    for (const name of names) {
      const Type = Reflect.get(globalThis, name) as new () => object;
      out[name] = {
        construct: attempt(() => new Type()),
        members: Object.getOwnPropertyNames(Type.prototype).sort(),
        statics: Object.keys(Type),
        tag: Object.prototype.toString.call(Type.prototype),
      };
    }
    return out;
  },
  svgLengths() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", "200");
    svg.setAttribute("height", "100");
    svg.style.fontSize = "20px";
    svg.innerHTML =
      '<rect id="a" x="10" y="10%" width="5em" height="1in" rx="12mm" ry="2pt"/><rect id="b" x="1E2px" y=" 5 " width="5." height="10PX" rx="abc" ry="1.23456789"/><rect id="c" x="1rem" y="1vw" width="2pc" height="1e-7"/>';
    document.body.append(svg);
    const out: Record<string, unknown> = {};
    for (const id of ["a", "b", "c"]) {
      const rect = svg.querySelector<SVGRectElement>(`#${id}`)!;
      out[id] = (["x", "y", "width", "height", "rx", "ry"] as const).map(
        (name) => {
          const length = rect[name].baseVal;
          return [
            length.unitType,
            length.valueAsString,
            Math.round(length.value * 1000) / 1000,
            Math.round(length.valueInSpecifiedUnits * 1000) / 1000,
          ];
        },
      );
    }
    const rect = svg.querySelector<SVGRectElement>("#a")!;
    out.identity = [
      rect.x === Reflect.get(rect, "x"),
      rect.x.baseVal === Reflect.get(rect.x, "baseVal"),
      rect.x.animVal === Reflect.get(rect.x, "animVal"),
      rect.x.animVal === rect.x.baseVal,
    ];
    rect.y.baseVal.value = 50;
    rect.width.baseVal.value = 60;
    rect.x.baseVal.valueInSpecifiedUnits = 7;
    rect.height.baseVal.convertToSpecifiedUnits(SVGLength.SVG_LENGTHTYPE_CM);
    rect.rx.baseVal.newValueSpecifiedUnits(
      SVGLength.SVG_LENGTHTYPE_PERCENTAGE,
      4,
    );
    rect.ry.baseVal.valueAsString = "3em";
    out.written = ["x", "y", "width", "height", "rx", "ry"].map((name) =>
      rect.getAttribute(name),
    );
    rect.setAttribute("x", "42");
    out.reparsed = [rect.x.baseVal.value, rect.x.animVal.value];
    rect.removeAttribute("x");
    out.removed = [rect.x.baseVal.valueAsString, rect.x.baseVal.unitType];
    const attempt = (run: () => unknown): unknown => {
      try {
        return run();
      } catch (error) {
        const { name, message } = error as Error;
        return `${name}: ${message}`;
      }
    };
    const free = svg.createSVGLength();
    out.free = [free.unitType, free.valueAsString, free.value];
    free.valueAsString = "2em";
    out.errors = [
      attempt(() => {
        rect.x.animVal.value = 3;
      }),
      attempt(() => {
        rect.x.baseVal.valueAsString = "abc";
      }),
      attempt(() => {
        rect.x.baseVal.value = NaN;
      }),
      attempt(() => rect.x.baseVal.newValueSpecifiedUnits(0, 1)),
      attempt(() => rect.x.baseVal.convertToSpecifiedUnits(0)),
      attempt(() => rect.x.animVal.convertToSpecifiedUnits(1)),
      attempt(() => free.value),
      attempt(() =>
        Reflect.apply(SVGLength.prototype.newValueSpecifiedUnits, free, [1]),
      ),
    ];
    const detached = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "rect",
    );
    detached.setAttribute("x", "10%");
    detached.setAttribute("y", "4cm");
    out.detached = [
      attempt(() => detached.x.baseVal.value),
      detached.y.baseVal.value,
    ];
    svg.remove();
    return out;
  },
  svgPercentages() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", "300");
    svg.setAttribute("height", "400");
    svg.innerHTML =
      '<circle id="c" r="10%" cx="50%" cy="25%"/><svg id="inner" width="50%" height="100" viewBox="0 0 30 40"><rect id="r" width="10%" height="50%"/></svg>';
    document.body.append(svg);
    const value = (id: string, name: string): number => {
      const element = svg.querySelector(`#${id}`) as unknown as Record<
        string,
        SVGAnimatedLength
      >;
      return Math.round((element[name]?.baseVal.value ?? -1) * 1000) / 1000;
    };
    const out = {
      circle: [value("c", "r"), value("c", "cx"), value("c", "cy")],
      inner: [value("inner", "width"), value("inner", "height")],
      rect: [value("r", "width"), value("r", "height")],
    };
    const circle = svg.querySelector<SVGCircleElement>("#c")!;
    circle.cx.baseVal.value = 30;
    out.circle.push(Number(circle.getAttribute("cx")));
    svg.remove();
    return out;
  },
  svgScalars() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.innerHTML =
      '<filter><feConvolveMatrix id="cm" order="3.5" targetX="2" preserveAlpha="true" edgeMode="wrap" divisor="0.5"/><feConvolveMatrix id="cm2" order="5"/><feConvolveMatrix id="cm3" order="-2 4"/><feGaussianBlur id="gb" stdDeviation="3"/><feGaussianBlur id="gb2" stdDeviation="1,2"/><feGaussianBlur id="gb3" stdDeviation="1 2 3"/><feTurbulence id="tu" numOctaves="3.0" baseFrequency="0.5,0.25" type="fractalNoise" stitchTiles="bogus"/><feTurbulence id="tu2" numOctaves=" +4 "/><feColorMatrix id="ccm" type="HUEROTATE" values="1 2,3"/><feComposite id="co" operator="arithmetic" k1="1e1" in="SourceGraphic" in2="BackgroundImage" result="out"/><feDisplacementMap id="dm" xChannelSelector="G"/></filter><stop id="s1" offset="50%"/><stop id="s2" offset="0.3"/><stop id="s3" offset="nope"/>';
    document.body.append(svg);
    const $ = (id: string): Record<string, { baseVal: unknown }> =>
      svg.querySelector(`#${id}`) as unknown as Record<
        string,
        { baseVal: unknown }
      >;
    const read = (id: string, names: Array<string>): Array<unknown> =>
      names.map((name) => $(id)[name]?.baseVal);
    const out: Record<string, unknown> = {
      cm: read("cm", [
        "orderX",
        "orderY",
        "targetX",
        "targetY",
        "preserveAlpha",
        "edgeMode",
        "divisor",
        "bias",
        "kernelUnitLengthX",
      ]),
      cm2: read("cm2", ["orderX", "orderY"]),
      cm3: read("cm3", ["orderX", "orderY"]),
      gb: read("gb", ["stdDeviationX", "stdDeviationY"]),
      gb2: read("gb2", ["stdDeviationX", "stdDeviationY"]),
      gb3: read("gb3", ["stdDeviationX", "stdDeviationY"]),
      tu: read("tu", [
        "numOctaves",
        "baseFrequencyX",
        "baseFrequencyY",
        "type",
        "stitchTiles",
        "seed",
      ]),
      tu2: read("tu2", ["numOctaves"]),
      ccm: read("ccm", ["type"]),
      co: read("co", ["operator", "k1", "k4", "in1", "in2", "result"]).map(
        (value) => (typeof value === "object" ? null : value),
      ),
      dm: read("dm", ["xChannelSelector", "yChannelSelector", "scale"]),
      stops: ["s1", "s2", "s3"].flatMap((id) => read(id, ["offset"])),
    };
    const attempt = (run: () => unknown): unknown => {
      try {
        return run();
      } catch (error) {
        const { name, message } = error as Error;
        return `${name}: ${message}`;
      }
    };
    const element = (id: string): Record<string, { baseVal: unknown }> => $(id);
    element("cm").orderY!.baseVal = 2;
    element("cm").targetX!.baseVal = 7.9;
    element("cm").preserveAlpha!.baseVal = 0;
    element("cm").edgeMode!.baseVal = 3;
    element("cm").divisor!.baseVal = 0.1;
    element("gb").stdDeviationY!.baseVal = 1.5;
    element("tu").baseFrequencyX!.baseVal = 0.3;
    element("tu").numOctaves!.baseVal = NaN;
    out.written = [
      ["cm", "order"],
      ["cm", "targetX"],
      ["cm", "preserveAlpha"],
      ["cm", "edgeMode"],
      ["cm", "divisor"],
      ["gb", "stdDeviation"],
      ["tu", "baseFrequency"],
      ["tu", "numOctaves"],
    ].map(([id = "", name = ""]) =>
      svg.querySelector(`#${id}`)?.getAttribute(name),
    );
    const blur = svg.querySelector<SVGFEGaussianBlurElement>("#gb2")!;
    blur.setStdDeviation(5, 6);
    out.std = [
      blur.getAttribute("stdDeviation"),
      blur.stdDeviationX.baseVal,
      blur.stdDeviationY.baseVal,
      attempt(() =>
        Reflect.apply(
          SVGFEGaussianBlurElement.prototype.setStdDeviation,
          blur,
          [1],
        ),
      ),
    ];
    out.errors = [
      attempt(() => {
        element("cm").edgeMode!.baseVal = 0;
      }),
      attempt(() => {
        element("cm").edgeMode!.baseVal = 4;
      }),
      attempt(() => {
        element("cm").divisor!.baseVal = Infinity;
      }),
      Reflect.set(element("cm").bias ?? {}, "animVal", 2),
    ];
    out.constants = [
      SVGFEBlendElement.SVG_FEBLEND_MODE_LUMINOSITY,
      SVGFETurbulenceElement.prototype.SVG_STITCHTYPE_NOSTITCH,
      Reflect.get(SVGTextPathElement, "TEXTPATH_SIDETYPE_RIGHT"),
      SVGMarkerElement.SVG_MARKER_ORIENT_ANGLE,
      Reflect.get(SVGSVGElement, "SVG_ZOOMANDPAN_MAGNIFY"),
    ];
    svg.remove();
    return out;
  },
  svgEnumerations() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.innerHTML =
      '<linearGradient id="g" gradientUnits="userSpaceOnUse" spreadMethod="Reflect"/><mask id="m" maskUnits="userSpaceOnUse"/><pattern id="p" patternContentUnits="objectBoundingBox"/><clipPath id="cp" clipPathUnits="objectBoundingBox"/><filter id="f" primitiveUnits="objectBoundingBox"/><text id="t" lengthAdjust="spacingAndGlyphs"><textPath id="tp" method="stretch" spacing="auto" side="right"/></text><marker id="mk" markerUnits="userSpaceOnUse"/>';
    document.body.append(svg);
    const pick = (id: string, names: Array<string>): Array<unknown> => {
      const element = svg.querySelector(`#${id}`) as unknown as Record<
        string,
        { baseVal: number }
      >;
      return names.map((name) => element[name]?.baseVal);
    };
    const out: Record<string, unknown> = {
      g: pick("g", ["gradientUnits", "spreadMethod"]),
      m: pick("m", ["maskUnits", "maskContentUnits", "x", "width"]).map(
        (value) =>
          typeof value === "object"
            ? (value as unknown as SVGLength).valueAsString
            : value,
      ),
      p: pick("p", ["patternUnits", "patternContentUnits"]),
      cp: pick("cp", ["clipPathUnits"]),
      f: pick("f", ["filterUnits", "primitiveUnits"]),
      t: pick("t", ["lengthAdjust"]),
      tp: pick("tp", ["method", "spacing", "side"]),
      mk: pick("mk", ["markerUnits"]),
    };
    const gradient = svg.querySelector<SVGLinearGradientElement>("#g")!;
    gradient.spreadMethod.baseVal = 3;
    gradient.gradientUnits.baseVal = 2;
    out.written = [
      gradient.getAttribute("spreadMethod"),
      gradient.getAttribute("gradientUnits"),
    ];
    svg.remove();
    return out;
  },
  svgViewBoxAndAspect() {
    const ns = "http://www.w3.org/2000/svg";
    const make = (
      viewBox: string | null,
      aspect: string | null,
    ): SVGSVGElement => {
      const svg = document.createElementNS(ns, "svg");
      if (viewBox != null) svg.setAttribute("viewBox", viewBox);
      if (aspect != null) svg.setAttribute("preserveAspectRatio", aspect);
      return svg;
    };
    const box = (svg: SVGSVGElement): Array<number> => {
      const { x, y, width, height } = svg.viewBox.baseVal;
      return [x, y, width, height];
    };
    const ratio = (svg: SVGSVGElement): Array<number> => [
      svg.preserveAspectRatio.baseVal.align,
      svg.preserveAspectRatio.baseVal.meetOrSlice,
    ];
    const attempt = (run: () => unknown): unknown => {
      try {
        return run();
      } catch (error) {
        const { name, message } = error as Error;
        return `${name}: ${message}`;
      }
    };
    const out: Record<string, unknown> = {
      boxes: [
        "1,2,3,4",
        "0 0 -5 0",
        "1 2 3",
        "1 2 3 4 5",
        "a b c d",
        " 1 , 2 3 4 ",
        null,
      ].map((value) => box(make(value, null))),
      ratios: [
        "none slice",
        "xMinYMax slice",
        "bogus",
        "xminymin",
        "defer xMinYMin",
        "",
        " xMaxYMid  meet ",
        null,
      ].map((value) => ratio(make(null, value))),
    };
    const svg = make(null, null);
    svg.viewBox.baseVal.width = 7.5;
    svg.preserveAspectRatio.baseVal.align = 1;
    svg.preserveAspectRatio.baseVal.meetOrSlice = 2;
    out.written = [
      svg.getAttribute("viewBox"),
      svg.getAttribute("preserveAspectRatio"),
    ];
    svg.preserveAspectRatio.baseVal.align = 7;
    out.rewritten = svg.getAttribute("preserveAspectRatio");
    out.errors = [
      attempt(() => {
        Reflect.set(svg.viewBox.animVal, "x", 1);
      }),
      attempt(() => {
        svg.viewBox.baseVal.x = NaN;
      }),
      attempt(() => {
        svg.preserveAspectRatio.baseVal.align = 11;
      }),
      attempt(() => {
        svg.preserveAspectRatio.baseVal.meetOrSlice = 0;
      }),
      attempt(() => {
        svg.preserveAspectRatio.animVal.align = 2;
      }),
    ];
    out.identity = [
      svg.viewBox.baseVal === Reflect.get(svg.viewBox, "baseVal"),
      svg.viewBox.animVal === svg.viewBox.baseVal,
    ];
    return out;
  },
  svgAngles() {
    const ns = "http://www.w3.org/2000/svg";
    const marker = (orient: string | null): SVGMarkerElement => {
      const element = document.createElementNS(ns, "marker");
      if (orient != null) element.setAttribute("orient", orient);
      return element;
    };
    const read = (element: SVGMarkerElement): Array<unknown> => {
      const { baseVal } = element.orientAngle;
      return [
        element.orientType.baseVal,
        baseVal.unitType,
        Math.round(baseVal.value * 1000) / 1000,
        baseVal.valueInSpecifiedUnits,
        baseVal.valueAsString,
      ];
    };
    const attempt = (run: () => unknown): unknown => {
      try {
        return run();
      } catch (error) {
        const { name, message } = error as Error;
        return `${name}: ${message}`;
      }
    };
    const out: Record<string, unknown> = {
      parsed: [
        "30",
        "30deg",
        "1rad",
        "100grad",
        "0.5turn",
        "45DEG",
        "auto",
        "auto-start-reverse",
        "bogus",
        null,
      ].map((value) => read(marker(value))),
    };
    const element = marker("1rad");
    element.orientAngle.baseVal.convertToSpecifiedUnits(2);
    out.converted = [element.getAttribute("orient"), read(element)];
    element.setOrientToAuto();
    out.auto = [element.getAttribute("orient"), read(element)];
    const svg = document.createElementNS(ns, "svg");
    const free = svg.createSVGAngle();
    free.value = 30;
    element.setOrientToAngle(free);
    out.angle = [element.getAttribute("orient"), read(element)];
    element.orientType.baseVal = 1;
    out.typeAuto = element.getAttribute("orient");
    element.orientType.baseVal = 2;
    out.typeAngle = element.getAttribute("orient");
    element.orientAngle.baseVal.value = 45;
    out.valueWrite = [
      element.getAttribute("orient"),
      element.orientType.baseVal,
    ];
    out.errors = [
      attempt(() => element.setOrientToAngle(5 as unknown as SVGAngle)),
      attempt(() => {
        element.orientAngle.animVal.value = 2;
      }),
      attempt(() => {
        free.valueAsString = "1turns";
      }),
      attempt(() => free.newValueSpecifiedUnits(5, 1)),
      attempt(() => {
        element.orientType.baseVal = 3;
      }),
    ];
    return out;
  },
  svgStringLists() {
    const ns = "http://www.w3.org/2000/svg";
    const rect = document.createElementNS(ns, "rect");
    rect.setAttribute("systemLanguage", "en, fr,de  ,  ");
    rect.setAttribute("requiredExtensions", "  a   b c ");
    const attempt = (run: () => unknown): unknown => {
      try {
        return run();
      } catch (error) {
        const { name, message } = error as Error;
        return `${name}: ${message}`;
      }
    };
    const languages = rect.systemLanguage;
    const extensions = rect.requiredExtensions;
    const out: Record<string, unknown> = {
      parsed: [[...languages], [...extensions]],
      lengths: [languages.length, languages.numberOfItems, extensions.length],
      same: languages === rect.systemLanguage,
      keys: Object.keys(extensions),
      indexed: [extensions[0], extensions[5], 1 in extensions, 7 in extensions],
    };
    extensions.appendItem("d e");
    languages.insertItemBefore("x", 99);
    languages.replaceItem("y", 0);
    out.written = [
      rect.getAttribute("requiredExtensions"),
      rect.getAttribute("systemLanguage"),
      [...extensions],
    ];
    out.removed = [languages.removeItem(1), [...languages]];
    out.errors = [
      attempt(() => extensions.getItem(10)),
      attempt(() => extensions.getItem(4)),
      attempt(() => extensions.getItem(-1)),
      attempt(() =>
        Reflect.apply(SVGStringList.prototype.getItem, extensions, []),
      ),
      attempt(() => {
        Reflect.set(extensions, 10, "z");
      }),
    ];
    extensions.clear();
    out.cleared = [rect.hasAttribute("requiredExtensions"), extensions.length];
    out.initialized = [
      languages.initialize("only"),
      rect.getAttribute("systemLanguage"),
    ];
    return out;
  },
  svgLengthLists() {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    const text = document.createElementNS(ns, "text");
    text.setAttribute("x", "1 2,3em  4%");
    text.setAttribute("dy", "1,2;3");
    text.setAttribute("rotate", "10 20 30");
    svg.append(text);
    const attempt = (run: () => unknown): unknown => {
      try {
        return run();
      } catch (error) {
        const { name, message } = error as Error;
        return `${name}: ${message}`;
      }
    };
    const list = text.x.baseVal;
    const items = (): Array<string> =>
      [...list].map((item) => item.valueAsString);
    const out: Record<string, unknown> = {
      parsed: items(),
      invalid: text.dy.baseVal.numberOfItems,
      rotate: [...text.rotate.baseVal].map((item) => item.value),
      fresh:
        list.getItem(0) === Reflect.apply(list.getItem.bind(list), null, [0]),
      same: list === text.x.baseVal,
      animSame: text.x.animVal === text.x.baseVal,
    };
    const free = svg.createSVGLength();
    free.value = 5;
    const appended = list.appendItem(free);
    free.value = 6;
    out.bound = [appended === free, text.getAttribute("x")];
    const first = list.getItem(0);
    list.appendItem(first);
    out.copied = [text.getAttribute("x"), list.numberOfItems];
    const stale = list.getItem(1);
    text.setAttribute("x", "9 8");
    stale.value = 100;
    out.stale = [stale.value, text.getAttribute("x"), items()];
    text.rotate.baseVal.getItem(0).value = 45;
    out.rotateWritten = text.getAttribute("rotate");
    out.errors = [
      attempt(() => list.appendItem(5 as unknown as SVGLength)),
      attempt(() => text.x.animVal.appendItem(svg.createSVGLength())),
      attempt(() => {
        text.x.animVal.getItem(0).value = 1;
      }),
      attempt(() => list.removeItem(5)),
      attempt(() =>
        Object.prototype.toString.call(
          list.insertItemBefore(svg.createSVGLength(), 99),
        ),
      ),
    ];
    out.after = items();
    return out;
  },
  svgPointLists() {
    const ns = "http://www.w3.org/2000/svg";
    const polygon = document.createElementNS(ns, "polygon");
    const read = (value: string): number => {
      polygon.setAttribute("points", value);
      return polygon.points.numberOfItems;
    };
    const out: Record<string, unknown> = {
      counts: [
        "0,0 10,10",
        "0,0 10",
        "0,0 10,10 x",
        "",
        "1-2-3-4",
        " 1 , 2 , 3 , 4 ",
      ].map((value) => read(value)),
      separate: polygon.points === polygon.animatedPoints,
      same: polygon.points === Reflect.get(polygon, "points"),
    };
    polygon.setAttribute("points", "3,0 10,10");
    const svg = document.createElementNS(ns, "svg");
    const point = svg.createSVGPoint();
    point.x = 20;
    point.y = 5;
    polygon.points.appendItem(point);
    polygon.points.getItem(0).y = 0.5;
    out.written = polygon.getAttribute("points");
    out.animated = [...polygon.animatedPoints].map((item) => [item.x, item.y]);
    return out;
  },
  svgTransformLists() {
    const ns = "http://www.w3.org/2000/svg";
    const g = document.createElementNS(ns, "g");
    const svg = document.createElementNS(ns, "svg");
    const describe = (list: SVGTransformList): Array<unknown> =>
      [...list].map((item) => [
        item.type,
        item.angle,
        [
          item.matrix.a,
          item.matrix.b,
          item.matrix.c,
          item.matrix.d,
          item.matrix.e,
          item.matrix.f,
        ].map((value) => Math.round(value * 1000) / 1000),
      ]);
    const parse = (value: string): Array<unknown> => {
      g.setAttribute("transform", value);
      return describe(g.transform.baseVal);
    };
    const attempt = (run: () => unknown): unknown => {
      try {
        return run();
      } catch (error) {
        const { name, message } = error as Error;
        return `${name}: ${message}`;
      }
    };
    const out: Record<string, unknown> = {
      parsed: [
        "translate(10) scale(2,3)",
        "rotate(90 1 1), skewX(30) skewY(-45)",
        "matrix(1 2 3 4 5 6)",
        "rotate(1 2)",
        "translate(1 2 3)",
        "bogus(1)",
        "translate(1,)",
        "",
      ].map((value) => parse(value)),
    };
    g.setAttribute("transform", "translate(10) scale(2)");
    const list = g.transform.baseVal;
    const transform = svg.createSVGTransform();
    transform.setRotate(30, 5, 6);
    list.appendItem(transform);
    out.appended = g.getAttribute("transform");
    list.getItem(0).setSkewX(10);
    out.skewed = g.getAttribute("transform");
    list.getItem(1).matrix.e = 4;
    out.matrixWrite = [g.getAttribute("transform"), describe(list)[1]];
    const consolidated = list.consolidate();
    out.consolidated = [
      consolidated == null ? null : describe(list),
      g.getAttribute("transform"),
      list.numberOfItems,
    ];
    const fromMatrix = list.createSVGTransformFromMatrix(
      svg.createSVGMatrix().translate(3, 4),
    );
    out.fromMatrix = [
      fromMatrix.type,
      fromMatrix.matrix.e,
      fromMatrix.matrix.f,
    ];
    list.clear();
    out.cleared = [g.hasAttribute("transform"), list.consolidate()];
    const free = svg.createSVGTransform();
    out.free = [
      free.type,
      free.angle,
      free.matrix === Reflect.get(free, "matrix"),
    ];
    free.setTranslate(1, 2);
    free.setScale(2, 3);
    out.scale = [free.type, free.matrix.a, free.matrix.d];
    free.matrix.a = 5;
    out.matrixType = [free.type, free.angle];
    out.errors = [
      attempt(() => free.setMatrix(new DOMMatrix())),
      attempt(() => g.transform.animVal.consolidate()),
      attempt(() =>
        list.createSVGTransformFromMatrix(5 as unknown as SVGMatrix),
      ),
      attempt(() =>
        Reflect.apply(SVGTransform.prototype.setRotate, free, [1, 2]),
      ),
      attempt(() => free.setTranslate(NaN, 1)),
    ];
    return out;
  },
  svgMatrixMath() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const values = (matrix: SVGMatrix): Array<number> =>
      [matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f].map(
        (value) => Math.round(value * 10_000) / 10_000,
      );
    const attempt = (run: () => unknown): unknown => {
      try {
        return run();
      } catch (error) {
        const { name, message } = error as Error;
        return `${name}: ${message}`;
      }
    };
    const base = svg.createSVGMatrix();
    base.a = 2;
    base.d = 3;
    base.e = 4;
    const point = svg.createSVGPoint();
    point.x = 1.1;
    point.y = 2;
    const moved = point.matrixTransform(base);
    const singular = svg.createSVGMatrix();
    singular.a = 0;
    singular.d = 0;
    return {
      ops: [
        base.translate(1, 2),
        base.scale(2),
        base.scaleNonUniform(2, 4),
        base.rotate(30),
        base.rotateFromVector(1, 1),
        base.flipX(),
        base.flipY(),
        base.skewX(45),
        base.skewY(30),
        base.inverse(),
        base.multiply(base.inverse()),
      ].map((matrix) => values(matrix)),
      point: [moved.x, moved.y, point.x, moved === point],
      rect: (() => {
        const rect = svg.createSVGRect();
        rect.x = 1.1;
        rect.width = -3;
        return [rect.x, rect.y, rect.width, rect.height];
      })(),
      number: (() => {
        const number = svg.createSVGNumber();
        number.value = 0.1;
        return number.value;
      })(),
      errors: [
        attempt(() => singular.inverse()),
        attempt(() => base.rotateFromVector(0, 1)),
        attempt(() => base.multiply(new DOMMatrix())),
        attempt(() => Reflect.apply(SVGMatrix.prototype.multiply, base, [])),
        attempt(() => {
          base.a = NaN;
        }),
        attempt(() => point.matrixTransform(new DOMMatrix())),
        attempt(() => {
          point.x = Infinity;
        }),
      ],
    };
  },
  svgGeometry() {
    scrollTo(0, 0);
    const host = document.createElement("div");
    host.style.cssText = "position:absolute;left:10px;top:20px;padding:5px";
    host.innerHTML =
      '<svg id="gs" width="200" height="100" viewBox="0 0 100 50" style="border:2px solid;padding:3px;display:block"><g id="gg" transform="translate(10 5)"><rect id="gr" x="5" y="6" width="20" height="10" transform="scale(2)"/><circle id="gc" cx="50" cy="20" r="10" stroke="black" stroke-width="4"/></g><svg id="ginner" x="10" y="10" width="50" height="20" viewBox="0 0 10 10"><rect id="gir" width="5" height="5"/></svg><path id="gp" d="M0 0 L30 40 Q50 50 60 0 Z" fill="none" stroke="red"/><line id="gl" x1="0" y1="0" x2="30" y2="40"/><polygon id="gpg" points="0,0 10,0 10,10"/><ellipse id="ge" cx="5" cy="5" rx="5" ry="2"/><rect id="grr" x="1" y="2" width="30" height="20" rx="5"/><path id="garc" d="M10 10 A 30 20 30 1 1 50 40 T 70 70 s 10 10 20 0"/><path id="gar2" d="M0 0 A 50 20 -45 1 0 30 -10 a 8 3 70 0 1 -12 5 Q 5 30 -4 2 z"/><defs><rect id="gdr" x="3" width="10" height="10"/></defs><rect id="ghid" style="display:none" width="4" height="4"/></svg>';
    document.body.append(host);
    const $ = (id: string): SVGGraphicsElement =>
      document.querySelector(`#${id}`) as unknown as SVGGraphicsElement;
    const round = (value: number): number => Math.round(value * 1000) / 1000;
    const matrix = (value: DOMMatrix | null): unknown =>
      value == null
        ? null
        : [value.a, value.b, value.c, value.d, value.e, value.f].map((part) =>
            round(part),
          );
    const box = (value: DOMRect): Array<number> =>
      [value.x, value.y, value.width, value.height].map((part) => round(part));
    const attempt = (run: () => unknown): unknown => {
      try {
        return run();
      } catch (error) {
        const { name, message } = error as Error;
        return `${name}: ${message}`;
      }
    };
    const out: Record<string, unknown> = {};
    for (const id of [
      "gs",
      "gg",
      "gr",
      "gc",
      "ginner",
      "gir",
      "gp",
      "gl",
      "gpg",
      "ge",
      "grr",
      "gar2",
      "gdr",
      "ghid",
    ]) {
      const element = $(id);
      out[id] = {
        bbox: box(element.getBBox()),
        ctm: matrix(element.getCTM()),
        screen: matrix(element.getScreenCTM()),
        owner: element.ownerSVGElement?.id ?? null,
        viewport: element.viewportElement?.id ?? null,
        nearest:
          (Reflect.get(element, "nearestViewportElement") as Element | null)
            ?.id ?? null,
        farthest:
          (Reflect.get(element, "farthestViewportElement") as Element | null)
            ?.id ?? null,
      };
    }
    const geometry = (id: string): SVGGeometryElement =>
      $(id) as SVGGeometryElement;
    out.lengths = ["gp", "gc", "gl", "gpg", "gr", "ge", "grr", "garc"].map(
      (id) => round(geometry(id).getTotalLength()),
    );
    out.points = ["gp", "gc", "gl", "gpg", "gr", "ge", "grr", "garc"].map(
      (id) =>
        [-5, 0, 10, 33.3, 1e9].map((distance) => {
          const point = geometry(id).getPointAtLength(distance);
          return [round(point.x), round(point.y)];
        }),
    );
    out.pointType = Object.prototype.toString.call(
      geometry("gp").getPointAtLength(1),
    );
    out.bboxType = [
      Object.prototype.toString.call($("gr").getBBox()),
      $("gr").getBBox() ===
        Reflect.apply($("gr").getBBox.bind($("gr")), null, []),
      Object.prototype.toString.call($("gr").getCTM()),
    ];
    const ns = "http://www.w3.org/2000/svg";
    const detached = document.createElementNS(ns, "path");
    detached.setAttribute("d", "M0 0 H10");
    const empty = document.createElementNS(ns, "path");
    const lone = document.createElementNS(ns, "path");
    lone.setAttribute("d", "M5 6");
    out.detached = [
      detached.getTotalLength(),
      box(detached.getBBox()),
      matrix(detached.getCTM()),
      matrix(detached.getScreenCTM()),
      empty.getTotalLength(),
      attempt(() => empty.getPointAtLength(1)),
      attempt(() =>
        Reflect.apply(
          SVGGeometryElement.prototype.getPointAtLength,
          detached,
          [],
        ),
      ),
      attempt(() => detached.getPointAtLength(NaN)),
      lone.getTotalLength(),
      [lone.getPointAtLength(3).x, lone.getPointAtLength(3).y],
      detached.isPointInFill({ x: 1, y: 0 }),
    ];
    const rect = geometry("gr");
    const circle = geometry("gc");
    const fill = new DOMPoint(15, 10);
    out.hits = [
      rect.isPointInFill(fill),
      rect.isPointInFill({ x: 1, y: 1 }),
      rect.isPointInFill(),
      circle.isPointInStroke({ x: 60, y: 20 }),
      circle.isPointInStroke({ x: 62.5, y: 20 }),
      circle.isPointInStroke({ x: 50, y: 20 }),
      circle.isPointInFill({ x: 50, y: 20 }),
      geometry("gp").isPointInFill({ x: 30, y: 20 }),
      geometry("gp").isPointInStroke({ x: 30, y: 0 }),
      attempt(() => rect.isPointInFill(5 as unknown as DOMPointInit)),
      attempt(() => rect.isPointInStroke("x" as unknown as DOMPointInit)),
    ];
    host.remove();
    return out;
  },
  svgGeometryEdges() {
    scrollTo(0, 0);
    const host = document.createElement("div");
    host.style.cssText = "position:absolute;left:7px;top:11px";
    host.innerHTML =
      '<svg id="eo" width="300" height="200" viewBox="0 0 150 50" preserveAspectRatio="xMinYMax slice" style="display:block;transform:translate(3px,4px) scale(1.5);transform-origin:0 0"><defs><symbol id="esym" viewBox="0 0 10 10"><rect width="10" height="10"/></symbol><rect id="eref" x="2" y="3" width="4" height="5"/></defs><g id="eg" style="transform:rotate(30deg);transform-origin:10px 10px"><rect id="egr" x="5" y="5" width="10" height="20" style="translate:3px 4px;rotate:10deg;scale:1.5"/><rect id="egb" x="40" y="5" width="10" height="20" style="transform:rotate(45deg);transform-box:fill-box;transform-origin:center"/><g id="eempty"></g><g id="enested"><g></g><circle cx="0" cy="0" r="0"/></g><rect id="ehid" style="display:none" x="-50" y="-50" width="5" height="5"/></g><use id="eu" href="#eref" x="10" y="20"/><use id="eus" href="#esym" x="30" y="5" width="20" height="40"/><svg id="ein" x="60" y="5" width="40" height="30" viewBox="0 0 20 10" preserveAspectRatio="xMaxYMin slice"><rect id="einr" x="1" y="2" width="3" height="4" transform="skewX(20)"/><svg id="edeep" x="2" y="2" width="5" height="5" viewBox="0 0 1 1"><rect id="edeepr" width="1" height="1"/></svg></svg><foreignObject id="efo" x="5" y="30" width="50" height="20"><div style="padding:2px"><svg id="efs" width="20" height="10" viewBox="0 0 10 5" style="display:block"><rect id="efr" x="1" y="1" width="2" height="2"/></svg></div></foreignObject><image id="eim" x="100" y="2" width="12" height="7"/><path id="eq" d="M0 0 Q 50 80 100 0 T 150 20"/><path id="ec" d="M10 40 C 0 -20 90 90 60 10 S 140 0 120 40"/><path id="ea" d="M100 10 A 40 15 25 0 0 140 40"/><path id="esub" d="M0 0 L10 0 M20 0 L30 0 Z M40 0 h0 l0 0 v10"/><path id="epl" d="M0 0 L10 0" pathLength="100"/><circle id="ecir" cx="20" cy="20" r="100"/><ellipse id="eell" cx="20" cy="20" rx="100" ry="3"/><rect id="err" x="1" y="2" width="60" height="30" rx="8" ry="40"/><polyline id="epoly" points="0,0 3,4 3,4 10,4 0,0"/><path id="edash" d="M0 10 H100" stroke="black" stroke-width="6" stroke-dasharray="10 5" stroke-dashoffset="3" stroke-linecap="square"/><path id="ejoin" d="M0 0 L20 20 L40 0" fill="none" stroke="black" stroke-width="4" stroke-linejoin="miter" stroke-miterlimit="10"/><rect id="enss" x="0" y="0" width="10" height="10" fill="none" stroke="black" stroke-width="2" vector-effect="non-scaling-stroke" transform="scale(4)"/><path id="eeo" d="M0 0 H30 V30 H0 Z M10 10 H20 V20 H10 Z" fill-rule="evenodd"/><rect id="epct" width="10" height="10" fill="none" stroke="black" stroke-width="10%"/></svg>';
    document.body.append(host);
    scrollTo(0, 0);
    const $ = (id: string): SVGGraphicsElement =>
      document.querySelector(`#${id}`) as unknown as SVGGraphicsElement;
    const round = (value: number): number => Math.round(value * 1000) / 1000;
    const matrix = (value: DOMMatrix | null): unknown =>
      value == null
        ? null
        : [value.a, value.b, value.c, value.d, value.e, value.f].map((part) =>
            round(part),
          );
    const coarse = (value: DOMMatrix | null): unknown =>
      value == null
        ? null
        : [value.a, value.b, value.c, value.d, value.e, value.f].map(
            (part) => Math.round(part * 100) / 100,
          );
    const box = (value: DOMRect): Array<number> =>
      [value.x, value.y, value.width, value.height].map((part) => round(part));
    const out: Record<string, unknown> = {};
    for (const id of [
      "eo",
      "eg",
      "egr",
      "egb",
      "eempty",
      "enested",
      "ehid",
      "eu",
      "eus",
      "ein",
      "einr",
      "edeep",
      "edeepr",
      "efo",
      "efs",
      "efr",
      "eim",
      "eq",
      "ec",
      "ea",
      "esub",
      "err",
      "eell",
      "ecir",
    ]) {
      const element = $(id);
      out[id] = {
        bbox: box(element.getBBox()),
        ctm: matrix(element.getCTM()),
        screen: coarse(element.getScreenCTM()),
        nearest:
          (Reflect.get(element, "nearestViewportElement") as Element | null)
            ?.id ?? null,
        farthest:
          (Reflect.get(element, "farthestViewportElement") as Element | null)
            ?.id ?? null,
      };
    }
    const geometry = (id: string): SVGGeometryElement =>
      $(id) as SVGGeometryElement;
    const shapes = [
      "eq",
      "ec",
      "ea",
      "esub",
      "epl",
      "ecir",
      "eell",
      "err",
      "epoly",
    ];
    out.lengths = shapes.map((id) => round(geometry(id).getTotalLength()));
    out.points = shapes.map((id) => {
      const total = geometry(id).getTotalLength();
      return [0, 0.1, 0.25, 0.5, 0.75, 0.999, 1].map((part) => {
        const point = geometry(id).getPointAtLength(total * part);
        return [round(point.x), round(point.y)];
      });
    });
    out.subpaths = [5, 10, 10.5, 15, 20, 25, 30, 40, 45, 50].map((distance) => {
      const point = geometry("esub").getPointAtLength(distance);
      return [round(point.x), round(point.y)];
    });
    out.strokes = [
      [3, 10],
      [-2.9, 10],
      [-3.1, 10],
      [8, 10],
      [12.5, 10],
      [14, 12.9],
      [20, 13.1],
      [102.9, 10],
    ].map(([x = 0, y = 0]) => geometry("edash").isPointInStroke({ x, y }));
    out.joins = [
      [20, 22.8],
      [20, 23.5],
      [0, 0],
      [40, 1],
    ].map(([x = 0, y = 0]) => geometry("ejoin").isPointInStroke({ x, y }));
    out.nonScaling = [
      [0, 0],
      [10.2, 5],
      [10.3, 5],
      [10.6, 5],
      [5, 5],
    ].map(([x = 0, y = 0]) => geometry("enss").isPointInStroke({ x, y }));
    out.evenOdd = [
      [5, 5],
      [15, 15],
      [30, 15],
      [10, 15],
    ].map(([x = 0, y = 0]) => geometry("eeo").isPointInFill({ x, y }));
    out.percent = [
      [0, 5],
      [-5, 5],
      [-6, 5],
      [10, 15.5],
    ].map(([x = 0, y = 0]) => geometry("epct").isPointInStroke({ x, y }));
    out.circleFill = [
      [119, 20],
      [121, 20],
      [20, 119.9],
    ].map(([x = 0, y = 0]) => geometry("ecir").isPointInFill({ x, y }));
    scrollTo(0, 30);
    out.scrolled = coarse($("egr").getScreenCTM());
    scrollTo(0, 0);
    host.remove();
    return out;
  },
  svgBoundingRules() {
    const host = document.createElement("div");
    host.innerHTML =
      '<svg width="300" height="200" viewBox="0 0 150 100" style="display:block;transform:scale(1.5);transform-origin:0 0"><defs><symbol id="bsym" viewBox="0 0 10 10"><rect width="10" height="10"/></symbol><symbol id="bsym2" viewBox="0 0 10 10" width="30" height="5"><rect width="10" height="10"/></symbol><g id="brefg" transform="translate(5 5)"><rect x="1" y="1" width="2" height="2"/></g></defs><g id="bg1"><rect x="50" y="50" width="10" height="0"/><rect width="1" height="1"/></g><g id="bg2"><ellipse cx="50" cy="50" rx="0" ry="3"/><rect width="1" height="1"/></g><g id="bg3"><path d="M50 50"/><rect width="1" height="1"/></g><g id="bg4"><line x1="50" y1="50" x2="60" y2="50"/><rect width="1" height="1"/></g><g id="bg5"><image x="50" y="50" width="0" height="5"/><rect width="1" height="1"/></g><g id="bg6"><text x="50" y="50"></text><rect width="1" height="1"/></g><g id="bg7"><use href="#bnothing" x="50" y="50"/><rect width="1" height="1"/></g><g id="bg8"><svg x="50" y="50" width="10" height="10"></svg><rect width="1" height="1"/></g><g id="bg9"><polyline points=""/><rect width="1" height="1"/></g><g id="bg10"><rect x="50" y="50" width="10" height="10" style="visibility:hidden"/><rect width="1" height="1"/></g><use id="bu1" href="#bsym" x="5" y="5"/><use id="bu2" href="#bsym2" x="5" y="5"/><use id="bu3" href="#brefg" x="5" y="5" transform="rotate(10)"/><use id="bu4" href="#bsym" width="40" height="20" transform="scale(2)"/><use id="bu5" href="#bnothing" x="3" y="4"/><g id="bg11"><use href="#brefg" x="20" y="30"/></g><rect id="bnss" x="0" y="0" width="10" height="10" fill="none" stroke="black" stroke-width="2" vector-effect="non-scaling-stroke" transform="scale(0.25)"/><path id="bnz" d="M0 0 H30 V30 H0 Z M0 0 H30 V30 H0 Z"/><path id="bcurve" d="M0 0 C 40 0 40 40 0 40 Z"/></svg>';
    document.body.append(host);
    const $ = (id: string): SVGGeometryElement =>
      document.querySelector(`#${id}`) as unknown as SVGGeometryElement;
    const round = (value: number): number => Math.round(value * 1000) / 1000;
    const boxes: Record<string, Array<number>> = {};
    for (const id of [
      "bg1",
      "bg2",
      "bg3",
      "bg4",
      "bg5",
      "bg6",
      "bg7",
      "bg8",
      "bg9",
      "bg10",
      "bg11",
      "bu1",
      "bu2",
      "bu3",
      "bu4",
      "bu5",
    ]) {
      const box = $(id).getBBox();
      boxes[id] = [box.x, box.y, box.width, box.height].map((part) =>
        round(part),
      );
    }
    const nonScaling = [10.1, 10.5, 11, 12, 12.1, 13].map((x) =>
      $("bnss").isPointInStroke({ x, y: 5 }),
    );
    const fills = [
      [0, 0],
      [30, 30],
      [15, 0],
      [30, 15],
      [15, 15],
      [31, 15],
    ].map(([x = 0, y = 0]) => $("bnz").isPointInFill({ x, y }));
    const curves = [
      [0, 0],
      [0, 40],
      [30, 20],
      [30.1, 20],
      [0, 20],
      [29.9, 20],
    ].map(([x = 0, y = 0]) => $("bcurve").isPointInFill({ x, y }));
    host.remove();
    return { boxes, nonScaling, fills, curves };
  },
  svgSvgElement() {
    scrollTo(0, 0);
    const host = document.createElement("div");
    host.innerHTML =
      '<svg id="ss" width="200" height="100" viewBox="0 0 100 50" zoomAndPan="disable"><svg id="si"></svg><rect id="sr" x="10" y="10" width="10" height="10"/><rect id="sn" x="40" y="10" width="10" height="10" pointer-events="none"/><line id="sl" x2="5" y2="5"/><g id="sg"><circle id="sc" cx="80" cy="30" r="5"/></g></svg>';
    document.body.append(host);
    const svg = document.querySelector("#ss") as unknown as SVGSVGElement & {
      zoomAndPan: number;
    };
    const inner = document.querySelector("#si") as unknown as SVGSVGElement & {
      zoomAndPan: number;
    };
    const attempt = (run: () => unknown): unknown => {
      try {
        return run();
      } catch (error) {
        const { name, message } = error as Error;
        return `${name}: ${message}`;
      }
    };
    const out: Record<string, unknown> = {
      zoom: [svg.zoomAndPan, inner.zoomAndPan],
      scale: [svg.currentScale, inner.currentScale],
      translate: [
        svg.currentTranslate === Reflect.get(svg, "currentTranslate"),
        Object.prototype.toString.call(svg.currentTranslate),
      ],
      redraw: [
        svg.suspendRedraw(5),
        svg.unsuspendRedraw(1),
        svg.unsuspendRedrawAll(),
        svg.forceRedraw(),
      ],
    };
    svg.zoomAndPan = 1;
    out.zoomSet = [svg.zoomAndPan, svg.getAttribute("zoomAndPan")];
    svg.zoomAndPan = 7;
    out.zoomBad = svg.zoomAndPan;
    svg.currentScale = 2;
    inner.currentScale = 3;
    Reflect.set(svg.currentTranslate, "x", 5);
    out.scaled = [svg.currentScale, inner.currentScale];
    const screen = svg.getScreenCTM();
    out.screen =
      screen == null
        ? null
        : [screen.a, screen.e - svg.getBoundingClientRect().left];
    svg.currentScale = 1;
    Reflect.set(svg.currentTranslate, "x", 0);
    const area = (
      x: number,
      y: number,
      width: number,
      height: number,
    ): SVGRect => {
      const rect = svg.createSVGRect();
      Object.assign(rect, { x, y, width, height });
      return rect;
    };
    const ids = (list: NodeList): Array<string> =>
      [...list].map((node) => (node as Element).id);
    out.lists = [
      ids(svg.getIntersectionList(area(0, 0, 200, 100), null)),
      ids(svg.getIntersectionList(area(20, 20, 1, 1), null)),
      ids(svg.getIntersectionList(area(25, 25, 0, 0), null)),
      ids(svg.getEnclosureList(area(0, 0, 200, 100), null)),
      ids(svg.getEnclosureList(area(0, 0, 50, 50), null)),
      ids(
        svg.getIntersectionList(
          area(0, 0, 200, 100),
          document.querySelector("#sg") as unknown as SVGElement,
        ),
      ),
    ];
    out.checks = [
      svg.checkIntersection(
        document.querySelector("#sr") as unknown as SVGElement,
        area(0, 0, 200, 100),
      ),
      svg.checkIntersection(
        document.querySelector("#sg") as unknown as SVGElement,
        area(0, 0, 200, 100),
      ),
      svg.checkIntersection(
        document.querySelector("#sn") as unknown as SVGElement,
        area(0, 0, 200, 100),
      ),
      svg.checkEnclosure(
        document.querySelector("#sr") as unknown as SVGElement,
        area(0, 0, 50, 50),
      ),
      svg.checkEnclosure(
        document.querySelector("#sl") as unknown as SVGElement,
        area(0, 0, 50, 50),
      ),
      Object.prototype.toString.call(
        svg.getIntersectionList(area(0, 0, 1, 1), null),
      ),
    ];
    svg.pauseAnimations();
    svg.setCurrentTime(3);
    out.time = [
      svg.getCurrentTime(),
      svg.animationsPaused(),
      inner.getCurrentTime(),
      inner.animationsPaused(),
    ];
    svg.unpauseAnimations();
    out.unpaused = svg.animationsPaused();
    out.errors = [
      attempt(() => {
        svg.currentScale = NaN;
      }),
      attempt(() => svg.setCurrentTime(NaN)),
      attempt(() =>
        svg.getIntersectionList(
          { x: 0, y: 0, width: 1, height: 1 } as SVGRect,
          null,
        ),
      ),
      attempt(() =>
        Reflect.apply(SVGSVGElement.prototype.getIntersectionList, svg, [
          area(0, 0, 1, 1),
        ]),
      ),
      attempt(() =>
        svg.checkIntersection(5 as unknown as SVGElement, area(0, 0, 1, 1)),
      ),
      attempt(() => svg.createSVGTransformFromMatrix(new DOMMatrix())),
      attempt(() =>
        Reflect.apply(SVGSVGElement.prototype.suspendRedraw, svg, []),
      ),
    ];
    out.factories = [
      Object.prototype.toString.call(svg.createSVGNumber()),
      Object.prototype.toString.call(svg.createSVGLength()),
      Object.prototype.toString.call(svg.createSVGAngle()),
      Object.prototype.toString.call(svg.createSVGPoint()),
      Object.prototype.toString.call(svg.createSVGMatrix()),
      Object.prototype.toString.call(svg.createSVGRect()),
      Object.prototype.toString.call(svg.createSVGTransform()),
      svg.createSVGTransformFromMatrix(svg.createSVGMatrix().scale(2)).type,
    ];
    host.remove();
    return out;
  },
  svgText() {
    const host = document.createElement("div");
    host.innerHTML =
      '<svg width="300" height="100"><text id="tt" x="10" y="30">Hi <tspan id="tts">there</tspan></text><text id="tr" x="50" y="60" rotate="0 30">ab</text><text id="te" x="1"></text></svg>';
    document.body.append(host);
    const text = document.querySelector(
      "#tt",
    ) as unknown as SVGTextContentElement;
    const span = document.querySelector(
      "#tts",
    ) as unknown as SVGTextContentElement;
    const rotated = document.querySelector(
      "#tr",
    ) as unknown as SVGTextContentElement;
    const empty = document.querySelector(
      "#te",
    ) as unknown as SVGTextContentElement;
    const attempt = (run: () => unknown): unknown => {
      try {
        return run();
      } catch (error) {
        const { name, message } = error as Error;
        return `${name}: ${message}`;
      }
    };
    const start = text.getStartPositionOfChar(0);
    const end = text.getEndPositionOfChar(7);
    const length = text.getComputedTextLength();
    const out = {
      counts: [
        text.getNumberOfChars(),
        span.getNumberOfChars(),
        empty.getNumberOfChars(),
      ],
      start: [start.x, start.y, Object.prototype.toString.call(start)],
      endAfterStart: end.x > start.x,
      positive: [length > 0, span.getComputedTextLength() < length],
      substring: Math.abs(text.getSubStringLength(0, 99) - length) < 0.01,
      extent: Object.prototype.toString.call(text.getExtentOfChar(0)),
      rotation: [rotated.getRotationOfChar(0), rotated.getRotationOfChar(1)],
      spanStart: span.getStartPositionOfChar(0).x > start.x,
      charAt: [
        text.getCharNumAtPosition({ x: start.x + 0.5, y: start.y - 2 }),
        text.getCharNumAtPosition({ x: -100, y: -100 }),
      ],
      textLength: [
        text.textLength.baseVal.unitType,
        Math.abs(text.textLength.baseVal.value - length) < 0.01,
        text.hasAttribute("textLength"),
      ],
      errors: [
        attempt(() => text.getSubStringLength(99, 1)),
        attempt(() => text.getStartPositionOfChar(8)),
        attempt(() => text.getEndPositionOfChar(-1)),
        attempt(() => text.getExtentOfChar(-1)),
        attempt(() => text.getRotationOfChar(8)),
        attempt(() => text.selectSubString(9, 1)),
        attempt(() =>
          Reflect.apply(
            SVGTextContentElement.prototype.getSubStringLength,
            text,
            [0],
          ),
        ),
        attempt(() => empty.getStartPositionOfChar(0)),
      ],
    };
    host.remove();
    return out;
  },
  svgElementMembers() {
    const ns = "http://www.w3.org/2000/svg";
    const host = document.createElement("div");
    host.innerHTML =
      '<svg id="ms"><foreignObject id="mf"><div id="md"><svg id="mn"><circle id="mc"/></svg></div></foreignObject><g><circle id="mg"/></g><a id="ma" href="#x" target="_blank" hreflang="en" ping="https://a.test/ b"/><image id="mi" crossorigin="USE-CREDENTIALS" decoding="SYNC"/><script id="msc"/><animate id="man" begin="1s; 0.5s" dur="2s"/><animate id="man2" href="#mg" begin="indefinite"/></svg>';
    document.body.append(host);
    const $ = (id: string): Element => document.querySelector(`#${id}`)!;
    const attempt = (run: () => unknown): unknown => {
      try {
        return run();
      } catch (error) {
        const { name, message } = error as Error;
        return `${name}: ${message}`;
      }
    };
    const id = (element: Element | null | undefined): string | null =>
      element == null ? null : element.id;
    const anchor = $("ma") as SVGAElement & {
      interestForElement: Element | null;
    };
    const image = $("mi") as SVGImageElement & { decoding: string };
    const script = $("msc") as SVGScriptElement & { async: boolean };
    const animation = $("man") as SVGAnimationElement & { onbegin: unknown };
    const indefinite = $("man2") as SVGAnimationElement;
    const out: Record<string, unknown> = {
      owners: ["mc", "mn", "mg", "ma"].map((key) => [
        id(($(key) as SVGElement).ownerSVGElement),
        id(($(key) as SVGElement).viewportElement),
      ]),
      anchor: [
        anchor.target.baseVal,
        anchor.hreflang,
        anchor.ping,
        anchor.interestForElement,
      ],
      image: [image.crossOrigin, image.decoding],
      script: script.async,
      animation: [
        animation.getStartTime(),
        animation.getSimpleDuration(),
        id(animation.targetElement),
        id(indefinite.targetElement),
        attempt(() => indefinite.getStartTime()),
        attempt(() => indefinite.getSimpleDuration()),
        attempt(() =>
          Reflect.apply(
            SVGAnimationElement.prototype.beginElementAt,
            animation,
            [],
          ),
        ),
        attempt(() => animation.endElementAt(NaN)),
        animation.beginElement(),
        animation.onbegin,
        animation.requiredExtensions.length,
      ],
    };
    anchor.interestForElement = $("mg");
    out.interest = [
      anchor.getAttribute("interestfor"),
      id(anchor.interestForElement),
    ];
    anchor.interestForElement = null;
    out.interestCleared = anchor.hasAttribute("interestfor");
    out.interestError = attempt(() => {
      Reflect.set(anchor, "interestForElement", 5);
    });
    image.crossOrigin = null;
    image.decoding = "bogus";
    script.async = true;
    out.reflected = [
      image.hasAttribute("crossorigin"),
      image.decoding,
      image.getAttribute("decoding"),
      script.getAttribute("async"),
    ];
    const free: SVGAnimationElement = document.createElementNS(ns, "animate");
    out.detached = [
      free.targetElement,
      free.getCurrentTime(),
      attempt(() => free.getStartTime()),
    ];
    const rect = document.createElementNS(ns, "rect");
    const div = document.createElement("div");
    out.shared = [rect, div].map((node) => {
      const element = node as unknown as Element & {
        nonce: string;
        focusGroup: DOMTokenList;
        focusGroupStart: boolean;
      };
      element.nonce = "abc";
      const first = [element.nonce, element.getAttribute("nonce")];
      element.setAttribute("nonce", "x");
      const second = element.nonce;
      element.removeAttribute("nonce");
      element.focusGroupStart = true;
      return [
        first,
        second,
        element.nonce,
        element.focusGroup === Reflect.get(element, "focusGroup"),
        element.focusGroup.supports("wrap"),
        element.focusGroup.supports("grid"),
        element.getAttribute("focusgroupstart"),
      ];
    });
    host.remove();
    return out;
  },
  async svgImageDecode() {
    const ns = "http://www.w3.org/2000/svg";
    const image = document.createElementNS(ns, "image") as SVGImageElement & {
      decode: () => Promise<void>;
    };
    const pixel =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const settle = async (promise: Promise<unknown>): Promise<string> => {
      try {
        await promise;
        return "resolved";
      } catch (error) {
        const { name, message } = error as Error;
        return `${name}: ${message}`;
      }
    };
    const empty = await settle(image.decode());
    image.setAttribute("href", pixel);
    const good = await settle(image.decode());
    image.setAttribute("href", "data:image/png;base64,AAAA");
    const bad = await settle(image.decode());
    return [empty, good, bad];
  },
};
