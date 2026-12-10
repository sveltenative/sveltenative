import { describe, expect, it, vi } from "vitest";
import { stats } from "#headless-internals";
import { document } from "#renderer";
import { render } from "@sveltenative/core/headless";
import Counter from "./fixtures/Counter.svelte";
import Posts from "./fixtures/Posts.svelte";

describe("incremental updates", () => {
  it("touch a bounded number of nodes however long the list is", async () => {
    const app = render(Posts, { viewport: { width: 390, height: 844 } });
    const label = (element: Parameters<typeof app.text>[0]) =>
      app.text(element).replaceAll(/\s+/g, " ").trim();
    const button = (text: string) =>
      app.find(
        (element) => element.localName === "button" && label(element) === text,
      );
    const like = (): ReturnType<typeof stats> => {
      const target = button("Like 3");
      stats(app);
      app.tap(target);
      const counts = stats(app);
      app.tap(target);
      return counts;
    };
    like();
    const short = like();
    app.tap(button("More"));
    app.tap(button("More"));
    like();
    const long = like();

    expect(label(button("Like 419"))).toBe("Like 419");
    expect(long).toEqual(short);
    expect(long.full).toBe(0);
    for (const count of [
      long.restyled,
      long.laidOut,
      long.placed,
      long.accessible,
      long.sent,
    ])
      expect(count).toBeLessThan(40);
    await app.destroy();
  });

  it("removes list items without walking the items that stay", async () => {
    const app = render(Counter);
    const list = document.createElement("ol");
    for (let index = 0; index < 400; index++) {
      const item = document.createElement("li");
      item.append(document.createElement("span"), String(index));
      list.append(item);
    }
    document.body.append(list);
    let owner: object | null = list;
    while (owner != null && !Object.hasOwn(owner, "nodes"))
      owner = Object.getPrototypeOf(owner) as object | null;
    if (owner == null) throw new Error("no nodes() on the element prototype");
    const walks = vi.spyOn(owner as { nodes: () => unknown }, "nodes");
    while (list.lastChild != null) list.lastChild.remove();
    expect(walks.mock.calls.length).toBeLessThan(2000);
    walks.mockRestore();
    list.remove();
    await app.destroy();
  });
});
