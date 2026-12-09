<script lang="ts">
  import { Combobox } from "bits-ui";
  import { cn } from "#utils";

  let {
    ref = $bindable(null),
    class: className,
    children,
    ...rest
  }: Combobox.ContentProps = $props();
</script>

<Combobox.Portal>
  <Combobox.Content
    bind:ref
    sideOffset={4}
    class={cn(
      "z-50 max-h-60 w-(--bits-combobox-anchor-width) overflow-y-auto rounded-md border border-border bg-popover p-1 shadow-md",
      className,
    )}
    {...rest}
  >
    {@render children?.()}
  </Combobox.Content>
</Combobox.Portal>
