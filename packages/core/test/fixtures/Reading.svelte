<script lang="ts">
  const actions = { "aria-actions": "archive" };

  function menu(node: HTMLElement): () => void {
    const open = (event: MouseEvent): void => event.preventDefault();
    node.addEventListener("contextmenu", open);
    return () => node.removeEventListener("contextmenu", open);
  }
</script>

<h1>Inbox</h1>
<ul aria-label="Messages">
  <li>First</li>
  <li><a href="/second">Second</a></li>
  <li>
    Third
    <ol>
      <li>Nested</li>
    </ol>
  </li>
</ul>
<button {@attach menu}>Compose</button>
<div {...actions}>Draft</div>
<button id="archive">Archive</button>
