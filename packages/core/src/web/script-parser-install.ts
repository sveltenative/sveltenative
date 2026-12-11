import { host } from "#host";
import { transformHandler } from "./handler-transform.ts";
import { transformModule } from "./module-transform.ts";
import { analyzeScript } from "./script-parser.ts";
import { functionFailure, syntaxFailure } from "./syntax-error.ts";

host().scriptTools = {
  analyze: analyzeScript,
  transformModule,
  syntaxFailure,
  functionFailure,
  transformHandler,
};
