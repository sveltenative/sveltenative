import { redirect } from "@sveltejs/kit";
import { names } from "#lib/server/names.ts";
import type { Actions } from "./$types";

export const actions: Actions = {
  clear: () => {
    names.length = 0;
    redirect(303, "/form?cleared");
  },
};
