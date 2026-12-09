import { buildAndroidDevApp } from "@sveltenative/cli/android";
import { devShell } from "@sveltenative/cli/build";
import { buildIosDevApp } from "@sveltenative/cli/ios";
import { sourceStamp } from "@sveltenative/cli/stamp";
import path from "node:path";
import process from "node:process";

const root = path.resolve(import.meta.dirname, "..");
const platforms = process.argv.slice(2);
const isAll = platforms.length === 0;
if (isAll || platforms.includes("android"))
  process.stdout.write(
    `${buildAndroidDevApp(devShell(root, sourceStamp("android")), ["arm64-v8a"])}\n`,
  );
if (isAll || platforms.includes("ios"))
  process.stdout.write(
    `${await buildIosDevApp(devShell(root, sourceStamp("ios")))}\n`,
  );
