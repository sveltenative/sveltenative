<script lang="ts">
  const SVG = "http://www.w3.org/2000/svg";

  function svgElement(
    tag: string,
    attributes: Record<string, string>,
  ): SVGElement {
    const element = document.createElementNS(SVG, tag);
    for (const [name, value] of Object.entries(attributes))
      element.setAttribute(name, value);
    return element;
  }

  function strayShapes(node: HTMLElement): void {
    const rect = svgElement("rect", { width: "30", height: "30" });
    rect.append("stray text");
    const text = svgElement("text", { x: "0", y: "10" });
    text.append("loose");
    node.append(rect, text, "after");
  }

  function scriptedIcon(node: HTMLElement): void {
    const svg = svgElement("svg", {
      width: "40",
      height: "20",
      viewBox: "0 0 40 20",
    });
    svg.append(svgElement("circle", { cx: "10", cy: "10", r: "8" }));
    const label = svgElement("text", { x: "20", y: "15" });
    label.append("ok");
    svg.append(label);
    node.append(svg);
  }

  function htmlInSvg(node: SVGSVGElement): void {
    const div = document.createElement("div");
    div.className = "lost";
    div.append("not drawn");
    node.append(div);
    const object = svgElement("foreignObject", {
      x: "5",
      y: "5",
      width: "100",
      height: "40",
    });
    const card = document.createElement("p");
    card.className = "card";
    card.append("inside");
    object.append(card);
    node.append(object);
  }
</script>

<div class="row" {@attach strayShapes}>before</div>
<div class="row" {@attach scriptedIcon}></div>
<svg width="160" height="60" viewBox="0 0 160 60" {@attach htmlInSvg}>
  <rect x="120" y="10" width="20" height="20" />
</svg>
<div class="after">After</div>

<style>
  .row {
    font-size: 10px;
  }

  :global(.card) {
    margin: 0;
    padding: 2px;
    border: 1px solid black;
    font-size: 8px;
  }

  :global(.lost) {
    width: 50px;
    height: 20px;
  }
</style>
