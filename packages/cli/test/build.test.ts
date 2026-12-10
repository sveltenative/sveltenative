import { HeadlessHost } from "@sveltenative/core/internal/dev";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import {
  bundleApp,
  compile,
  hermesc,
  idSegment,
} from "@sveltenative/cli/internal/build";

const feed = fileURLToPath(new URL("../../../apps/feed", import.meta.url));
const counter = fileURLToPath(
  new URL("../../../apps/counter", import.meta.url),
);

async function until(isReady: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt++) {
    if (isReady()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error("timed out");
}

it("compiles the feed to bytecode and runs its release bundle from the bundled files", async () => {
  const app = await bundleApp(feed);
  expect(existsSync(path.join(app.bundle, "main.hbc"))).toBe(true);
  const map = JSON.parse(
    readFileSync(path.join(app.bundle, "main.hbc.map"), "utf8"),
  ) as { sources: Array<string> };
  expect(map.sources.some((source) => source.endsWith("Post.svelte"))).toBe(
    true,
  );
  const requests: Array<string> = [];
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    requests.push(url.pathname);
    const file = path.join(app.bundle, url.pathname);
    if (existsSync(file) && statSync(file).isFile()) {
      response.end(readFileSync(file));
      return;
    }
    response.statusCode = 404;
    response.end();
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const address = server.address();
  const port =
    typeof address === "object" && address != null ? address.port : 0;
  const host = new HeadlessHost(`http://localhost:${port}/`, {
    script: path.join(app.bundle, "main.js"),
  });
  try {
    await host.start();
    await until(
      () =>
        Number(host.evaluate('document.querySelectorAll("article").length')) >=
        20,
    );
    await until(() =>
      requests.some((request) => request.startsWith("/images/")),
    );
    expect(requests).toContain("/api/posts/0.json");
  } finally {
    host.close();
    server.close();
  }
}, 60_000);

async function hasHello(hasDriver: boolean): Promise<boolean> {
  const app = await bundleApp(counter, hasDriver);
  return /channel:\s*["'`]hello["'`]/.test(
    readFileSync(path.join(app.bundle, "main.js"), "utf8"),
  );
}

it("includes the driver in a release bundle only when asked", async () => {
  expect(await hasHello(true)).toBe(true);
  expect(await hasHello(false)).toBe(false);
}, 60_000);

it("compiles a fresh binding for each loop iteration", () => {
  const bundle = mkdtempSync(path.join(tmpdir(), "sn-hbc-"));
  try {
    writeFileSync(
      path.join(bundle, "main.js"),
      "const read = [];\nfor (const value of [1, 2, 3]) read.push(() => value);\nglobalThis.read = read;\n",
    );
    writeFileSync(
      path.join(bundle, "main.js.map"),
      JSON.stringify({ version: 3, sources: [], names: [], mappings: "" }),
    );
    compile(bundle);
    const dump = execFileSync(
      hermesc(),
      ["-dump-bytecode", path.join(bundle, "main.hbc")],
      { encoding: "utf8" },
    );
    expect(dump.indexOf("CreateFunctionEnvironment")).toBeGreaterThan(
      dump.indexOf("IteratorNext"),
    );
  } finally {
    rmSync(bundle, { recursive: true, force: true });
  }
});

it("compiles listed workers with async break checks", () => {
  const bundle = mkdtempSync(path.join(tmpdir(), "sn-hbc-"));
  try {
    writeFileSync(path.join(bundle, "main.js"), "globalThis.main = 1;\n");
    mkdirSync(path.join(bundle, "__sveltenative"));
    mkdirSync(path.join(bundle, "assets"));
    writeFileSync(
      path.join(bundle, "assets", "spin.js"),
      "for (;;) globalThis.count = (globalThis.count ?? 0) + 1;\n",
    );
    writeFileSync(
      path.join(bundle, "__sveltenative", "workers.json"),
      JSON.stringify(["assets/spin.js"]),
    );
    compile(bundle);
    expect(existsSync(path.join(bundle, "assets", "spin.js"))).toBe(false);
    expect(
      existsSync(path.join(bundle, "__sveltenative", "workers.json")),
    ).toBe(false);
    const dump = (file: string): string =>
      execFileSync(hermesc(), ["-dump-bytecode", file], { encoding: "utf8" });
    expect(dump(path.join(bundle, "assets", "spin.hbc"))).toContain(
      "AsyncBreakCheck",
    );
    expect(dump(path.join(bundle, "main.hbc"))).not.toContain(
      "AsyncBreakCheck",
    );
  } finally {
    rmSync(bundle, { recursive: true, force: true });
  }
});

it("keeps a default app ID segment valid as a Java package name", () => {
  expect(idSegment("Counter")).toBe("counter");
  expect(idSegment("Native")).toBe("nativeapp");
  expect(idSegment("class")).toBe("classapp");
  expect(idSegment("2048")).toBe("app2048");
});
