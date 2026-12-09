<script lang="ts">
  import { preloadCode, preloadData } from "$app/navigation";
  import { resolve } from "$app/paths";

  let result = $state("");

  async function data(): Promise<void> {
    const preloaded = await preloadData(resolve("/stream"));
    result = preloaded.type === "loaded" ? `data ${preloaded.status}` : "none";
  }

  async function code(): Promise<void> {
    await preloadCode("/snapshot");
    result = "code";
  }
</script>

<a href={resolve("/slow")}>Slow</a>
<button class="data" onclick={data}>Preload data</button>
<button class="code" onclick={code}>Preload code</button>
<p class="result">{result}</p>
