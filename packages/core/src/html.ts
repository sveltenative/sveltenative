import { render_effect } from "svelte/internal/client";
import type { SNChild } from "./renderer.ts";
import { document, nodesOf, parseHTML, SNElement } from "./renderer.ts";

export function Html(anchor: SNChild, props: { html: unknown }): void {
  render_effect(() => {
    const parent = anchor.parentNode;
    const fragment = parseHTML(
      parent instanceof SNElement &&
        parent.tag !== "foreignObject" &&
        parent.namespaceURI !== document.documentElement.namespaceURI
        ? parent
        : null,
      String(props.html ?? ""),
      "template",
    );
    const inserted = [...nodesOf(fragment)];
    anchor.before(...inserted);
    return () => {
      for (const node of inserted) node.remove();
    };
  });
}
