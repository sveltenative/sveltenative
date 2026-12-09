<script lang="ts">
  let count = $state(0);
</script>

<main>
  <h1>Counter</h1>
  <button onclick={() => count++}>Count: {count}</button>
</main>

<style>
  main {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    padding: 24px;
  }

  h1 {
    margin: 0;
    font-size: 32px;
  }

  button {
    padding: 8px 16px;
    font-size: 16px;
    border-radius: 8px;

    &:active {
      opacity: 0.5;
    }
  }
</style>
