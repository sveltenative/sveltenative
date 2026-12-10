<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import {
    BarController,
    BarElement,
    CategoryScale,
    Chart,
    Legend,
    LinearScale,
    LineController,
    LineElement,
    PointElement,
    Tooltip,
  } from "chart.js";
  import SignaturePad from "signature_pad";
  import Button from "#lib/components/ui/button.svelte";

  Chart.register(
    BarController,
    BarElement,
    CategoryScale,
    Legend,
    LinearScale,
    LineController,
    LineElement,
    PointElement,
    Tooltip,
  );

  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun"];

  let chart: Chart | null = null;
  let pad: SignaturePad | null = null;
  let strokes = $state(0);
  let image = $state("");

  function series(): Array<number> {
    return MONTHS.map(() => Math.round(20 + Math.random() * 80));
  }

  const plot: Attachment<HTMLCanvasElement> = (canvas) => {
    chart = new Chart(canvas, {
      type: "bar",
      data: {
        labels: MONTHS,
        datasets: [
          {
            type: "bar",
            label: "Visits",
            data: series(),
            backgroundColor: "#6366f1",
          },
          {
            type: "line",
            label: "Signups",
            data: series(),
            borderColor: "#f97316",
            tension: 0.4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 600 },
      },
    });
    return () => {
      chart?.destroy();
      chart = null;
    };
  };

  const draw: Attachment<HTMLCanvasElement> = (canvas) => {
    const ratio = Math.max(window.devicePixelRatio, 1);
    canvas.width = canvas.offsetWidth * ratio;
    canvas.height = canvas.offsetHeight * ratio;
    canvas.getContext("2d")?.scale(ratio, ratio);
    pad = new SignaturePad(canvas, { penColor: "#1e293b" });
    pad.addEventListener("endStroke", () => {
      strokes = pad?.toData().length ?? 0;
    });
    return () => {
      pad?.off();
      pad = null;
    };
  };

  function shuffle(): void {
    if (chart == null) return;
    for (const dataset of chart.data.datasets) dataset.data = series();
    chart.update();
  }

  function clear(): void {
    pad?.clear();
    strokes = 0;
    image = "";
  }

  function save(): void {
    image = pad?.toDataURL() ?? "";
  }
</script>

<section
  class="graphics flex flex-col gap-3 rounded-lg border border-border p-4"
>
  <h2 class="font-medium">Canvas</h2>
  <div class="h-56">
    <canvas class="graphics-chart" {@attach plot}></canvas>
  </div>
  <Button variant="outline" onclick={shuffle}>Shuffle the data</Button>
  <canvas
    class="graphics-pad h-40 w-full rounded-md border border-border bg-white"
    {@attach draw}
  ></canvas>
  <div class="flex items-center gap-2">
    <Button variant="outline" onclick={clear}>Clear</Button>
    <Button variant="outline" onclick={save}>Save as PNG</Button>
    <span class="graphics-strokes text-sm text-muted-foreground"
      >{strokes} strokes</span
    >
  </div>
  {#if image !== ""}
    <img
      class="saved h-20 self-start rounded-md border border-border"
      src={image}
      alt="Saved drawing"
    />
  {/if}
</section>
