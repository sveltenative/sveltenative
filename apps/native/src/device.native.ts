import type { Event, Int, Observed } from "@sveltenative/core/native";
import { defineModule } from "@sveltenative/core/native";

export type ImpactStyle = "light" | "medium" | "heavy";

/** The device's model, haptics, and battery. */
export interface Device {
  /** Plays one haptic impact. */
  haptic(style: ImpactStyle): void;
  /** The device's model name. */
  model(): string;
  /** The battery level, from 0 to 1. */
  battery(): Promise<number>;
  /** How many haptic impacts have played, kept current while observed. */
  readonly taps: Observed<Int>;
  /** Counts up every `interval` milliseconds until the reader cancels. */
  count(interval: number, signal?: AbortSignal): ReadableStream<Int>;
  /** How many count streams are producing values. */
  producers(): Int;
  /** Resolves after `ms` milliseconds. Aborting rejects it and stops the timer. */
  wait(ms: number, signal?: AbortSignal): Promise<void>;
  /** Calls `step` with each number from 1 to `total` and sums what it returns. */
  steps(total: Int, step: (index: Int) => Int): Promise<Int>;
  /** Fires once a second while something listens. */
  tick: Event<{ count: Int }>;
}

export default defineModule<Device>("Device", {
  web: async () => import("./device.web.ts"),
});
