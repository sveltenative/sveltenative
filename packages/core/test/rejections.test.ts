import { expect, it } from "vitest";
import { trackRejection } from "#web/rejections";
import { render } from "@sveltenative/core/headless";
import Counter from "./fixtures/Counter.svelte";

async function nextTask(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

it("fires unhandledrejection and rejectionhandled as the HTML standard does", async () => {
  const app = render(Counter);
  const events: Array<string> = [];
  const promise = Promise.resolve();
  const handledEarly = Promise.resolve();
  const listen = (event: Event): void => {
    const rejection = event as PromiseRejectionEvent;
    events.push(
      `${event.type} ${rejection.promise === promise} ${String(rejection.reason)} ${event.cancelable}`,
    );
    if (event.type === "unhandledrejection") event.preventDefault();
  };
  addEventListener("unhandledrejection", listen);
  addEventListener("rejectionhandled", listen);
  trackRejection(promise, "reject", "boom");
  trackRejection(handledEarly, "reject", "early");
  trackRejection(handledEarly, "handle", "early");
  expect(events).toEqual([]);
  await nextTask();
  expect(events).toEqual(["unhandledrejection true boom true"]);
  trackRejection(promise, "handle", "boom");
  await nextTask();
  expect(events).toEqual([
    "unhandledrejection true boom true",
    "rejectionhandled true boom false",
  ]);
  removeEventListener("unhandledrejection", listen);
  removeEventListener("rejectionhandled", listen);
  await app.destroy();
});
