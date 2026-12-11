export type Drawing = {
  name: string;
  width?: number;
  height?: number;
  tolerance?: number;
  draw: (ctx: OffscreenCanvasRenderingContext2D) => void;
};

export function measure(ctx: OffscreenCanvasRenderingContext2D): Array<number> {
  const keys = [
    "width",
    "actualBoundingBoxLeft",
    "actualBoundingBoxRight",
    "fontBoundingBoxAscent",
    "fontBoundingBoxDescent",
    "actualBoundingBoxAscent",
    "actualBoundingBoxDescent",
    "hangingBaseline",
    "alphabeticBaseline",
    "ideographicBaseline",
  ] as const;
  const out: Array<number> = [];
  for (const baseline of ["alphabetic", "top", "middle", "bottom"] as const) {
    ctx.font = "20px Ahem";
    ctx.textBaseline = baseline;
    ctx.textAlign = "center";
    const metrics = ctx.measureText("ab c");
    for (const key of keys) out.push(metrics[key]);
  }
  return out;
}

export function fontState(
  ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D,
): Array<unknown> {
  const out: Array<unknown> = [];
  const read = (): void => {
    out.push([ctx.font, ctx.fontStretch, ctx.fontVariantCaps]);
  };
  read();
  ctx.font = "italic small-caps bold condensed 20px Ahem";
  read();
  ctx.fontVariantCaps = "all-small-caps";
  read();
  ctx.fontVariantCaps = "small-caps";
  ctx.fontStretch = "ultra-expanded";
  read();
  Reflect.set(ctx, "fontStretch", "Condensed");
  Reflect.set(ctx, "fontStretch", "50%");
  Reflect.set(ctx, "fontVariantCaps", "SMALL-CAPS");
  read();
  ctx.save();
  ctx.fontVariantCaps = "unicase";
  ctx.fontStretch = "semi-condensed";
  read();
  ctx.restore();
  read();
  ctx.font = "12px Ahem";
  read();
  ctx.fontVariantCaps = "titling-caps";
  ctx.font = "oblique 12px Ahem";
  read();
  ctx.fontStretch = "expanded";
  ctx.fontVariantCaps = "petite-caps";
  ctx.font = "bad font";
  read();
  ctx.font = "oblique 12px Ahem";
  read();
  ctx.fontKerning = "none";
  ctx.font = "13px Ahem";
  read();
  out.push(ctx.fontKerning);
  ctx.reset();
  read();
  return out;
}

