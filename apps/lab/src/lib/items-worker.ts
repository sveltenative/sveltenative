import type { Query } from "./items.ts";
import { COUNT, generate, search } from "./items.ts";

const items = generate(COUNT);

addEventListener("message", (event: MessageEvent<Query>) => {
  postMessage(search(items, event.data));
});
