<script lang="ts">
  import { DropdownMenu } from "bits-ui";
  import { cn } from "#utils";

  let {
    ref = $bindable(null),
    class: className,
    ...rest
  }: DropdownMenu.ContentProps = $props();
</script>

<DropdownMenu.Portal>
  <DropdownMenu.Content
    bind:ref
    class={cn(
      "z-50 min-w-[8rem] rounded-md border border-border bg-popover p-1 shadow-md",
      className,
    )}
    {...rest}
  />
</DropdownMenu.Portal>
