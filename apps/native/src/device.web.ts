import type { WebModule } from "@sveltenative/core/native";
import type { Device } from "./device.native.ts";

const counts = { taps: 0, producers: 0 };
const changes = new Set<() => void>();

export default {
  haptic: () => {
    navigator.vibrate(10);
    counts.taps += 1;
    for (const changed of changes) changed();
  },
  model: () => "Web",
  battery: async () => 1,
  get taps() {
    return counts.taps;
  },
  count: (interval) => {
    let timer: ReturnType<typeof setInterval> | undefined;
    let count = 0;
    return new ReadableStream<number>({
      start: (controller) => {
        counts.producers += 1;
        timer = setInterval(() => {
          count += 1;
          controller.enqueue(count);
        }, interval);
      },
      cancel: () => {
        clearInterval(timer);
        counts.producers -= 1;
      },
    });
  },
  producers: () => counts.producers,
  wait: async (ms, signal) =>
    new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, ms);
      signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(signal.reason);
      });
    }),
  steps: async (total, step) => {
    let sum = 0;
    for (let index = 1; index <= total; index += 1) sum += step(index);
    return sum;
  },
  observe: (type, emit) => {
    if (type === "taps") {
      changes.add(emit);
      return () => changes.delete(emit);
    }
    let count = 0;
    const timer = setInterval(() => {
      count += 1;
      emit({ count });
    }, 1000);
    return () => clearInterval(timer);
  },
} satisfies WebModule<Device>;
