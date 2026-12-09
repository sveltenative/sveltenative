import { items } from "#lib/server/items.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = () => ({ items });
