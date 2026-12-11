import { cpSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const app = fileURLToPath(new URL("..", import.meta.url));
const ENTRIES = [
  "src",
  "test",
  "package.json",
  "tsconfig.json",
  "vite.config.ts",
];

export function appCopy(name: string): string {
  const root = path.join(app, ".test", name);
  mkdirSync(root, { recursive: true });
  for (const entry of [...ENTRIES, ".svelte-kit", "build", "dist"])
    rmSync(path.join(root, entry), { recursive: true, force: true });
  for (const entry of ENTRIES)
    cpSync(path.join(app, entry), path.join(root, entry), { recursive: true });
  return root;
}
