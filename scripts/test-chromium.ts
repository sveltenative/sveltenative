import type { TestProject } from "vitest/node";
import { chromium } from "playwright-core";

export default async function setup({
  provide,
}: TestProject): Promise<() => Promise<void>> {
  const server = await chromium.launchServer();
  provide("chromium", server.wsEndpoint());
  return async () => server.close();
}

declare module "vitest" {
  export interface ProvidedContext {
    chromium: string;
  }
}
