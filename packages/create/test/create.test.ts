import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, expect, it } from "vitest";
import { create } from "create-nativium";

const root = mkdtempSync(path.join(tmpdir(), "sn-create-"));

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

function scaffold(
  name: string,
  options: { kit: boolean; tailwind: boolean; ui: boolean },
): string {
  const directory = path.join(root, name);
  create(directory, options);
  return directory;
}

it("creates the files that the project structure page lists", () => {
  const app = scaffold("my-app", { kit: false, tailwind: false, ui: false });
  const files = readdirSync(app, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      path
        .relative(app, path.join(entry.parentPath, entry.name))
        .split(path.sep)
        .join("/"),
    )
    .toSorted((a, b) => a.localeCompare(b));
  expect(files).toEqual([
    ".gitignore",
    "index.html",
    "package.json",
    "pnpm-workspace.yaml",
    "src/App.svelte",
    "src/main.ts",
    "tsconfig.json",
    "vite.config.ts",
  ]);
  expect(readFileSync(path.join(app, "vite.config.ts"), "utf8")).toBe(
    `import { svelte } from "@nativium/svelte/vite";
import { nativium } from "@nativium/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    svelte(),
    nativium({ app: { name: "my-app", id: "com.example.myapp" } }),
  ],
});
`,
  );
});

it("writes a SvelteKit config with the plugins on their own lines", () => {
  const app = scaffold("todos", { kit: true, tailwind: true, ui: true });
  expect(readFileSync(path.join(app, "vite.config.ts"), "utf8")).toBe(
    `import { sveltekit } from "@nativium/sveltekit/vite";
import { nativium } from "@nativium/vite";
import adapter from "@sveltejs/adapter-node";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    tailwindcss(),
    sveltekit({ adapter: adapter() }),
    nativium({
      app: {
        name: "todos",
        id: "com.example.todos",
        origin: "https://example.com",
      },
    }),
  ],
});
`,
  );
});
