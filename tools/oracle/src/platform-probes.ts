export type PlatformTools = {
  edit: (field: HTMLElement, text: string | null) => Promise<void> | void;
  press?: (key: string) => Promise<void> | void;
  chooserText?: (field: HTMLInputElement) => Promise<string> | string;
};

export const platformProbes: Record<string, (tools: PlatformTools) => unknown> =
  {
    async temporalInputs(tools) {
      const host = document.createElement("div");
      document.body.append(host);
      const cases = [
        ["date", "2026-12-10", ""],
        ["date", "", ""],
        ["date", "2026-01-02", ""],
        ["time", "09:30", ""],
        ["time", "21:05:07", ""],
        ["time", "00:30:15.250", ""],
        ["time", "13:45", ""],
        ["time", "", ""],
        ["datetime-local", "2026-12-10T21:30", ""],
        ["datetime-local", "2026-12-10T09:30:45", ""],
        ["datetime-local", "", ""],
        ["month", "2026-05", ""],
        ["month", "", ""],
        ["week", "2026-W05", ""],
        ["week", "", ""],
        ["date", "2026-12-10", "font-size: 20px"],
        ["datetime-local", "2026-12-10T21:30", "font-size: 20px"],
        ["date", "2026-12-10", "padding: 0; border: 0"],
        ["date", "2026-12-10", "appearance: none"],
        ["date", "2026-12-10", "background-color: rgb(255, 236, 179)"],
        ["date", "2026-12-10", "width: 200px"],
        ["time", "09:30", "width: 200px"],
        ["date", "2026-12-10", "border: 2px solid rgb(0, 0, 255)"],
        ["date", "2026-12-10", "appearance: none; color-scheme: dark"],
        ["date", "2026-12-10", "appearance: none; disabled"],
        ["date", "2026-12-10", "display: block"],
        ["date", "2026-12-10", "color-scheme: dark"],
        ["date", "2026-12-10", "disabled"],
      ];
      const styles = [
        "width",
        "min-height",
        "padding",
        "border-top-width",
        "border-top-style",
        "border-top-color",
        "background-color",
        "color",
        "font-family",
        "font-size",
        "display",
        "box-sizing",
        "align-items",
        "overflow-x",
        "appearance",
        "border-top-left-radius",
        "text-align",
      ];
      const out: Array<Record<string, string | null>> = [];
      for (const [type = "", value = "", style = ""] of cases) {
        const input = Object.assign(document.createElement("input"), {
          type,
          value,
          disabled: style.split(";").some((part) => part.trim() === "disabled"),
        });
        input.setAttribute("style", style);
        host.append(input);
        const computed = getComputedStyle(input);
        const row: Record<string, string | null> = {
          type,
          value,
          style,
          text:
            tools.chooserText == null ? null : await tools.chooserText(input),
        };
        for (const name of styles) row[name] = computed.getPropertyValue(name);
        out.push(row);
      }
      host.remove();
      return out;
    },

    selectionDirection() {
      const host = document.createElement("div");
      document.body.append(host);
      const out = ["text", "search", "url", "tel", "password", "textarea"].map(
        (type) => {
          const field =
            type === "textarea"
              ? document.createElement("textarea")
              : Object.assign(document.createElement("input"), { type });
          field.value = "hello world";
          host.append(field);
          const read = (): string => field.selectionDirection ?? "null";
          const row = [type, read()];
          field.setSelectionRange(1, 3);
          row.push(read());
          field.setSelectionRange(1, 3, "none");
          row.push(read());
          field.setSelectionRange(1, 3, "backward");
          row.push(read());
          field.setSelectionRange(1, 3, "sideways" as "none");
          row.push(read());
          field.select();
          row.push(read());
          field.setRangeText("X", 0, 2, "select");
          row.push(read());
          field.focus();
          row.push(read());
          field.setSelectionRange(2, 4);
          row.push(read());
          field.selectionStart = 1;
          row.push(read());
          field.blur();
          return row;
        },
      );
      const number = Object.assign(document.createElement("input"), {
        type: "number",
      });
      host.append(number);
      out.push(["number", number.selectionDirection ?? "null"]);
      host.remove();
      return out;
    },
    validationMessages() {
      const cases: Array<[string, Record<string, string>, string?]> = [
        ["text", { required: "" }],
        ["textarea", { required: "" }],
        ["checkbox", { required: "" }],
        ["radio", { required: "", name: "r" }],
        ["select", { required: "" }],
        ["file", { required: "" }],
        ["email", { required: "" }],
        ["number", { required: "" }],
        ["date", { required: "" }],
        ["email", {}, "nope"],
        ["email", {}, "a@"],
        ["email", {}, "a@b@c"],
        ["email", { multiple: "" }, "a@b.c,x"],
        ["url", {}, "nope"],
        ["text", { pattern: "[0-9]+" }, "abc"],
        ["text", { pattern: "[0-9]+", title: "Digits only" }, "abc"],
        ["text", { pattern: "[0-9]+", title: "" }, "abc"],
        ["url", {}, "http//x"],
        ["email", { multiple: "" }, "a@b.c,,x"],
        ["email", {}, "a b@c.d"],
        ["number", { min: "5" }, "3"],
        ["number", { min: "5.0" }, "3"],
        ["number", { min: "1e1" }, "3"],
        ["number", { min: "5", max: "9" }, "3"],
        ["number", { max: "0.50" }, "3"],
        ["number", { min: "5", max: "1" }, "3"],
        ["number", { min: ".5e-7" }, "-3"],
        ["number", { max: "5" }, "7"],
        ["number", { step: "2" }, "3"],
        ["number", { step: "0.5", min: "0.25" }, "1"],
        ["range", { min: "0", max: "10", step: "3" }, "4"],
        ["number", { min: "0", max: "10", step: "3" }, "10"],
        ["date", { min: "2020-01-05", max: "2020-01-01" }, "2020-01-04"],
        ["month", { min: "2020-05", max: "2020-01" }, "2020-04"],
        ["month", { min: "2020-01", step: "2" }, "2020-04"],
        ["week", { step: "2" }, "2020-W04"],
        ["time", { min: "22:00", max: "02:00" }, "12:00"],
        ["time", { step: "0.25" }, "10:00:00.1"],
        ["datetime-local", { step: "10" }, "2020-01-01T10:00:05"],
        ["date", { min: "2020-01-10" }, "2020-01-05"],
        ["date", { max: "2020-01-10" }, "2020-01-15"],
        ["date", { step: "7" }, "2020-01-04"],
        ["date", { min: "2020-01-10", max: "2020-01-20" }, "2020-01-05"],
        ["date", { min: "2020-01-10", max: "2020-01-20" }, "2020-01-25"],
        ["month", { min: "2020-05" }, "2020-03"],
        ["week", { max: "2020-W10" }, "2020-W15"],
        ["time", { min: "10:00" }, "09:00"],
        ["time", { max: "10:00" }, "11:00"],
        ["time", {}, "10:00:30"],
        ["time", { min: "10:00:00.500" }, "09:00"],
        ["time", { step: "900" }, "10:20"],
        ["datetime-local", { min: "2020-01-01T10:00" }, "2020-01-01T09:00"],
        ["datetime-local", {}, "2020-01-01T10:00:30"],
      ];
      const form = document.createElement("form");
      document.body.append(form);
      const out = cases.map(([type, attributes, value]) => {
        let field: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
        if (type === "textarea") field = document.createElement("textarea");
        else if (type === "select") {
          field = document.createElement("select");
          field.innerHTML = '<option value="">Pick</option><option>A</option>';
        } else {
          field = document.createElement("input");
          field.type = type;
        }
        for (const [name, text] of Object.entries(attributes))
          field.setAttribute(name, text);
        if (value != null) field.value = value;
        form.append(field);
        const message = field.validationMessage;
        field.remove();
        return [type, JSON.stringify(attributes), value ?? null, message];
      });
      const custom = document.createElement("input");
      form.append(custom);
      custom.setCustomValidity("Custom");
      out.push(["custom", "{}", null, custom.validationMessage]);
      form.remove();
      return out;
    },
    async editedValidity(tools) {
      const cases: Array<
        [string, Record<string, string>, string, string | null]
      > = [
        ["text", { maxlength: "3" }, "abcdef", null],
        ["textarea", { maxlength: "3" }, "abcdef", null],
        ["text", { maxlength: "1" }, "abc", null],
        ["text", { minlength: "5" }, "ab", "c"],
        ["textarea", { minlength: "5" }, "ab", "c"],
        ["number", {}, "", "e"],
        ["number", {}, "1", "e"],
      ];
      const out: Array<unknown> = [];
      for (const [type, attributes, value, text] of cases) {
        const field =
          type === "textarea"
            ? document.createElement("textarea")
            : Object.assign(document.createElement("input"), { type });
        for (const [name, content] of Object.entries(attributes))
          field.setAttribute(name, content);
        field.value = value;
        document.body.append(field);
        field.focus();
        if (type !== "number")
          field.setSelectionRange(value.length, value.length);
        await tools.edit(field, text);
        out.push([
          type,
          JSON.stringify(attributes),
          field.value,
          field.validity.tooLong,
          field.validity.tooShort,
          field.validity.badInput,
          field.validationMessage,
        ]);
        field.blur();
        field.remove();
      }
      return out;
    },
    async keys(tools) {
      if (tools.press == null) return;
      const cases: Array<[string | null, string, string | null]> = [
        ["text", "Enter", null],
        ["button", "Enter", null],
        ["button", " ", null],
        ["check", "Enter", null],
        ["check", " ", null],
        ["first", " ", null],
        ["second", " ", null],
        ["link", "Enter", null],
        ["link", " ", null],
        ["summary", "Enter", null],
        ["summary", " ", null],
        ["plain", " ", null],
        [null, " ", null],
        ["inner", " ", null],
        ["button", " ", "keydown"],
        ["button", " ", "keypress"],
        ["button", " ", "keyup"],
        ["plain", " ", "keypress"],
        ["text", "Enter", "keypress"],
        ["submit", "Enter", null],
        ["plain", "Enter", null],
        ["button", "Enter", "keydown"],
        ["button", "Enter", "keypress"],
        ["button", "Tab", null],
      ];
      const out: Array<unknown> = [];
      for (const [focus, key, cancel] of cases) {
        const root = document.createElement("div");
        root.innerHTML =
          '<form class="form"><input class="text"><button type="button" class="button">B</button><input type="checkbox" class="check"><input type="radio" name="r" class="first"><input type="radio" name="r" class="second" checked><button class="submit">S</button><a href="#top" class="link">L</a><details class="details"><summary class="summary">S</summary>x</details><div class="plain" tabindex="0">P</div></form><div class="box" style="height: 200px; overflow: auto"><div class="inner" tabindex="0" style="height: 1000px">I</div></div><div style="height: 3000px"></div>';
        document.body.append(root);
        const log: Array<Array<unknown>> = [];
        const listen = (event: Event): void => {
          const target = event.target as HTMLElement;
          const pressed = (event as KeyboardEvent).key as string | undefined;
          if (pressed != null && !["Enter", " ", "Tab"].includes(pressed))
            return;
          log.push(
            event instanceof KeyboardEvent
              ? [
                  event.type,
                  pressed,
                  event.code,
                  Reflect.get(event, "keyCode"),
                  Reflect.get(event, "charCode"),
                  target.className,
                ]
              : [
                  event.type,
                  target.className,
                  event.type === "click" ? (event as MouseEvent).detail : null,
                ],
          );
          if (
            event.type === "submit" ||
            (event.type === "click" && target.tagName === "A")
          )
            event.preventDefault();
          if (event.type === cancel) event.preventDefault();
        };
        const types = ["keydown", "keypress", "keyup", "click", "submit"];
        for (const type of [...types, "input", "change"])
          root.addEventListener(type, listen, { capture: true });
        window.scrollTo(0, 0);
        if (document.activeElement instanceof HTMLElement)
          document.activeElement.blur();
        if (focus != null)
          root.querySelector<HTMLElement>(`.${focus}`)?.focus();
        await tools.press(key);
        const isChecked = (name: string): boolean =>
          root.querySelector<HTMLInputElement>(`.${name}`)?.checked === true;
        out.push([
          focus,
          key,
          cancel,
          log,
          isChecked("check"),
          isChecked("first"),
          isChecked("second"),
          root.querySelector<HTMLDetailsElement>(".details")?.open,
          Math.round((window.scrollY / window.innerHeight) * 40) / 40,
          Math.round(root.querySelector<HTMLElement>(".box")?.scrollTop ?? 0),
          (document.activeElement as HTMLElement | null)?.className ?? null,
        ]);
        root.remove();
        window.scrollTo(0, 0);
      }
      return out;
    },
    async contentEditable(tools) {
      const host = document.createElement("div");
      document.body.append(host);
      const states: Array<unknown> = [];
      for (const value of [
        null,
        "",
        "true",
        "false",
        "plaintext-only",
        "TRUE",
        "bogus",
      ]) {
        const element = document.createElement("div");
        if (value != null) element.setAttribute("contenteditable", value);
        const child = document.createElement("span");
        element.append(child);
        host.append(element);
        const style = getComputedStyle(element);
        states.push({
          value,
          contentEditable: element.contentEditable,
          isContentEditable: element.isContentEditable,
          child: child.isContentEditable,
          tabIndex: element.tabIndex,
          spellcheck: element.spellcheck,
          userModify: style.getPropertyValue("-webkit-user-modify"),
          overflowWrap: style.getPropertyValue("overflow-wrap"),
          lineBreak: style.getPropertyValue("-webkit-line-break"),
        });
      }
      host.replaceChildren();
      const editor = document.createElement("div");
      editor.setAttribute("contenteditable", "");
      host.append(editor);
      editor.focus();
      const events: Array<unknown> = [];
      const log = (event: Event): void => {
        const input = event as InputEvent;
        events.push([
          event.type,
          input.inputType,
          input.data,
          input.isComposing,
          event.cancelable,
        ]);
      };
      editor.addEventListener("beforeinput", log);
      editor.addEventListener("input", log);
      const fields = {
        isFocused: document.activeElement === editor,
        inputMode: editor.inputMode,
        enterKeyHint: editor.enterKeyHint,
        autocapitalize: editor.autocapitalize,
        hasAutocorrect: "autocorrect" in editor,
      };
      await tools.edit(editor, "ab");
      await tools.edit(editor, null);
      const typed = { html: editor.getHTML(), events: events.splice(0) };
      const commands: Array<unknown> = [];
      const legacy: {
        execCommand: (name: string, isUi: boolean, value: string) => boolean;
        queryCommandState: (name: string) => boolean;
        queryCommandValue: (name: string) => string;
      } = document;
      for (const [command = "", value = "", markup = ""] of [
        ["insertParagraph", "", "foo|"],
        ["insertParagraph", "", "<p>foo|bar</p>"],
        ["insertLineBreak", "", "foo|"],
        ["bold", "", "f[o]o"],
        ["italic", "", "f[o]o"],
        ["underline", "", "f[o]o"],
        ["strikethrough", "", "f[o]o"],
        ["foreColor", "red", "f[o]o"],
        ["backColor", "red", "f[o]o"],
        ["fontName", "serif", "f[o]o"],
        ["fontSize", "5", "f[o]o"],
        ["removeFormat", "", "<b>f[o]o</b>"],
        ["formatBlock", "h1", "foo|"],
        ["insertUnorderedList", "", "foo|"],
        ["insertOrderedList", "", "<ul><li>foo|</li></ul>"],
        ["indent", "", "foo|"],
        ["outdent", "", "<blockquote>foo|</blockquote>"],
        ["justifyCenter", "", "foo|"],
        ["createLink", "http://a.test/", "f[o]o"],
        ["insertHTML", "<p>x</p>", "foo|bar"],
        ["insertText", "x", "foo|"],
        ["delete", "", "foo|"],
      ]) {
        editor.innerHTML = markup.replaceAll(/[|[\]]/g, "");
        const text =
          editor.firstChild?.nodeType === 3 ? editor.firstChild : null;
        const target =
          text ?? editor.querySelector("p, li, blockquote, b")?.firstChild;
        const plain = markup.replaceAll(/<[^>]*>/g, "");
        const start = plain.search(/[|[]/);
        const end = plain.includes("]") ? plain.indexOf("]") - 1 : start;
        if (target != null)
          getSelection()?.setBaseAndExtent(target, start, target, end);
        events.length = 0;
        const isDone = legacy.execCommand(command, false, value);
        commands.push([
          command,
          isDone,
          editor.getHTML(),
          events.splice(0),
          legacy.queryCommandState("bold"),
          legacy.queryCommandValue("formatBlock"),
        ]);
      }
      editor.blur();
      document.designMode = "on";
      const design = {
        mode: document.designMode,
        body: document.body.isContentEditable,
        editor: editor.isContentEditable,
      };
      document.designMode = "off";
      host.remove();
      return { states, fields, typed, commands, design };
    },
    async navigatorIdentity() {
      const read = async (): Promise<Record<string, unknown>> => {
        const fields = [
          "userAgent",
          "appVersion",
          "appCodeName",
          "appName",
          "product",
          "productSub",
          "vendor",
          "vendorSub",
          "platform",
          "oscpu",
          "buildID",
          "standalone",
        ];
        const out: Record<string, unknown> = {};
        for (const field of fields)
          out[field] = Reflect.has(navigator, field)
            ? Reflect.get(navigator, field)
            : "(absent)";
        const data = (
          navigator as Navigator & {
            userAgentData?: {
              brands: unknown;
              mobile: boolean;
              platform: string;
              toJSON: () => unknown;
              getHighEntropyValues: (hints: Array<string>) => Promise<unknown>;
            };
          }
        ).userAgentData;
        if (data == null) out.userAgentData = "userAgentData" in navigator;
        else
          out.userAgentData = {
            tag: Object.prototype.toString.call(data),
            brands: data.brands,
            mobile: data.mobile,
            platform: data.platform,
            json: data.toJSON(),
            isFrozen: Object.isFrozen(data.brands),
            isSame: Object.is(data.brands, Reflect.get(data, "brands")),
            high: await data.getHighEntropyValues([
              "architecture",
              "bitness",
              "formFactors",
              "fullVersionList",
              "model",
              "platformVersion",
              "uaFullVersion",
              "wow64",
            ]),
            some: await data.getHighEntropyValues(["model", "nonsense"]),
          };
        return out;
      };
      const window = await read();
      const worker = new Worker(
        `data:text/javascript,${encodeURIComponent(
          `(${read.toString()})().then((out) => postMessage(out));`,
        )}`,
      );
      const inWorker = await new Promise((resolve) => {
        worker.addEventListener("message", (event) => {
          resolve(event.data);
        });
        worker.addEventListener("error", (event) => {
          resolve({ error: event.message });
        });
      });
      worker.terminate();
      return { window, worker: inWorker };
    },
  };
