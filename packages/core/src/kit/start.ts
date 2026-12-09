import { body, document } from "#renderer";

type Payload = { base: string; assets?: string; version: string };

export async function startKit(
  init: (payload: Payload) => void,
  start: (app: unknown, target: unknown) => Promise<void>,
  app: () => Promise<unknown>,
  payload: Payload,
): Promise<void> {
  init(payload);
  const target = document.createElement("div");
  target.setAttribute("style", "display: contents");
  body.append(target);
  await start(await app(), target);
}
