<script lang="ts">
  const log = $state<Array<string>>([]);
  let hasMenu = $state(true);
  const actions = { "aria-actions": "reply archive delete" };

  function menu(node: HTMLElement): () => void {
    const open = (event: MouseEvent): void => {
      event.preventDefault();
      log.push(`menu ${event.button}`);
    };
    node.addEventListener("contextmenu", open);
    return () => node.removeEventListener("contextmenu", open);
  }
</script>

{#if hasMenu}
  <div class="card" {@attach menu}>Card</div>
{:else}
  <div class="card">Card</div>
{/if}
<button class="toggle" onclick={() => (hasMenu = !hasMenu)}>Toggle</button>
<div class="message" {...actions}>Message</div>
<button id="reply" onclick={() => log.push("reply")}>Reply</button>
<button id="archive" onclick={() => log.push("archive")}>Archive</button>
<button id="delete" disabled onclick={() => log.push("delete")}>Delete</button>
<svg class="chart" width="100" height="50">
  <rect x="10" y="10" width="20" height="30"><title>Bar</title></rect>
  <g transform="translate(50 5)">
    <circle cx="10" cy="10" r="10" role="button" aria-label="Point" />
  </g>
</svg>
<p class="log">{log.join(" ")}</p>
