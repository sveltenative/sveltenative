<script lang="ts">
  import { AlertDialog } from "bits-ui";

  let count = $state(0);
</script>

<main>
  <h1>Welcome to Svelte Native</h1>
  <p>
    Edit this component and save to see the change on every connected device.
  </p>
  <button onclick={() => count++}>Count: {count}</button>
  <AlertDialog.Root>
    <AlertDialog.Trigger>Reset</AlertDialog.Trigger>
    <AlertDialog.Portal>
      <AlertDialog.Overlay />
      <AlertDialog.Content>
        <AlertDialog.Title>Reset the count?</AlertDialog.Title>
        <AlertDialog.Description
          >The count goes back to zero.</AlertDialog.Description
        >
        <AlertDialog.Cancel>Cancel</AlertDialog.Cancel>
        <AlertDialog.Action onclick={() => (count = 0)}
          >Reset</AlertDialog.Action
        >
      </AlertDialog.Content>
    </AlertDialog.Portal>
  </AlertDialog.Root>
</main>

<style>
  main {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 16px;
    padding: calc(env(safe-area-inset-top) + 48px) 24px 24px;
    font-family: system-ui;
    text-align: center;
  }

  h1 {
    font-size: 2rem;
    font-weight: 700;
  }

  button {
    padding: 12px 20px;
    border: none;
    border-radius: 12px;
    background: #ff3e00;
    color: white;
    font-size: 1rem;
  }
</style>
