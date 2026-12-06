import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { expect, it } from "vitest";
import { fixtures } from "../layout/fixtures.ts";
import { measureFixtures, OUTPUT, resolveFixtures } from "../layout/harness.ts";

it("lays out every layout fixture in Chromium as the committed frames say", async () => {
  const committed = JSON.parse(readFileSync(OUTPUT, "utf8")) as {
    fixtures: Array<{ name: string; frames?: unknown; inks?: unknown }>;
  };
  const browser = await chromium.launch();
  try {
    const measured = await measureFixtures(
      browser,
      await resolveFixtures(fixtures),
      fixtures,
    );
    expect(
      measured.map(({ name, frames, inks }) => ({ name, frames, inks })),
    ).toEqual(
      committed.fixtures.map(({ name, frames, inks }) => ({
        name,
        frames,
        inks,
      })),
    );
  } finally {
    await browser.close();
  }
});
