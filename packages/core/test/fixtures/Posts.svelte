<script lang="ts">
  let count = $state(20);
  const liked = $state<Record<number, boolean>>({});
</script>

<main>
  <button class="more" onclick={() => (count += 200)}>More</button>
  <ul>
    {#each { length: count }, index (index)}
      <li>
        <article>
          <header>
            <strong>Author {index}</strong> <span>@author{index}</span>
          </header>
          <p>Post number {index} has a few words that wrap across lines.</p>
          <footer>
            <button
              class="like"
              class:liked={liked[index]}
              onclick={() => (liked[index] = !liked[index])}
            >
              {liked[index] ? "Liked" : "Like"}
              {index}
            </button>
          </footer>
        </article>
      </li>
    {/each}
  </ul>
</main>

<style>
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  article {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px;
  }

  .liked {
    color: crimson;
  }
</style>
