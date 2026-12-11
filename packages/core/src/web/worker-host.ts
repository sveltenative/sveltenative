import type { Host } from "#host";
import type { BrowserIdentity } from "./user-agent.ts";
import { NETWORK, post } from "./messaging.ts";

export type WorkerSettings = {
  url: string;
  name: string;
  type: "classic" | "module";
  runtime: string;
  port: number;
  languages: Array<string>;
  intl: boolean;
  identity: BrowserIdentity | null;
  platform: string;
};

export const native = (
  globalThis as typeof globalThis & { __sveltenative: Host }
).__sveltenative;
export const settings = JSON.parse(native.worker ?? "{}") as WorkerSettings;

function send(event: Array<unknown>): void {
  post(settings.port, NETWORK, event, "");
}

native.baseURL = settings.url;
native.platform = settings.platform;
native.languages = settings.languages;
native.scriptBase = settings.runtime;
native.request = (id, method, url, headers, body, hasCredentials) => {
  send(["request", id, method, url, headers, body, hasCredentials]);
};
native.cancelRequest = (id) => {
  send(["cancel", id]);
};
native.web = (op, id, json, data) => {
  send(["web", id, op, json, data]);
  return "";
};
