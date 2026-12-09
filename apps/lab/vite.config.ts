import { sveltenative } from "@sveltenative/core/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({ plugins: [tailwindcss(), ...sveltenative()] });
