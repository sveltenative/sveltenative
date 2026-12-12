import { nativium } from "@nativium/core/vite";
import { defineConfig } from "vite";

export default defineConfig({ plugins: nativium({ app: { name: "Native" } }) });
