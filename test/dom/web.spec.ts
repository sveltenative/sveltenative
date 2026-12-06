import type { Page } from "playwright/test";
import { expect, test } from "playwright/test";

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await page.locator("html[data-hydrated]").waitFor({ state: "attached" });
}

test.describe("server rendering without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the root screen renders its title, HTML, stacks, and label", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page).toHaveTitle("Inbox");
    await expect(page.getByRole("region", { name: "Inbox" })).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 1, name: "Inbox" }),
    ).toBeVisible();
    await expect(page.getByTestId("unread")).toHaveText("● Unread");
    await expect(page.getByTestId("unread-icon")).toBeVisible();
    await expect(page.getByTestId("subject")).toHaveText("Engine notes");
    await expect(page.getByTestId("count")).toHaveText("Count: 0");
  });

  test("a link loads the screen it points to", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Settings" }).click();
    await expect(page).toHaveURL("/settings");
    await expect(page).toHaveTitle("Settings");
    await expect(
      page.getByRole("heading", { level: 1, name: "Settings" }),
    ).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Name" })).toBeVisible();
  });

  test("an unknown path renders the error screen", async ({ page }) => {
    await page.goto("/nowhere");
    await expect(page.getByText("404")).toBeVisible();
    await expect(page.getByText("Not Found")).toBeVisible();
  });
});

