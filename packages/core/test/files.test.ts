import { expect, it } from "vitest";
import { document } from "#renderer";
import { FormData } from "#web/form-data";
import { render } from "@sveltenative/core/headless";
import Counter from "./fixtures/Counter.svelte";

it("picks files through the native picker and submits them with the form", async () => {
  const app = render(Counter);
  const form = document.createElement("form");
  const input = document.createElement("input");
  input.type = "file";
  input.setAttribute("name", "photos");
  input.setAttribute("accept", "image/*");
  input.toggleAttribute("multiple", true);
  form.append(input);
  document.body.append(form);
  const events: Array<string> = [];
  for (const type of ["input", "change", "cancel"])
    input.addEventListener(type, () => {
      events.push(type);
    });
  app.click(input);
  expect(app.web.pick).toEqual({
    id: input.nodeId,
    accept: "image/*",
    isMultiple: true,
  });
  app.web.cancelPick();
  expect(events).toEqual(["cancel"]);
  app.click(input);
  app.web.choose([
    { name: "a.png", type: "image/png", lastModified: 5, data: "first" },
    { name: "b.jpg", type: "image/jpeg", data: new Uint8Array([1, 2]) },
  ]);
  expect(events).toEqual(["cancel", "input", "change"]);
  const files = [...(input.files ?? [])];
  expect(
    files.map((file) => [file.name, file.type, file.size, file.lastModified]),
  ).toEqual([
    ["a.png", "image/png", 5, 5],
    ["b.jpg", "image/jpeg", 2, 0],
  ]);
  expect(await files[0]?.text()).toBe("first");
  expect(input.value).toBe(String.raw`C:\fakepath\a.png`);
  const entries = [...new FormData(form)];
  expect(
    entries.map(([name, value]) => [
      name,
      typeof value === "string" ? value : value.name,
    ]),
  ).toEqual([
    ["photos", "a.png"],
    ["photos", "b.jpg"],
  ]);
  form.remove();
  await app.destroy();
});
