<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import { cn } from "#utils";

  const {
    class: className,
    children,
    ...rest
  }: HTMLAttributes<HTMLDivElement> = $props();
</script>

<div
  class={cn("flex flex-col gap-2 text-center sm:text-left", className)}
  {...rest}
>
  {@render children?.()}
</div>
