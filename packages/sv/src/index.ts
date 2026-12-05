import { Buffer } from "node:buffer";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { defineAddon, defineAddonOptions } from "sv";
import manifest from "../../../package.json" with { type: "json" };
import {
  commands,
  names,
  packageManager,
  placeholders,
  range,
} from "../../../src/create.ts";
import icon from "../../../template/ios/__APP_NAME__/Assets.xcassets/AppIcon.appiconset/AppIcon.png?inline";

const prefix = "../../../template/";

const template = import.meta.glob<string>(
  [
    "../../../template/src/**/*",
    "../../../template/ios/**/*",
    "!**/*.png",
    "../../../template/svelte.config.js",
    "../../../template/tsconfig.json",
    "../../../template/vite.config.ts",
    "../../../template/_gitignore",
    "../../../template/_vscode/settings.json",
  ],
  { query: "?raw", import: "default", eager: true },
);

function source(file: string): string {
  const text = template[prefix + file];
  if (text == null) throw new Error(`The template has no ${file}.`);
  return text;
}

function edit(text: string, from: string, to: string): string {
  if (!text.includes(from)) throw new Error(`The template changed: ${from}`);
  return text.replace(from, () => to);
}

const edited = new Set([
  "src/App.svelte",
  "_gitignore",
  "_vscode/settings.json",
  "vite.config.ts",
  "tsconfig.json",
  "ios/bundle-javascript.sh",
  "ios/__APP_NAME__.xcodeproj/project.pbxproj",
  "ios/project.yml",
]);

const tools = [
  "@sveltejs/vite-plugin-svelte",
  "svelte-check",
  "typescript",
  "vite",
] as const;

const options = defineAddonOptions()
  .add("name", {
    question:
      "What's the app's name on the home screen? Leave it empty to name it after the project folder.",
    type: "string",
    default: "",
  })
  .build();

