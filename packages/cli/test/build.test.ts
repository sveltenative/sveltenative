import { HeadlessHost } from "@sveltenative/core/dev";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { bundleApp } from "@sveltenative/cli/build";

const feed = fileURLToPath(new URL("../../../apps/feed", import.meta.url));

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
