<script lang="ts">
  import type { Post } from "#api";
  import { ago } from "./feed.svelte.ts";

  const {
    post,
    now,
    isLiked,
    likes,
    ontoggle,
  }: {
    post: Post;
    now: number;
    isLiked: boolean;
    likes: number;
    ontoggle: () => void;
  } = $props();
</script>

<article class="post">
  <img class="avatar" src={post.author.avatar} alt="" width="40" height="40" />
  <div class="content">
    <header>
      <span class="name">{post.author.name}</span>
      <span class="meta"
        >{post.author.handle} ·
        <time datetime={post.time}>{ago(post.time, now)}</time></span
      >
    </header>
    <p>{post.text}</p>
    {#if post.image != null}
      <img
        class="photo"
        src={post.image.src}
        alt={post.image.alt}
        width={post.image.width}
        height={post.image.height}
        loading="lazy"
      />
    {/if}
    <footer>
      <button
        class={["like", { liked: isLiked }]}
        aria-pressed={isLiked}
        aria-label={isLiked ? "Liked" : "Like"}
        onclick={ontoggle}
      >
        {isLiked ? "♥" : "♡"}
        {likes}
      </button>
      <span class="replies" aria-label={`${post.replies} replies`}
        >↩ {post.replies}</span
      >
    </footer>
  </div>
</article>

<style>
  .post {
    display: flex;
    gap: 12px;
    padding: 12px 16px;
    border-bottom: 1px solid var(--line);
  }

  .avatar {
    flex: none;
    width: 40px;
    height: 40px;
    border-radius: 20px;
  }

  .content {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  header {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    align-items: baseline;
  }

  .name {
    font-weight: 600;
  }

  .meta {
    color: var(--muted);
  }

  p {
    margin: 0;
    line-height: 1.4;
  }

  .photo {
    width: 100%;
    height: auto;
    max-height: 360px;
    object-fit: cover;
    border-radius: 12px;
    background: var(--placeholder);
  }

  footer {
    display: flex;
    gap: 24px;
    color: var(--muted);
  }

  .like {
    padding: 4px 0;
    border: none;
    background: none;
    color: inherit;
    font: inherit;
  }

  .liked {
    color: var(--accent);
  }

  .replies {
    padding: 4px 0;
  }
</style>
