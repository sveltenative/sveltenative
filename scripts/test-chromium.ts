import type { BrowserContextOptions } from "playwright-core";
import type { TestProject } from "vitest/node";
import { chromium } from "playwright-core";
import { phone, PHONE_ARGS, PHONE_META } from "#oracle/phone";

export default async function setup({
  provide,
}: TestProject): Promise<() => Promise<void>> {
  const server = await chromium.launchServer({ args: PHONE_ARGS });
  provide("chromium", server.wsEndpoint());
  provide("phone", { args: PHONE_ARGS, meta: PHONE_META, context: phone() });
  return async () => server.close();
}

declare module "vitest" {
  export interface ProvidedContext {
    chromium: string;
    phone: {
      args: Array<string>;
      meta: string;
      context: BrowserContextOptions;
    };
  }
}
