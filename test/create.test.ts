import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { PassThrough } from "node:stream";
import { parse } from "svelte/compiler";
import { describe, expect, it, vi } from "vitest";
import { create, names, packageManager, run } from "@sveltenative/core/create";
import { sync } from "@sveltenative/core/sync";

function project(config: string): string {
  const cache = path.resolve(import.meta.dirname, "../node_modules/.cache");
  mkdirSync(cache, { recursive: true });
  const root = mkdtempSync(path.join(cache, "sync-"));
  writeFileSync(path.join(root, "vite.config.ts"), config);
  return root;
}

function files(directory: string): Array<string> {
  return readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      path.relative(directory, path.join(entry.parentPath, entry.name)),
    )
    .toSorted((a, b) => a.localeCompare(b));
}

function temporary(name: string): string {
  return path.join(mkdtempSync(path.join(tmpdir(), "sveltenative-")), name);
}

function read(directory: string, file: string): string {
  return readFileSync(path.join(directory, file), "utf8");
}

function screenTitle(source: string): string {
  const { fragment } = parse(source, { modern: true });
  const root = fragment.nodes.find((node) => node.type === "RegularElement");
  const screen = root?.fragment.nodes.find(
    (node) => node.type === "RegularElement" && node.name === "sn-screen",
  );
  if (screen?.type !== "RegularElement") return "";
  const title = screen.attributes.find(
    (attribute) => attribute.type === "Attribute" && attribute.name === "title",
  );
  if (title?.type !== "Attribute" || !Array.isArray(title.value)) return "";
  return title.value
    .map((part) => (part.type === "Text" ? part.data : ""))
    .join("");
}

async function output(
  work: (out: PassThrough) => Promise<void>,
): Promise<{
  printed: string;
  warned: string;
  exitCode: typeof process.exitCode;
}> {
  const out = new PassThrough();
  out.setEncoding("utf8");
  const printed: Array<string> = [];
  out.on("data", (chunk: string) => {
    printed.push(chunk);
  });
  const warned: Array<string> = [];
  const warnSpy = vi
    .spyOn(console, "warn")
    .mockImplementation((line: unknown) => {
      warned.push(String(line));
    });
  const before = process.exitCode;
  try {
    await work(out);
    return {
      printed: printed.join(""),
      warned: warned.join("\n"),
      exitCode: process.exitCode,
    };
  } finally {
    process.exitCode = before;
    warnSpy.mockRestore();
  }
}

function quiet(out: PassThrough): {
  input: PassThrough;
  output: PassThrough;
  isInteractive: boolean;
} {
  return { input: new PassThrough(), output: out, isInteractive: false };
}

function terminal(answers: string): {
  input: PassThrough;
  output: PassThrough;
  transcript: () => string;
} {
  const input = new PassThrough();
  const out = new PassThrough();
  const chunks: Array<string> = [];
  out.setEncoding("utf8");
  out.on("data", (chunk: string) => {
    chunks.push(chunk);
  });
  input.end(answers);
  return { input, output: out, transcript: () => chunks.join("") };
}

