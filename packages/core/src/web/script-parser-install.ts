import { host } from "#host";
import { transformModule } from "./module-transform.ts";
import { analyzeScript } from "./script-parser.ts";

host().scriptTools = { analyze: analyzeScript, transformModule };
