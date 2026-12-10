import type { Buffer } from "node:buffer";
import type { Browser, CDPSession } from "playwright-core";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { chromium } from "playwright-core";
import { expect, inject, it } from "vitest";
import type { DateFormats, DateLocale } from "#date-locale";
import { dateLocale, EN_US_LOCALE } from "#date-locale";
import { pickerLabel } from "#temporal";

const { context: PHONE, args: PHONE_ARGS, meta: PHONE_META } = inject("phone");

type Case = {
  type: string;
  value?: string;
  attributes?: Record<string, string>;
  hasSeconds?: boolean;
};

type Child = { pseudo: string; text: string; now: string };

type Shown = { pattern: string; children: Array<Child>; isRtl: boolean };

type DomNode = {
  nodeId: number;
  nodeName: string;
  attributes?: Array<string>;
  children?: Array<DomNode>;
  shadowRoots?: Array<DomNode>;
};

const CASES: Array<Case> = [
  { type: "date", value: "2026-12-10" },
  { type: "date" },
  {
    type: "date",
    value: "2026-01-02",
    attributes: { min: "2026-01-01", max: "2026-01-31" },
  },
  { type: "date", attributes: { max: "2030-12-31" } },
  { type: "time", value: "09:30" },
  { type: "time", value: "21:05:07", hasSeconds: true },
  { type: "time" },
  {
    type: "time",
    value: "00:30:15.250",
    attributes: { step: "0.001" },
    hasSeconds: true,
  },
  { type: "time", attributes: { step: "0.5" }, hasSeconds: true },
  { type: "time", value: "13:45", attributes: { min: "13:00", max: "13:59" } },
  { type: "datetime-local", value: "2026-12-10T21:30" },
  { type: "datetime-local" },
  { type: "datetime-local", value: "2026-12-10T09:30:45", hasSeconds: true },
  { type: "month", value: "2026-05" },
  { type: "month" },
  { type: "week", value: "2026-W05" },
  { type: "week" },
];

const SAMPLES: Array<Case> = [
  ...Array.from({ length: 12 }, (_, month) => ({
    type: "month",
    value: `2026-${String(month + 1).padStart(2, "0")}`,
  })),
  {
    type: "time",
    value: "01:23:45.678",
    attributes: { step: "0.001" },
    hasSeconds: true,
  },
  { type: "time", value: "08:59" },
];

const EN_GB = {
  date: "dd/MM/y",
  time: "HH:mm",
  timeWithSeconds: "HH:mm:ss",
  dateTime: "dd/MM/y, HH:mm",
  dateTimeWithSeconds: "dd/MM/y, HH:mm:ss",
};

const TWENTY_FOUR_HOURS = {
  time: "HH:mm",
  timeWithSeconds: "HH:mm:ss",
  dateTime: "M/d/yy, HH:mm",
  dateTimeWithSeconds: "M/d/yy, HH:mm:ss",
};

function markup(cases: Array<Case>): string {
  return cases
    .map(({ type, value = "", attributes }) => {
      const pairs = Object.entries({ ...attributes, type, value });
      return `<input ${pairs.map(([name, text]) => `${name}="${text}"`).join(" ")}>`;
    })
    .join("");
}

async function launch(
  language: string,
): Promise<{ browser: Browser; close: () => Promise<void> }> {
  const profile = mkdtempSync(path.join(tmpdir(), "sn-date-locale-"));
  const args = [
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    `--lang=${language}`,
    ...PHONE_ARGS,
  ];
  if (process.platform === "darwin")
    args.push("-AppleLanguages", `(${language})`);
  const child = spawn(chromium.executablePath(), args, {
    stdio: ["ignore", "ignore", "pipe"],
    env: { ...process.env, LANGUAGE: language.replace("-", "_") },
  });
  const endpoint = await new Promise<string>((resolve, reject) => {
    let output = "";
    child.stderr.on("data", (chunk: Buffer) => {
      output += chunk.toString();
      const match = /ws:\/\/\S+/.exec(output);
      if (match != null) resolve(match[0]);
    });
    child.once("exit", () => {
      reject(new Error(output));
    });
  });
  const browser = await chromium.connectOverCDP(endpoint);
  return {
    browser,
    close: async () => {
      await browser.close();
      const exited = new Promise((resolve) => child.once("exit", resolve));
      child.kill();
      await exited;
      rmSync(profile, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 100,
      });
    },
  };
}

