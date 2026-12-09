import type { SNElement } from "@sveltenative/core/internal/renderer";
import { render } from "@sveltenative/core/headless";
import { expect, it } from "vitest";
import App from "./App.svelte";

type Rendered = ReturnType<typeof render>;

function all(
  app: Rendered,
  isMatch: (element: SNElement) => boolean,
): Array<SNElement> {
  return [...app.elements()].filter((element) => isMatch(element));
}

function text(app: Rendered, element?: SNElement): string {
  return app.text(element).replaceAll(/\s+/g, " ").trim();
}

function titles(app: Rendered): Array<string> {
  return all(app, (element) => element.tag === "span").map((span) =>
    text(app, span),
  );
}

function span(app: Rendered, title: string): SNElement {
  return app.find(
    (element) => element.tag === "span" && text(app, element) === title,
  );
}

function byClass(app: Rendered, name: string): SNElement {
  return app.find((element) =>
    (element.attributes.get("class") ?? "").split(" ").includes(name),
  );
}

function input(app: Rendered): SNElement {
  return byClass(app, "new");
}

function checkbox(app: Rendered, title: string): SNElement {
  const label = span(app, title).parent as SNElement;
  return app.find(
    (element) => element.tag === "input" && element.parent === label,
  );
}

it("adds todos with Enter and the Add button, and ignores blank ones", async () => {
  const app = render(App);
  const add = byClass(app, "add");
  expect(add.disabled).toBe(true);
  expect(text(app)).toContain("Nothing to do yet.");

  app.type(input(app), "Buy milk\n");
  app.type(input(app), " ".repeat(3));
  expect(add.disabled).toBe(true);
  app.type(input(app), "Walk the dog");
  expect(add.disabled).toBe(false);
  app.click(add);

  expect(titles(app)).toEqual(["Buy milk", "Walk the dog"]);
  expect(input(app).value).toBe("");
  expect(text(app, byClass(app, "remaining"))).toBe("2 items left");
  await app.destroy();
});

it("checks, filters, deletes, and clears todos", async () => {
  const app = render(App);
  app.type(input(app), "One\nTwo\nThree\n");
  app.click(span(app, "Two"));
  expect(checkbox(app, "Two").checked).toBe(true);
  expect(app.style(span(app, "Two"), "text-decoration-line")).toBe(
    "line-through",
  );
  expect(app.style(span(app, "One"), "text-decoration-line")).toBe("none");

  app.click(
    app.find(
      (element) => element.tag === "button" && text(app, element) === "Done",
    ),
  );
  expect(titles(app)).toEqual(["Two"]);
  app.click(
    app.find(
      (element) => element.tag === "button" && text(app, element) === "Active",
    ),
  );
  expect(titles(app)).toEqual(["One", "Three"]);
  app.click(
    app.find(
      (element) => element.tag === "button" && text(app, element) === "All",
    ),
  );

  app.click(
    app.find(
      (element) => element.attributes.get("aria-label") === "Delete Three",
    ),
  );
  expect(titles(app)).toEqual(["One", "Two"]);
  app.click(byClass(app, "clear"));
  expect(titles(app)).toEqual(["One"]);
  expect(text(app)).toContain("1 item left");
  await app.destroy();
});

it("keeps todos across launches", async () => {
  const storage = new Map<string, string>();
  const first = render(App, { storage });
  first.type(input(first), "Persist me\n");
  first.click(span(first, "Persist me"));
  await first.destroy();

  const second = render(App, { storage });
  expect(titles(second)).toEqual(["Persist me"]);
  expect(checkbox(second, "Persist me").checked).toBe(true);
  await second.destroy();
});

it("pads the content past the safe areas and scrolls a long list", async () => {
  const app = render(App, {
    viewport: { width: 390, height: 844, safeArea: [59, 0, 34, 0] },
  });
  const main = app.byTag("main");
  expect(app.style(main, "padding-top")).toBe("83px");
  for (let index = 1; index <= 30; index++)
    app.type(input(app), `Todo ${index}\n`);
  const root = app.scrollState(main.parent?.parent as SNElement);
  expect(root.contentHeight).toBeGreaterThan(844);
  await app.destroy();
});
