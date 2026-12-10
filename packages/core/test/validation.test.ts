import { expect, it } from "vitest";
import type { SNElement } from "#renderer";
import { render } from "@sveltenative/core/headless";
import Validation from "./fixtures/Validation.svelte";

type App = ReturnType<typeof render>;

function byClass(app: App, name: string): SNElement {
  return app.find(
    (element) =>
      element.attributes.get("class")?.split(" ").includes(name) === true,
  );
}

it("checks lengths only after the user edits, and marks the field user-invalid once the edit is committed", async () => {
  const app = render(Validation);
  const name = byClass(app, "name");
  name.value = "toolong";
  expect(name.validity.tooLong).toBe(false);
  name.value = "";
  app.type(name, "ab");
  expect(name.validity.tooShort).toBe(true);
  expect(name.validationMessage).toBe(
    "Please lengthen this text to 3 characters or more (you are currently using 2 characters).",
  );
  expect(name.matches(":user-invalid")).toBe(false);
  app.type(name, "cdefg");
  expect(name.validity.tooLong).toBe(true);
  app.blur();
  expect(name.matches(":user-invalid")).toBe(true);
  expect(app.style(name, "border-top-color")).toBe("rgb(255, 0, 0)");
  app.type(name, "");
  name.value = "abc";
  app.blur();
  expect(name.matches(":user-valid")).toBe(true);
  await app.destroy();
});

it("blocks a submit with invalid fields, fires invalid at each, and focuses the first", async () => {
  const app = render(Validation);
  const name = byClass(app, "name");
  const email = byClass(app, "email");
  const log = byClass(app, "log");
  app.click(byClass(app, "save"));
  expect(app.text(log)).toBe("invalid name, invalid email");
  expect(app.focused()).toBe(name);
  expect(email.matches(":user-invalid")).toBe(true);
  app.type(name, "milk");
  app.type(email, "milk@\n");
  expect(app.text(log)).toBe("invalid name, invalid email, invalid email");
  expect(app.focused()).toBe(email);
  expect(email.validationMessage).toBe(
    "Please enter a part following '@'. 'milk@' is incomplete.",
  );
  app.type(email, "shop.test\n");
  expect(app.text(log)).toBe(
    "invalid name, invalid email, invalid email, submit milk",
  );
  await app.destroy();
});

it("reports bad input when the user types something that is not a number", async () => {
  const app = render(Validation);
  const count = byClass(app, "count");
  count.value = "x";
  expect([count.value, count.validity.badInput]).toEqual(["", false]);
  app.type(count, "1e");
  expect([
    count.value,
    count.validity.badInput,
    count.validationMessage,
  ]).toEqual(["", true, "Please enter a number."]);
  await app.destroy();
});

it("shows the validation bubble next to the first invalid field and hides it when the user types", async () => {
  const app = render(Validation);
  const name = byClass(app, "name");
  const email = byClass(app, "email");
  app.click(byClass(app, "save"));
  expect(app.web.bubble).toEqual({
    id: name.nodeId,
    message: "Please fill out this field.",
  });
  app.type(name, "milk");
  expect(app.web.bubble).toBeNull();
  expect(email.reportValidity()).toBe(false);
  expect(app.web.bubble).toEqual({
    id: email.nodeId,
    message: "Please fill out this field.",
  });
  app.blur();
  expect(app.web.bubble).toBeNull();
  expect(app.web.bubbles).toHaveLength(2);
  await app.destroy();
});
