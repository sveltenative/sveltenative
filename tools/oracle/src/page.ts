import { mount } from "svelte";
import { fixtures } from "./fixtures.ts";

const name = new URLSearchParams(location.search).get("fixture") ?? "";
const component = fixtures.get(name);
if (component == null) throw new Error(`unknown fixture ${name}`);
await document.fonts.load("16px Ahem");
mount(component, { target: document.body });
await Promise.allSettled(
  [...document.images].map(async (image) => image.decode()),
);
document.body.dataset.ready = "";
