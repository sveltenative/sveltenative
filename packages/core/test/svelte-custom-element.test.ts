import "#dom/html-element";
import { flushSync } from "svelte";
import { describe, expect, it } from "vitest";
import { installWindow } from "#dom/window";
import { render } from "@sveltenative/core/headless";

installWindow();
const { default: GreetingUser } =
  await import("./fixtures/GreetingUser.svelte");

const settle = async (): Promise<void> => {
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
  flushSync();
};

describe("svelte custom element output", () => {
  it("defines the element, passes props, slots children, and injects its styles", async () => {
    const app = render(GreetingUser, { viewport: { width: 390, height: 844 } });
    await settle();
    const host = app.byTag("sn-greeting");
    const root = host.shadowRoot;
    const line = root?.querySelector("p");
    expect(customElements.get("sn-greeting")).toBeTypeOf("function");
    expect(line?.textContent).toBe("Hello Ada 3 2");
    expect(line == null ? null : app.style(line, "padding-top")).toBe("7px");
    expect(
      root
        ?.querySelector("slot[name=extra]")
        ?.assignedElements()
        .map((element) => element.localName),
    ).toEqual(["span"]);
    expect(app.rect(app.byTag("b")).height).toBeGreaterThan(0);
    app.click(app.byTag("button"));
    await settle();
    expect(line?.textContent).toBe("Hello Ada 4 3");
    host.setAttribute("count", "9");
    await settle();
    expect(line?.textContent).toBe("Hello Ada 9 3");
    await app.destroy();
  });
});