function attribute(node: DomNode, name: string): string | null {
  const attributes = node.attributes ?? [];
  const index = attributes.indexOf(name);
  return index % 2 === 0 ? (attributes[index + 1] ?? null) : null;
}

function find(
  node: DomNode,
  isMatch: (node: DomNode) => boolean,
): Array<DomNode> {
  const out: Array<DomNode> = isMatch(node) ? [node] : [];
  for (const child of [...(node.shadowRoots ?? []), ...(node.children ?? [])])
    out.push(...find(child, isMatch));
  return out;
}

async function read(cdp: CDPSession): Promise<Array<Shown>> {
  const { root } = (await cdp.send("DOM.getDocument", {
    depth: -1,
    pierce: true,
  })) as { root: DomNode };
  const shown: Array<Shown> = [];
  const inputs = find(root, (node) => node.nodeName === "INPUT");
  for (const input of inputs) {
    const [edit] = find(
      input,
      (node) => attribute(node, "id") === "date-time-edit",
    );
    const [wrapper] = find(
      input,
      (node) =>
        attribute(node, "pseudo") === "-webkit-datetime-edit-fields-wrapper",
    );
    if (edit == null || wrapper == null) throw new Error("no date-time edit");
    const resolved = (await cdp.send("DOM.resolveNode", {
      nodeId: wrapper.nodeId,
    })) as { object: { objectId: string } };
    const { result } = (await cdp.send("Runtime.callFunctionOn", {
      objectId: resolved.object.objectId,
      functionDeclaration: `function () {
        const input = this.getRootNode().host;
        return {
          isRtl: getComputedStyle(input).direction === "rtl",
          children: [...this.children].map((child) => ({
            pseudo: child.getAttribute("pseudo") ?? "",
            text: child.textContent,
            now: child.getAttribute("aria-valuenow") ?? "",
          })),
        };
      }`,
      returnByValue: true,
    })) as { result: { value: Omit<Shown, "pattern"> } };
    shown.push({
      ...result.value,
      pattern: attribute(edit, "datetimeformat") ?? "",
    });
  }
  return shown;
}

async function override(
  cdp: CDPSession,
  patterns: Array<string | null>,
): Promise<void> {
  const { root } = (await cdp.send("DOM.getDocument", {
    depth: -1,
    pierce: true,
  })) as { root: DomNode };
  const edits = find(
    root,
    (node) => attribute(node, "id") === "date-time-edit",
  );
  for (const [index, edit] of edits.entries()) {
    const pattern = patterns[index];
    if (pattern == null) continue;
    const resolved = (await cdp.send("DOM.resolveNode", {
      nodeId: edit.nodeId,
    })) as { object: { objectId: string } };
    await cdp.send("Runtime.callFunctionOn", {
      objectId: resolved.object.objectId,
      functionDeclaration: `function (pattern) { this.setAttribute("pattern", pattern); }`,
      arguments: [{ value: pattern }],
    });
  }
  await cdp.send("Runtime.evaluate", {
    expression: `for (const input of document.querySelectorAll("input")) {
      const step = input.getAttribute("step");
      input.setAttribute("step", "7");
      if (step == null) input.removeAttribute("step");
      else input.setAttribute("step", step);
    }`,
  });
}

function field(shown: Shown, pseudo: string): string {
  return shown.children.find((child) => child.pseudo === pseudo)?.text ?? "";
}

function chromiumLocale(
  language: string,
  shown: Array<Shown>,
  samples: Array<Shown>,
): DateLocale {
  const at = (index: number): Shown => shown[index] ?? samples[0]!;
  const months = samples
    .slice(0, 12)
    .map((sample) => field(sample, "-webkit-datetime-edit-month-field"));
  const periods = [at(4), at(5)].map((sample) =>
    field(sample, "-webkit-datetime-edit-ampm-field"),
  );
  const digits = [..."0123456789"];
  for (const sample of [...shown, ...samples])
    for (const child of sample.children) {
      if (child.now === "" || child.pseudo.endsWith("ampm-field")) continue;
      const ascii = child.now.padStart(child.text.length, "0");
      for (const [index, digit] of [...ascii].entries())
        digits[Number(digit)] = child.text[index] ?? digit;
    }
  const milliseconds = samples[12]?.children ?? [];
  const separator = milliseconds.findIndex((child) =>
    child.pseudo.endsWith("millisecond-field"),
  );
  const formats: DateFormats = {
    date: at(1).pattern,
    time: at(4).pattern,
    timeWithSeconds: at(5).pattern,
    dateTime: at(10).pattern,
    dateTimeWithSeconds: at(12).pattern,
    month: at(13).pattern,
    months,
    shortMonths: months,
    standaloneMonths: months,
    shortStandaloneMonths: months,
    periods: periods.every((period) => period !== "") ? periods : ["AM", "PM"],
    digits,
    decimal: milliseconds[separator - 1]?.text ?? ".",
    isRtl: at(0).isRtl,
  };
  return dateLocale(formats, language);
}

