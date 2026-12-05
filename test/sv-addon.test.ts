import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { add, create } from "sv";
import { afterAll, describe, expect, it } from "vitest";
import addon from "../packages/sv/src/index.ts";

const { version, peerDependencies } = JSON.parse(
  readFileSync("package.json", "utf8"),
) as { version: string; peerDependencies: Record<string, string> };

const scratch = mkdtempSync(path.join(tmpdir(), "sn-sv-"));

afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

async function project(
  folder: string,
  template: "minimal" | "svelte",
  name = "",
): Promise<(file: string) => string> {
  const cwd = path.join(scratch, folder);
  create({ cwd, name: folder, template, types: "typescript" });
  await add({
    addons: { [addon.id]: addon },
    cwd,
    options: { [addon.id]: { name } },
    packageManager: "npm",
  });
  return (file) => readFileSync(path.join(cwd, file), "utf8");
}

type Manifest = {
  scripts: Record<string, string>;
  devDependencies: Record<string, string>;
  imports?: Record<string, string>;
};

describe("the sv add-on", () => {
  it("adds a native app beside a SvelteKit app", async () => {
    const read = await project("weather-app", "minimal");
    const manifest = JSON.parse(read("package.json")) as Manifest;
    expect(manifest.scripts).toMatchObject({
      dev: "vite dev",
      build: "vite build",
      native: "cd native && vite",
      "native:build": "cd native && vite build",
      "native:check": "cd native && sveltenative sync && svelte-check",
      ios: "cd native && sveltenative ios",
    });
    expect(manifest.devDependencies["@sveltejs/kit"]).toBeDefined();
    expect(manifest.devDependencies).toMatchObject({
      "@sveltenative/cli": `^${version}`,
      "@sveltenative/core": `^${version}`,
      svelte: peerDependencies.svelte,
    });
    expect(read("native/src/App.svelte")).toContain("Welcome to WeatherApp");
    expect(read("native/src/App.svelte")).toContain(
      "Edit native/src/App.svelte",
    );
    expect(read("native/src/main.ts")).toContain("mountApp(App)");
    expect(read("native/svelte.config.js")).toContain(
      '"@sveltenative/core/renderer"',
    );
    expect(read("native/vite.config.ts")).toContain(
      'outFile: "ios/WeatherApp/JavaScript/app.js"',
    );
    expect(read("native/vite.config.ts")).not.toContain("$lib");
    expect(read("native/ios/project.yml")).toContain(
      "PRODUCT_BUNDLE_IDENTIFIER: com.example.weatherapp",
    );
    const xcodeproj = read("native/ios/WeatherApp.xcodeproj/project.pbxproj");
    expect(xcodeproj).not.toContain("__APP_NAME__");
    expect(xcodeproj).toContain(
      'relativePath = "../../node_modules/@sveltenative/core";',
    );
    expect(read("native/ios/project.yml")).toContain(
      "path: ../../node_modules/@sveltenative/core",
    );
    const script = read("native/ios/bundle-javascript.sh");
    expect(script).toContain('cd "$SRCROOT/../.."');
    expect(script).toContain('exec "$runner" run native:build');
    const icon = readFileSync(
      path.join(
        scratch,
        "weather-app/native/ios/WeatherApp/Assets.xcassets/AppIcon.appiconset/AppIcon.png",
      ),
    );
    expect(icon.subarray(1, 4).toString()).toBe("PNG");
    expect(
      existsSync(
        path.join(scratch, "weather-app/native/ios/WeatherApp/JavaScript"),
      ),
    ).toBe(true);
    expect(read(".gitignore")).toContain(
      "native/ios/WeatherApp/JavaScript/app.js",
    );
    expect(read("src/routes/+page.svelte")).not.toContain("<txt");
    expect(JSON.parse(read(".vscode/settings.json"))).toMatchObject({
      "html.customData": [
        "./node_modules/@sveltenative/core/dist/html-data.json",
      ],
    });
  }, 60_000);

  it("points $lib at the shared folder when the project has no #lib import", async () => {
    const read = await project("notes", "svelte");
    const manifest = JSON.parse(read("package.json")) as Manifest;
    expect(manifest.imports?.["#lib/*"]).toBeUndefined();
    expect(read("native/vite.config.ts")).toContain(
      'alias: { $lib: fileURLToPath(new URL("../src/lib", import.meta.url)) }',
    );
    expect(JSON.parse(read("native/tsconfig.json"))).toMatchObject({
      compilerOptions: {
        paths: { $lib: ["../src/lib"], "$lib/*": ["../src/lib/*"] },
      },
    });
  }, 60_000);

  it("names the app from its option", async () => {
    const read = await project("site", "minimal", "Field Notes");
    expect(read("native/src/App.svelte")).toContain("Welcome to Field Notes");
    expect(read("native/ios/project.yml")).toContain("name: FieldNotes");
  }, 60_000);

  it("leaves an existing native folder alone", async () => {
    const cwd = path.join(scratch, "taken");
    create({ cwd, name: "taken", template: "minimal", types: "typescript" });
    mkdirSync(path.join(cwd, "native"));
    const { status } = await add({
      addons: { [addon.id]: addon },
      cwd,
      options: { [addon.id]: { name: "" } },
      packageManager: "npm",
    });
    expect(status[addon.id]).toEqual([
      "This project already has a native folder. Move or rename it, then run sv add again.",
    ]);
    expect(existsSync(path.join(cwd, "native/src"))).toBe(false);
  }, 60_000);
});
