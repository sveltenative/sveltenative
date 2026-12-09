import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = () => ({
  ready: "Ready",
  later: new Promise<string>((resolve) => {
    setTimeout(resolve, 300, "Streamed");
  }),
});