describe("the app template", () => {
  it("names the app, the package, and the bundle after the folder", () => {
    expect(names("my-first app")).toEqual({
      app: "MyFirstApp",
      displayName: "MyFirstApp",
      packageName: "my-first-app",
      bundleID: "com.example.myfirstapp",
    });
    expect(names("smörgås")).toEqual({
      app: "Smorgas",
      displayName: "Smörgås",
      packageName: "smorgas",
      bundleID: "com.example.smorgas",
    });
    expect(names("2048-game")).toEqual({
      app: "Game2048",
      displayName: "Game2048",
      packageName: "2048-game",
      bundleID: "com.example.game2048",
    });
    expect(names("42")).toEqual({
      app: "App42",
      displayName: "42",
      packageName: "42",
      bundleID: "com.example.app42",
    });
    expect(names("日本語")).toEqual({
      app: "App",
      displayName: "日本語",
      packageName: "app",
      bundleID: "com.example.app",
    });
    expect(names("Øresund-Straße", "Ilık Su & Co")).toEqual({
      app: "IlikSuCo",
      displayName: "Ilık Su & Co",
      packageName: "oresund-strasse",
      bundleID: "com.example.iliksuco",
    });
  });

  it("creates a Svelte app with an Xcode project", () => {
    const directory = temporary("weather-app");
    const { app } = create(directory);
    expect(app).toBe("WeatherApp");
    expect(files(directory)).toEqual([
      ".github/workflows/ci.yml",
      ".gitignore",
      ".mcp.json",
      ".vscode/extensions.json",
      ".vscode/settings.json",
      "AGENTS.md",
      "eslint.config.js",
      "ios/bundle-javascript.sh",
      "ios/WeatherApp.xcodeproj/project.pbxproj",
      "ios/WeatherApp.xcodeproj/project.xcworkspace/contents.xcworkspacedata",
      "ios/WeatherApp/Assets.xcassets/AccentColor.colorset/Contents.json",
      "ios/WeatherApp/Assets.xcassets/AppIcon.appiconset/AppIcon.png",
      "ios/WeatherApp/Assets.xcassets/AppIcon.appiconset/Contents.json",
      "ios/WeatherApp/Assets.xcassets/Contents.json",
      "ios/WeatherApp/Info.plist",
      "ios/WeatherApp/JavaScript/.gitkeep",
      "ios/WeatherApp/MainApp.swift",
      "package.json",
      "README.md",
      "src/App.svelte",
      "src/lib/taps.ts",
      "src/main.ts",
      "svelte.config.js",
      "tsconfig.json",
      "vite.config.ts",
    ]);
    for (const file of files(directory)) {
      if (file.endsWith(".png")) continue;
      expect(read(directory, file), file).not.toMatch(/__[A-Z_]+__|99\.99\.99/);
    }
    expect(
      readFileSync(
        path.join(
          directory,
          "ios/WeatherApp/Assets.xcassets/AppIcon.appiconset/AppIcon.png",
        ),
      ),
    ).toEqual(
      readFileSync(
        "template/ios/__APP_NAME__/Assets.xcassets/AppIcon.appiconset/AppIcon.png",
      ),
    );
    const plist = read(directory, "ios/WeatherApp/Info.plist");
    expect(plist).toMatch(
      /<key>CFBundleURLSchemes<\/key>\s*<array>\s*<string>weatherapp<\/string>/,
    );
    expect(plist).toContain("<string>com.example.weatherapp</string>");
    const project = read(directory, "ios/WeatherApp.xcodeproj/project.pbxproj");
    expect(project).toContain(
      'relativePath = "../node_modules/@sveltenative/core";',
    );
    expect(project).not.toContain("repositoryURL");
    const { version } = JSON.parse(readFileSync("package.json", "utf8")) as {
      version: string;
    };
    expect(project).toContain(
      "PRODUCT_BUNDLE_IDENTIFIER = com.example.weatherapp;",
    );
    expect(read(directory, "src/App.svelte")).toContain("<sn-stack>");
    const manifest = JSON.parse(read(directory, "package.json")) as {
      name: string;
      scripts: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    expect(manifest.name).toBe("weather-app");
    expect(manifest.scripts.test).toBeUndefined();
    expect(manifest.scripts.verify).toBe(
      "sveltenative sync && svelte-check && eslint .",
    );
    expect(manifest).toMatchObject({ engines: { node: ">=22.12" } });
    expect(manifest).not.toHaveProperty("packageManager");
    const workflow = read(directory, ".github/workflows/ci.yml");
    expect(workflow).toContain("- run: npm ci\n      - run: npm run verify");
    expect(workflow).toContain(
      "-project ios/WeatherApp.xcodeproj -scheme WeatherApp",
    );
    expect(workflow).not.toContain("__SETUP__");
    expect(read(directory, "README.md")).toContain(
      "npm install\nnpm run ios\n",
    );
    expect(manifest.devDependencies["@sveltenative/core"]).toBe(`^${version}`);
    expect(manifest.devDependencies["@sveltenative/cli"]).toBe(`^${version}`);
    expect(read(directory, "AGENTS.md")).toContain("npx sveltenative fix");
    expect(JSON.parse(read(directory, ".vscode/settings.json"))).toEqual({
      "html.customData": [
        "./node_modules/@sveltenative/core/dist/html-data.json",
      ],
    });
    expect(JSON.parse(read(directory, ".mcp.json"))).toEqual({
      mcpServers: {
        sveltenative: { command: "npx", args: ["sveltenative", "mcp"] },
      },
    });
    expect(Object.keys(manifest.devDependencies)).toEqual([
      "@sveltejs/mcp",
      "@sveltejs/vite-plugin-svelte",
      "@sveltenative/cli",
      "@sveltenative/core",
      "eslint",
      "eslint-plugin-svelte",
      "svelte",
      "svelte-check",
      "typescript",
      "typescript-eslint",
      "vite",
    ]);
  });

  it("keeps the display name apart from the target, escaped for each file", () => {
    const name = 'Tom & "Jerry" <{Cat}>';
    const directory = temporary("cartoon");
    const { app } = create(directory, { name, bundleID: "org.acme.tom-jerry" });
    expect(app).toBe("TomJerryCat");
    expect(read(directory, "ios/TomJerryCat/Info.plist")).toContain(
      '<string>Tom &amp; "Jerry" &lt;{Cat}&gt;</string>',
    );
    expect(
      read(directory, "ios/TomJerryCat.xcodeproj/project.pbxproj"),
    ).toContain("PRODUCT_BUNDLE_IDENTIFIER = org.acme.tom-jerry;");
    expect(screenTitle(read(directory, "src/App.svelte"))).toBe(name);
  });

  it("writes the chosen root layout and test setup", () => {
    const tabs = temporary("tabs");
    create(tabs, { layout: "tabs", hasTests: true });
    expect(read(tabs, "src/App.svelte")).toContain("<sn-tabs>");
    expect(files(tabs)).toEqual(
      expect.arrayContaining(["src/App.test.ts", "src/lib/taps.test.ts"]),
    );
    expect(read(tabs, "src/App.test.ts")).toContain(
      'await screen.tap(screen.getByText("Tap me"));',
    );
    expect(files(tabs).some((file) => file.startsWith("_"))).toBe(false);
    const manifest = JSON.parse(read(tabs, "package.json")) as {
      scripts: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    expect(manifest.scripts.test).toBe("vitest run");
    expect(manifest.scripts.verify).toMatch(/ && vitest run$/);
    expect(manifest.devDependencies.vitest).toMatch(/^\^\d/);
    const split = temporary("split");
    create(split, { layout: "split", hasTests: true });
    expect(read(split, "src/App.svelte")).toContain("<sn-split>");
    expect(read(split, "src/App.test.ts")).toContain('"selectionchange"');
    expect(files(split).some((file) => file.startsWith("_"))).toBe(false);
    const stack = temporary("stack");
    create(stack);
    expect(files(stack).some((file) => file.includes("test"))).toBe(false);
  });

  it("follows the package manager that ran it", () => {
    expect(
      packageManager("pnpm/10.20.0 npm/? node/v24.11.0 darwin arm64"),
    ).toEqual({ name: "pnpm", version: "10.20.0" });
    expect(packageManager("npm/11.6.0 node/v24.11.0 darwin arm64")).toEqual({
      name: "npm",
    });
    expect(packageManager()).toEqual({ name: "npm" });
    const pnpm = temporary("pnpm-app");
    create(pnpm, { manager: { name: "pnpm", version: "10.20.0" } });
    expect(JSON.parse(read(pnpm, "package.json"))).toMatchObject({
      packageManager: "pnpm@10.20.0",
    });
    const workflow = read(pnpm, ".github/workflows/ci.yml");
    expect(workflow).toContain(
      "      - uses: actions/checkout@v7\n      - uses: pnpm/action-setup@v6\n      - uses: actions/setup-node@v6",
    );
    expect(workflow).toContain(
      "- run: pnpm install --frozen-lockfile\n      - run: pnpm verify",
    );
    expect(read(pnpm, "README.md")).toContain("pnpm install\npnpm ios\n");
    const yarn = temporary("yarn-app");
    create(yarn, { manager: { name: "yarn", version: "1.22.22" } });
    expect(read(yarn, ".github/workflows/ci.yml")).toContain(
      "      - run: corepack enable\n",
    );
    expect(read(yarn, ".github/workflows/ci.yml")).toContain(
      "yarn install --frozen-lockfile",
    );
  });

  it("won't write into a folder that has files, or use a bad bundle ID", () => {
    expect(() => create("src")).toThrow(
      "src isn't empty. Pick a new folder for the app.",
    );
    expect(() => create(temporary("bad"), { bundleID: "my app" })).toThrow(
      '"my app" isn\'t a valid bundle ID.',
    );
  });
});

describe("sveltenative create", () => {
  it("prints its options for --help and creates nothing", async () => {
    const { printed, exitCode } = await output(async (out) =>
      run(["create", "--help"], quiet(out)),
    );
    expect(printed).toContain("Usage: sveltenative create [folder] [options]");
    expect(printed).toContain("--layout <layout>");
    expect(exitCode).toBeUndefined();
    expect(existsSync(path.resolve("--help"))).toBe(false);
  });

  it("fails on an unknown option, a bad layout, or a second folder", async () => {
    const unknown = await output(async (out) =>
      run(["create", "-x"], quiet(out)),
    );
    expect(unknown.warned).toBe(
      "sveltenative create doesn't have a -x option. Run sveltenative create --help to see its options.",
    );
    expect(unknown.exitCode).toBe(1);
    const layout = await output(async (out) =>
      run(["create", temporary("grid"), "--layout", "grid"], quiet(out)),
    );
    expect(layout.warned).toBe(
      'The layout must be stack, tabs, or split, not "grid".',
    );
    const two = await output(async (out) =>
      run(["create", "one", "two"], quiet(out)),
    );
    expect(two.warned).toBe(
      "sveltenative create takes one folder, but got 2: one, two.",
    );
    expect(existsSync(path.resolve("one"))).toBe(false);
  });

  it("prints the version", async () => {
    const { version } = JSON.parse(readFileSync("package.json", "utf8")) as {
      version: string;
    };
    const { printed } = await output(async (out) =>
      run(["--version"], quiet(out)),
    );
    expect(printed).toBe(`${version}\n`);
  });

  it("creates the app the flags describe", async () => {
    const directory = temporary("flags");
    const { printed } = await output(async (out) =>
      run(
        [
          "create",
          directory,
          "--name",
          "Smörgås",
          "--layout",
          "split",
          "--tests",
        ],
        { ...quiet(out), agent: "npm/11.6.0 node/v24.11.0" },
      ),
    );
    expect(printed).toContain(`Created Smörgås in ${directory}.`);
    expect(printed).toContain("Run npm test to run the tests.");
    expect(printed).toContain("  npm install\n  npm run ios\n");
    expect(read(directory, "src/App.svelte")).toContain("<sn-split>");
    expect(read(directory, "ios/Smorgas/Info.plist")).toContain(
      "<string>Smörgås</string>",
    );
  });
});

describe("sveltenative create in a terminal", () => {
  it("asks for each choice that no flag answered", async () => {
    const parent = temporary("");
    const answers = `${path.join(parent, "smörgås")}\n\nnet.smorgas.app\n4\n2\nmaybe\ny\n`;
    const { input, output: out, transcript } = terminal(answers);
    await output(async () =>
      run(["create"], {
        input,
        output: out,
        isInteractive: true,
        agent: "pnpm/10.20.0 npm/? node/v24.11.0 darwin arm64",
      }),
    );
    const directory = path.join(parent, "smörgås");
    const asked = transcript();
    expect(asked).toContain("Folder for the app (my-app): ");
    expect(asked).toContain("App name (Smörgås): ");
    expect(asked).toContain("Bundle ID (com.example.smorgas): ");
    expect(asked).toContain("1. Navigation stack");
    expect(asked).toContain("Enter 1, 2, or 3.");
    expect(asked).toContain("Add Vitest with an example test? (y/N): ");
    expect(asked).toContain("Enter y or n.");
    expect(asked).toContain(`Created Smörgås in ${directory}.`);
    expect(asked).toContain("  pnpm install\n  pnpm ios\n");
    expect(asked).toContain("Run pnpm test to run the tests.");
    expect(read(directory, "src/App.svelte")).toContain("<sn-tabs>");
    expect(files(directory)).toContain("src/lib/taps.test.ts");
    expect(read(directory, "ios/Smorgas.xcodeproj/project.pbxproj")).toContain(
      "PRODUCT_BUNDLE_IDENTIFIER = net.smorgas.app;",
    );
  });

  it("ships @sveltenative/cli at the same version, with the sveltenative command", () => {
    const { version } = JSON.parse(readFileSync("package.json", "utf8")) as {
      version: string;
    };
    const manifest = JSON.parse(read("packages/cli", "package.json")) as {
      version: string;
      bin: Record<string, string>;
      dependencies: Record<string, string>;
    };
    expect(manifest.version).toBe(version);
    expect(manifest.dependencies).toEqual({
      "@sveltenative/core": "workspace:^",
    });
    expect(manifest.bin).toEqual({ sveltenative: "./index.js" });
    expect(read("packages/cli", "index.js")).toContain(
      'import { run } from "@sveltenative/core/create";',
    );
  });

  it("asks nothing that a flag answered, or when the terminal isn't interactive", async () => {
    const directory = temporary("quiet");
    const flagged = terminal("");
    await output(async () =>
      run(
        [
          "create",
          directory,
          "--name",
          "Quiet",
          "--bundle-id",
          "com.example.quiet",
          "--layout",
          "stack",
          "--tests",
        ],
        { input: flagged.input, output: flagged.output, isInteractive: true },
      ),
    );
    expect(flagged.transcript()).toMatch(/^Created Quiet in /);
    expect(files(directory)).toContain("src/App.test.ts");
    const piped = terminal("ignored\n");
    const other = temporary("piped");
    await output(async () =>
      run(["create", other], {
        input: piped.input,
        output: piped.output,
        isInteractive: false,
      }),
    );
    expect(piped.transcript()).toMatch(/^Created Piped in /);
    expect(read(other, "src/App.svelte")).toContain("<sn-stack>");
  });
});

describe("sveltenative sync", () => {
  it("writes the route types without a build", async () => {
    const plugin = JSON.stringify(
      path.resolve(import.meta.dirname, "../src/vite.ts"),
    );
    const root = project(
      `import { svelteNative } from ${plugin};\nexport default { plugins: [svelteNative({ outFile: "app.js" })] };\n`,
    );
    const route = path.join(root, "src/routes/items/[id]");
    mkdirSync(route, { recursive: true });
    writeFileSync(path.join(route, "+page.svelte"), "<p>Item</p>\n");
    await sync(root);
    const types = readFileSync(
      path.join(root, ".sveltenative/types/src/routes/items/[id]/$types.d.ts"),
      "utf8",
    );
    expect(types).toContain("export type Params = { id: string; };");
    expect(types).toContain("export type PageProps");
  }, 60_000);

  it("explains a Vite config without the plugin", async () => {
    const root = project("export default {};\n");
    await expect(sync(root)).rejects.toThrow(
      `sveltenative sync: the Vite config in ${root} doesn't use the svelteNative() plugin`,
    );
  }, 60_000);
});
