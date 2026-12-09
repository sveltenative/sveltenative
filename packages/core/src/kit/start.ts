import { body, document } from "#renderer";

type Payload = {
  base: string;
  assets?: string;
  version: string;
  appDir: string;
};
type Env = Record<string, string>;

const ENTRY = /(?:([A-Z_$][\w$]*)|("(?:[^"\\]|\\.)*")):("(?:[^"\\]|\\.)*")/gi;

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
  payload: Payload,
): Promise<void> {
  const kit = { ...payload, env: await publicEnv(payload) };
  Object.assign(globalThis, { __sveltenative_kit: kit });
  init(kit);
  const target = document.createElement("div");
  target.setAttribute("style", "display: contents");
  body.append(target);
  await start(await app(), target);
}
