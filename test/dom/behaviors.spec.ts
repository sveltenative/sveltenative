import type { Locator, Page } from "playwright/test";
import { expect, test } from "playwright/test";

type Size = { width: number; height: number };

async function open(page: Page): Promise<void> {
  await page.goto("/behaviors");
  await expect(async () => {
    await page.getByTestId("show-15").click();
    await expect(page.getByTestId("top")).toHaveText("15 number", {
      timeout: 1000,
    });
  }).toPass();
}

async function sizes(page: Page): Promise<Record<string, Size>> {
  return JSON.parse(
    (await page.getByTestId("sizes").textContent()) ?? "{}",
  ) as Record<string, Size>;
}

async function sizeOf(page: Page, name: string): Promise<Size | undefined> {
  const all = await sizes(page);
  return all[name];
}

async function borderBox(locator: Locator): Promise<Size> {
  return locator.evaluate((element) => {
    const { width, height } = element.getBoundingClientRect();
    return {
      width: Math.round(width * 100) / 100,
      height: Math.round(height * 100) / 100,
    };
  });
}

async function frames(page: Page, count: number): Promise<void> {
  await page.evaluate(
    async (total) =>
      new Promise((resolve) => {
        let left = total;
        const next = (): void => {
          left -= 1;
          if (left <= 0) resolve(null);
          else requestAnimationFrame(next);
        };
        requestAnimationFrame(next);
      }),
    count,
  );
}

async function offsetOf(page: Page, testID: string): Promise<number> {
  return page.getByTestId(testID).evaluate((row) => {
    const scroller = row.closest("[data-testid='rows']");
    if (scroller == null) return NaN;
    return Math.abs(
      row.getBoundingClientRect().top -
        scroller.getBoundingClientRect().top -
        scroller.clientTop,
    );
  });
}

test.describe("onresize", () => {
  test("reports the border-box size in points on a column, a row, and a div", async ({
    page,
  }) => {
    await open(page);
    await expect
      .poll(async () => Object.keys(await sizes(page)))
      .toEqual(["column", "row", "div"]);
    const reported = await sizes(page);
    expect(reported.column).toEqual(
      await borderBox(page.getByTestId("resized-column")),
    );
    expect(reported.row).toEqual({ width: 50, height: 20 });
    expect(reported.div).toEqual(
      await borderBox(page.getByTestId("sized-box")),
    );
  });

  test("reports again when the window or the content changes size", async ({
    page,
  }) => {
    await open(page);
    await expect
      .poll(async () => sizeOf(page, "row"))
      .toEqual({ width: 50, height: 20 });
    await page.getByTestId("toggle-wide").click();
    await expect
      .poll(async () => sizeOf(page, "row"))
      .toEqual({ width: 150, height: 30 });
    const stack = await sizeOf(page, "column");
    const before = stack?.width ?? 0;
    const viewport = page.viewportSize() ?? { width: 1280, height: 720 };
    await page.setViewportSize({
      width: viewport.width - 200,
      height: viewport.height,
    });
    await expect
      .poll(async () => {
        const size = await sizeOf(page, "column");
        return size?.width;
      })
      .toBeLessThan(before);
    expect(await sizeOf(page, "column")).toEqual(
      await borderBox(page.getByTestId("resized-column")),
    );
  });

  test("stops reporting once the element is gone", async ({ page }) => {
    await open(page);
    await expect
      .poll(async () => Object.keys(await sizes(page)))
      .toHaveLength(3);
    await page.getByTestId("toggle-shown").click();
    await expect(page.getByTestId("resized-column")).toHaveCount(0);
    const count = await page.getByTestId("resizes").textContent();
    const viewport = page.viewportSize() ?? { width: 1280, height: 720 };
    await page.setViewportSize({
      width: viewport.width - 300,
      height: viewport.height,
    });
    await frames(page, 10);
    await expect(page.getByTestId("resizes")).toHaveText(count ?? "");
  });
});

test("a native component forwards its event handlers, attributes, and attachments to its root", async ({
  page,
}) => {
  await open(page);
  const stack = page.getByTestId("clickable");
  await expect(stack).toHaveAttribute("aria-label", "Clickable stack");
  await expect(page.getByTestId("attached")).toContainText("flex-col");
  await page.getByTestId("clicks").click();
  await expect(page.getByTestId("clicks")).toHaveText("1");
});

