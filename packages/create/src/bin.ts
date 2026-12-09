#!/usr/bin/env node
import process from "node:process";
import { parseArgs } from "node:util";
import { create, OPTIONS } from "./create.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: OPTIONS,
});
const [directory] = positionals;
try {
  if (directory == null)
    throw new Error(
      `Usage: pnpm create sveltenative <directory> ${Object.keys(OPTIONS)
        .map((flag) => `[--${flag}]`)
        .join(" ")}`,
    );
  process.stdout.write(create(directory, values));
} catch (error) {
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
}
