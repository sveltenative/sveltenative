<script lang="ts">
  const colors: Array<string> = [
    "color-mix(in srgb, red, blue)",
    "color-mix(in srgb, red 20%, blue 20%)",
    "color-mix(in oklab, red, blue)",
    "color-mix(in oklch, red, blue)",
    "color-mix(in oklch longer hue, red, blue)",
    "color-mix(in lab, red, blue)",
    "color-mix(in lch, red, blue)",
    "color-mix(in hsl, red, blue)",
    "color-mix(in hwb, red 30%, lime)",
    "color-mix(in xyz, red, blue)",
    "color-mix(in xyz-d50, red, blue)",
    "color-mix(in display-p3, red, blue)",
    "color-mix(in rec2020, red 30%, blue)",
    "color-mix(in oklab, transparent, blue)",
    "color-mix(in srgb, currentcolor, blue)",
    "color(xyz 0.2 0.3 0.4)",
    "color(a98-rgb 0.2 0.3 0.4)",
    "color(prophoto-rgb 0.2 0.3 0.4)",
    "color(rec2020 0.2 0.3 0.4)",
    "color-mix(in srgb, color(xyz 0.2 0.3 0.4), white)",
    "color-mix(in srgb, color(xyz-d50 0.2 0.3 0.4), white)",
    "color-mix(in srgb, color(a98-rgb 0.2 0.3 0.4), white)",
    "color-mix(in srgb, color(prophoto-rgb 0.2 0.3 0.4), white)",
    "color-mix(in srgb, color(rec2020 0.2 0.3 0.4), white)",
  ];
</script>

{#each colors as color, index (index)}
  <div style="height: 4px; color: {color}"></div>
{/each}
