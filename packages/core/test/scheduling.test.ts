import { expect, it } from "vitest";
import {
  AbortController,
  AbortSignal,
  TaskController,
  TaskPriorityChangeEvent,
  TaskSignal,
} from "#web/events";
import { installScheduler } from "#web/scheduling";

const scheduler = installScheduler(false);

it("runs tasks by priority and follows signal priority changes", async () => {
  const order: Array<string> = [];
  const controller = new TaskController({ priority: "background" });
  const note = (name: string) => (): void => {
    order.push(name);
  };
  const tasks = [
    scheduler.postTask(note("b"), { priority: "background" }),
    scheduler.postTask(note("s"), { signal: controller.signal }),
    scheduler.postTask(note("v")),
    scheduler.postTask(note("u"), { priority: "user-blocking" }),
  ];
  controller.setPriority("user-blocking");
  await Promise.all(tasks);
  expect(order.join(",")).toBe("s,u,v,b");
});

it("rejects aborted tasks with the signal's reason", async () => {
  const controller = new AbortController();
  const task = scheduler.postTask(() => 1, { signal: controller.signal });
  controller.abort("stop");
  await expect(task).rejects.toBe("stop");
  await expect(
    scheduler.postTask(() => 1, { priority: "high" }),
  ).rejects.toThrow("not a valid enum value of type TaskPriority");
});

it("links dependent signals for abort and priority", () => {
  const source = new AbortController();
  const priority = new TaskController();
  const prioritySignal = priority.signal;
  if (!(prioritySignal instanceof TaskSignal)) throw new TypeError("signal");
  const signal = TaskSignal.any([AbortSignal.any([source.signal])], {
    priority: prioritySignal,
  });
  const events: Array<string> = [];
  signal.addEventListener("prioritychange", (event) => {
    if (event instanceof TaskPriorityChangeEvent)
      events.push(`${event.previousPriority}>${signal.priority}`);
  });
  signal.addEventListener("abort", () => {
    events.push(`abort ${String(signal.reason)}`);
  });
  priority.setPriority("background");
  source.abort("x");
  expect(events).toEqual(["user-visible>background", "abort x"]);
});
