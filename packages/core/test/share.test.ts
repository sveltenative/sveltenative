import { expect, it } from "vitest";
import { installWindow } from "#dom/window";
import { finishShare, internals } from "#headless-internals";
import { nativeHost } from "#renderer";
import { render } from "@sveltenative/core/headless";
import Counter from "./fixtures/Counter.svelte";

it("shares through the host's share sheet", async () => {
  const app = render(Counter);
  const host = nativeHost();
  if (host == null) throw new Error("the headless host is not connected");
  host.url = "http://app.test/notes/";
  installWindow();
  expect(navigator.canShare({})).toBe(false);
  expect(navigator.canShare({ files: [new File([], "hello.txt")] })).toBe(
    false,
  );
  expect(navigator.canShare({ url: "hello" })).toBe(true);
  await expect(navigator.share({})).rejects.toThrow(TypeError);

  const done = navigator.share({ title: "hello", url: "hello" });
  expect(internals(app).shares).toEqual([
    { id: 1, title: "hello", text: "", url: "http://app.test/notes/hello" },
  ]);
  await expect(navigator.share({ text: "again" })).rejects.toMatchObject({
    name: "InvalidStateError",
  });
  finishShare(app, true);
  await expect(done).resolves.toBeUndefined();

  const canceled = navigator.share({ text: "hello" });
  finishShare(app, false);
  await expect(canceled).rejects.toMatchObject({ name: "AbortError" });

  const dismissed = navigator.share({ text: "hello" });
  expect(app.dismiss()).toBe(true);
  await expect(dismissed).rejects.toMatchObject({ name: "AbortError" });
});
