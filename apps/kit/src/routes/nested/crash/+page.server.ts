import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = () => {
  throw new Error("The server load failed");
};
