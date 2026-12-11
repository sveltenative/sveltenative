import { parentPort } from "node:worker_threads";
import { workerRuntime } from "./vite-workers.ts";

parentPort?.postMessage(await workerRuntime());
