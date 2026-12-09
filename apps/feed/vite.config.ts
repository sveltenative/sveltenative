import { sveltenative } from "@sveltenative/core/vite";
import { defineConfig } from "vite";
import { api } from "./api.ts";

export default defineConfig({ plugins: [sveltenative(), api()] });
