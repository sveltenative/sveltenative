import { devShell } from "@sveltenative/cli/internal/build";
import { buildIosDevApp } from "@sveltenative/cli/internal/ios";
import { execFileSync } from "node:child_process";
import path from "node:path";
import process from "node:process";

const [target] = process.argv.slice(2);
const root =
  target == null
    ? path.resolve(import.meta.dirname, "..")
    : path.resolve(target);
const app = await buildIosDevApp(devShell(root, "ios"));
execFileSync(
  "xcrun",
  ["simctl", "install", process.env.SN_SIMULATOR ?? "sn-ios", app],
  { stdio: "inherit" },
);
