import adapter from "@sveltejs/adapter-node";
import { sveltenative } from "@sveltenative/core/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [sveltenative({ kit: { adapter: adapter() } })],
  server: { port: 5880, strictPort: true },
});
