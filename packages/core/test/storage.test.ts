import { expect, it } from "vitest";
import { createStorage } from "#web/storage";

it("reads the stored items on first use, not on creation", () => {
  const writes: Array<[string, string | null]> = [];
  let loads = 0;
  const storage = createStorage({
    load: () => {
      loads++;
      return JSON.stringify({ theme: "dark", count: "2" });
    },
    set: (key, value) => {
      writes.push([key, value]);
    },
    clear: () => {
      writes.push(["", null]);
    },
  });
  expect(loads).toBe(0);
  expect("theme" in storage).toBe(true);
  expect(loads).toBe(1);
  expect(storage.getItem("count")).toBe("2");
  storage.setItem("count", "3");
  expect([storage.length, Reflect.get(storage, "count"), loads]).toEqual([
    2,
    "3",
    1,
  ]);
  expect(writes).toEqual([["count", "3"]]);
});
