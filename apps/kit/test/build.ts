import process from "node:process";
import { createBuilder } from "vite";

delete process.env.TEST;
delete process.env.VITEST;
delete process.env.NODE_ENV;

const line = process.argv[2] ?? "";
const builder = await createBuilder({
  root: process.cwd(),
  logLevel: "silent",
  plugins: [
    {
      name: "inject",
      applyToEnvironment: (environment) => environment.name === "native",
      transform(code, id) {
        return id.endsWith("kit-entry") ? `${line}\n${code}` : null;
      },
    },
  ],
});
try {
  await builder.buildApp();
  process.stdout.write("built\n");
} catch (error) {
  process.stdout.write(`${String(error)}\n`);
}
