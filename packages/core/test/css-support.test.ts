import { expect, it } from "vitest";
import { unsupportedCss } from "#css-support";

function flagged(code: string): Array<string> {
  return unsupportedCss(code, "Test.svelte").map(
    ({ declaration }) => declaration,
  );
}

it("warns about vertical writing modes that can reach HTML elements or SVG text spans", () => {
  expect(
    flagged(`
<div style="writing-mode: vertical-rl"></div>
<div style="writing-mode: horizontal-tb; text-orientation: mixed"></div>
<svg style="writing-mode: tb">
  <text style="writing-mode: vertical-lr; text-orientation: upright">A</text>
  <foreignObject style="writing-mode: vertical-rl"><p>B</p></foreignObject>
  <text writing-mode="tb">C<tspan writing-mode="vertical-rl">D</tspan></text>
  <text><textPath style="writing-mode: inherit; text-orientation: upright">E</textPath></text>
</svg>
<style>
  .label { writing-mode: sideways-rl; }
  text, .tall { text-orientation: upright; }
  .plain { writing-mode: lr-tb; }
  svg text.vertical, g > tspan { writing-mode: vertical-rl; }
  :global(textPath) { -webkit-writing-mode: vertical-lr; }
  g { & text { text-orientation: sideways; } }
  a { writing-mode: tb; }
</style>
`),
  ).toEqual([
    "writing-mode: sideways-rl",
    "text-orientation: upright",
    "writing-mode: vertical-rl",
    "-webkit-writing-mode: vertical-lr",
    "writing-mode: tb",
    "writing-mode: vertical-rl",
    "writing-mode: vertical-rl",
    "writing-mode: vertical-rl",
  ]);
});
