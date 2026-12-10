import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

const names: Array<string> = [];

export const load: PageServerLoad = () => ({ names: [...names] });

export const actions: Actions = {
  add: async ({ request }) => {
    const data = await request.formData();
    const value = data.get("name");
    const name = typeof value === "string" ? value.trim() : "";
    if (name === "") return fail(400, { missing: true });
    names.push(name);
    return { added: name };
  },
  leave: () => {
    redirect(303, "/about");
  },
  break: () => {
    error(418, "The action failed");
  },
};
