import adapter from "@sveltejs/adapter-node";
import { sveltekitNative } from "@sveltenative/core/kit";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [sveltekitNative({ adapter: adapter() })],
  server: { port: 5880, strictPort: true },
});
