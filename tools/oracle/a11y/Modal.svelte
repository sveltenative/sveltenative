<header>
  <h1>Page</h1>
  <button>Before</button>
</header>
<main>
  <p>Blocked text</p>
  <section aria-label="Wrapper">
    <dialog aria-label="Confirm" {@attach (node) => node.showModal()}>
      <p>Are you sure?</p>
    </dialog>
  </section>
  <div popover="manual" {@attach (node) => node.showPopover()}>
    <button>Toast</button>
  </div>
</main>
<footer><a href="/about">About</a></footer>
