<script lang="ts">
  const pages = ["Welcome", "Sync", "Done"];
  let page = $state<string | number>("Welcome");
</script>

<sn-tabs
  variant="page"
  indexdisplay="visible"
  selection={page}
  onselectionchange={({ detail: value }) => (page = value)}
  background="indigo"
  ios:ignores-safe-area
>
  {#each pages as title (title)}
    <sn-tab {title} value={title}>
      <p font="largeTitle" weight="bold" color="white">{title}</p>
    </sn-tab>
  {/each}
</sn-tabs>
