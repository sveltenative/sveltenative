import { GREETING } from "./greeting.ts";

addEventListener("message", (event: MessageEvent<string>) => {
  postMessage(`${GREETING}, ${event.data}`);
});
