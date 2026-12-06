<script lang="ts">
  import { useScreen } from "@sveltenative/core/kit";
  import type { LayoutNode } from "../../../../layout/fixtures.ts";
  import { fixtures } from "../../../../layout/fixtures.ts";

  type Numbered = { id: number; node: LayoutNode; children: Array<Numbered> };

  const screen = useScreen();
  screen.title = "Layout";

  const inlineTags = new Set(["span", "strong", "a"]);

  function numbered(node: LayoutNode, ids: { next: number }): Numbered {
    ids.next += 1;
    const { next: id } = ids;
    const children = (node.children ?? []).map((child) => numbered(child, ids));
    return { id, node, children };
  }

  const roots = fixtures.map((fixture) => ({
    fixture,
    root: numbered(fixture.root, { next: 0 }),
  }));

  function stylesheet(css: string | undefined) {
    return () => {
      if (css == null) return;
      const sheet = document.createElement("style");
      sheet.textContent = css;
      document.head.append(sheet);
      return () => sheet.remove();
    };
  }
</script>

{#snippet tree({
  id,
  node,
  children,
}: Numbered)}{#if node.tag === "#text"}{node.text}{:else if node.tag === "img"}<img
      class={`${node.classes ?? ""} ${node.equivalent ?? ""}`}
      data-id={id}
      alt=""
    />{:else}<svelte:element
      this={node.tag ?? "div"}
      class={node.equivalent == null
        ? node.classes
        : `${node.classes ?? ""} ${node.equivalent}`}
      style={node.style}
      data-id={inlineTags.has(node.tag ?? "") ? undefined : id}
      >{#if node.text == null}{#each children as child (child.id)}{@render tree(
            child,
          )}{/each}{:else}{node.text}{/if}</svelte:element
    >{/if}{/snippet}

{#each roots as { fixture, root }, index (fixture.name)}
  <div
    data-fixture={index}
    dir={fixture.isRightToLeft === true ? "rtl" : "ltr"}
    style:font="10px/1 Ahem"
    style:width="{fixture.width}px"
    style:height={fixture.height == null ? undefined : `${fixture.height}px`}
    {@attach stylesheet(fixture.css)}
  >
    {@render tree(root)}
  </div>
{/each}
