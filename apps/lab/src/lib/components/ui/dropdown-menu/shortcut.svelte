<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import { cn } from "#utils";

  const {
    class: className,
    children,
    ...rest
  }: HTMLAttributes<HTMLSpanElement> = $props();
</script>

<span
  data-slot="dropdown-menu-shortcut"
  class={cn("ml-auto text-xs tracking-widest text-muted-foreground", className)}
  {...rest}
>
  {@render children?.()}
</span>
