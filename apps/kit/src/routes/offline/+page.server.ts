import type { PageServerLoad } from "./$types";

const counter = { visits: 0 };

export const load: PageServerLoad = async ({ setHeaders }) => {
  setHeaders({
    "cache-control": "private, max-age=0, stale-while-revalidate=86400",
  });
  await new Promise((resolve) => setTimeout(resolve, 300));
  counter.visits += 1;
  return { visits: counter.visits };
};
