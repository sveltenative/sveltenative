import { sveltenative } from "@sveltenative/core/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: sveltenative({ permissions: { calendar: "Plan your week" } }),
});
