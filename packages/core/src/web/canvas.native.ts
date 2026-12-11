import type { Int } from "#native/types";
import { defineView } from "#native/view.svelte";

export interface Canvas {
  props: {
    canvas: Int;
    live: boolean;
    fit: string;
    position: Array<number>;
    rendering: string;
  };
  methods: { draw(): void };
}

export default defineView<Canvas>("sn.canvas", {
  web: async () => {
    throw new Error("sn.canvas exists only in native hosts");
  },
});
