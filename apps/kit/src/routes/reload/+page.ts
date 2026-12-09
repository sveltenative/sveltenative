import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ data, fetch }) => {
  const response = await fetch("/api/count");
  return { ...data, count: (await response.json()) as number };
};
