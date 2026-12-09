<script lang="ts">
  import { Feed } from "./feed.svelte.ts";
  import Post from "./Post.svelte";

  const feed = new Feed();
  const now = Date.now();

  function more(node: HTMLElement): () => void {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void feed.load();
      },
      { rootMargin: "800px" },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
    };
  }
</script>

<main>
  <h1>Feed</h1>
  {#if feed.posts.length === 0 && feed.next == null}
    <p class="status">No posts yet.</p>
  {/if}
  <ol>
    {#each feed.posts as post (post.id)}
      <li>
        <Post
          {post}
          {now}
          isLiked={feed.isLiked(post)}
          likes={feed.likes(post)}
          ontoggle={() => {
            feed.toggle(post);
          }}
        />
      </li>
    {/each}
  </ol>
  {#if feed.error != null}
    <div class="status">
      <p>Couldn't load more posts.</p>
      <button
        onclick={() => {
          void feed.load();
        }}>Try again</button
      >
    </div>
  {:else if feed.next == null}
    <p class="status">You're all caught up.</p>
  {:else}
    {#key feed.posts.length}
      <p class="status" {@attach more}>Loading posts…</p>
    {/key}
  {/if}
</main>

<style>
  :global(html) {
    color-scheme: light dark;
    --text: #111827;
    --muted: #6b7280;
    --line: #e5e7eb;
    --placeholder: #f3f4f6;
    --accent: #e11d48;
    --surface: #ffffff;
    background: var(--surface);
    color: var(--text);
    font-family: system-ui, sans-serif;
  }

  @media (prefers-color-scheme: dark) {
    :global(html) {
      --text: #f3f4f6;
      --muted: #9ca3af;
      --line: #1f2937;
      --placeholder: #1f2937;
      --accent: #fb7185;
      --surface: #030712;
    }
  }

  :global(body) {
    margin: 0;
  }

  main {
    padding: env(safe-area-inset-top) env(safe-area-inset-right)
      env(safe-area-inset-bottom) env(safe-area-inset-left);
  }

  h1 {
    margin: 0;
    padding: 12px 16px;
    font-size: 28px;
    border-bottom: 1px solid var(--line);
  }

  ol {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .status {
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: center;
    margin: 0;
    padding: 24px 16px 32px;
    color: var(--muted);
    text-align: center;
  }

  .status p {
    margin: 0;
  }
</style>
