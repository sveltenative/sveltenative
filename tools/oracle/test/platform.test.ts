import type { DeviceSystem } from "@sveltenative/core/internal/headless";
import { installWindow, render } from "@sveltenative/core/headless";
import { internals, nodeIdOf } from "@sveltenative/core/internal/headless";
import { hostInput } from "@sveltenative/core/internal/renderer";
import manifest from "@sveltenative/core/package.json" with { type: "json" };
import { readFileSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import type { PlatformTools } from "#platform-probes";
import { platformProbes } from "#platform-probes";
import Empty from "./Empty.svelte";

type Capture = {
  browser: string;
  os: string;
  model?: string;
  userAgent: string;
  probes: Record<string, unknown>;
};

const app = render(Empty);
installWindow();

const shared: PlatformTools = {
  edit(field, text) {
    if (text != null) app.type(field, text);
    else if (
      field instanceof HTMLInputElement ||
      field instanceof HTMLTextAreaElement
    ) {
      hostInput(nodeIdOf(field), field.value.slice(0, -1));
      app.settle();
    }
  },
  press(key) {
    const active = document.activeElement;
    if (
      active instanceof HTMLTextAreaElement ||
      (active instanceof HTMLInputElement && active.type === "text")
    )
      app.press(active, key);
    else app.hardwareKey(key);
  },
};

const tools: Record<"android" | "ios", PlatformTools> = {
  ios: {
    ...shared,
    async edit(field, text) {
      if (!field.isContentEditable) {
        await shared.edit(field, text);
        return;
      }
      const legacy: {
        execCommand: (name: string, isUi: boolean, value: string) => boolean;
      } = document;
      legacy.execCommand(
        text == null ? "delete" : "insertText",
        false,
        text ?? "",
      );
      app.settle();
    },
  },
  android: {
    ...shared,
    async edit(field, text) {
      if (!field.isContentEditable) await shared.edit(field, text);
      else if (text == null) app.ime("key", { key: "Backspace", shift: false });
      else app.ime("insert", { text });
    },
    chooserText(field) {
      app.settle();
      const nodes = internals(app).core.render();
      const parents = new Map(nodes.map((node) => [node.id, node.parent]));
      const input = nodeIdOf(field);
      const isInside = (id: number): boolean => {
        for (let at = parents.get(id); at != null; at = parents.get(at))
          if (at === input) return true;
        return false;
      };
      let text = "";
      for (const node of nodes)
        if (node.text != null && isInside(node.id)) text += node.text;
      return text.trim() === "" ? "" : text;
    },
  },
};

const SCALES: Record<"android" | "ios", number> = { android: 2.625, ios: 3 };

const SYSTEM_FONT_SIZED: Record<"android" | "ios", Array<string>> = {
  android: [],
  ios: ["width"],
};

const TOKEN = ` SvelteNative/${manifest.version}`;

function withoutToken(value: unknown): unknown {
  if (typeof value === "string")
    return value.endsWith(TOKEN) ? value.slice(0, -TOKEN.length) : value;
  if (Array.isArray(value)) return value.map((entry) => withoutToken(entry));
  if (value != null && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, withoutToken(entry)]),
    );
  return value;
}

function portable(profile: "android" | "ios", rows: unknown): unknown {
  if (!Array.isArray(rows)) return withoutToken(rows);
  return rows.map((row: unknown) =>
    row != null && typeof row === "object" && !Array.isArray(row)
      ? Object.fromEntries(
          Object.entries(row).filter(
            ([key]) => !SYSTEM_FONT_SIZED[profile].includes(key),
          ),
        )
      : row,
  );
}

afterAll(async () => {
  await app.destroy();
});

function systemOf(
  profile: "android" | "ios",
  { browser, os, model = "", userAgent }: Capture,
): DeviceSystem {
  return profile === "android"
    ? {
        os: /Android ([\d.]+)/.exec(os)?.[1] ?? "",
        browser: /Chrome (\S+)/.exec(browser)?.[1] ?? "",
        model,
      }
    : {
        os: /OS ([\d_]+) like/.exec(userAgent)?.[1] ?? "",
        browser: /Safari (\S+)/.exec(browser)?.[1] ?? "",
        model: "",
      };
}

for (const profile of ["android", "ios"] as const) {
  const capture = JSON.parse(
    readFileSync(
      new URL(`../platform/${profile}.json`, import.meta.url),
      "utf8",
    ),
  ) as Capture;
  const { browser, os, probes } = capture;
  describe(`the ${profile} profile matches ${browser} on ${os}`, () => {
    for (const [name, probe] of Object.entries(platformProbes))
      it.skipIf(probes[name] === undefined)(name, async () => {
        app.profile = profile;
        app.prefer({ scale: SCALES[profile] });
        internals(app).web.system[profile] = systemOf(profile, capture);
        installWindow();
        expect(portable(profile, await probe(tools[profile]))).toEqual(
          portable(profile, probes[name]),
        );
      });
    it("ends the user agent with a SvelteNative token", async () => {
      app.profile = profile;
      internals(app).web.system[profile] = systemOf(profile, capture);
      installWindow();
      const { window, worker } = (await platformProbes.navigatorIdentity?.(
        tools[profile],
      )) as Record<"window" | "worker", Record<string, string>>;
      for (const navigator of [window, worker])
        for (const field of ["userAgent", "appVersion"])
          expect(navigator[field]?.endsWith(TOKEN)).toBe(true);
    });
  });
}
