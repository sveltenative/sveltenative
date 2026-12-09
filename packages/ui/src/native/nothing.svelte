<script lang="ts">
  let {
    ref = $bindable(null),
  }: { ref?: HTMLElement | null } & Record<string, unknown> = $props();
</script>