export default defineAddon({
  id: "@sveltenative/sv",
  shortDescription: "Adds a native iOS app beside your Svelte app",
  homepage: "https://github.com/sveltenative/sveltenative",
  options,

  run: ({
    cwd,
    sv,
    options: { name },
    directory,
    dependencyVersion,
    packageManager: agent,
    cancel,
  }) => {
    if (existsSync(path.join(cwd, "native"))) {
      cancel(
        "This project already has a native folder. Move or rename it, then run sv add again.",
      );
      return;
    }
    const named = names(cwd, name === "" ? undefined : name);
    const replace = placeholders({ ...named, manager: packageManager(agent) });
    const write = (file: string, text: string): void => {
      sv.file(`native/${replace(file, "")}`, () => replace(text, file));
    };

    const root = JSON.parse(
      readFileSync(path.join(cwd, "package.json"), "utf8"),
    ) as { imports?: Record<string, string> };
    const lib = path.posix.join("..", directory.lib);
    const hasImports = root.imports?.["#lib/*"] != null;

    for (const [key, text] of Object.entries(template)) {
      const file = key.slice(prefix.length);
      if (edited.has(file)) continue;
      write(file, text);
    }
    write(
      "src/App.svelte",
      edit(
        source("src/App.svelte"),
        "Edit src/App.svelte",
        "Edit native/src/App.svelte",
      ),
    );
    write(
      "ios/bundle-javascript.sh",
      edit(
        edit(
          source("ios/bundle-javascript.sh"),
          'cd "$SRCROOT/.."',
          'cd "$SRCROOT/../.."',
        ),
        'exec "$runner" run build',
        'exec "$runner" run native:build',
      ),
    );

    const local = '"../node_modules/@sveltenative/core"';
    const nested = '"../../node_modules/@sveltenative/core"';
    write(
      "ios/__APP_NAME__.xcodeproj/project.pbxproj",
      edit(
        source("ios/__APP_NAME__.xcodeproj/project.pbxproj"),
        local,
        nested,
      ).replaceAll(local, () => nested),
    );
    write(
      "ios/project.yml",
      edit(
        source("ios/project.yml"),
        "path: ../node_modules/@sveltenative/core",
        "path: ../../node_modules/@sveltenative/core",
      ),
    );

    let viteConfig = source("vite.config.ts");
    const tsconfig = JSON.parse(source("tsconfig.json")) as {
      compilerOptions: Record<string, unknown>;
    };
    if (!hasImports) {
      viteConfig = edit(
        `import { fileURLToPath } from "node:url";\n${viteConfig}`,
        "  ],\n});",
        `  ],\n  resolve: {\n    alias: { $lib: fileURLToPath(new URL(${JSON.stringify(lib)}, import.meta.url)) },\n  },\n});`,
      );
      tsconfig.compilerOptions.paths = { $lib: [lib], "$lib/*": [`${lib}/*`] };
    }
    write("vite.config.ts", viteConfig);
    write("tsconfig.json", `${JSON.stringify(tsconfig, null, 2)}\n`);

    const app = path.join(cwd, "native/ios", named.app);
    mkdirSync(path.join(app, "JavaScript"), { recursive: true });
    writeFileSync(path.join(app, "JavaScript/.gitkeep"), "");
    mkdirSync(path.join(app, "Assets.xcassets/AppIcon.appiconset"), {
      recursive: true,
    });
    writeFileSync(
      path.join(app, "Assets.xcassets/AppIcon.appiconset/AppIcon.png"),
      Buffer.from(icon.slice(icon.indexOf(",") + 1), "base64"),
    );

    sv.file(".gitignore", (content) => {
      const lines = new Set(content.split("\n"));
      let added = "";
      const ignored = replace(source("_gitignore"), ".gitignore").split("\n");
      for (const line of ignored) {
        if (line === "") continue;
        const entry = line.includes("/") ? `native/${line}` : line;
        if (!lines.has(entry)) added += `${entry}\n`;
      }
      if (added === "") return content;
      const separator = content === "" || content.endsWith("\n") ? "" : "\n";
      return `${content}${separator}\n${added}`;
    });

    sv.file(".vscode/settings.json", (content) => {
      let settings: Record<string, unknown>;
      try {
        settings = JSON.parse(content === "" ? "{}" : content) as Record<
          string,
          unknown
        >;
      } catch {
        return content;
      }
      const { "html.customData": added } = JSON.parse(
        source("_vscode/settings.json"),
      ) as { "html.customData": Array<string> };
      const existing = settings["html.customData"];
      const paths = Array.isArray(existing) ? (existing as Array<unknown>) : [];
      for (const entry of added) if (!paths.includes(entry)) paths.push(entry);
      settings["html.customData"] = paths;
      return `${JSON.stringify(settings, null, 2)}\n`;
    });

    sv.file("package.json", (content) => {
      const pkg = JSON.parse(content) as { scripts?: Record<string, string> };
      const scripts = pkg.scripts ?? {};
      const added: Record<string, string> = {
        native: "cd native && vite",
        "native:build": "cd native && vite build",
        "native:check": "cd native && sveltenative sync && svelte-check",
        ios: "cd native && sveltenative ios",
      };
      for (const [script, command] of Object.entries(added)) {
        scripts[script] ??= command;
      }
      pkg.scripts = scripts;
      const indent = /^(\s+)"/m.exec(content)?.[1] ?? "\t";
      return `${JSON.stringify(pkg, null, indent)}\n`;
    });

    sv.devDependency("@sveltenative/core", `^${manifest.version}`);
    sv.devDependency("@sveltenative/cli", `^${manifest.version}`);
    sv.devDependency("svelte", manifest.peerDependencies.svelte);
    for (const tool of tools) {
      if (dependencyVersion(tool) == null) {
        sv.devDependency(tool, range(manifest.devDependencies[tool]));
      }
    }
  },

  nextSteps: ({ packageManager: agent, directory }) => {
    const { run } = commands(packageManager(agent));
    return [
      `Run \`${run} ios\` to build the app and open it in a simulator.`,
      `Run \`${run} native\` to start the dev server, and the app reloads when you save a file in \`native/src\`.`,
      `Import shared code from \`${directory.lib}\` in both apps. The native app can't render the web app's HTML components.`,
    ];
  },
});
