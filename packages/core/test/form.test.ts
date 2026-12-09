import { expect, it } from "vitest";
import type { SNElement } from "@sveltenative/core/renderer";
import { render } from "@sveltenative/core/headless";
import Form from "./fixtures/Form.svelte";

function byClass(app: ReturnType<typeof render>, name: string): SNElement {
  return app.find((element) =>
    (element.attributes.get("class") ?? "").split(" ").includes(name),
  );
}

it("binds text, number, checkbox, radio, and group values through typing and taps", async () => {
  const app = render(Form);
  const state = byClass(app, "state");
  app.type(byClass(app, "title"), "milk");
  app.type(byClass(app, "amount"), "2");
  app.click(byClass(app, "done"));
  app.click(byClass(app, "s"));
  app.click(byClass(app, "tag-b"));
  app.click(byClass(app, "tag-a"));
  expect(app.text(state)).toBe("milk|12|true|s|b,a|false|");
  app.click(byClass(app, "tag-b"));
  app.type(byClass(app, "amount"), "");
  expect(app.text(state)).toBe("milk|12|true|s|a|false|");
  expect(byClass(app, "m").checked).toBe(false);
  await app.destroy();
});

it("reverts a checkbox when its click is canceled", async () => {
  const app = render(Form);
  const guarded = byClass(app, "guarded");
  app.click(guarded);
  expect(guarded.checked).toBe(false);
  expect(app.text(byClass(app, "state"))).toContain("|false|");
  await app.destroy();
});

it("submits on Enter, fires change on commit, and persists to localStorage", async () => {
  const storage = new Map<string, string>();
  const app = render(Form, { storage });
  const title = byClass(app, "title");
  app.type(title, "bread\n");
  expect(app.text(byClass(app, "submitted"))).toBe("bread");
  expect(title.value).toBe("");
  expect(app.focused()).toBe(title);
  app.click(byClass(app, "state"));
  expect(app.focused().tag).toBe("body");
  expect(app.text(byClass(app, "events"))).toBe("focus,input,change,blur");
  expect(storage.get("saved")).toBe("bread");
  await app.destroy();

  const again = render(Form, { storage });
  expect(again.text(byClass(again, "saved"))).toBe("bread");
  await again.destroy();
});

it("focuses a textarea through its label and keeps newlines", async () => {
  const app = render(Form);
  const notes = app.byTag("textarea");
  app.click(app.find((element) => element.attributes.get("for") === "notes"));
  expect(app.focused()).toBe(notes);
  app.type(notes, "a\nb");
  expect(notes.value).toBe("a\nb");
  await app.destroy();
});

it("scrolls an overflow container and clamps to its range", async () => {
  const app = render(Form);
  const scroller = byClass(app, "scroller");
  expect(app.scrollState(scroller)).toMatchObject({
    axes: 3,
    contentHeight: 400,
  });
  app.scroll(scroller, 0, 1000);
  expect(scroller.scrollTop).toBe(300);
  scroller.scrollTop = 50;
  expect(app.scrollState(scroller).y).toBe(50);
  await app.destroy();
});

it("resolves env(safe-area-inset-*) from the viewport", async () => {
  const plain = render(Form);
  expect(plain.style(byClass(plain, "safe"), "padding-top")).toBe("0px");
  await plain.destroy();
  const notched = render(Form, {
    viewport: { width: 390, height: 844, safeArea: [47, 0, 34, 0] },
  });
  expect(notched.style(byClass(notched, "safe"), "padding-top")).toBe("47px");
  await notched.destroy();
});

it("resolves system colors and form controls from the used color-scheme", async () => {
  const light = render(Form, {
    viewport: { width: 390, height: 844, dark: true },
  });
  expect(light.style(byClass(light, "title"), "background-color")).toBe(
    "rgb(255, 255, 255)",
  );
  const scheme = byClass(light, "scheme");
  expect(light.style(scheme, "background-color")).toBe("rgb(59, 59, 59)");
  expect(light.style(scheme, "color")).toBe("rgb(255, 255, 255)");
  expect(light.style(byClass(light, "only-light"), "color")).toBe(
    "rgb(0, 0, 0)",
  );
  await light.destroy();
  const day = render(Form, {
    viewport: { width: 390, height: 844, dark: false },
  });
  expect(day.style(byClass(day, "scheme"), "background-color")).toBe(
    "rgb(255, 255, 255)",
  );
  await day.destroy();
});
