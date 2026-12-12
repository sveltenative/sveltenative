import { nativium } from "@nativium/core/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: nativium({ permissions: { calendar: "Plan your week" } }),
});
