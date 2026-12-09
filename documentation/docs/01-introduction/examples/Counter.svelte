<script lang="ts">
  let count = $state(0);
</script>

<button onclick={() => count++}>
  clicks: {count}
</button>

<style>
  button {
    padding: 12px 20px;
    border-radius: 12px;
    font-size: 24px;
  }
</style>
