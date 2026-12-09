import type { SNElement } from "#renderer";
import { body, document, html } from "#renderer";

type Attributes = Record<string, string>;
type Payload = {
  base: string;
  assets?: string;
  version: string;
  appDir: string;
  template: {
    html: Attributes;
    body: Attributes;
    target: { tag: string; attributes: Attributes } | null;
  };
};
type Env = Record<string, string>;
type Router = { goto: (url: string) => Promise<void> };

const ROUTE_MISSING = "navigation_route_missing";

const ENTRY = /(?:([A-Z_$][\w$]*)|("(?:[^"\\]|\\.)*")):("(?:[^"\\]|\\.)*")/gi;

function assign(element: SNElement, attributes: Attributes): SNElement {
  for (const [name, value] of Object.entries(attributes))
    element.setAttribute(name, value);
  return element;
}

async function publicEnv({ base, appDir }: Payload): Promise<Env> {
  const env: Env = {};
  try {
    const response = await fetch(`${base}/${appDir}/env.js`);
    if (!response.ok) return env;
    const source = await response.text();
    for (const [, name, quoted = '""', value = '""'] of source.matchAll(ENTRY))
      env[name ?? (JSON.parse(quoted) as string)] = JSON.parse(value) as string;
  } catch {}
  return env;
}

export async function startKit(
  init: (payload: Payload) => void,
  start: (app: unknown, target: unknown) => Promise<void>,
  app: () => Promise<unknown>,
  router: () => Promise<Router>,
  payload: Payload,
): Promise<void> {
  const kit = { ...payload, env: await publicEnv(payload) };
  Object.assign(globalThis, { __sveltenative_kit: kit });
  init(kit);
  const { template } = payload;
  assign(html, template.html);
  assign(body, template.body);
  const target = assign(
    document.createElement(template.target?.tag ?? "div"),
    template.target?.attributes ?? { style: "display: contents" },
  );
  body.append(target);
  await start(await app(), target);
  const { goto } = await router();
  Object.assign(globalThis, {
    __sveltenative_router: {
      goto: async (url: string): Promise<boolean> => {
        try {
          await goto(url);
          return true;
        } catch (error) {
          if (error instanceof Error && error.message.startsWith(ROUTE_MISSING))
            return false;
          throw error;
        }
      },
    },
  });
}
