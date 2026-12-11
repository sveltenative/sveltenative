import { sveltenative } from "@sveltenative/core/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: sveltenative({
    permissions: { geolocation: "Show nearby stores" },
    capabilities: { include: ["geolocation"] },
  }),
});
