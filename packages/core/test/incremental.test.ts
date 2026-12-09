import { describe, expect, it } from "vitest";
import { render } from "@sveltenative/core/headless";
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
    const like = (): ReturnType<typeof app.stats> => {
      const target = button("Like 3");
      app.stats();
      app.click(target);
      const stats = app.stats();
      app.click(target);
      return stats;
    };
    like();
    const short = like();
    app.click(button("More"));
    app.click(button("More"));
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
});
