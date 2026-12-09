<script lang="ts">
  let isDisabled = $state(true);
  let clicks = $state(0);
</script>

<button class="target" disabled={isDisabled} onclick={() => clicks++}
  >{clicks}</button
>
<button class="toggle" onclick={() => (isDisabled = !isDisabled)}>toggle</button
>
