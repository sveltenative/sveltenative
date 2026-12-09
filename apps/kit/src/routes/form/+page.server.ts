import { fail } from "@sveltejs/kit";
import { names } from "#lib/server/names.ts";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = () => ({ names: [...names] });

export const actions: Actions = {
  default: async ({ request }) => {
    const data = await request.formData();
    const value = data.get("name");
    const name = typeof value === "string" ? value.trim() : "";
    if (name === "") return fail(400, { missing: true });
    names.push(name);
    return { added: name };
  },
};
