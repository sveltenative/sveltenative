import { nativium } from "@nativium/core/vite";
import { defineConfig } from "vite";
import { api } from "./api.ts";

export default defineConfig({ plugins: [nativium(), api()] });
