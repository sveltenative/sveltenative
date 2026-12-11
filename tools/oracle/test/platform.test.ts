import { installWindow, render } from "@sveltenative/core/headless";
import { internals, nodeIdOf } from "@sveltenative/core/internal/headless";
import { hostInput } from "@sveltenative/core/internal/renderer";
import { readFileSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import type { PlatformTools } from "#platform-probes";
import { platformProbes } from "#platform-probes";
import Empty from "./Empty.svelte";

type Capture = { browser: string; os: string; probes: Record<string, unknown> };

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
  ios: shared,
  android: {
    ...shared,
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

function portable(profile: "android" | "ios", rows: unknown): unknown {
  if (!Array.isArray(rows)) return rows;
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

for (const profile of ["android", "ios"] as const) {
  const { browser, os, probes } = JSON.parse(
    readFileSync(
      new URL(`../platform/${profile}.json`, import.meta.url),
      "utf8",
    ),
  ) as Capture;
  describe(`the ${profile} profile matches ${browser} on ${os}`, () => {
    for (const [name, probe] of Object.entries(platformProbes))
      it.skipIf(probes[name] === undefined)(name, async () => {
        app.profile = profile;
        app.prefer({ scale: SCALES[profile] });
        expect(portable(profile, await probe(tools[profile]))).toEqual(
          portable(profile, probes[name]),
        );
      });
  });
}
