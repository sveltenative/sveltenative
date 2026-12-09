import { devShell } from "@sveltenative/cli/build";
import { buildIosDevApp } from "@sveltenative/cli/ios";
import { sourceStamp } from "@sveltenative/cli/stamp";
import { execFileSync } from "node:child_process";
import path from "node:path";
import process from "node:process";

const root = path.resolve(import.meta.dirname, "..");
const app = await buildIosDevApp(devShell(root, sourceStamp("ios")));
execFileSync(
  "xcrun",
  ["simctl", "install", process.env.SN_SIMULATOR ?? "sn-ios", app],
  { stdio: "inherit" },
);
