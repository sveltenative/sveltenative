import type { Bindable, Event } from "@sveltenative/core/native";
import { defineView } from "@sveltenative/core/native";

export interface SliderChange {
  value: number;
}

/** A platform slider. */
export interface Slider {
  props: {
    value: Bindable<number>;
    min: number;
    max: number;
    step: number;
    label: string;
  };
  events: { change: Event<SliderChange> };
  methods: { reset(): void };
}

export const { attach: slider, Component: SliderView } = defineView<Slider>(
  "Slider",
  { web: async () => import("./WebSlider.svelte") },
);