test.describe("scrollid", () => {
  test("scrolls the tagged row to the top when the state changes, without reporting it back", async ({
    page,
  }) => {
    await open(page);
    await expect.poll(async () => offsetOf(page, "row-15")).toBeLessThan(1);
    await page.getByTestId("show-card").click();
    await expect(page.getByTestId("top")).toHaveText('"card" string');
    await expect.poll(async () => offsetOf(page, "row-card")).toBeLessThan(1);
    await frames(page, 5);
    await expect(page.getByTestId("top-changes")).toHaveText("0");
  });

  test("reports the tagged row at the top as the user scrolls, with its own type", async ({
    page,
  }) => {
    await open(page);
    await page.getByTestId("rows").hover();
    await page.mouse.wheel(0, -2000);
    await expect(page.getByTestId("top")).toHaveText("1 number");
    await frames(page, 10);
    const changes = Number(await page.getByTestId("top-changes").textContent());
    expect(changes).toBeGreaterThan(0);
    await page.getByTestId("rows").evaluate((rows) => {
      const card = rows.querySelector("[data-testid='row-card']");
      rows.scrollTop +=
        (card?.getBoundingClientRect().top ?? 0) -
        rows.getBoundingClientRect().top +
        5;
    });
    await expect(page.getByTestId("top")).toHaveText('"card" string');
    await expect(page.getByTestId("top-changes")).toHaveText(
      String(changes + 1),
    );
  });

  test("scrolldisabled keeps the rows in place until it turns off", async ({
    page,
  }) => {
    await open(page);
    const rows = page.getByTestId("rows");
    const scrollTop = async (): Promise<number> =>
      rows.evaluate((element) => element.scrollTop);
    await page.getByTestId("lock").click();
    await expect
      .poll(async () =>
        rows.evaluate((element) => getComputedStyle(element).overflowY),
      )
      .toBe("hidden");
    const locked = await scrollTop();
    expect(locked).toBeGreaterThan(0);
    await rows.hover();
    await page.mouse.wheel(0, 300);
    await frames(page, 10);
    expect(await scrollTop()).toBe(locked);
    await page.getByTestId("lock").click();
    await rows.hover();
    await page.mouse.wheel(0, 300);
    await expect.poll(scrollTop).toBeGreaterThan(locked);
  });
});

test.describe("onsnscrollphase", () => {
  test("goes from animating to idle for a scroll the app starts", async ({
    page,
  }) => {
    await open(page);
    await expect(page.getByTestId("phases")).toHaveText("");
    await page.getByTestId("rows").evaluate((rows) => {
      rows.scrollTo({ top: 0, behavior: "smooth" });
    });
    await expect(page.getByTestId("phases")).toHaveText("animating idle");
    await expect(page.getByTestId("velocities")).toHaveText("0");
  });

  test("goes from interacting to idle with a velocity for a wheel scroll", async ({
    page,
  }) => {
    await open(page);
    await page.getByTestId("rows").hover();
    await page.mouse.wheel(0, -400);
    await expect(page.getByTestId("phases")).toHaveText(
      /^interacting(?: decelerating)? idle$/,
      { timeout: 20_000 },
    );
    await expect(page.getByTestId("velocities")).not.toHaveText("0");
  });
});

test.describe("bind:focus", () => {
  test("moves focus to the field whose focusid the state names, and blurs it for null", async ({
    page,
  }) => {
    await open(page);
    await page.getByTestId("edit-email").dispatchEvent("click");
    await expect(page.getByTestId("email")).toBeFocused();
    await page.getByTestId("edit-code").dispatchEvent("click");
    await expect(page.getByTestId("code")).toBeFocused();
    await expect(page.getByTestId("field")).toHaveText("1 number");
    await page.getByTestId("done").dispatchEvent("click");
    await expect(page.getByTestId("code")).not.toBeFocused();
    await expect(page.getByTestId("field")).toHaveText("null object");
    await expect(page.getByTestId("focus-changes")).toHaveText("0");
  });

  test("reports the focusid of the field the user focuses, and null when focus leaves", async ({
    page,
  }) => {
    await open(page);
    await page.getByTestId("password").click();
    await expect(page.getByTestId("field")).toHaveText('"password" string');
    await page.getByTestId("code").click();
    await expect(page.getByTestId("field")).toHaveText("1 number");
    await page.getByTestId("outside").click();
    await expect(page.getByTestId("field")).toHaveText("null object");
    await expect(page.getByTestId("focus-changes")).toHaveText("3");
  });
});

test("focused moves focus to the element and bind:focused follows it", async ({
  page,
}) => {
  await open(page);
  await page.getByTestId("focus-track").dispatchEvent("click");
  await expect(page.getByTestId("track")).toBeFocused();
  await page.getByTestId("blur-track").dispatchEvent("click");
  await expect(page.getByTestId("track")).not.toBeFocused();
  await page.getByTestId("focus-name").dispatchEvent("click");
  await expect(page.getByTestId("name")).toBeFocused();
  await expect(page.getByTestId("name-focused")).toHaveText("true");
  await page.getByTestId("outside").click();
  await expect(page.getByTestId("name-focused")).toHaveText("false");
  await page.getByTestId("name").click();
  await expect(page.getByTestId("name-focused")).toHaveText("true");
});
