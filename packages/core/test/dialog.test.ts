import { describe, expect, it } from "vitest";
import { installWindow } from "#dom/window";
import { nativeHost } from "#renderer";
import { render } from "@sveltenative/core/headless";
import Dialogs from "./fixtures/Dialogs.svelte";

const viewport = { width: 390, height: 844 };

function setup(): {
  app: ReturnType<typeof render>;
  byClass: (name: string) => HTMLElement;
  dialog: HTMLDialogElement;
} {
  const app = render(Dialogs, { viewport });
  installWindow();
  const byClass = (name: string): HTMLElement =>
    app.find((element) => element.classList.contains(name));
  const dialog = app.find(
    (element) => element.localName === "dialog",
  ) as HTMLDialogElement;
  return { app, byClass, dialog };
}

describe("dialogs and popovers", () => {
  it("opens a modal dialog, focuses its autofocus field, and blocks the page", async () => {
    const { app, byClass, dialog } = setup();
    app.tap(byClass("opener"));
    expect(dialog.open).toBe(true);
    expect(app.focused()).toBe(byClass("field"));
    expect(app.style(dialog, "position")).toBe("fixed");
    app.tap(byClass("outside"));
    expect(app.text(byClass("outside-taps"))).toBe("0");
    expect(dialog.open).toBe(true);
    app.tap(byClass("close"));
    expect(dialog.open).toBe(false);
    expect(dialog.returnValue).toBe("done");
    expect(app.focused()).toBe(byClass("opener"));
    await new Promise((resolve) => setTimeout(resolve, 10));
    app.settle();
    expect(app.text(byClass("closes"))).toBe("1");
    app.tap(byClass("outside"));
    expect(app.text(byClass("outside-taps"))).toBe("1");
    await app.destroy();
  });

  it("closes the modal dialog on Escape, the escape gesture, and Android back", async () => {
    const { app, byClass, dialog } = setup();
    app.tap(byClass("opener"));
    expect(app.press(byClass("field"), "Escape")).toBe(false);
    expect(dialog.open).toBe(false);
    app.tap(byClass("opener"));
    expect(app.act(byClass("field"), "escape")).toBe(true);
    expect(dialog.open).toBe(false);
    app.tap(byClass("opener"));
    dialog.addEventListener("cancel", (event) => event.preventDefault(), {
      once: true,
    });
    expect(nativeHost()?.back?.()).toBe(true);
    expect(dialog.open).toBe(true);
    expect(nativeHost()?.back?.()).toBe(true);
    expect(dialog.open).toBe(false);
    await app.destroy();
  });

  it("toggles a popover from its invoker and light-dismisses it", async () => {
    const { app, byClass } = setup();
    const menu = app.find((element) => element.id === "menu");
    expect(app.style(menu, "display")).toBe("none");
    app.tap(byClass("menu-button"));
    expect(menu.matches(":popover-open")).toBe(true);
    expect(app.style(menu, "display")).toBe("block");
    expect(app.style(menu, "position")).toBe("fixed");
    app.tap(byClass("item"));
    expect(menu.matches(":popover-open")).toBe(true);
    app.tap(byClass("outside"));
    expect(menu.matches(":popover-open")).toBe(false);
    expect(app.text(byClass("outside-taps"))).toBe("1");
    app.tap(byClass("menu-button"));
    app.tap(byClass("menu-button"));
    expect(menu.matches(":popover-open")).toBe(false);
    app.tap(byClass("menu-button"));
    expect(app.press(byClass("menu-button"), "Escape")).toBe(false);
    expect(menu.matches(":popover-open")).toBe(false);
    await app.destroy();
  });
});
