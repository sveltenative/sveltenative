import { describe, expect, it } from "vitest";
import { internals, own } from "#headless-internals";
import { render } from "@sveltenative/core/headless";
import Icon from "./fixtures/Icon.svelte";

describe("svg", () => {
  it("draws an icon as one replaced box and redraws when its paint changes", async () => {
    const app = render(Icon);
    const svg = app.byTag("svg");
    expect(app.rect(svg)).toMatchObject({ width: 24, height: 24 });
    expect(app.style(app.byTag("path"), "stroke")).toBe("rgb(0, 0, 255)");

    const before = internals(app).core.svg(own(svg).nodeId);
    expect(before?.commands.map((command) => command.kind)).toEqual([
      "stroke",
      "stroke",
    ]);
    expect(before?.commands[1]).toMatchObject({
      verbs: [0, 1, 1],
      points: [9, 12, 11, 14, 15, 10],
      paint: "rgb(0, 0, 255)",
      width: 2,
    });

    app.tap(app.byTag("button"));
    const after = internals(app).core.svg(own(svg).nodeId);
    expect(after?.key).not.toBe(before?.key);
    expect(after?.commands[0]?.paint).toBe("rgb(255, 0, 0)");

    app.tap(app.byText("badge"));
    const badge = internals(app).core.svg(own(svg).nodeId);
    expect(badge?.commands.at(-1)).toMatchObject({
      kind: "fill",
      paint: "linear-gradient",
    });
    expect(internals(app).core.hitTest(20, 20)).toBe(own(svg).nodeId);
    await app.destroy();
  });
});
