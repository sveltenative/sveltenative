import type { PageServerLoad } from "./$types";

const counter = { loads: 0 };

export const load: PageServerLoad = ({ depends }) => {
  depends("app:loads");
  counter.loads += 1;
  return { loads: counter.loads };
};
