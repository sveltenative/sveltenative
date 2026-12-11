<script lang="ts">
  let type = $state("Nothing yet");
</script>

<section
  class="editing flex flex-col gap-3 rounded-lg border border-border p-4"
>
  <h2 class="font-medium">Rich text</h2>
  <div
    class="rich-note min-h-16 rounded-md border border-border p-2"
    contenteditable="true"
    onbeforeinput={(event) => {
      type = event.inputType;
    }}
  ></div>
  <p class="input-type text-sm text-muted-foreground">Last input: {type}</p>
</section>
