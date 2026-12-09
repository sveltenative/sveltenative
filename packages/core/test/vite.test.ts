import type { ConfigPluginContext, Plugin } from "vite";
import { expect, it } from "vitest";
import { scoped } from "#vite";

it("runs a scoped plugin's environment config hook only for its environment", async () => {
  const seen: Array<string> = [];
  const plugin: Plugin = {
    name: "probe",
    configEnvironment(name) {
      seen.push(name);
      return { define: { probe: "1" } };
    },
  };
  const env = { command: "serve" as const, mode: "development" };
  const context = {} as ConfigPluginContext;
  const [web] = scoped([plugin], "web");
  const [native] = scoped([plugin], "native");
  const call = async (
    target: Plugin | undefined,
    name: string,
  ): Promise<unknown> => {
    const hook = target?.configEnvironment;
    const handler = typeof hook === "function" ? hook : hook?.handler;
    return handler?.call(context, name, {}, env);
  };
  expect(await call(web, "native")).toBeNull();
  expect(await call(web, "client")).toEqual({ define: { probe: "1" } });
  expect(await call(native, "client")).toBeNull();
  expect(await call(native, "native")).toEqual({ define: { probe: "1" } });
  expect(seen).toEqual(["client", "native"]);
});
