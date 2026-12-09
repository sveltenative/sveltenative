<script lang="ts">
  import { Dialog, Select } from "bits-ui";
  import { Drawer } from "vaul-svelte";

  let open = $state(true);
</script>

<Dialog.Root bind:open>
  <Dialog.Portal>
    <Dialog.Content class="aliased">Hello</Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
<Drawer.Root>
  <Drawer.Trigger class="drawer">Open</Drawer.Trigger>
</Drawer.Root>
<Select.Root type="single">
  <Select.Trigger class="select">Pick</Select.Trigger>
</Select.Root>
