import { nativeView } from "@sveltenative/core/native";
import WebSlider from "./WebSlider.svelte";

export const slider = nativeView<
  { value: number; min: number; max: number; step: number; label: string },
  { change: { value: number } },
  { reset: () => void }
>("Slider", { web: WebSlider });
