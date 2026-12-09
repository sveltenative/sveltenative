<script lang="ts">
  import { page } from "$app/state";
</script>

<h1 class="error">Error {page.status}</h1>
<p class="message">{page.error?.message}</p>
<p class="code">{page.error?.code}</p>
