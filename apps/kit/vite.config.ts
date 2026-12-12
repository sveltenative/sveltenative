import { nativium } from "@nativium/core/vite";
import adapter from "@sveltejs/adapter-node";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [nativium({ kit: { adapter: adapter() } })],
  server: { port: 5880, strictPort: true },
});
