<script lang="ts">
  const shapes =
    "%3Crect width='20' height='20' fill='%23c00'/%3E%3Ccircle cx='30' cy='10' r='9' fill='%2300c'/%3E%3C/svg%3E";
  const svg = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' ";
  const halves = `${svg}width='40' height='20'%3E${shapes}`;
  const boxed = `${svg}width='40' height='20' viewBox='0 0 40 20'%3E${shapes}`;
  const loose = `${svg}width='40' height='20' viewBox='0 0 40 20' preserveAspectRatio='none'%3E${shapes}`;
  const square = `${svg}width='40' height='40' viewBox='0 0 40 20'%3E${shapes}`;
</script>

<svg width="296" height="304">
  <image x="8" y="8" width="120" height="40" href={halves} />
  <image x="8" y="56" width="64" height="96" href={halves} />
  <image x="144" y="8" width="120" height="40" href={boxed} />
  <image
    x="144"
    y="56"
    width="64"
    height="96"
    href={halves}
    preserveAspectRatio="xMinYMin slice"
  />
  <image
    x="216"
    y="56"
    width="64"
    height="96"
    href={boxed}
    preserveAspectRatio="none"
  />
  <image x="8" y="160" width="120" height="40" href={loose} />
  <image x="144" y="160" width="128" height="64" href={square} />
  <image
    x="8"
    y="232"
    width="120"
    height="64"
    href={boxed}
    preserveAspectRatio="xMaxYMax slice"
  />
</svg>