export const DRAWINGS: Array<Drawing> = [
  {
    name: "rectangles",
    draw: (ctx) => {
      ctx.fillStyle = "#c00";
      ctx.fillRect(10, 10, 40, 30);
      ctx.strokeStyle = "rgba(0, 0, 255, 0.5)";
      ctx.lineWidth = 4;
      ctx.strokeRect(30, 20, 50, 50);
      ctx.clearRect(15, 15, 10, 10);
    },
  },
  {
    name: "even-odd star",
    draw: (ctx) => {
      ctx.fillStyle = "green";
      ctx.beginPath();
      for (let index = 0; index < 5; index++) {
        const angle = (index * 4 * Math.PI) / 5 - Math.PI / 2;
        ctx.lineTo(50 + 40 * Math.cos(angle), 50 + 40 * Math.sin(angle));
      }
      ctx.closePath();
      ctx.fill("evenodd");
    },
  },
  {
    name: "arcs and curves",
    draw: (ctx) => {
      ctx.fillStyle = "orange";
      ctx.beginPath();
      ctx.arc(30, 30, 20, 0, Math.PI * 1.5);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(70, 30, 25, 12, Math.PI / 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "navy";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(10, 90);
      ctx.quadraticCurveTo(30, 50, 50, 90);
      ctx.bezierCurveTo(60, 60, 80, 100, 95, 70);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(10, 60);
      ctx.arcTo(50, 60, 50, 95, 15);
      ctx.stroke();
    },
  },
  {
    name: "round rectangles",
    draw: (ctx) => {
      ctx.fillStyle = "purple";
      ctx.beginPath();
      ctx.roundRect(10, 10, 80, 35, [12, 4]);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(90, 90, -60, -35, 10);
      ctx.fill();
    },
  },
  {
    name: "line styles",
    draw: (ctx) => {
      ctx.lineWidth = 10;
      for (const [index, cap] of (
        ["butt", "round", "square"] as const
      ).entries()) {
        const line = new Path2D();
        line.moveTo(15, 15 + index * 20);
        line.lineTo(45, 15 + index * 20);
        ctx.lineCap = cap;
        ctx.stroke(line);
      }
      for (const [index, join] of (
        ["miter", "round", "bevel"] as const
      ).entries()) {
        const corner = new Path2D();
        corner.moveTo(60, 20 + index * 25);
        corner.lineTo(75, 5 + index * 25);
        corner.lineTo(90, 20 + index * 25);
        ctx.lineJoin = join;
        ctx.stroke(corner);
      }
      ctx.lineWidth = 2;
      ctx.lineCap = "butt";
      ctx.setLineDash([6, 3]);
      ctx.lineDashOffset = 2;
      ctx.beginPath();
      ctx.moveTo(5, 85);
      ctx.lineTo(95, 85);
      ctx.stroke();
    },
  },
  {
    name: "transforms",
    draw: (ctx) => {
      ctx.save();
      ctx.translate(50, 50);
      ctx.rotate(Math.PI / 4);
      ctx.scale(1.5, 0.75);
      ctx.fillStyle = "teal";
      ctx.fillRect(-20, -20, 40, 40);
      ctx.restore();
      ctx.setTransform(1, 0, 0.5, 1, 0, 0);
      ctx.fillStyle = "crimson";
      ctx.fillRect(5, 80, 20, 15);
    },
  },
  {
    name: "clipping",
    draw: (ctx) => {
      ctx.beginPath();
      ctx.arc(50, 50, 35, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = "blue";
      ctx.fillRect(0, 0, 60, 60);
      ctx.fillStyle = "yellow";
      ctx.fillRect(40, 40, 60, 60);
    },
  },
  {
    name: "gradients",
    draw: (ctx) => {
      const linear = ctx.createLinearGradient(0, 0, 100, 0);
      linear.addColorStop(0, "red");
      linear.addColorStop(0.5, "white");
      linear.addColorStop(1, "blue");
      ctx.fillStyle = linear;
      ctx.fillRect(0, 0, 100, 30);
      const radial = ctx.createRadialGradient(30, 65, 5, 30, 65, 30);
      radial.addColorStop(0, "yellow");
      radial.addColorStop(1, "green");
      ctx.fillStyle = radial;
      ctx.fillRect(0, 35, 60, 65);
      const conic = ctx.createConicGradient(0, 80, 65);
      conic.addColorStop(0, "black");
      conic.addColorStop(1, "magenta");
      ctx.fillStyle = conic;
      ctx.fillRect(60, 35, 40, 65);
    },
    tolerance: 6,
  },
  {
    name: "patterns",
    draw: (ctx) => {
      const tile = new OffscreenCanvas(8, 8);
      const tileContext = tile.getContext("2d");
      if (tileContext == null) return;
      tileContext.fillStyle = "black";
      tileContext.fillRect(0, 0, 4, 4);
      tileContext.fillRect(4, 4, 4, 4);
      const pattern = ctx.createPattern(tile, "repeat");
      if (pattern == null) return;
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, 100, 50);
      const strip = ctx.createPattern(tile, "repeat-x");
      if (strip == null) return;
      ctx.fillStyle = strip;
      ctx.translate(0, 60);
      ctx.fillRect(0, 0, 100, 40);
    },
  },
  {
    name: "compositing",
    draw: (ctx) => {
      const modes: Array<GlobalCompositeOperation> = [
        "source-over",
        "multiply",
        "destination-out",
        "xor",
        "lighter",
        "screen",
        "difference",
        "source-atop",
      ];
      for (const [index, mode] of modes.entries()) {
        const x = (index % 4) * 25;
        const y = Math.floor(index / 4) * 50;
        ctx.globalCompositeOperation = "source-over";
        ctx.fillStyle = "rgb(0, 120, 255)";
        ctx.fillRect(x + 2, y + 5, 15, 30);
        ctx.globalCompositeOperation = mode;
        ctx.fillStyle = "rgba(255, 80, 0, 0.8)";
        ctx.fillRect(x + 8, y + 15, 15, 30);
      }
    },
    tolerance: 4,
  },
  {
    name: "unbounded compositing",
    draw: (ctx) => {
      ctx.fillStyle = "blue";
      ctx.fillRect(0, 0, 100, 100);
      ctx.globalCompositeOperation = "source-in";
      ctx.fillStyle = "red";
      ctx.fillRect(25, 25, 50, 50);
    },
  },
  {
    name: "global alpha",
    draw: (ctx) => {
      ctx.globalAlpha = 0.4;
      ctx.fillStyle = "black";
      ctx.fillRect(10, 10, 60, 60);
      ctx.fillRect(30, 30, 60, 60);
    },
  },
  {
    name: "hard shadows",
    draw: (ctx) => {
      ctx.shadowColor = "rgba(0, 0, 0, 0.5)";
      ctx.shadowOffsetX = 6;
      ctx.shadowOffsetY = 8;
      ctx.fillStyle = "red";
      ctx.fillRect(20, 20, 40, 40);
    },
  },
  {
    name: "blurred shadows",
    draw: (ctx) => {
      ctx.shadowColor = "black";
      ctx.shadowBlur = 8;
      ctx.fillStyle = "white";
      ctx.fillRect(30, 30, 40, 40);
    },
    tolerance: 24,
  },
  {
    name: "text",
    draw: (ctx) => {
      ctx.font = "10px Ahem";
      ctx.fillText("Ab", 5, 15);
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = "blue";
      ctx.fillText("xyz", 50, 30);
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.font = "20px Ahem";
      ctx.fillStyle = "green";
      ctx.fillText("Q", 95, 70);
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
      ctx.fillText("W", 5, 95, 10);
    },
  },
  {
    name: "font variant caps",
    width: 200,
    height: 110,
    draw: (ctx) => {
      ctx.font = "10px Ahem";
      const rows = [
        "normal",
        "small-caps",
        "all-small-caps",
        "petite-caps",
        "all-petite-caps",
        "unicase",
        "titling-caps",
      ] as const;
      for (const [index, caps] of rows.entries()) {
        ctx.fontVariantCaps = caps;
        ctx.fillText("Ab xY", 5, 12 + index * 14);
        ctx.fillRect(100, 2 + index * 14, ctx.measureText("Ab xY").width, 4);
      }
      ctx.fontVariantCaps = "small-caps";
      ctx.font = "10px Ahem";
      ctx.fillStyle = "blue";
      ctx.fillText("ab", 150, 12);
    },
  },
  {
    name: "image drawing",
    draw: (ctx) => {
      const source = new OffscreenCanvas(4, 4);
      const sourceContext = source.getContext("2d");
      if (sourceContext == null) return;
      sourceContext.fillStyle = "red";
      sourceContext.fillRect(0, 0, 2, 2);
      sourceContext.fillStyle = "blue";
      sourceContext.fillRect(2, 2, 2, 2);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(source, 10, 10, 40, 40);
      ctx.drawImage(source, 2, 0, 2, 4, 60, 10, 20, 40);
      ctx.globalAlpha = 0.5;
      ctx.drawImage(source, 50, 60);
    },
  },
  {
    name: "image data",
    draw: (ctx) => {
      ctx.fillStyle = "rgba(10, 200, 30, 0.6)";
      ctx.fillRect(0, 0, 50, 50);
      const data = ctx.getImageData(0, 0, 50, 50);
      ctx.putImageData(data, 50, 50);
      ctx.putImageData(data, 50, 0, 10, 10, 20, 20);
    },
  },
  {
    name: "path objects",
    draw: (ctx) => {
      const heart = new Path2D(
        "M50 30 C50 20 35 15 30 25 C25 15 10 20 15 35 L50 75 L85 35 C90 20 75 15 70 25 C65 15 50 20 50 30 Z",
      );
      ctx.fillStyle = "red";
      ctx.fill(heart);
      const box = new Path2D();
      box.rect(0, 0, 10, 10);
      const both = new Path2D();
      both.addPath(box, { e: 80, f: 80 });
      both.addPath(box, new DOMMatrix([2, 0, 0, 2, 5, 80]));
      ctx.fillStyle = "black";
      ctx.fill(both);
    },
  },
  {
    name: "path objects under a transform",
    draw: (ctx) => {
      const curve = new Path2D();
      curve.moveTo(5, 25);
      curve.bezierCurveTo(10, 5, 20, 5, 30, 20);
      curve.lineTo(45, 10);
      ctx.translate(2, 4);
      ctx.scale(2, 2);
      ctx.lineWidth = 2;
      ctx.strokeStyle = "blue";
      ctx.stroke(curve);
      ctx.save();
      ctx.clip(curve);
      ctx.fillStyle = "orange";
      ctx.fillRect(0, 0, 50, 50);
      ctx.restore();
      ctx.fillStyle = ctx.isPointInPath(curve, 30, 40) ? "green" : "red";
      ctx.fillRect(0, 45, 5, 5);
    },
  },
  {
    name: "filters",
    draw: (ctx) => {
      ctx.filter = "grayscale(1)";
      ctx.fillStyle = "red";
      ctx.fillRect(10, 10, 30, 30);
      ctx.filter = "invert(1)";
      ctx.fillStyle = "white";
      ctx.fillRect(50, 10, 30, 30);
      ctx.filter = "opacity(0.5)";
      ctx.fillRect(10, 50, 30, 30);
    },
    tolerance: 4,
  },
];
