import { nativeView } from "@sveltenative/core/native";
import WebDial from "./WebDial.svelte";

export const dial = nativeView<
  { value: number; label: string },
  { change: { value: number }; confirm: { value: number } },
  { peek: () => number; reset: (to: number) => Promise<string> }
>("Dial", { web: WebDial });
