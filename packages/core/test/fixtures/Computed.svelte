<script lang="ts">
  const accent = "red";
</script>

<div class="flex">
  <p class="text" style="--accent: {accent}">Text</p>
</div>

<style>
  .flex {
    display: flex;
    gap: 4px;
  }

  .text {
    flex: 1;
    min-height: 10%;
    font-family:
      Helvetica Neue,
      "Inter",
      sans-serif;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    overflow: hidden;
  }
</style>
