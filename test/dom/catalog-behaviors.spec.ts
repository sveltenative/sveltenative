import process from "node:process";
import { expect, test } from "playwright/test";
import { openPage } from "./catalog-page.ts";

test.use({ baseURL: process.env.SN_CATALOG_URL });

test("the Size and visibility page shows the stack's real width", async ({
  page,
}) => {
  await openPage(page, "lifecycle");
  const text = page.getByText(/^This stack is \d+ points wide\.$/);
  await expect(text).not.toHaveText("This stack is 0 points wide.");
  const width = await text.evaluate((paragraph) =>
    Math.round(paragraph.parentElement?.getBoundingClientRect().width ?? 0),
  );
  await expect(text).toHaveText(`This stack is ${String(width)} points wide.`);
});

test("the focus page moves focus between the fields through bind:focus", async ({
  page,
}) => {
  await openPage(page, "focus");
  await page.getByRole("button", { name: "Edit email" }).dispatchEvent("click");
  await expect(page.getByTestId("email-field")).toBeFocused();
  await expect(page.getByTestId("focus-result")).toHaveText("Focused: email");
  await page.getByTestId("password-field").click();
  await expect(page.getByTestId("focus-result")).toHaveText(
    "Focused: password",
  );
  await page.getByTestId("filter-field").click();
  await expect(page.getByTestId("focus-result")).toHaveText("Focused: none");
  await expect(page.getByTestId("follow-result")).toHaveText(
    "Focus changes: 1, last: 1",
  );
});

test("the div page scrolls a row to the top through bind:scrollid", async ({
  page,
}) => {
  await openPage(page, "div");
  await page.getByRole("button", { name: "Show row 15" }).click();
  await expect(page.getByTestId("scroll-top")).toHaveText("Top row: 15");
  const offset = await page.getByTestId("rows").evaluate((rows) => {
    const row = [...rows.children].find(
      (child) => child.textContent.trim() === "Row 15",
    );
    return (
      (row?.getBoundingClientRect().top ?? NaN) -
      rows.getBoundingClientRect().top -
      rows.clientTop
    );
  });
  expect(Math.abs(offset)).toBeLessThan(1);
});

test("a drag signal animates back to rest with its release animation", async ({
  page,
}) => {
  await openPage(page, "signals");
  const card = page.getByTestId("signals-card");
  const centerOf = async (): Promise<number> =>
    card.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return box.left + box.width / 2;
    });
  let rest = NaN;
  await expect
    .poll(async () => {
      const previous = rest;
      rest = await centerOf();
      return rest === previous;
    })
    .toBe(true);
  const box = await card.boundingBox();
  if (box == null) throw new Error("the card has no box");
  const y = box.y + box.height / 2;
  await page.mouse.move(rest, y);
  await page.mouse.down();
  await page.mouse.move(rest + 100, y, { steps: 5 });
  await page.mouse.move(rest + 200, y, { steps: 5 });
  await expect.poll(centerOf).toBeGreaterThan(rest + 150);
  await card.evaluate((element) => {
    const found: Array<number> = [];
    const sample = (): void => {
      const box = element.getBoundingClientRect();
      found.push(box.left + box.width / 2);
      element.dataset.samples = JSON.stringify(found);
      if (found.length < 120) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await page.mouse.up();
  const samplesOf = async (): Promise<Array<number>> =>
    JSON.parse(
      (await card.getAttribute("data-samples")) ?? "[]",
    ) as Array<number>;
  await expect
    .poll(
      async () => {
        const found = await samplesOf();
        return found.length;
      },
      { timeout: 30_000 },
    )
    .toBe(120);
  const samples = await samplesOf();
  const offsets = samples.map((center) => center - rest);
  expect(Math.max(...offsets)).toBeGreaterThan(150);
  expect(offsets.some((offset) => offset > 5 && offset < 100)).toBe(true);
  expect(Math.min(...offsets)).toBeLessThan(-1);
  expect(offsets.at(-1)).toBeCloseTo(0, 0);
});