test.describe("layout", () => {
  test("stacks lay out their children as on native", async ({ page }) => {
    await open(page, "/");
    const box = async (id: string): Promise<DOMRect> =>
      page.getByTestId(id).evaluate((node) => node.getBoundingClientRect());
    const [column, label, row, sender, subject, under, over] =
      await Promise.all(
        ["column", "unread", "row", "sender", "subject", "under", "over"].map(
          async (id) => box(id),
        ),
      );
    if (
      column == null ||
      label == null ||
      row == null ||
      sender == null ||
      subject == null ||
      under == null ||
      over == null
    )
      throw new Error("An element is missing.");
    expect(label.left).toBe(column.left);
    expect(row.top - label.bottom).toBe(12);
    expect(sender.left).toBe(row.left);
    expect(subject.left).toBeGreaterThan(sender.right);
    expect(
      Math.abs(sender.top + sender.height / 2 - (row.top + row.height / 2)),
    ).toBeLessThan(1);
    expect(
      Math.abs(over.left + over.width / 2 - (under.left + under.width / 2)),
    ).toBeLessThan(1);
    expect(
      Math.abs(over.top + over.height / 2 - (under.top + under.height / 2)),
    ).toBeLessThan(1);
    expect(under.width).toBe(40);
  });

  test("a div lays out by its Tailwind classes as on native", async ({
    page,
  }) => {
    await open(page, "/");
    const [column, boxes, box, filler] = await Promise.all(
      ["column", "boxes", "box", "filler"].map(async (id) =>
        page.getByTestId(id).evaluate((node) => node.getBoundingClientRect()),
      ),
    );
    if (column == null || boxes == null || box == null || filler == null)
      throw new Error("An element is missing.");
    const frame = ({ x, y, width, height }: DOMRect): Array<number> => [
      x - boxes.x,
      y - boxes.y,
      width,
      height,
    ];
    expect(boxes.x).toBe(column.x);
    expect(frame(boxes)).toEqual([0, 0, 160, 24]);
    expect(frame(box)).toEqual([4, 4, 16, 16]);
    expect(frame(filler)).toEqual([28, 8, 128, 8]);
  });

  test("a link's classes override the standalone link's tap target", async ({
    page,
  }) => {
    await open(page, "/");
    const styles = await page.getByTestId("column").evaluate((column) =>
      ["a", "div"].flatMap((tag) =>
        ["", "flex flex-col items-start"].map((classes) => {
          const block = document.createElement("div");
          const element = document.createElement(tag);
          element.setAttribute("href", "/settings");
          element.className = classes;
          block.append(element);
          column.append(block);
          const { display, alignItems, minBlockSize } =
            getComputedStyle(element);
          block.remove();
          return { tag, classes, display, alignItems, minBlockSize };
        }),
      ),
    );
    const [link, styledLink, , styledDiv] = styles;
    expect(link).toMatchObject({
      display: "inline-flex",
      alignItems: "center",
      minBlockSize: "24px",
    });
    expect(styledLink).toMatchObject({
      display: styledDiv?.display,
      alignItems: styledDiv?.alignItems,
    });
  });

  test("an element's classes override its default styles", async ({ page }) => {
    await open(page, "/");
    const styles = await page.getByTestId("column").evaluate((column) => {
      const measure = (
        tag: string,
        attributes: Record<string, string>,
        classes: string,
      ): Record<string, string> => {
        const element = document.createElement(tag);
        for (const [name, value] of Object.entries(attributes))
          element.setAttribute(name, value);
        element.className = classes;
        column.append(element);
        const { color, backgroundColor, paddingTop, width, objectFit } =
          getComputedStyle(element);
        element.remove();
        return { color, backgroundColor, paddingTop, width, objectFit };
      };
      const classes = "bg-black p-4 text-white size-4 object-cover";
      const tint = document.createElement("span");
      tint.style.color = "var(--sn-tint)";
      column.append(tint);
      const tinted = getComputedStyle(tint).color;
      tint.remove();
      return {
        tinted,
        plainButton: measure("button", {}, ""),
        button: measure("button", {}, classes),
        plainInput: measure("input", { type: "text" }, ""),
        input: measure("input", { type: "text" }, classes),
        plainCheckbox: measure("input", { type: "checkbox" }, ""),
        checkbox: measure("input", { type: "checkbox" }, classes),
        plainImage: measure("img", { src: "data:," }, ""),
        image: measure("img", { src: "data:," }, classes),
      };
    });
    expect(styles.plainButton).toMatchObject({
      color: styles.tinted,
      paddingTop: "0px",
    });
    expect(styles.button).toMatchObject({
      color: "rgb(255, 255, 255)",
      backgroundColor: "rgb(0, 0, 0)",
      paddingTop: "16px",
    });
    expect(styles.plainInput.paddingTop).toBe("7px");
    expect(styles.input).toMatchObject({
      backgroundColor: "rgb(0, 0, 0)",
      paddingTop: "16px",
    });
    expect(styles.plainCheckbox.width).toBe("24px");
    expect(styles.checkbox.width).toBe("16px");
    expect(styles.plainImage.objectFit).toBe("contain");
    expect(styles.image.objectFit).toBe("cover");
  });
});

test.describe("hydration", () => {
  test("a button updates state after hydration", async ({ page }) => {
    await open(page, "/");
    await page.getByTestId("count").click();
    await expect(page.getByTestId("count")).toHaveText("Count: 1");
  });

  test("typing goes in one character at a time without losing focus", async ({
    page,
  }) => {
    await open(page, "/settings");
    const field = page.getByRole("textbox", { name: "Name" });
    await field.click();
    await field.pressSequentially("Ada Lovelace", { delay: 25 });
    await expect(field).toBeFocused();
    await expect(field).toHaveValue("Ada Lovelace");
    await expect(page.getByTestId("echo")).toHaveText("Hello, Ada Lovelace");
  });

  test("no console error or hydration mismatch", async ({ page }) => {
    const problems: Array<string> = [];
    page.on("console", (message) => {
      if (message.type() === "error" || message.type() === "warning")
        problems.push(message.text());
    });
    page.on("pageerror", (error) => {
      problems.push(error.message);
    });
    await open(page, "/");
    await open(page, "/settings");
    await open(page, "/messages/2/thread");
    await open(page, "/mail");
    await open(page, "/menus");
    expect(problems).toEqual([]);
  });
});
