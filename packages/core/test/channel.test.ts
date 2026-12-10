import { expect, it, vi } from "vitest";
import type { Host } from "#host";

it("delivers host events to handlers registered in another copy of the channel", async () => {
  const first = await import("#web/channel");
  vi.resetModules();
  const second = await import("#web/channel");
  expect(second).not.toBe(first);
  const received: Array<number> = [];
  first.onHostEvent("probe", (id) => {
    received.push(id);
  });
  const host: Pick<Host, "web" | "webEvent"> = { web: () => "" };
  second.attachChannel(host);
  host.webEvent?.("probe", 7, "{}", null);
  expect(received).toEqual([7]);
});
