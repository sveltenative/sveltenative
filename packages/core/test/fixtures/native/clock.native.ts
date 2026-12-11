import type { Event, Int } from "@sveltenative/core/native";
import { defineModule } from "@sveltenative/core/native";

export interface Clock {
  now(): number;
  zone(city: string): Promise<string>;
  fail(): void;
  tick: Event<{ count: Int }>;
}

export default defineModule<Clock>("Clock", {});
