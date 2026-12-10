<svg width="390" height="560" viewBox="0 0 390 560">
  <defs>
    <linearGradient id="across">
      <stop offset="0" stop-color="#d00" />
      <stop offset="1" stop-color="#00d" />
    </linearGradient>
    <linearGradient id="down" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0a0" />
      <stop offset="1" stop-color="#fa0" />
    </linearGradient>
    <linearGradient
      id="space"
      gradientUnits="userSpaceOnUse"
      x1="0"
      y1="0"
      x2="390"
      y2="0"
    >
      <stop offset="0" stop-color="#f0f" />
      <stop offset="1" stop-color="#0ff" />
    </linearGradient>
    <linearGradient id="bands" x2="0.25" spreadMethod="reflect">
      <stop offset="0" stop-color="#000" />
      <stop offset="1" stop-color="#ff0" />
    </linearGradient>
    <linearGradient id="turned" gradientTransform="rotate(90 0.5 0.5)">
      <stop offset="0" stop-color="#08f" />
      <stop offset="1" stop-color="#f80" />
    </linearGradient>
    <radialGradient id="glow">
      <stop offset="0" stop-color="#fff" />
      <stop offset="1" stop-color="#606" />
    </radialGradient>
  </defs>
  <text x="10" y="40" font-size="36" fill="url(#across)">ABCDEFG</text>
  <text x="10" y="85" font-size="36" fill="url(#down)">ABCDEFG</text>
  <text x="10" y="130" font-size="36" fill="url(#space)">ABCD</text>
  <text x="200" y="130" font-size="36" fill="url(#space)">ABCD</text>
  <text x="10" y="175" font-size="36" fill="url(#glow)">ABCDEFGHI</text>
  <text
    x="10"
    y="220"
    font-size="36"
    fill="#ccc"
    stroke="url(#across)"
    stroke-width="4"
  >
    ABCDEF
  </text>
  <text x="10" y="265" font-size="36" fill="url(#across)">
    ABC<tspan fill="url(#down)">DEF</tspan>GH
  </text>
  <text x="10" y="310" font-size="36" fill="url(#across)">
    ABC<tspan dy="-6">DEF</tspan>GH
  </text>
  <text x="10" y="355" font-size="36" fill="url(#bands)">ABCDEFGHI</text>
  <text x="10" y="400" font-size="36" fill="url(#turned)">ABCDEFG</text>
  <text x="10" y="445" font-size="36" fill="url(#missing) #0a0">ABC</text>
  <text x="200" y="445" font-size="36" fill="url(#across)" fill-opacity="0.5">
    ABC
  </text>
  <text
    x="10 60 110 160"
    y="490"
    font-size="36"
    rotate="0 15 30 45"
    fill="url(#down)"
  >
    ABCD
  </text>
  <text
    x="0"
    y="0"
    font-size="30"
    transform="translate(250 470) rotate(-20)"
    fill="url(#across)"
  >
    ABCD
  </text>
  <text x="10" y="540" font-size="30" fill="#888">
    AB<tspan fill="url(#across)" dy="-4">CDEF</tspan>GH
  </text>
</svg>
