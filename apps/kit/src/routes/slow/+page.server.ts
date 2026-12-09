import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async () => {
  await new Promise((resolve) => setTimeout(resolve, 400));
  return { label: "Slow" };
};
