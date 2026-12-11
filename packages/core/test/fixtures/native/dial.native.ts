import type { Bindable, Event } from "@sveltenative/core/native";
import { defineView } from "@sveltenative/core/native";

export interface DialChange {
  value: number;
}

export interface Dial {
  props: { value: Bindable<number>; label: string };
  events: { change: Event<DialChange>; confirm: Event<DialChange, boolean> };
  methods: { peek(): number; reset(to: number): Promise<string> };
}

export const { attach: dial, Component: DialView } = defineView<Dial>("Dial", {
  web: async () => import("./WebDial.svelte"),
});
