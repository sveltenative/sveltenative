import { host } from "#host";
import { analyzeScript } from "./script-parser.ts";

host().analyze = analyzeScript;
