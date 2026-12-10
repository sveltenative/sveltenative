<script lang="ts">
  const quadrants =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAJ0lEQVR4nGO4o6GBFWkssMGKGEY10ESDRsAdrOjDCQ2saFQDTTQAAKQDWRBZX66CAAAAAElFTkSuQmCC";
  const ring =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3E%3Ccircle cx='10' cy='10' r='7' fill='none' stroke='%23306' stroke-width='4'/%3E%3C/svg%3E";
</script>

<svg width="390" height="576">
  <defs>
    <mask id="fade">
      <rect width="390" height="576" fill="#fff" />
      <rect x="56" y="0" width="40" height="112" fill="#000" />
    </mask>
    <mask id="worded" aria-hidden="true">
      <text x="264" y="88" font-size="40" fill="#fff">MASK</text>
    </mask>
    <mask id="pictured">
      <image x="8" y="400" width="80" height="80" href={quadrants} />
    </mask>
    <filter id="shift">
      <feOffset dx="8" dy="8" />
    </filter>
    <filter id="soft" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="1.5" />
    </filter>
    <pattern
      id="lettered"
      aria-hidden="true"
      width="64"
      height="56"
      patternUnits="userSpaceOnUse"
    >
      <rect width="64" height="56" fill="#eef" />
      <text x="8" y="40" font-size="40" fill="#c20">Ab</text>
    </pattern>
    <pattern id="tiled" width="32" height="32" patternUnits="userSpaceOnUse">
      <image width="32" height="32" href={quadrants} />
    </pattern>
    <pattern id="ringed" width="24" height="24" patternUnits="userSpaceOnUse">
      <image width="24" height="24" href={ring} />
    </pattern>
    <linearGradient id="sweep">
      <stop offset="0" stop-color="#d00" />
      <stop offset="1" stop-color="#00d" />
    </linearGradient>
  </defs>
  <g mask="url(#fade)" font-size="40">
    <text x="8" y="48" fill="#060">TEXT</text>
    <text x="8" y="96" fill="#a0a">AB<tspan fill="#f80">CD</tspan></text>
    <image x="176" y="16" width="80" height="80" href={quadrants} />
  </g>
  <rect
    x="264"
    y="16"
    width="120"
    height="80"
    fill="#08c"
    mask="url(#worded)"
  />
  <g filter="url(#shift)" font-size="40">
    <text x="8" y="152" fill="#333">SHIFT</text>
    <image x="216" y="120" width="64" height="40" href={quadrants} />
    <image
      x="288"
      y="120"
      width="88"
      height="40"
      href={quadrants}
      preserveAspectRatio="xMidYMid slice"
    />
  </g>
  <g filter="url(#soft)">
    <text x="8" y="232" font-size="40" fill="url(#sweep)">SOFT</text>
    <image x="216" y="192" width="64" height="40" href={ring} />
    <image
      x="288"
      y="192"
      width="88"
      height="40"
      href={quadrants}
      preserveAspectRatio="xMinYMid meet"
    />
  </g>
  <rect x="8" y="264" width="168" height="120" fill="url(#lettered)" />
  <rect x="192" y="264" width="96" height="120" fill="url(#tiled)" />
  <rect x="296" y="264" width="88" height="120" fill="url(#ringed)" />
  <rect
    x="8"
    y="400"
    width="80"
    height="80"
    fill="#222"
    mask="url(#pictured)"
  />
  <g mask="url(#fade)" opacity="0.6">
    <image
      x="112"
      y="400"
      width="64"
      height="64"
      href={quadrants}
      transform="rotate(20 144 432)"
    />
    <text x="200" y="448" font-size="40" fill="#00c" rotate="0 15 30">ROT</text>
  </g>
  <g filter="url(#shift)" font-size="40">
    <text x="8" y="544" fill="#900" visibility="hidden">HIDDEN</text>
    <text x="200" y="544" fill="#090" opacity="0.5">HALF</text>
  </g>
</svg>
