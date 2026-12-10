import { nativeModule, nativeView } from "@sveltenative/core/native";
import WebSlider from "./WebSlider.svelte";

export const slider = nativeView<
  { value: number; min: number; max: number; step: number; label: string },
  { change: { value: number } },
  { reset: () => void }
>("Slider", { web: WebSlider });

export const Device = nativeModule<
  {
    haptic: (style: "light" | "medium" | "heavy") => void;
    model: () => string;
    battery: () => Promise<number>;
  },
  { tick: { count: number } }
>("Device", {
  web: {
    functions: {
      haptic: () => {
        navigator.vibrate(10);
      },
      model: () => "Web",
      battery: async () => 1,
    },
    events: {
      tick: (emit) => {
        let count = 0;
        const timer = setInterval(() => {
          count += 1;
          emit({ count });
        }, 1000);
        return () => clearInterval(timer);
      },
    },
  },
});
