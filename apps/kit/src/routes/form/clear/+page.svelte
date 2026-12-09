<script lang="ts">
  import { enhance } from "$app/forms";
</script>

<form method="POST" action="?/clear" use:enhance>
  <button class="clear">Clear the names</button>
</form>
