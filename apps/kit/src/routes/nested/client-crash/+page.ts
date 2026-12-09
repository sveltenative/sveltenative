import type { PageLoad } from "./$types";

export const load: PageLoad = () => {
  throw new Error("The universal load failed");
};