function ours(locale: DateLocale): Array<string> {
  return CASES.map(({ type, value = "", attributes = {} }) => {
    const label = pickerLabel(
      type,
      value,
      new Map(Object.entries(attributes)),
      locale,
    );
    const parts = label
      .slice(label.startsWith("\u{1D}") ? 1 : 0)
      .split("\u{1F}")
      .map((segment) =>
        segment.startsWith("\u{1E}")
          ? (segment.split("\u{1E}", 2)[1] ?? "").replaceAll(
              /[\u{202C}\u{202D}]/gu,
              "",
            )
          : segment,
      );
    return `${type} ${value} ${label.startsWith("\u{1D}") ? "rtl" : "ltr"}: ${parts.join("|")}`;
  });
}

function theirs(shown: Array<Shown>): Array<string> {
  return CASES.map(
    ({ type, value = "" }, index) =>
      `${type} ${value} ${shown[index]?.isRtl === true ? "rtl" : "ltr"}: ${shown[index]?.children.map((child) => child.text).join("|") ?? ""}`,
  );
}

async function render(
  language: string,
  overrides?: (locale: DateLocale) => DateLocale,
): Promise<{ expected: Array<string>; actual: Array<string>; week: string }> {
  const { browser, close } = await launch(language);
  try {
    const context = await browser.newContext(PHONE);
    const page = await context.newPage();
    await page.setContent(PHONE_META + markup([...CASES, ...SAMPLES]));
    const cdp = await context.newCDPSession(page);
    const everything = await read(cdp);
    let shown = everything.slice(0, CASES.length);
    const locale = chromiumLocale(
      language,
      shown,
      everything.slice(CASES.length),
    );
    const week = shown[15]?.pattern ?? "";
    if (overrides == null)
      return {
        expected: theirs(shown),
        actual: ours(locale),
        week: locale.week === week ? week : `${locale.week} != ${week}`,
      };
    const changed = overrides(locale);
    await override(
      cdp,
      CASES.map(({ type, hasSeconds = false }) => {
        if (type === "date") return changed.date;
        if (type === "time")
          return hasSeconds ? changed.timeWithSeconds : changed.time;
        if (type === "datetime-local")
          return hasSeconds ? changed.dateTimeWithSeconds : changed.dateTime;
        return null;
      }),
    );
    const updated = await read(cdp);
    shown = updated.slice(0, CASES.length);
    return { expected: theirs(shown), actual: ours(changed), week };
  } finally {
    await close();
  }
}

it.each(["en-US", "de-DE", "fr-FR", "ja-JP", "ar-EG"])(
  "labels date and time inputs as Chromium does in %s",
  async (language) => {
    const { expected, actual, week } = await render(language);
    expect(actual).toEqual(expected);
    expect(week).not.toContain("!=");
  },
  30_000,
);

it("labels date and time inputs with British patterns as Chromium does", async () => {
  const { expected, actual } = await render("en-GB", (locale) => ({
    ...locale,
    ...EN_GB,
  }));
  expect(actual).toEqual(expected);
  expect(actual[0]).toBe("date 2026-12-10 ltr: 10|/|12|/|2026");
}, 30_000);

it("labels time inputs with a 24-hour clock as Chromium does", async () => {
  const { expected, actual } = await render("en-US", (locale) => ({
    ...locale,
    ...TWENTY_FOUR_HOURS,
  }));
  expect(actual).toEqual(expected);
  expect(actual[4]).toBe("time 09:30 ltr: 09|:|30");
}, 30_000);

it("falls back to en-US without host formats", () => {
  expect(dateLocale(null, "de-DE")).toEqual(EN_US_LOCALE);
});
