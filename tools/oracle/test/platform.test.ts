import { installWindow, render } from "@sveltenative/core/headless";
import { nodeIdOf } from "@sveltenative/core/internal/headless";
import { hostInput } from "@sveltenative/core/internal/renderer";
import { readFileSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import type { PlatformTools } from "#platform-probes";
import { platformProbes } from "#platform-probes";
import Empty from "./Empty.svelte";

type Capture = { browser: string; os: string; probes: Record<string, unknown> };

const app = render(Empty);
installWindow();

const tools: PlatformTools = {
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
        expect(await probe(tools)).toEqual(probes[name]);
      });
  });
}
