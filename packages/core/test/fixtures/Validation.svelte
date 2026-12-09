<script lang="ts">
  let name = $state("");
  let email = $state("");
  const log = $state<Array<string>>([]);
</script>

<form
  onsubmit={(event) => {
    event.preventDefault();
    log.push(`submit ${name}`);
  }}
>
  <input
    class="name"
    required
    minlength="3"
    maxlength="5"
    bind:value={name}
    oninvalid={() => log.push("invalid name")}
  />
  <input
    class="email"
    type="email"
    required
    bind:value={email}
    oninvalid={() => log.push("invalid email")}
  />
  <input class="count" type="number" />
  <button class="save">Save</button>
</form>
<p class="log">{log.join(", ")}</p>

<style>
  input:user-invalid {
    border-color: rgb(255, 0, 0);
  }
</style>
