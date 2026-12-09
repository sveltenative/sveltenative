<script lang="ts">
  import { DropdownMenu } from "bits-ui";
  import { cn } from "#utils";

  let {
    ref = $bindable(null),
    class: className,
    ...rest
  }: DropdownMenu.GroupHeadingProps = $props();
</script>

<DropdownMenu.GroupHeading
  bind:ref
  class={cn("px-2 py-1.5 text-sm font-semibold", className)}
  {...rest}
/>
