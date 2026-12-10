import { expect, it } from "vitest";
import type { SNElement } from "#renderer";
import { document, hostInput } from "#renderer";
import { render } from "@sveltenative/core/headless";
import Validation from "./fixtures/Validation.svelte";

it("keeps a text field's selection in sync with the native field both ways", async () => {
  const app = render(Validation);
  const name = app.find(
    (element: SNElement) =>
      element.attributes.get("class")?.split(" ").includes("name") === true,
  );
  app.type(name, "hello");
  expect([name.selectionStart, name.selectionEnd]).toEqual([5, 5]);
  name.setSelectionRange(1, 3, "backward");
  expect(app.web.selections.get(name.nodeId)).toEqual({
    start: 1,
    end: 3,
    direction: "backward",
  });
  const events: Array<string> = [];
  for (const type of ["selectionchange", "select"])
    name.addEventListener(type, () => {
      events.push(type);
    });
  await new Promise((resolve) => setTimeout(resolve, 0));
  events.length = 0;
  app.web.selectRange(name.nodeId, 0, 4);
  expect([
    name.selectionStart,
    name.selectionEnd,
    name.selectionDirection,
  ]).toEqual([0, 4, "none"]);
  expect(document.getSelection().toString()).toBe("hell");
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(events).toEqual(["selectionchange", "select"]);
  app.web.selectRange(name.nodeId, 2, 2);
  app.type(name, "!");
  expect([name.value, name.selectionStart]).toEqual(["hello!", 6]);
  await app.destroy();
});

it("moves the native caret to the end when a script sets the value", async () => {
  const app = render(Validation);
  const name = app.find(
    (element: SNElement) =>
      element.attributes.get("class")?.split(" ").includes("name") === true,
  );
  app.type(name, "hi");
  name.setSelectionRange(1, 1);
  name.value = "hello world";
  expect(app.web.selections.get(name.nodeId)).toEqual({
    start: 11,
    end: 11,
    direction: "none",
  });
  await app.destroy();
});

it("keeps the native caret where the user typed in the middle of a field", async () => {
  const app = render(Validation);
  const name = app.find(
    (element: SNElement) =>
      element.attributes.get("class")?.split(" ").includes("name") === true,
  );
  app.type(name, "hello");
  app.web.selectRange(name.nodeId, 1, 4);
  hostInput(name.nodeId, "hXo");
  expect(app.web.selections.get(name.nodeId)).toEqual({
    start: 1,
    end: 4,
    direction: "none",
  });
  expect([name.value, name.selectionStart, name.selectionEnd]).toEqual([
    "hXo",
    2,
    2,
  ]);
  await app.destroy();
});
