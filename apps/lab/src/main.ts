import { start } from "@sveltenative/core";
import Draw from "./Draw.svelte";
import Lab from "./Lab.svelte";
import "./app.css";

start(new URLSearchParams(location.search).has("draw") ? Draw : Lab);
