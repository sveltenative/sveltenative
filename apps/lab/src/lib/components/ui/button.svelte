<script lang="ts">
  import type { HTMLButtonAttributes } from "svelte/elements";
  import { cn } from "#utils";

  const {
    variant = "default",
    class: className,
    children,
    ...rest
  }: HTMLButtonAttributes & {
    variant?: "default" | "outline" | "destructive" | "ghost";
  } = $props();
</script>

<button
  class={cn(
    "inline-flex min-h-10 items-center justify-center gap-2 rounded-md px-4 py-2 text-center text-sm font-medium disabled:opacity-50",
    {
      "bg-primary text-primary-foreground": variant === "default",
      "border border-border bg-background": variant === "outline",
      "bg-destructive text-white": variant === "destructive",
      "hover:bg-accent": variant === "ghost",
    },
    className,
  )}
  {...rest}
>
  {@render children?.()}
</button>
