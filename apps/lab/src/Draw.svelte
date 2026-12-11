<script lang="ts">
  const params = new URLSearchParams(location.search);
  const page = params.get("draw") ?? "backgrounds";
  const effects = [
    "blur",
    "sepia",
    "drop",
    "backdrop",
    "blend",
    "mask",
    "clip",
    "turn",
    "fade",
    "shadow",
    "outline",
    "glow",
  ];
  let stage = $state(Number(params.get("stage") ?? 0));
  const rows = Array.from({ length: 60 }, (_, index) => index);
</script>

<main class="draw">
  {#if page === "backgrounds"}
    <div class="grid">
      <div class="bg auto"></div>
      <div class="bg sized"></div>
      <div class="bg cover"></div>
      <div class="bg contain"></div>
      <div class="bg layers"></div>
      <div class="bg boxes"></div>
      <div class="bg space"></div>
      <div class="bg round"></div>
      <div class="bg space-gradient"></div>
      <div class="bg round-gradient"></div>
      <div class="bg repeat-x"></div>
      <div class="bg clipped"></div>
    </div>
  {:else if page === "text"}
    <h1
      class="bg-linear-to-r from-pink-500 via-red-500 to-yellow-500 bg-clip-text text-5xl font-extrabold text-transparent"
    >
      Gradient
    </h1>
    <p class="clip-image">Image text</p>
    <div class="clip-nested">
      <span>Nested</span> <strong>runs</strong>
    </div>
    <p class="clip-visible">Visible color</p>
  {:else if page === "filters"}
    <div class="grid">
      <img class="photo blur" src="/photo.png" alt="" />
      <img class="photo gray" src="/photo.png" alt="" />
      <img class="photo bright" src="/photo.png" alt="" />
      <img class="photo hue" src="/photo.png" alt="" />
      <div class="card sepia">
        <img src="/photo.png" alt="" /><span>Sepia</span>
      </div>
      <div class="card invert"><span>Invert</span></div>
      <svg class="icon drop" viewBox="0 0 24 24" fill="#7c3aed">
        <path d="M12 2l3 7h7l-5.5 4.5L18.5 21 12 16.5 5.5 21l2-7.5L2 9h7z" />
      </svg>
      <svg class="icon gray" viewBox="0 0 24 24" fill="#16a34a">
        <circle cx="12" cy="12" r="10" />
      </svg>
      <div class="card chain">
        <span>Chain</span>
      </div>
      <div class="card blur-card"><span>Blur</span></div>
      <div class="card contrast"><img src="/photo.png" alt="" /></div>
      <div class="card fade"><span>Opacity</span></div>
    </div>
  {:else if page === "backdrop"}
    <div class="backdrop-stage">
      <div class="stripes"></div>
      <div class="pane blur-pane"></div>
      <div class="pane tinted bg-white/40 backdrop-blur-md"></div>
      <div class="pane gray-pane"></div>
      <div class="pane round-pane"></div>
    </div>
  {:else if page === "radii"}
    <div class="grid">
      <div class="shape pill"></div>
      <div class="shape ellipse"></div>
      <div class="shape slash"></div>
      <div class="shape bordered"></div>
      <div class="shape mixed"></div>
      <div class="shape clip"><img src="/photo.png" alt="" /></div>
      <div class="shape big"></div>
      <div class="shape corner"></div>
    </div>
  {:else if page === "borders"}
    <div class="grid">
      {#each ["groove", "ridge", "inset", "outset"] as style (style)}
        <div class="bevel" style:border-style={style}></div>
        <div class="bevel dark" style:border-style={style}></div>
        <div class="ring" style:outline-style={style}></div>
      {/each}
      <div class="bevel thin"></div>
      <div class="bevel rounded"></div>
      <div class="bevel sides"></div>
    </div>
  {:else if page === "blend"}
    <div class="grid">
      {#each ["multiply", "screen", "overlay", "difference", "exclusion", "color-burn", "luminosity", "hard-light"] as mode (mode)}
        <div class="blend-stage">
          <div class="blob a"></div>
          <div class="blob b" style:mix-blend-mode={mode}></div>
        </div>
      {/each}
      <div class="blend-stage">
        <div class="isolated">
          <div class="blob a"></div>
          <div class="blob b multiply"></div>
        </div>
      </div>
      <div class="blend-stage">
        <div class="group">
          <div class="blob a"></div>
          <div class="blob b"></div>
        </div>
      </div>
      <div class="blend-stage">
        <div class="group shadowed">
          <div class="blob a"></div>
          <div class="blob b"></div>
        </div>
      </div>
      <div class="blend-stage">
        <img class="photo blended" src="/photo.png" alt="" />
      </div>
    </div>
  {:else if page === "layers"}
    <div class="grid">
      <div class="lowered clipping">
        <div class="under"></div>
        <div class="over"></div>
      </div>
      <div class="lowered scrolling">
        <div class="under"></div>
        <div class="over"></div>
        <div class="tall"></div>
      </div>
      <div class="lowered">
        <div class="under"></div>
        <div class="over"></div>
      </div>
      <div class="lowered clipping stacked">
        <div class="under"></div>
        <div class="over"></div>
      </div>
    </div>
  {:else if page === "svg"}
    <div class="grid">
      {#each ["pad", "reflect", "repeat"] as spread (spread)}
        <svg class="swatch" viewBox="0 0 100 60">
          <defs>
            <linearGradient
              id="l-{spread}"
              x1="0.4"
              x2="0.6"
              spreadMethod={spread}
            >
              <stop offset="0" stop-color="#ef4444" />
              <stop offset="1" stop-color="#3b82f6" />
            </linearGradient>
            <radialGradient id="r-{spread}" r="0.2" spreadMethod={spread}>
              <stop offset="0" stop-color="#facc15" />
              <stop offset="1" stop-color="#16a34a" />
            </radialGradient>
          </defs>
          <rect width="48" height="60" fill="url(#l-{spread})" />
          <rect x="52" width="48" height="60" fill="url(#r-{spread})" />
        </svg>
      {/each}
      <svg class="swatch" viewBox="0 0 100 60">
        <defs>
          <radialGradient
            id="focal"
            cx="0.5"
            cy="0.5"
            r="0.5"
            fx="0.2"
            fy="0.3"
            fr="0.05"
          >
            <stop offset="0" stop-color="#ffffff" />
            <stop offset="1" stop-color="#7c3aed" />
          </radialGradient>
        </defs>
        <rect width="100" height="60" fill="url(#focal)" />
      </svg>
    </div>
  {:else if page === "svg-effects"}
    <div class="grid">
      <svg class="swatch" viewBox="0 0 100 60">
        <defs>
          <linearGradient id="fade">
            <stop offset="0" stop-color="white" />
            <stop offset="1" stop-color="black" />
          </linearGradient>
          <mask id="fade-mask">
            <rect width="100" height="60" fill="url(#fade)" />
          </mask>
        </defs>
        <rect width="100" height="60" fill="#2563eb" mask="url(#fade-mask)" />
      </svg>
      <svg class="swatch" viewBox="0 0 100 60">
        <defs>
          <filter id="shadow">
            <feDropShadow
              dx="3"
              dy="3"
              stdDeviation="2"
              flood-color="#111827"
            />
          </filter>
          <filter id="blur">
            <feGaussianBlur stdDeviation="3" />
          </filter>
        </defs>
        <circle cx="28" cy="30" r="18" fill="#f97316" filter="url(#shadow)" />
        <circle cx="72" cy="30" r="18" fill="#16a34a" filter="url(#blur)" />
      </svg>
      <svg class="swatch" viewBox="0 0 100 60">
        <defs>
          <pattern
            id="dots"
            width="10"
            height="10"
            patternUnits="userSpaceOnUse"
          >
            <circle cx="5" cy="5" r="3" fill="#db2777" />
          </pattern>
        </defs>
        <rect width="100" height="60" fill="url(#dots)" />
      </svg>
      <svg class="swatch" viewBox="0 0 100 60">
        <defs>
          <marker id="tick" markerWidth="6" markerHeight="6" refX="3" refY="3">
            <circle cx="3" cy="3" r="2" fill="#7c3aed" />
          </marker>
        </defs>
        <polyline
          points="10,50 30,10 50,50 70,10 90,50"
          fill="none"
          stroke="#334155"
          marker-mid="url(#tick)"
        />
      </svg>
      <svg class="swatch" viewBox="0 0 100 60">
        <text x="50" y="22" text-anchor="middle" font-size="14" fill="#0f172a">
          Mid <tspan fill="#dc2626" font-weight="bold">anchor</tspan>
        </text>
        <text
          x="50"
          y="45"
          text-anchor="middle"
          dominant-baseline="central"
          font-size="12"
          fill="none"
          stroke="#2563eb"
          stroke-width="0.5">Stroked</text
        >
      </svg>
      <svg class="swatch" viewBox="0 0 100 60">
        <path id="arc" d="M10 50 Q50 0 90 50" fill="none" stroke="#cbd5e1" />
        <text font-size="10" fill="#0f766e">
          <textPath href="#arc" startOffset="50%" text-anchor="middle">
            Along the curve
          </textPath>
        </text>
      </svg>
      <svg class="swatch" viewBox="0 0 100 60">
        <image
          href="/photo.png"
          width="100"
          height="60"
          preserveAspectRatio="xMidYMid slice"
        />
      </svg>
      <svg class="swatch" viewBox="0 0 100 60">
        <rect
          class="spin"
          x="35"
          y="15"
          width="30"
          height="30"
          fill="#eab308"
        />
      </svg>
      <svg class="swatch" viewBox="0 0 100 60">
        <circle class="grow" cx="50" cy="30" fill="#0ea5e9" />
      </svg>
      <svg class="swatch" viewBox="0 0 100 60">
        <rect width="100" height="60" fill="#fef3c7" />
        <foreignObject
          x="10"
          y="10"
          width="80"
          height="40"
          transform="rotate(-8 50 30)"
        >
          <p class="foreign">HTML inside</p>
        </foreignObject>
      </svg>
    </div>
  {:else if page === "controls"}
    <div class="controls">
      <input type="checkbox" />
      <input type="checkbox" checked />
      <input type="radio" />
      <input type="radio" checked />
      <fieldset disabled><input type="checkbox" /></fieldset>
    </div>
  {:else if page === "decorations"}
    <div class="decorations">
      <p class="deco-outer">
        Outer <span class="deco-strike">inner</span>
        <span class="deco-wavy">wavy</span>
      </p>
      <div class="deco-flex">
        flex <span class="deco-chip">item</span>
        <span class="deco-pinned">pinned</span>
      </div>
      <p class="deco-under">
        a <span class="deco-chip">chip</span> b
        <span class="deco-pinned">abs</span>
      </p>
      <div class="deco-under">
        block
        <div>nested block</div>
      </div>
      <p>
        <a href="/">link <span class="deco-gray">gray</span></a>
        <del>deleted <span class="deco-gray">gray</span></del>
      </p>
      <p class="deco-plain">Default font</p>
    </div>
  {:else if page === "scroll"}
    {#each rows as row (row)}
      <article class="row">
        <div class="row-art" style:background-position="{row * 7}px 0"></div>
        <img
          class="row-photo"
          class:gray={row % 2 === 0}
          src="/photo.png"
          alt=""
        />
        <div class="row-text">
          <h2>Row {row}</h2>
          <p class="row-shadow">Filters and background images</p>
        </div>
      </article>
    {/each}
  {:else if page === "tables"}
    <table class="captioned">
      <caption>Caption</caption>
      <tbody>
        <tr><td>A</td><td>B</td></tr>
        <tr><td>C</td><td>D</td></tr>
      </tbody>
    </table>
    <table class="separated">
      <tbody class="group">
        <tr class="line"><td>A</td><td>B</td></tr>
        <tr class="line"><td>C</td><td>D</td></tr>
      </tbody>
    </table>
    <table class="collapsed">
      <tbody>
        <tr>
          <td class="double">Double</td>
          <td class="dotted">Dotted</td>
          <td class="dashed">Dashed</td>
        </tr>
        <tr>
          <td class="dashed">Dashed</td>
          <td class="double">Double</td>
          <td class="dotted">Dotted</td>
        </tr>
      </tbody>
    </table>
  {:else if page === "stacking"}
    <div class="stack-row">
      <div class="stack-clip">
        <div class="stack-raised">raised</div>
      </div>
      <div class="stack-after">after</div>
    </div>
    <div class="stack-row">
      <div class="stack-clip">
        <div class="stack-escape">escape</div>
      </div>
    </div>
    <div class="stack-row">
      <p class="stack-line">overflowing text over a later block</p>
      <div class="stack-cover"></div>
    </div>
    <div class="stack-row">
      text <span class="stack-lifted">lifted</span> more
      <div class="stack-cover"></div>
    </div>
  {:else if page === "3d"}
    <div class="scene3d">
      <div class="cube3d">
        <div class="face3d front3d">front</div>
        <div class="face3d back3d">back</div>
        <div class="face3d side3d">side</div>
      </div>
    </div>
    <div class="scene3d">
      <div class="stage3d">
        <div class="sheet3d behind3d">behind</div>
        <div class="sheet3d ahead3d">ahead</div>
      </div>
    </div>
    <div class="scene3d">
      <div class="card3d turned3d">hidden</div>
      <div class="card3d">front</div>
      <div class="card3d flipped3d">flipped</div>
    </div>
  {:else if page === "reuse"}
    <button class="reuse-next" onclick={() => (stage += 1)}>Next</button>
    {#if stage === 0}
      <div class="grid">
        {#each effects as effect (effect)}
          <div class="reused fx-{effect}"><span>{effect}</span></div>
        {/each}
      </div>
    {:else if stage === 2}
      <div class="grid">
        {#each effects as effect (effect)}
          <div class="reused"><span>{effect}</span></div>
        {/each}
      </div>
    {/if}
  {/if}
</main>

<style>
  .decorations {
    position: relative;
    display: grid;
    gap: 12px;
    font-family: sans-serif;
    font-size: 22px;
  }

  .deco-outer {
    text-decoration: underline red;
  }

  .deco-strike {
    color: blue;
    text-decoration: line-through;
  }

  .deco-wavy {
    text-decoration: underline wavy green;
  }

  .deco-flex {
    display: flex;
    gap: 8px;
    text-decoration: underline;
  }

  .deco-chip {
    display: inline-block;
    padding: 0 4px;
    background: #e0e7ff;
  }

  .deco-pinned {
    position: absolute;
    right: 0;
  }

  .deco-under {
    text-decoration: underline overline;
  }

  .deco-gray {
    color: #9ca3af;
  }

  .deco-plain {
    font-family: initial;
  }

  .reuse-next {
    margin-bottom: 12px;
    padding: 8px 16px;
  }

  .reused {
    height: 72px;
    padding: 8px;
    background: #22d3ee;
    color: #111827;
    font-weight: 700;
  }

  .fx-blur {
    filter: blur(4px);
  }

  .fx-sepia {
    filter: sepia(1) saturate(3);
  }

  .fx-drop {
    filter: drop-shadow(4px 4px 2px #7c3aed);
  }

  .fx-backdrop {
    backdrop-filter: blur(6px) invert(1);
    background: rgb(34 211 238 / 0.4);
  }

  .fx-blend {
    mix-blend-mode: difference;
  }

  .fx-mask {
    mask-image: linear-gradient(transparent, black);
  }

  .fx-clip {
    clip-path: circle(30%);
  }

  .fx-turn {
    transform: rotate(20deg) scale(0.8);
  }

  .fx-fade {
    opacity: 0.3;
  }

  .fx-shadow {
    box-shadow: 0 6px 12px #7c3aed;
  }

  .fx-outline {
    outline: 4px solid #dc2626;
  }

  .fx-glow span {
    text-shadow: 2px 2px 3px #dc2626;
  }

  .draw {
    padding: 70px 12px 24px;
    background: #ffffff;
    color: #111827;
    min-height: 100vh;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 12px;
  }

  .bg {
    height: 110px;
    border: 6px dashed rgb(0 0 0 / 0.25);
    padding: 8px;
    background-color: #f1f5f9;
    background-image: url(/tile.png);
  }

  .sized {
    background-size: 24px 16px;
  }

  .cover {
    background-image: url(/photo.png);
    background-size: cover;
    background-position: center;
  }

  .contain {
    background-image: url(/photo.png);
    background-size: contain;
    background-repeat: no-repeat;
    background-position: right bottom;
  }

  .layers {
    background-image:
      url(/dot.png), linear-gradient(135deg, #fde68a, #f472b6), url(/tile.png);
    background-size:
      20px 20px,
      100% 50%,
      auto;
    background-repeat: repeat-x, no-repeat, repeat;
    background-position:
      0 50%,
      0 100%,
      0 0;
  }

  .boxes {
    background-origin: content-box;
    background-clip: padding-box;
    background-repeat: no-repeat;
    background-position: 100% 0;
  }

  .space {
    background-repeat: space;
  }

  .round {
    background-repeat: round;
  }

  .space-gradient {
    background-image: radial-gradient(circle, #2563eb 40%, transparent 42%);
    background-size: 26px 26px;
    background-repeat: space;
  }

  .round-gradient {
    background-image: linear-gradient(90deg, #16a34a 50%, #facc15 50%);
    background-size: 26px 26px;
    background-repeat: round;
  }

  .repeat-x {
    background-image: url(/dot.png);
    background-repeat: repeat-x;
    background-position: 0 center;
  }

  .clipped {
    border-radius: 24px 4px;
    background-image: url(/photo.png);
    background-size: 60px auto;
    background-clip: content-box;
  }

  .clip-image {
    margin-top: 16px;
    font-size: 56px;
    font-weight: 900;
    color: transparent;
    background-image: url(/photo.png);
    background-size: cover;
    background-clip: text;
  }

  .clip-nested {
    margin-top: 16px;
    font-size: 40px;
    font-weight: 800;
    color: transparent;
    background: repeating-linear-gradient(
      45deg,
      #0ea5e9 0 10px,
      #9333ea 10px 20px
    );
    background-clip: text;
  }

  .clip-visible {
    margin-top: 16px;
    font-size: 40px;
    font-weight: 800;
    color: rgb(255 255 255 / 0.4);
    background: linear-gradient(#111827, #ef4444);
    background-clip: text;
  }

  .photo {
    width: 100%;
    height: 72px;
    object-fit: cover;
  }

  .blur {
    filter: blur(3px);
  }

  .gray {
    filter: grayscale(1);
  }

  .bright {
    filter: brightness(1.6);
  }

  .hue {
    filter: hue-rotate(120deg) saturate(2);
  }

  .card {
    height: 72px;
    padding: 8px;
    border-radius: 12px;
    background: linear-gradient(#22d3ee, #6366f1);
    color: #ffffff;
    font-weight: 700;
    position: relative;
  }

  .card img {
    width: 48px;
    height: 32px;
  }

  .sepia {
    filter: sepia(1);
  }

  .invert {
    filter: invert(1);
    border: 4px solid #f97316;
  }

  .icon {
    width: 72px;
    height: 72px;
  }

  .drop {
    filter: drop-shadow(4px 6px 3px rgb(0 0 0 / 0.5));
  }

  .chain {
    filter: contrast(1.4) drop-shadow(0 0 6px #ef4444) grayscale(0.5);
  }

  .blur-card {
    filter: blur(6px);
  }

  .contrast {
    filter: contrast(2) saturate(0);
  }

  .fade {
    filter: opacity(0.4);
  }

  .backdrop-stage {
    position: relative;
    height: 520px;
  }

  .stripes {
    position: absolute;
    inset: 0;
    background: repeating-linear-gradient(
      90deg,
      #ef4444 0 20px,
      #facc15 20px 40px,
      #3b82f6 40px 60px
    );
  }

  .pane {
    position: absolute;
    left: 24px;
    right: 24px;
    height: 100px;
  }

  .blur-pane {
    top: 20px;
    backdrop-filter: blur(8px);
  }

  .tinted {
    top: 140px;
  }

  .gray-pane {
    top: 260px;
    backdrop-filter: grayscale(1) brightness(1.2);
  }

  .round-pane {
    top: 380px;
    border-radius: 40px;
    backdrop-filter: blur(16px);
    background: rgb(0 0 0 / 0.2);
  }

  .shape {
    height: 90px;
    background: #6366f1;
  }

  .pill {
    border-radius: 9999px;
  }

  .ellipse {
    border-radius: 50%;
  }

  .slash {
    border-radius: 40px 10px / 20px 45px;
  }

  .bordered {
    border: 8px solid #f97316;
    border-radius: 50% / 30%;
  }

  .mixed {
    border-top: 10px solid #ef4444;
    border-right: 4px solid #22c55e;
    border-bottom: 10px solid #3b82f6;
    border-left: 4px solid #eab308;
    border-radius: 30% 70% 70% 30% / 30% 30% 70% 70%;
  }

  .clip {
    border-radius: 50%;
    overflow: hidden;
    background: #e5e7eb;
  }

  .clip img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .big {
    border-radius: 80px 20px;
    box-shadow: 0 6px 10px rgb(0 0 0 / 0.4);
  }

  .corner {
    border-top-left-radius: 100% 40%;
    border: 3px dashed #111827;
    background: #c7d2fe;
  }

  .bevel {
    height: 60px;
    border-width: 10px;
    border-color: rgb(200 30 60);
    background: #f8fafc;
  }

  .bevel.dark {
    border-color: #111827;
  }

  .ring {
    height: 40px;
    margin: 10px;
    outline: 8px solid rgb(37 99 235);
    outline-offset: 2px;
    border-radius: 6px;
    background: #f8fafc;
  }

  .thin {
    border: 1px groove #6b7280;
  }

  .rounded {
    border: 12px ridge #9333ea;
    border-radius: 20px;
  }

  .sides {
    border-style: groove ridge inset outset;
    border-color: #16a34a #2563eb #dc2626 #ca8a04;
  }

  .blend-stage {
    position: relative;
    height: 90px;
    background: linear-gradient(90deg, #fde047, #22d3ee);
  }

  .blob {
    position: absolute;
    width: 56px;
    height: 56px;
    border-radius: 50%;
  }

  .blob.a {
    left: 8px;
    top: 8px;
    background: #ef4444;
  }

  .blob.b {
    left: 40px;
    top: 26px;
    background: #2563eb;
  }

  .multiply {
    mix-blend-mode: multiply;
  }

  .isolated {
    position: absolute;
    inset: 0;
    isolation: isolate;
  }

  .group {
    position: absolute;
    inset: 0;
    opacity: 0.5;
  }

  .shadowed {
    inset: 10px;
    background: #ffffff;
    box-shadow: 0 6px 12px rgb(0 0 0 / 0.6);
  }

  .blended {
    height: 90px;
    mix-blend-mode: multiply;
  }

  .lowered {
    position: relative;
    height: 110px;
    padding: 10px;
    background: rgb(99 102 241 / 0.7);
    border: 4px solid #111827;
    border-radius: 16px;
  }

  .clipping {
    overflow: hidden;
  }

  .scrolling {
    overflow: auto;
  }

  .stacked {
    z-index: 0;
  }

  .under {
    position: absolute;
    left: -10px;
    top: 30px;
    width: 70px;
    height: 70px;
    z-index: -1;
    background: #f97316;
  }

  .over {
    position: absolute;
    right: 8px;
    top: 8px;
    width: 40px;
    height: 40px;
    background: #22c55e;
  }

  .tall {
    height: 300px;
  }

  .swatch {
    width: 100%;
    height: 90px;
  }

  .spin {
    transform: rotate(30deg);
    transform-box: fill-box;
    transform-origin: 50% 50%;
  }

  .grow {
    r: 12px;
    transition: r 300ms;
  }

  .grow:active {
    r: 24px;
  }

  .foreign {
    margin: 0;
    padding: 4px;
    border-radius: 6px;
    background: #1e293b;
    color: white;
    font-size: 10px;
  }

  .controls {
    display: flex;
    gap: 24px;
    align-items: center;
  }

  .controls input {
    width: 40px;
    height: 40px;
  }

  .controls fieldset {
    border: 0;
    padding: 0;
    margin: 0;
  }

  .row {
    display: flex;
    gap: 12px;
    align-items: center;
    margin-bottom: 12px;
    padding: 12px;
    border-radius: 16px;
    background: #f8fafc;
    box-shadow: 0 2px 8px rgb(0 0 0 / 0.15);
  }

  .row-art {
    width: 64px;
    height: 64px;
    border-radius: 50%;
    background-image: url(/tile.png);
    background-size: 20px 20px;
  }

  .row-photo {
    width: 96px;
    height: 64px;
    border-radius: 8px;
    object-fit: cover;
  }

  .row-photo.gray {
    filter: grayscale(1) contrast(1.2);
  }

  .row-text h2 {
    font-weight: 700;
  }

  .row-shadow {
    filter: drop-shadow(0 1px 1px rgb(0 0 0 / 0.4));
  }

  .captioned {
    margin-bottom: 16px;
    border: 4px solid #7c3aed;
    background: #fde68a;
    box-shadow: 0 4px 8px rgb(0 0 0 / 0.3);
  }

  .captioned caption {
    padding: 4px;
    background: #e5e7eb;
  }

  .captioned td {
    padding: 6px 12px;
    background: #ffffff;
  }

  .separated {
    margin-bottom: 16px;
    border-spacing: 6px;
  }

  .separated .group {
    border: 4px solid #dc2626;
    background: #dbeafe;
  }

  .separated .line {
    border: 3px solid #16a34a;
  }

  .separated td {
    padding: 6px 12px;
    border: 1px solid #111827;
  }

  .stack-row {
    position: relative;
    height: 90px;
    margin-bottom: 12px;
    isolation: isolate;
  }

  .stack-clip {
    height: 60px;
    overflow: hidden;
    background: #e5e7eb;
  }

  .stack-raised {
    position: relative;
    z-index: 1;
    height: 50px;
    background: #2563eb;
    color: #ffffff;
  }

  .stack-after {
    margin-top: -30px;
    height: 40px;
    background: #f59e0b;
  }

  .stack-escape {
    position: absolute;
    top: 30px;
    left: 40px;
    width: 120px;
    height: 60px;
    background: #16a34a;
    color: #ffffff;
  }

  .stack-line {
    margin: 0;
    width: 120px;
    white-space: nowrap;
    font-size: 20px;
  }

  .stack-cover {
    margin-top: -20px;
    margin-left: 60px;
    height: 40px;
    background: #fca5a5;
  }

  .stack-lifted {
    position: relative;
    top: 10px;
    z-index: 1;
    background: #fde047;
  }

  .scene3d {
    position: relative;
    height: 130px;
    perspective: 500px;
  }

  .cube3d {
    position: absolute;
    left: 100px;
    top: 10px;
    width: 120px;
    height: 100px;
    transform-style: preserve-3d;
    transform: rotateY(35deg) rotateX(-15deg);
  }

  .face3d {
    position: absolute;
    width: 120px;
    height: 100px;
    color: #ffffff;
    font-size: 20px;
  }

  .front3d {
    transform: translateZ(60px);
    background: #0d9488;
  }

  .back3d {
    transform: rotateY(180deg) translateZ(60px);
    backface-visibility: hidden;
    background: #b45309;
  }

  .side3d {
    transform: rotateY(-90deg) translateZ(60px);
    background: #7c3aed;
  }

  .stage3d {
    width: 300px;
    height: 110px;
    background: #fef3c7;
    transform-style: preserve-3d;
  }

  .sheet3d {
    position: absolute;
    top: 20px;
    width: 140px;
    height: 70px;
    color: #ffffff;
  }

  .behind3d {
    left: 20px;
    transform: translateZ(-60px);
    background: #dc2626;
  }

  .ahead3d {
    left: 120px;
    transform: translateZ(40px) rotateX(25deg);
    background: #2563eb;
  }

  .card3d {
    display: inline-block;
    width: 90px;
    height: 90px;
    background: #0d9488;
    color: #ffffff;
  }

  .turned3d {
    transform: rotateY(180deg);
    backface-visibility: hidden;
  }

  .flipped3d {
    transform: rotateY(180deg);
  }

  .collapsed {
    border-collapse: collapse;
    border: 2px solid #111827;
  }

  .collapsed td {
    padding: 8px 10px;
    background: #f3f4f6;
  }

  .collapsed .double {
    border: 7px double #dc2626;
  }

  .collapsed .dotted {
    border: 4px dotted #2563eb;
  }

  .collapsed .dashed {
    border: 3px dashed #16a34a;
  }
</style>
