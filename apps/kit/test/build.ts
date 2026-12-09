import process from "node:process";
import { createBuilder } from "vite";

delete process.env.TEST;
delete process.env.VITEST;
delete process.env.NODE_ENV;

let injected = "";
const builder = await createBuilder({
  root: process.cwd(),
  logLevel: "silent",
  plugins: [
    {
      name: "inject",
      applyToEnvironment: (environment) => environment.name === "native",
      transform(code, id) {
        return id.endsWith("kit-entry") ? `${injected}\n${code}` : null;
      },
    },
  ],
});

async function outcome(build: () => Promise<unknown>): Promise<string> {
  try {
    await build();
    return "built";
  } catch (error) {
    return String(error);
  }
}

const native = builder.environments.native;
const results = [await outcome(async () => builder.buildApp())];
for (const line of process.argv.slice(2)) {
  injected = line;
  results.push(await outcome(async () => builder.build(native)));
}
process.stdout.write(`\n${JSON.stringify(results)}\n`);
