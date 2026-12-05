---
title: Modifiers
---

Every element takes these attributes, except the few whose entries say they don't. They're grouped by what they do, and each group ends with an example.

## Typography

| Attribute         | Type                                                   | Description                                                                                                                                                                                                                                                                                                                                                      |
| ----------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `font`            | `Font`                                                 | The text style, which follows Dynamic Type, such as `headline` or `caption`. Applies to all the text inside the element.                                                                                                                                                                                                                                         |
| `fontname`        | `string`                                               | The PostScript name of a font to use instead of a system font, such as `Georgia-Bold`. With `size`, the font has that fixed size. With `font`, the size scales with Dynamic Type relative to that text style. _iOS-specific._                                                                                                                                    |
| `fontfallbacks`   | `Array<string>`                                        | PostScript names of fonts to try, in order, for characters that `fontname` doesn't have, such as an Arabic font for Arabic text. Each fallback is used when the font before it lacks the character. _iOS-specific._                                                                                                                                              |
| `size`            | `number`                                               | A font size in points. Without `fontname`, it's a fixed size, like `.system(size:)`, and it doesn't follow Dynamic Type. When an element has both, it replaces `font`, and development builds warn. With `fontname` and `font`, it's the base size that scales with Dynamic Type relative to that text style.                                                    |
| `design`          | `"default" \| "rounded" \| "serif" \| "monospaced"`    | The font design: `default`, `rounded`, `serif`, or `monospaced`.                                                                                                                                                                                                                                                                                                 |
| `weight`          | `Weight`                                               | The font weight, from `ultraLight` through `black`.                                                                                                                                                                                                                                                                                                              |
| `italic`          | `boolean`                                              | Draws the text in italics.                                                                                                                                                                                                                                                                                                                                       |
| `textcase`        | `"uppercase" \| "lowercase" \| "capitalize" \| "none"` | Changes the case of the text in the element and its children: `uppercase`, `lowercase`, `capitalize` (the first letter of each word), or `none` to turn off a case set by an enclosing element. It changes how the text is drawn; the text itself stays the same. `capitalize` applies to `p`, `h1` to `h6`, and `span` elements, including those inside labels. |
| `ios:image-scale` | `"small" \| "medium" \| "large"`                       | Sizes the SF Symbols in the element and its children relative to the font: `small`, `medium` (the default), or `large`. Label and button icons take it too.                                                                                                                                                                                                      |

```svelte
<div class="flex flex-col items-start gap-2 w-fit p-4">
  <p font="largeTitle">Large title</p>
  <p font="headline" weight="black">Black headline</p>
  <p testid="fixed-rounded" size={28} design="rounded">Rounded at 28 points</p>
  <p font="callout" design="monospaced">let monospaced = true</p>
  <p design="serif" weight="light">Light serif</p>
  <p testid="fixed-georgia" fontname="Georgia-Bold" size={24}>
    Georgia Bold at 24 points
  </p>
  <p fontname="Georgia" font="body" italic>
    Georgia italic, scaled with Dynamic Type
  </p>
  <p fontname="Georgia" font="title2" size={24} weight="bold">
    Georgia family, weight bold
  </p>
  <p fontname="Georgia" font="title3" size={20} fontfallbacks={["GeezaPro"]}>
    Georgia with a fallback: مرحبا
  </p>
  <p font="caption" weight="semibold" color="secondary" textcase="uppercase">
    Section label in capitals
  </p>
  <p textcase="capitalize">every word starts with a capital</p>
  <div class="flex flex-col items-start gap-1 w-fit" textcase="lowercase">
    <p>LOWERCASE FROM THE STACK</p>
    <p textcase="none">Except This One</p>
  </div>
  <div class="flex items-center gap-4 w-fit">
    <sn-label title="Small" icon="sf:star.fill" ios:image-scale="small" />
    <sn-label title="Medium" icon="sf:star.fill" />
    <sn-label title="Large" icon="sf:star.fill" ios:image-scale="large" />
  </div>
</div>
```

## Color and style

| Attribute                | Type                                                                             | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------ | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `color`                  | `ShapeStyle`                                                                     | The foreground style of the content, such as a named color, a CSS color, or a gradient.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `tint`                   | `Color`                                                                          | The tint of the controls inside the element. Takes a color only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `background`             | `ShapeStyle`                                                                     | Sets the background of the element, such as a color, a material, or a gradient. Like a CSS background, it stops at the safe area unless you add `ios:ignores-safe-area`, which draws it under the bars too.                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `opacity`                | `number`                                                                         | The opacity of the element, from 0 (transparent) to 1 (opaque). Defaults to 1.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `brightness`             | `number`                                                                         | Adds brightness to the element, from -1 (darker) to 1 (brighter). Defaults to 0, which leaves the element unchanged.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `ios:color-multiply`     | `Color`                                                                          | Multiplies the colors of the element by this color, which darkens or tints the element. Takes a color only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `grayscale`              | `number \| boolean`                                                              | Removes color from the element, from 0 (unchanged, the default) to 1 (fully gray). `true` means 1.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `saturation`             | `number`                                                                         | Scales how vivid the element's colors are. 0 removes all color, 1 (the default) leaves them unchanged, and values above 1 make them more vivid.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `contrast`               | `number`                                                                         | Scales the difference between the element's light and dark colors. 0 turns every color into the same gray, 1 (the default) leaves them unchanged, and values above 1 raise the contrast.                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `huerotation`            | `number`                                                                         | Shifts every color of the element around the color wheel by this many degrees, so 120 turns red into green. Defaults to 0.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `colorinvert`            | `boolean`                                                                        | Inverts every color of the element, so white becomes black and red becomes cyan.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `ios:luminance-to-alpha` | `boolean`                                                                        | Turns the element into a black mask whose opacity follows the brightness of each color: white becomes opaque black, and black becomes transparent.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `blendmode`              | `BlendMode`                                                                      | How the element's colors blend with the views behind it, such as `multiply` or `screen`. Defaults to `normal`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `compositinggroup`       | `boolean`                                                                        | Draws the element and its children as one layer before blending, so `opacity` and `blendmode` apply to the group as a whole.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `ios:drawing-group`      | `boolean`                                                                        | Draws the element's content into one offscreen image with Metal before showing it, like SwiftUI's `drawingGroup`. This speeds up complex drawing, such as hundreds of shapes, but cuts off anything drawn outside the element's frame, such as an offset child. The element's own background, shadows, and transforms are drawn outside the image, so they aren't cut off.                                                                                                                                                                                                                                                        |
| `ios:lighten`            | `number`                                                                         | Brightens the element by multiplying its colors by one plus this amount, like CSS's `brightness()` filter, so 0.125 adds an eighth of each color again and leaves the alpha alone. Unlike `brightness`, which adds the same amount to every color, dark colors change less than light ones. The content is drawn once.                                                                                                                                                                                                                                                                                                            |
| `boxshadow`              | `false \| BoxShadowLayer \| Array<BoxShadowLayer>`                               | Draws CSS box shadows: one layer, or a list of layers with the first on top. The element's shape casts each layer: its `clipshape`, or a rectangle with the corners that `radius` sets. A layer is drawn outside the shape, or inside it with `inset: true`, above the background and below the content. `blur` is a CSS blur radius, which is twice the standard deviation of the blur, and `spread` grows the shape, or shrinks it when it's negative. A layer without a `color` uses the foreground color, as in CSS. `false` draws no box shadow. Unlike `shadow`, a box shadow follows the element's shape, not its content. |
| `border`                 | `Color \| { color?: ShapeStyle; width?: number; }`                               | Draws a border in a color, or as `{ color, width }`, where `width` is in points and defaults to 1.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `ring`                   | `{ width: number; color?: ShapeStyle; }`                                         | Draws a ring around the element, outside its bounds, in `color` (the current color by default) with the given `width` in points. The ring takes no space in the layout, as a CSS ring doesn't. The ring-* classes set this.                                                                                                                                                                                                                                                                                                                                                                                                       |
| `shadow`                 | `false \| number \| { color?: Color; radius?: number; x?: number; y?: number; }` | Draws a shadow. A number sets the blur radius, and an object sets the `color`, `radius`, `x`, and `y` of the shadow in points. `false` draws no shadow, which removes the shadow that a button's label has.                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `blur`                   | `number`                                                                         | Blurs the element by this radius in points.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `mask`                   | `Array<MaskLayer>`                                                               | Masks the element with gradients, as CSS `mask-image` does with Tailwind's `mask-*` classes: where the mask is transparent, the element is hidden. Several layers intersect.                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `radius`                 | `number`                                                                         | Rounds the corners of the element to this radius in points.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `cornerstyle`            | `"continuous" \| "circular"`                                                     | The style of the corners that `radius` rounds: `"continuous"` (the default, Apple's smooth squircle curve) or `"circular"` (quarter-circle arcs).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `ios:control-size`       | `"mini" \| "small" \| "regular" \| "large" \| "extraLarge"`                      | The size of the controls inside the element: `mini`, `small`, `regular`, `large`, or `extraLarge`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

```svelte
<div class="overflow-y-auto">
  <div class="flex flex-col items-center gap-4 w-full p-4">
    <p
      testid="gradient-text"
      font="title"
      weight="bold"
      color={{
        linear: ["#be185d", "#6d28d9"],
        start: "leading",
        end: "trailing",
      }}
    >
      Gradient text
    </p>
    <p
      padding
      background="yellow"
      color="black"
      radius={8}
      border={{ color: "orange", width: 2 }}
    >
      Bordered
    </p>
    <p
      padding
      background="systemBackground"
      radius={12}
      shadow={{ color: "#00000033", radius: 8, y: 4 }}
    >
      Shadow
    </p>
    <div class="flex items-center gap-4 w-fit">
      <p
        padding
        background="yellow"
        color="black"
        radius={16}
        cornerstyle="continuous"
      >
        Continuous
      </p>
      <p
        padding
        background="yellow"
        color="black"
        radius={16}
        cornerstyle="circular"
      >
        Circular
      </p>
    </div>
    <div class="flex items-center gap-4 w-fit" testid="faded-and-blurred">
      <p opacity={0.4}>Faded</p>
      <p blur={2}>Blurred</p>
    </div>
    <div
      class="flex items-center gap-2 w-fit"
      testid="color-effects"
      font="subheadline"
    >
      <p
        padding={8}
        background="orange"
        color="black"
        radius={8}
        brightness={0.3}
      >
        Brighter
      </p>
      <p
        padding={8}
        background="orange"
        color="black"
        radius={8}
        ios:lighten={0.125}
      >
        Lightened
      </p>
      <p
        padding={8}
        background="orange"
        color="black"
        radius={8}
        ios:color-multiply="blue"
      >
        Tinted
      </p>
      <p
        padding={8}
        background="white"
        radius={8}
        blendmode="multiply"
        color="red"
      >
        Multiplied
      </p>
    </div>
    <div class="flex items-start gap-3 w-fit" testid="filter-swatches">
      <div class="flex flex-col items-center gap-1 w-fit">
        <div
          class="size-14 rounded-xl"
          background={{
            linear: ["orange", "pink", "purple"],
            start: "topLeading",
            end: "bottomTrailing",
          }}
        ></div>
        <p font="caption2">Original</p>
      </div>
      <div class="flex flex-col items-center gap-1 w-fit">
        <div
          class="size-14 rounded-xl"
          background={{
            linear: ["orange", "pink", "purple"],
            start: "topLeading",
            end: "bottomTrailing",
          }}
          grayscale
        ></div>
        <p font="caption2">Grayscale</p>
      </div>
      <div class="flex flex-col items-center gap-1 w-fit">
        <div
          class="size-14 rounded-xl"
          background={{
            linear: ["orange", "pink", "purple"],
            start: "topLeading",
            end: "bottomTrailing",
          }}
          saturation={1.8}
        ></div>
        <p font="caption2">Saturated</p>
      </div>
      <div class="flex flex-col items-center gap-1 w-fit">
        <div
          class="size-14 rounded-xl"
          background={{
            linear: ["orange", "pink", "purple"],
            start: "topLeading",
            end: "bottomTrailing",
          }}
          contrast={0.5}
        ></div>
        <p font="caption2">Low contrast</p>
      </div>
    </div>
    <div class="flex items-start gap-3 w-fit" testid="filter-swatches">
      <div class="flex flex-col items-center gap-1 w-fit">
        <div
          class="size-14 rounded-xl"
          background={{
            linear: ["orange", "pink", "purple"],
            start: "topLeading",
            end: "bottomTrailing",
          }}
          huerotation={120}
        ></div>
        <p font="caption2">Hue +120°</p>
      </div>
      <div class="flex flex-col items-center gap-1 w-fit">
        <div
          class="size-14 rounded-xl"
          background={{
            linear: ["orange", "pink", "purple"],
            start: "topLeading",
            end: "bottomTrailing",
          }}
          colorinvert
        ></div>
        <p font="caption2">Inverted</p>
      </div>
      <div class="flex flex-col items-center gap-1 w-fit">
        <div
          class="size-14 rounded-xl"
          background={{
            linear: ["orange", "pink", "purple"],
            start: "topLeading",
            end: "bottomTrailing",
          }}
          ios:luminance-to-alpha
        ></div>
        <p font="caption2">Luminance</p>
      </div>
    </div>
    <div
      class="flex items-center gap-4 self-stretch p-4"
      background="secondarySystemBackground"
      radius={12}
      hovered={{ "ios:lighten": 0.125 }}
    >
      <p>Lightened on hover</p>
      <div
        class="flex-1 self-stretch rounded-xl"
        background="clear"
        boxshadow={{
          inset: true,
          y: 2,
          blur: 6,
          color: "light-dark(#00000026, #00000080)",
        }}
      ></div>
    </div>
    <p
      padding
      background="white"
      radius={12}
      boxshadow={[
        { y: 4, blur: 6, spread: -1, color: "#0000001a" },
        { y: 2, blur: 4, spread: -2, color: "#0000001a" },
      ]}
    >
      Two-layer box shadow
    </p>
    <p ring={{ width: 2, color: "orange" }} radius={8} padding={8}>Ringed</p>
    <div
      class="w-40 h-10"
      background="indigo"
      mask={[
        {
          linear: [
            { color: "black", location: 0.5 },
            { color: "transparent", location: 1 },
          ],
          angle: 90,
        },
      ]}
    ></div>
    <div
      class="grid place-items-center"
      ios:drawing-group
      width={160}
      height={60}
    >
      {#each Array.from({ length: 24 }, (_, index) => index) as index (index)}
        <div
          class="col-start-1 row-start-1 size-[30px] rounded-full"
          background="purple"
          opacity={0.15}
          offset={{ x: index * 5 - 58, y: Math.sin(index / 3) * 14 }}
        ></div>
      {/each}
    </div>
    <div class="flex items-center gap-3 w-fit">
      <div
        class="flex flex-col items-start justify-center"
        ios:drawing-group
        width={50}
        height={50}
        background="green"
        color="black"
        testid="clipped-group"
      >
        <div class="size-10" background="red" offset={{ x: 30, y: 0 }}></div>
      </div>
      <p font="footnote" color="secondary">
        A drawing group cuts off what's outside its frame
      </p>
    </div>
    <div class="flex items-center gap-2 w-fit" compositinggroup opacity={0.5}>
      <span color="red">Grouped</span> <span color="blue">spans</span>
    </div>
    <button variant="prominent" tint="green" ios:control-size="large">
      Large green button
    </button>
  </div>
</div>
```

## Frame and layout

| Attribute                      | Type                                                                                                                                                 | Description                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `padding`                      | `Insets`                                                                                                                                             | Pads the element. A number pads every edge by that many points, an object such as `{ horizontal: 20, top: 4 }` pads each edge separately, and a bare `padding` adds 16 points. A negative value works as it does in SwiftUI: the element's frame shrinks by that much, and content that fills the space it's offered, such as a shape, draws that far past the frame. Use it for shadows and backgrounds that spread beyond their element. |
| `width`                        | `number`                                                                                                                                             | A fixed width in points.                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `height`                       | `number`                                                                                                                                             | A fixed height in points.                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `linebox`                      | `number`                                                                                                                                             | The height in points of one line of text, as CSS `line-height` sets it on the web. Text that fits on one line gets exactly this height, centered in it, and text that wraps gets its own height, or this one if that's taller. Within a point of its ideal width, the text keeps its ideal width, so that pixel rounding at fractional font sizes doesn't push its last letter onto a second line.                                         |
| `minwidth`                     | `Length`                                                                                                                                             | The minimum width in points, or `infinity` to fill the available width.                                                                                                                                                                                                                                                                                                                                                                    |
| `ios:ideal-width`              | `Length`                                                                                                                                             | The ideal width in points, or `infinity`, used as the preferred size in a flexible frame. Inside a `div`, a number sets the CSS `width` when the element has no `width` of its own.                                                                                                                                                                                                                                                        |
| `maxwidth`                     | `Length`                                                                                                                                             | The maximum width in points, or `infinity` to grow to fill the available width. In a flex `div`, `infinity` takes the leftover space along a row (like `flex-1`) and stretches across a column (like `self-stretch`), as do `width` and `minwidth`.                                                                                                                                                                                        |
| `minheight`                    | `Length`                                                                                                                                             | The minimum height in points, or `infinity` to fill the available height.                                                                                                                                                                                                                                                                                                                                                                  |
| `ios:ideal-height`             | `Length`                                                                                                                                             | The ideal height in points, or `infinity`, used as the preferred size in a flexible frame. Inside a `div`, a number sets the CSS `height` when the element has no `height` of its own.                                                                                                                                                                                                                                                     |
| `maxheight`                    | `Length`                                                                                                                                             | The maximum height in points, or `infinity` to grow to fill the available height. In a flex `div`, `infinity` takes the leftover space down a column (like `flex-1`) and stretches across a row (like `self-stretch`).                                                                                                                                                                                                                     |
| `ios:fixed-size`               | `boolean \| "horizontal" \| "vertical"`                                                                                                              | Keeps the element at its ideal size instead of letting its parent shrink it: `true` for both axes, or `horizontal` or `vertical`. Inside a `div`, it sets the width or height to `max-content` and keeps a flex parent from shrinking it.                                                                                                                                                                                                  |
| `ios:layout-priority`          | `number`                                                                                                                                             | The priority the element gets when its parent doesn't have room for every child. A higher value keeps its size first. Inside a `div`, a positive priority keeps the element from shrinking, like `shrink-0`. A negative one has no effect.                                                                                                                                                                                                 |
| `grow`                         | `boolean`                                                                                                                                            | Grows the element along its parent's main axis to fill the space left over, like CSS `flex-grow`. Tailwind's `flex-1` and `grow` set it.                                                                                                                                                                                                                                                                                                   |
| `shrink`                       | `boolean`                                                                                                                                            | Set to `false` to keep the element at its ideal size along its parent stack's direction, like CSS `flex-shrink: 0`. Tailwind's `shrink-0` sets it.                                                                                                                                                                                                                                                                                         |
| `framealignment`               | `LayerAlignment`                                                                                                                                     | Sets where the content sits inside a flexible frame, such as `center` or `topLeading`. Inside a `div`, content starts at the top leading corner, as it does in CSS. Setting this attribute places it like `text-align` and `align-content`.                                                                                                                                                                                                |
| `aspectratio`                  | `number`                                                                                                                                             | The ratio of width to height that the element keeps.                                                                                                                                                                                                                                                                                                                                                                                       |
| `ios:container-relative-frame` | `true \| ContainerAxes \| { axes?: ContainerAxes; count?: number; span?: number; spacing?: number; fraction?: number; alignment?: LayerAlignment; }` | Sizes the element relative to the nearest container around it, such as a scroll view or the window, like SwiftUI's `containerRelativeFrame`. `true` matches the container's width, and `vertical` or `both` selects the other axes. An object splits the container into columns or scales it by a fraction, such as `{ fraction: 0.8 }` for 80% of the width. The size includes the element's padding and border.                          |
| `ios:ignores-safe-area`        | `SafeAreaIgnoring`                                                                                                                                   | Lets the element extend under the safe area: `true` for every edge, `keyboard` or `container` for only that region, an edge, an array of edges, or `{ regions, edges }`.                                                                                                                                                                                                                                                                   |
| `ios:safe-area-padding`        | `Insets`                                                                                                                                             | Like SwiftUI's `safeAreaPadding`, it adds space to the safe area that the element's content sees and takes the same values as `padding`. The content of a scrolling `div` still scrolls into the extra space, so `{ horizontal: 20 }` on a `div` that scrolls horizontally starts the first item 20 points in and lets items scroll to the edge.                                                                                           |
| `ios:content-margins`          | `Insets`                                                                                                                                             | Insets the content of a scrolling `div` or an `sn-list`, or of the scrolling elements and lists inside the element, like SwiftUI's `contentMargins`. It takes the same values as `padding` and sets only the edges you give, so `{ top: 24 }` keeps a list's default side margins. The scroll indicators stay at the edges.                                                                                                                |
| `zindex`                       | `number`                                                                                                                                             | The stacking order of the element among its siblings. Higher values draw in front.                                                                                                                                                                                                                                                                                                                                                         |
| `anchorname`                   | `string`                                                                                                                                             | Names the element as an anchor that a positioned sibling or descendant of its parent can lay out against with `positionanchor`, as CSS `anchor-name` does with `[anchor-name:--name]`. A native component publishes one of its parts the same way with `.svelteAnchor(name)`.                                                                                                                                                              |
| `positionanchor`               | `string`                                                                                                                                             | The name of an anchor that an element publishes with `anchorname`, or that a native component publishes with `.svelteAnchor(name)`, as CSS `position-anchor` sets with `[position-anchor:--name]`. An absolutely positioned element with it lays out against that anchor instead of its parent, and shows nothing until the anchor appears.                                                                                                |
| `hidden`                       | `boolean`                                                                                                                                            | Hides the element but keeps its space in the layout.                                                                                                                                                                                                                                                                                                                                                                                       |
| `removed`                      | `boolean`                                                                                                                                            | Takes the element out of the layout, as CSS `display: none` does.                                                                                                                                                                                                                                                                                                                                                                          |

```svelte
<script lang="ts">
  const pages = ["orange", "pink", "purple"] as const;
  let hidden = $state(false);
  let removed = $state(false);
</script>

<div class="relative size-full">
  <div
    class="absolute inset-0 -z-10"
    background="secondarySystemBackground"
    ios:ignores-safe-area
  ></div>
  <div class="overflow-y-auto">
    <div class="flex flex-col items-center gap-3 w-full px-5 py-3">
      <p
        testid="fixed-frame"
        width={200}
        height={44}
        framealignment="center"
        background="mint"
        color="black"
      >
        200 by 44 points
      </p>
      <p linebox={32} background="yellow" color="black">
        One line, 32 points tall
      </p>
      <p
        ios:fixed-size
        ios:layout-priority={1}
        background="green"
        color="black"
      >
        Keeps its ideal size
      </p>
      <div class="flex items-center gap-2 self-stretch">
        <p class="shrink-0" background="orange" color="black">Never wraps</p>
        <p class="grow" background="brown" color="black">
          Takes the rest of the row
        </p>
      </div>
      <p
        class="self-stretch"
        framealignment="leading"
        padding={8}
        background="teal"
        color="black"
      >
        Fills the width
      </p>
      <p
        testid="flexible-frame"
        minwidth={80}
        ios:ideal-width={160}
        maxwidth={240}
        minheight={32}
        ios:ideal-height={44}
        maxheight={60}
        framealignment="center"
        background="cyan"
        color="black"
      >
        Flexible frame
      </p>
      <div
        class="aspect-video w-full max-w-50 rounded-lg"
        background="indigo"
      ></div>
      <div
        class="overflow-x-auto self-stretch"
        snap="view"
        indicators={false}
        ios:safe-area-padding={{ horizontal: 16 }}
        ios:content-margins={{ vertical: 8 }}
      >
        <div class="flex items-center gap-3 w-fit">
          {#each pages as color (color)}
            <div
              class="h-20 rounded-2xl"
              background={color}
              ios:container-relative-frame={{ fraction: 0.8 }}
            ></div>
          {/each}
        </div>
      </div>
      <div class="grid place-items-center self-stretch">
        <div
          class="col-start-1 row-start-1 size-15 rounded-full"
          background="red"
          offset={{ x: -15 }}
          zindex={1}
        ></div>
        <div
          class="col-start-1 row-start-1 size-15 rounded-full"
          background="blue"
          offset={{ x: 15 }}
        ></div>
      </div>
      <div class="relative self-stretch">
        <div class="flex items-center gap-2 w-fit">
          <p>Inbox</p>
          <sn-icon name="sf:tray" anchorname="inbox" />
        </div>
        <p
          class="absolute -top-2 -right-2"
          positionanchor="inbox"
          font="caption2"
          color="white"
          background="#b91c1c"
          padding={{ horizontal: 4 }}
          clipshape="capsule"
          testid="anchored-badge"
        >
          3
        </p>
      </div>
      <div class="flex items-center gap-2 self-stretch">
        <label class="flex-1"
          ><input
            type="checkbox"
            checked={hidden}
            onchange={(event) => (hidden = event.currentTarget.checked)}
          />
          Hide the badge
        </label>
        <p
          {hidden}
          color="white"
          background="#b91c1c"
          padding={{ horizontal: 8, vertical: 2 }}
          clipshape="capsule"
        >
          Badge
        </p>
      </div>
      <div class="flex items-center gap-2 self-stretch">
        <label class="flex-1"
          ><input
            type="checkbox"
            checked={removed}
            onchange={(event) => (removed = event.currentTarget.checked)}
          />
          Remove the badge
        </label>
        <p
          {removed}
          color="white"
          background="#1d4ed8"
          padding={{ horizontal: 8, vertical: 2 }}
          clipshape="capsule"
        >
          Badge
        </p>
      </div>
    </div>
  </div>
</div>
```

## Transforms and shapes

| Attribute           | Type                                                                                                                                                                                                                                 | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `offset`            | `Point`                                                                                                                                                                                                                              | Moves the element by `{ x, y }` points without changing the layout around it.                                                                                                                                                                                                                                                                                                                                                                                      |
| `position`          | `Point`                                                                                                                                                                                                                              | Places the element's center at `{ x, y }` points in its parent's coordinate space.                                                                                                                                                                                                                                                                                                                                                                                 |
| `rotation`          | `number`                                                                                                                                                                                                                             | Rotates the element by a number of degrees around `rotationanchor`.                                                                                                                                                                                                                                                                                                                                                                                                |
| `rotationanchor`    | `UnitPointName`                                                                                                                                                                                                                      | The point the element rotates around, as a unit point such as `center` or `topLeading`. Defaults to `center`.                                                                                                                                                                                                                                                                                                                                                      |
| `scale`             | `number \| Point`                                                                                                                                                                                                                    | Scales the element by a number, or by `{ x, y }` for each axis, around `scaleanchor`.                                                                                                                                                                                                                                                                                                                                                                              |
| `scaleanchor`       | `UnitPointName`                                                                                                                                                                                                                      | The point the element scales around, as a unit point such as `center`. Defaults to `center`.                                                                                                                                                                                                                                                                                                                                                                       |
| `scrolltransition`  | `{ opacity?: ScrollRange; scale?: ScrollRange; blur?: ScrollRange; rotation?: ScrollRange; x?: ScrollRange; y?: ScrollRange; brightness?: ScrollRange; axis?: "horizontal" \| "vertical"; animated?: boolean; threshold?: number; }` | Changes the element as it scrolls into and out of view, like SwiftUI's `scrollTransition`. Swift computes each frame, so no JavaScript runs while the user scrolls. Each effect takes `[edge, identity]`: its value when the element sits at the edge of the scroll view, and its value when the element is in view, such as `opacity: [0, 1]`. Pass `[top, identity, bottom]` for different values at the top or leading edge and at the bottom or trailing edge. |
| `parallax`          | `{ axis?: "horizontal" \| "vertical"; factor: number; }`                                                                                                                                                                             | Moves the element against the scroll by a fraction of the distance it has scrolled from the top or leading edge of its scroll view, like a `visualEffect` offset in SwiftUI. With `factor: 0.2`, the element lags 20% behind the scroll. A negative factor moves it ahead. Swift computes each frame, so no JavaScript runs while the user scrolls.                                                                                                                |
| `clipshape`         | `ClipShape`                                                                                                                                                                                                                          | Clips the element to a shape: `rectangle`, `circle`, `capsule`, `ellipse`, a corner radius in points, an object with corner radii, or an SVG path as `{ d, viewBox }`.                                                                                                                                                                                                                                                                                             |
| `clipped`           | `boolean`                                                                                                                                                                                                                            | Clips the element's content to its frame, so a child that's scaled, offset, or larger than the element is cut off at the frame's edges. To clip to another shape, use `clipshape`.                                                                                                                                                                                                                                                                                 |
| `ios:content-shape` | `ClipShape`                                                                                                                                                                                                                          | The shape that responds to taps, using the same values as `clipshape`.                                                                                                                                                                                                                                                                                                                                                                                             |

```svelte
<script lang="ts">
  const cards = ["orange", "pink", "purple", "teal"] as const;
  let taps = $state(0);
</script>

<div class="overflow-y-auto">
  <div class="flex flex-col items-center gap-8 w-full p-4">
    <div class="flex items-center gap-8 w-fit">
      <div class="size-15 rounded-lg" background="orange" rotation={30}></div>
      <div
        class="size-15 rounded-lg"
        background="pink"
        rotation={-15}
        rotationanchor="bottomLeading"
      ></div>
      <div
        class="size-15 rounded-lg"
        background="purple"
        scale={{ x: 1.2, y: 0.8 }}
        scaleanchor="bottom"
      ></div>
    </div>
    <div
      class="relative"
      width={200}
      height={80}
      background="quaternarySystemFill"
      radius={12}
    >
      <div
        class="absolute size-6 rounded-full"
        background="teal"
        position={{ x: 40, y: 40 }}
      ></div>
      <div
        class="absolute inset-0 m-auto size-6 rounded-full"
        background="teal"
        offset={{ x: 40 }}
      ></div>
    </div>
    <img
      src="asset:Logo"
      fit="fill"
      width={80}
      height={80}
      clipshape="circle"
      alt="Svelte Native logo"
    />
    <div class="flex items-center gap-16 w-fit py-5">
      <div class="flex flex-col items-center gap-8 w-fit">
        <div
          class="flex flex-col items-center justify-center gap-0.5"
          width={60}
          height={60}
          background="quaternarySystemFill"
          testid="unclipped-box"
          aria-label="Circle that overflows its box"
        >
          <div
            class="size-[50px] rounded-full"
            background="orange"
            scale={2}
          ></div>
        </div>
        <p font="caption">Not clipped</p>
      </div>
      <div class="flex flex-col items-center gap-8 w-fit">
        <div
          class="flex flex-col items-center justify-center gap-0.5"
          width={60}
          height={60}
          background="quaternarySystemFill"
          clipped
          testid="clipped-box"
          aria-label="Circle clipped to its box"
        >
          <div
            class="size-[50px] rounded-full"
            background="orange"
            scale={2}
          ></div>
        </div>
        <p font="caption">Clipped</p>
      </div>
    </div>
    <div
      class="overflow-x-auto self-stretch"
      snap="view"
      indicators={false}
      ios:safe-area-padding={{ horizontal: 16 }}
    >
      <div class="flex items-center gap-3 w-fit" testid="transform-cards">
        {#each cards as color (color)}
          <div
            class="flex flex-col items-center justify-center gap-0.5"
            width={160}
            height={100}
            background={color}
            radius={16}
            scrolltransition={{ opacity: [0.3, 1], scale: [0.85, 1] }}
          >
            <p
              font="headline"
              color="black"
              parallax={{ axis: "horizontal", factor: 0.3 }}
            >
              {color}
            </p>
          </div>
        {/each}
      </div>
    </div>
    <div
      class="flex items-center gap-2 w-full p-4"
      ios:content-shape="rectangle"
      onclick={() => taps++}
    >
      <p>Tap anywhere in this row</p>
      <div class="flex-1"></div>
      <p>{taps}</p>
    </div>
  </div>
</div>
```

## Animation and transitions

| Attribute                 | Type                                                                | Description                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `animated`                | `boolean`                                                           | Animates the element's children as they're added, removed, or reordered, using the curve from `animation`.                                                                                                                                                                                                                                                                                                   |
| `animation`               | `AnimationOptions`                                                  | The animation curve for `animated` and `transition`: a curve name, or an object with `type`, `duration`, `delay`, `bounce`, `speed`, `repeat`, and `autoreverses`. `true` uses the default curve, and `false` turns the animation off.                                                                                                                                                                       |
| `disablesanimations`      | `boolean`                                                           | Turns off animations for the element and everything inside it, so its changes happen at once.                                                                                                                                                                                                                                                                                                                |
| `contenttransition`       | `"identity" \| "opacity" \| "interpolate" \| "numeric" \| "symbol"` | How text and symbols inside the element change, like SwiftUI's `contentTransition`. `numeric` rolls the digits of a counter up or down, `symbol` replaces an `sn-icon` with its replace effect, `interpolate` blends the glyphs, `opacity` crossfades, and `identity` switches at once. The element animates its own content changes with its `animation` curve, so you don't need `withAnimation`.          |
| `namespace`               | `boolean`                                                           | Starts a namespace for the `matchedid` elements inside this element. Elements with the same `matchedid` animate from one position to the other when one replaces the other.                                                                                                                                                                                                                                  |
| `matchedid`               | `string`                                                            | Matches this element with the element that has the same `matchedid` in the same namespace, so the two animate between their positions when one replaces the other.                                                                                                                                                                                                                                           |
| `matchedtransitionsource` | `string \| number`                                                  | This element becomes the source of a zoom transition, the way SwiftUI's `matchedTransitionSource` works. An `sn-screen`, or a sheet or full-screen `dialog` with `navigationtransition={{ zoom }}` set to the same ID, zooms out of this element when it appears and back into it when it goes away, and the zoom rounds its corners to match the element's `radius`. Give each source on screen its own ID. |
| `geometrygroup`           | `boolean`                                                           | Animates the element's position and size as one unit, like SwiftUI's `geometryGroup`, so its children are laid out inside its current animated frame. A child that appears while the element grows then moves with it, instead of jumping to where it ends up.                                                                                                                                               |
| `transition`              | `Transition`                                                        | The transition that plays when the element is added and removed: a part such as `scale`, or an array of parts that play together, such as `[{ move: "top" }, "opacity"]`.                                                                                                                                                                                                                                    |
| `in`                      | `Transition`                                                        | The transition that plays only when the element is added.                                                                                                                                                                                                                                                                                                                                                    |
| `out`                     | `Transition`                                                        | The transition that plays only when the element is removed.                                                                                                                                                                                                                                                                                                                                                  |
| `onintrostart`            | `(event: CustomEvent<null>) => void`                                | Runs when the element's `in:` or `transition:` directive starts playing.                                                                                                                                                                                                                                                                                                                                     |
| `onoutrostart`            | `(event: CustomEvent<null>) => void`                                | Runs when the element's `out:` or `transition:` directive starts playing as the element leaves.                                                                                                                                                                                                                                                                                                              |
| `onintroend`              | `(event: CustomEvent<null>) => void`                                | Runs when the element's `transition` or `in` finishes playing after it's added. It runs right away when the transition doesn't animate.                                                                                                                                                                                                                                                                      |
| `onoutroend`              | `(event: CustomEvent<null>) => void`                                | Runs when the element's `transition` or `out` finishes playing after it's removed, so you can wait for it to leave the screen. It runs right away when the transition doesn't animate.                                                                                                                                                                                                                       |

```svelte
<script lang="ts">
  import { withAnimation } from "@sveltenative/core";

  const items = $state([1, 2, 3]);
  let saved = $state(false);
  let shifted = $state(false);
  let sprung = $state(false);
  let zoomed = $state(false);
  let count = $state(0);
  let liked = $state(false);
  let grown = $state(false);
  let growth = $state<string | null>(null);
  let noted = $state(false);
  let note = $state("The note is hidden.");
  let badged = $state(false);
  let badge = $state("The badge is hidden.");
  let next = 4;

  function grow(_node: object) {
    return {
      duration: 400,
      css: (t: number) =>
        `opacity: ${String(t)}; transform: scale(${String(0.5 + t / 2)})`,
    };
  }
</script>

<div class="flex flex-col items-center gap-4 w-fit mx-auto p-4">
  <div class="flex items-center gap-2 w-fit" animated animation="snappy">
    {#each items as item (item)}
      <p
        width={40}
        height={40}
        framealignment="center"
        color="white"
        background="#1d4ed8"
        radius={8}
        transition={["scale", "opacity"]}
      >
        {item}
      </p>
    {/each}
  </div>
  <div class="flex items-center gap-2 w-fit">
    <button variant="bordered" onclick={() => items.push(next++)}>Add</button>
    <button variant="bordered" onclick={() => items.shift()}>Remove</button>
  </div>
  <button
    variant="prominent"
    onclick={() => withAnimation(() => (saved = !saved), "bouncy")}
  >
    Save
  </button>
  <button
    variant="bordered"
    onclick={() =>
      withAnimation(() => (shifted = !shifted), {
        type: "timingCurve",
        curve: [0.4, 0, 0.2, 1],
        duration: 400,
      })}
  >
    Curved
  </button>
  <div class="flex items-center gap-4 w-fit">
    <p
      minwidth={96}
      minheight={40}
      framealignment="center"
      padding={{ horizontal: 8 }}
      color="white"
      background="#0f766e"
      radius={8}
      offset={{ x: shifted ? 120 : 0 }}
    >
      Curved
    </p>
    <p
      disablesanimations
      minwidth={96}
      minheight={40}
      framealignment="center"
      padding={{ horizontal: 8 }}
      color="white"
      background="#c2410c"
      radius={8}
      offset={{ x: shifted ? 120 : 0 }}
    >
      Instant
    </p>
  </div>
  <button
    variant="bordered"
    onclick={() =>
      withAnimation(() => (sprung = !sprung), { stiffness: 170, damping: 8 })}
  >
    Spring
  </button>
  <p
    minwidth={96}
    minheight={40}
    framealignment="center"
    padding={{ horizontal: 8 }}
    color="white"
    background="#be185d"
    radius={8}
    offset={{ x: sprung ? 120 : 0 }}
  >
    Sprung
  </p>
  <div class="flex flex-col items-center gap-3 w-fit" namespace>
    {#if shifted}
      <p
        matchedid="badge"
        font="title"
        color="white"
        background="#7e22ce"
        radius={16}
        padding={16}
      >
        Badge
      </p>
    {:else}
      <p
        matchedid="badge"
        font="caption"
        color="white"
        background="#7e22ce"
        radius={8}
        padding={4}
      >
        Badge
      </p>
    {/if}
  </div>
  <div class="flex items-center gap-4 w-fit">
    <button variant="bordered" onclick={() => count--}>−</button>
    <p
      testid="rolling-count"
      font="title"
      monospaceddigit
      contenttransition="numeric"
    >
      {count}
    </p>
    <button variant="bordered" onclick={() => count++}>+</button>
    <button onclick={() => (liked = !liked)}>
      <sn-icon
        name={liked ? "sf:heart.fill" : "sf:heart"}
        label={liked ? "Unlike" : "Like"}
        color="pink"
        font="title2"
        contenttransition="symbol"
      ></sn-icon>
    </button>
  </div>
  <button
    variant="bordered"
    onclick={() =>
      withAnimation(
        () => (grown = !grown),
        { type: "easeInOut", duration: 1200 },
        () =>
          (growth = grown
            ? "The cards finished growing."
            : "The cards finished shrinking."),
      )}>Grow the cards</button
  >
  {#if growth != null}
    <p testid="growth" font="footnote" color="secondary">{growth}</p>
  {/if}
  <div class="flex items-start gap-3 w-fit">
    {#each [true, false] as grouped (grouped)}
      <div
        class="relative"
        width={grown ? 190 : 130}
        height={grown ? 110 : 60}
        background="#c2410c"
        radius={12}
        geometrygroup={grouped}
      >
        <p
          color="white"
          weight="semibold"
          maxwidth="infinity"
          maxheight="infinity"
          framealignment="topLeading"
          padding={10}
        >
          {grouped ? "Grouped" : "Not grouped"}
        </p>
        {#if grown}
          <p
            class="absolute right-2 bottom-2"
            font="caption"
            weight="bold"
            color="orange"
            background="white"
            radius={6}
            padding={{ horizontal: 8, vertical: 4 }}
            transition="scale"
          >
            New
          </p>
        {/if}
      </div>
    {/each}
  </div>
  <button variant="bordered" onclick={() => (noted = !noted)}>
    {noted ? "Hide the note" : "Show the note"}
  </button>
  <p testid="note-status" font="footnote" color="secondary">{note}</p>
  {#if noted}
    <p
      padding={12}
      background="yellow"
      radius={8}
      in={{ move: "leading" }}
      out="opacity"
      animation={{ type: "easeInOut", duration: 600 }}
      onintroend={() => (note = "The note finished sliding in.")}
      onoutroend={() => (note = "The note finished fading out.")}
    >
      This note slides in and fades out.
    </p>
  {/if}
  <button variant="bordered" onclick={() => (badged = !badged)}>
    {badged ? "Hide the badge" : "Show the badge"}
  </button>
  <p testid="badge-status" font="footnote" color="secondary">{badge}</p>
  {#if badged}
    <p
      padding={12}
      background="mint"
      radius={8}
      transition:grow
      onintrostart={() => (badge = "The badge started growing in.")}
      onoutrostart={() => (badge = "The badge started shrinking away.")}
    >
      This badge grows in and shrinks away.
    </p>
  {/if}
  <button testid="zoom-card" onclick={() => (zoomed = true)}>
    <div
      class="flex items-center gap-3 w-fit p-4"
      background="indigo"
      radius={16}
      matchedtransitionsource="trip"
    >
      <sn-icon name="sf:airplane" font="title2" color="white"></sn-icon>
      <p font="headline" color="white">Zoom into a sheet</p>
    </div>
  </button>
  <dialog bind:open={zoomed} navigationtransition={{ zoom: "trip" }}>
    <div class="flex flex-col items-center gap-3 w-fit p-4">
      <sn-icon name="sf:airplane" font="largeTitle" color="indigo"></sn-icon>
      <p font="title">Zoomed in</p>
      <button variant="bordered" onclick={() => (zoomed = false)}>Close</button>
    </div>
  </dialog>
  {#if saved}
    <p
      in={{ move: "top" }}
      out="opacity"
      animation={{ type: "spring", bounce: 0.4 }}
    >
      Saved!
    </p>
  {/if}
</div>
```

## Gestures

| Attribute           | Type                                              | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------- | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `onclick`           | `EventHandler<PointerEvent>`                      | Runs when the user taps the element, and gives you the tap's position in the element's coordinates in `offsetX` and `offsetY`. The click bubbles up to the elements around it, except an element with its own `onclick`, which runs only when its own tap wins under `ios:gesture`. On a span inside a `p`, `event.currentTarget.getBoundingClientRect()` and `getClientRects()` give you the span's bounds in window coordinates, so you can place a popover or a highlight next to it.                                                                                                                                                                                                                 |
| `ios:tap-count`     | `number`                                          | The number of taps that trigger `onclick`, which the event's `detail` reports, defaults to 1, with 2 meaning a double tap.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `onpointerdown`     | `EventHandler<PointerEvent>`                      | Runs as soon as a finger touches the element, before it moves, with the touch position in `offsetX` and `offsetY`. Scroll views around the element keep scrolling, and when one of them takes over the touch, `onpointercancel` runs in place of `onpointerup`.                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `onpointerup`       | `EventHandler<PointerEvent>`                      | Runs when the finger lifts and gives the last position in `offsetX` and `offsetY`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `onpointercancel`   | `EventHandler<PointerEvent>`                      | Runs in place of `onpointerup` when a scroll view around the element takes over the touch, the same way a browser cancels a pointer when it starts scrolling.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `ios:drag-distance` | `number`                                          | The distance in points the finger must move before a `drag` signal starts following it, which defaults to 10.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `ongesturestart`    | `EventHandler<GestureEvent>`                      | Runs when two fingers touch the element to pinch or rotate it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `ongesturechange`   | `EventHandler<GestureEvent>`                      | Runs as the fingers move, with the gesture's `scale` and `rotation`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `ongestureend`      | `EventHandler<GestureEvent>`                      | Runs when the fingers lift, with the final `scale` and `rotation`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `onpointerenter`    | `EventHandler<PointerEvent>`                      | Runs when the pointer moves onto the element from a trackpad or mouse on iPad or a Mac, with its position in the element's coordinates in `offsetX` and `offsetY` (it doesn't bubble, like the DOM's `pointerenter`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `onpointermove`     | `EventHandler<PointerEvent>`                      | Runs as the pointer moves over the element with a trackpad or mouse, including right after it arrives, and as a finger that started on the element moves. The position in the element's own coordinates is in `offsetX` and `offsetY`, and the position in the window is in `clientX` and `clientY`. To follow a drag that moves the element, compute the distance from `clientX` and `clientY`, since `offsetX` and `offsetY` move along with the element. The event bubbles up to the surrounding elements, except those that track the same pointer themselves, which get their own events.                                                                                                           |
| `onpointerleave`    | `EventHandler<PointerEvent>`                      | Runs when the pointer leaves the element (it doesn't bubble, like the DOM's `pointerleave`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `ios:hover-effect`  | `"automatic" \| "highlight" \| "lift" \| boolean` | The system effect that plays while the pointer is over the element on iPad, or while the user looks at it on Apple Vision Pro: `highlight`, `lift`, or `automatic`. `false` turns off the effect that buttons and other controls show by default. It does nothing on a Mac.                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `hittestable`       | `boolean`                                         | Whether the element responds to touches and the pointer. Set it to `false` to let touches pass through it to the views behind.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `pressed`           | `ButtonFeedback`                                  | The look of this element while it's pressed, or while an enclosing element that tracks presses is pressed (a `button` tracks presses, as does any element with an `onclick` or `onpointerdown` handler). Any modifier here overrides the same attribute on this element while the press lasts, such as `background`, `radius`, `border`, `shadow`, `ios:color-multiply`, `scale`, `opacity`, `brightness`, or `color`. Set a value to `false` to remove it, such as `shadow: false`. `animation` sets how the change is animated, both when the press starts and when it ends. On a `button`, the same overrides apply to the label's direct children, and a child's own `pressed` value wins over them. |
| `hovered`           | `ButtonFeedback`                                  | The look of this element while the pointer is over it, or over an enclosing element that tracks presses. It takes the same values as `pressed`, and `pressed` wins while both apply.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

```svelte
<script lang="ts">
  import { longpress } from "@sveltenative/core/gestures";
  import { drag as dragSignal } from "@sveltenative/core/signals";

  const knob = dragSignal({ release: "bouncy" });
  let touches = $state<Array<string>>([]);
  let covered = $state(false);
  let vanished = $state(false);
  let last = $state("Try a gesture");
  let drag = $state({ x: 0, y: 0 });
  let dragStart: { x: number; y: number } | null = null;
  let zoom = $state(1);
  let angle = $state(0);
  let hovered = $state("Move the pointer over the box");
  let shown = $state(0);
  let taps = $state(0);
  let widest = $state(0);
  let layeredTouches = $state(0);
  let hollowTouches = $state(0);
</script>

<div class="overflow-y-auto">
  <div class="flex flex-col items-center gap-5 w-full p-4">
    <p font="headline">{last}</p>
    <div
      class="flex flex-col items-center gap-0.5 box-content p-4"
      testid="press-card"
      width={200}
      background="mint"
      color="black"
      radius={8}
      pressed={{ width: 280 }}
      onresize={({ detail: size }) =>
        (widest = Math.max(widest, Math.round(size.width)))}
      onclick={() => (taps += 1)}
    >
      <p>Press the card</p>
    </div>
    <p testid="press-result" font="caption" color="secondary">
      Taps: {taps}, widest: {widest}
    </p>
    <div class="grid place-items-center self-stretch">
      <p
        testid="covered-text"
        class="col-start-1 row-start-1"
        padding
        background="yellow"
        color="black"
        radius={8}
        onclick={() => (last = "Under the cover")}
      >
        Tap under the cover
      </p>
      <div
        class="col-start-1 row-start-1 w-45 h-11 rounded-lg"
        background="red"
        opacity={0.3}
        hittestable={false}
        onclick={() => (last = "Cover")}
      ></div>
    </div>
    <p
      padding
      width={240}
      background="quaternarySystemFill"
      radius={8}
      onpointerenter={() => (hovered = "Entered the box")}
      onpointermove={(event) =>
        (hovered = `At ${Math.round(event.offsetX)}, ${Math.round(event.offsetY)}`)}
      onpointerleave={() => (hovered = "Left the box")}
    >
      {hovered}
    </p>
    <div class="flex items-center gap-3 w-fit">
      <p
        padding
        background="yellow"
        color="black"
        radius={8}
        ios:tap-count={2}
        onclick={() => (last = "Double tap")}
      >
        Double-tap me
      </p>
      <p
        padding
        background="orange"
        color="black"
        radius={8}
        {@attach longpress(() => (last = "Long press"), { duration: 1000 })}
      >
        Hold me
      </p>
    </div>
    <div
      class="flex flex-col items-center justify-center gap-0.5 touch-none"
      width={240}
      height={120}
      background="quaternarySystemFill"
      radius={16}
      onpointerdown={(event) =>
        (dragStart = { x: event.clientX, y: event.clientY })}
      onpointermove={(event) => {
        if (dragStart != null)
          drag = {
            x: event.clientX - dragStart.x,
            y: event.clientY - dragStart.y,
          };
      }}
      onpointerup={() => {
        dragStart = null;
        drag = { x: 0, y: 0 };
      }}
    >
      <div class="size-12 rounded-full" background="blue" offset={drag}></div>
    </div>
    <div
      class="flex flex-col items-center justify-center gap-0.5 w-fit"
      testid="touch-box"
      minwidth={240}
      minheight={80}
      background="quaternarySystemFill"
      radius={16}
      onpointerdown={() => (touches = ["down"])}
      onpointerup={() => touches.push("up")}
      onpointercancel={() => touches.push("canceled by scrolling")}
    >
      <p>Touch here</p>
    </div>
    <p testid="touch-state">Touch: {touches.join(", ") || "none yet"}</p>
    <button onclick={() => (covered = true)}>Cover the touch box</button>
    <dialog bind:open={covered}>
      <div class="flex flex-col items-center gap-0.5 w-fit p-4">
        <button onclick={() => (covered = false)}>Close</button>
      </div>
    </dialog>
    {#if !vanished}
      <p
        testid="vanishing-box"
        class="touch-none"
        padding
        background="quaternarySystemFill"
        radius={8}
        onpointerdown={() => (vanished = true)}
      >
        Touch to remove this box
      </p>
    {/if}
    <div class="relative" width={240} height={80}>
      <div
        class="flex flex-col items-center justify-center size-full p-4"
        testid="layered-box"
        background="quaternarySystemFill"
        radius={16}
        onpointerdown={() => (layeredTouches += 1)}
      >
        <p>Touch here</p>
      </div>
      <div
        class="flex flex-col items-center gap-0.5 absolute inset-y-0 right-0"
        testid="layered-cover"
        width={120}
        background="orange"
        color="black"
        radius={16}
      >
        <p>Cover</p>
      </div>
    </div>
    <p testid="layered-state">Touches under the layer: {layeredTouches}</p>
    <div
      class="flex flex-col items-center justify-center"
      testid="hollow-box"
      width={240}
      height={80}
      onpointerdown={() => (hollowTouches += 1)}
    >
      <p>Touch the empty space</p>
    </div>
    <p testid="hollow-state">Touches on the empty space: {hollowTouches}</p>
    <div
      class="flex flex-col items-center justify-center gap-0.5"
      width={240}
      height={80}
    >
      <div
        class="size-10 rounded-full"
        {@attach knob}
        ios:drag-distance={0}
        background="orange"
        offset={knob.translation}
      ></div>
    </div>
    <div
      class="flex flex-col items-center justify-center gap-0.5"
      width={240}
      height={160}
      background="quaternarySystemFill"
      radius={16}
      ongesturestart={() => (last = "Pinch or rotate")}
      ongesturechange={(event) => {
        zoom = event.scale;
        angle = event.rotation;
      }}
      ongestureend={(event) => {
        last = `Scaled ${event.scale.toFixed(1)}×, turned ${Math.round(event.rotation)}°`;
        zoom = 1;
        angle = 0;
      }}
    >
      <div
        class="size-20 rounded-lg"
        background="green"
        scale={zoom}
        rotation={angle}
      ></div>
    </div>
    <div class="overflow-x-auto self-stretch" indicators={false}>
      <div class="flex items-center gap-2 w-fit p-4">
        {#each Array.from({ length: 12 }, (_, index) => index + 1) as item (item)}
          <p
            padding
            background="#1d4ed8"
            color="white"
            radius={8}
            {@attach (chip) => {
              const observer = new IntersectionObserver(
                ([entry]) => {
                  if (entry?.isIntersecting === true) shown = item;
                },
                { threshold: 0.5 },
              );
              observer.observe(chip);
              return () => observer.disconnect();
            }}
          >
            {item}
          </p>
        {/each}
      </div>
    </div>
    <p font="caption" color="secondary">Last chip seen: {shown}</p>
    <button pressed={{ scale: 0.95 }} hovered={{ opacity: 0.8 }}>
      <p
        padding
        background="#1d4ed8"
        color="white"
        radius={8}
        pressed={{ color: "yellow" }}
      >
        Press or hover
      </p>
    </button>
    <div class="flex items-center gap-3 w-fit">
      <button variant="bordered" ios:hover-effect="lift">Lift</button>
      <button variant="bordered" ios:hover-effect="highlight">Highlight</button>
      <button variant="bordered" ios:hover-effect={false}>No effect</button>
    </div>
  </div>
</div>
```

## Gesture composition

| Attribute     | Type                                                   | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ios:gesture` | `{ priority?: "normal" \| "high" \| "simultaneous"; }` | This sets how the gestures on this element share a touch with the gestures on the elements inside it: `priority` is `normal`, so an element inside wins; `high`, so this element wins; or `simultaneous`, so both get the touch. Without a `priority`, taps are `normal`, while drags, pinches, and rotations are `simultaneous`.                                                                                                                                                                                                          |
| `touchaction` | `"none" \| "pan-x" \| "pan-y"`                         | Sets which scrolling and system swipes can still begin when a touch starts on the element, like CSS `touch-action`. With `none`, the scroll views around the element and the swipe back to the previous screen cannot take the touch, so its pointer events go to `onpointerup`. `pan-y` lets only vertical scroll views take it, which suits a card you drag sideways, and `pan-x` lets only horizontal scroll views and the swipe back take it. You can set it with the Tailwind classes `touch-none`, `touch-pan-x`, and `touch-pan-y`. |

```svelte
<script lang="ts">
  import { longpress } from "@sveltenative/core/gestures";

  let taps = $state(0);
  let presses = $state(0);
  let knob = $state(0);
  let knobStart: number | null = null;
  let scrolled = $state(0);
  let lifted = $state(false);
  let drags = $state(0);
  let lift = $state({ x: 0, y: 0 });
  let liftStart: { x: number; y: number } | null = null;
  const priorities = ["normal", "high", "simultaneous"] as const;
  let priority: (typeof priorities)[number] = $state("normal");
  let outer = $state(0);
  let inner = $state(0);
</script>

<div class="overflow-y-auto">
  <div class="flex flex-col items-start gap-4 w-full p-4">
    <p font="headline">Tap or hold</p>
    <p
      testid="conflict-card"
      padding
      background="mint"
      color="black"
      radius={8}
      onclick={() => (taps += 1)}
      {@attach longpress(() => (presses += 1), { duration: 250 })}
    >
      Tap or hold the card
    </p>
    <p testid="conflict-result" font="caption" color="secondary">
      Taps: {taps}, long presses: {presses}
    </p>
    <p font="headline">Drag inside a scroll view</p>
    <div
      class="overflow-x-auto self-stretch"
      onscroll={({ detail: scroll }) => (scrolled = Math.round(scroll.x))}
    >
      <div class="flex items-center gap-2 w-fit p-4">
        <div
          class="size-14 rounded-full"
          testid="knob"
          touchaction="none"
          aria-label="Knob"
          background="blue"
          onpointerdown={(event) => (knobStart = event.clientX)}
          onpointermove={(event) => {
            if (knobStart != null) knob = Math.round(event.clientX - knobStart);
          }}
          onpointerup={() => (knobStart = null)}
        ></div>
        {#each Array.from({ length: 10 }, (_, index) => index + 1) as item (item)}
          <p padding background="quaternarySystemFill" radius={8}>{item}</p>
        {/each}
      </div>
    </div>
    <p testid="knob-result" font="caption" color="secondary">
      Knob distance: {knob}, scroll distance: {scrolled}
    </p>
    <p font="headline">A tap inside a tap</p>
    <select
      class="w-full"
      value={priority}
      variant="segmented"
      onchange={(event) =>
        (priority =
          priorities.find((name) => name === event.currentTarget.value) ??
          priority)}
    >
      <option value="normal">Normal</option>
      <option value="high">High</option>
      <option value="simultaneous">Simultaneous</option>
    </select>
    <div
      class="flex flex-col items-center gap-0.5 w-fit p-4"
      background="mint"
      color="black"
      radius={8}
      ios:gesture={{ priority }}
      onclick={() => (outer += 1)}
    >
      <p
        testid="inner-card"
        padding
        background="yellow"
        color="black"
        radius={8}
        onclick={() => (inner += 1)}
      >
        Tap the inner card
      </p>
    </div>
    <p testid="nested-result" font="caption" color="secondary">
      Outer taps: {outer}, inner taps: {inner}
    </p>
    <p font="headline">Hold, then drag</p>
    <p
      testid="lift-card"
      padding
      background={lifted ? "orange" : "yellow"}
      color="black"
      radius={8}
      offset={lift}
      {@attach longpress(() => (lifted = true))}
      onpointerdown={(event) =>
        (liftStart = { x: event.clientX, y: event.clientY })}
      onpointermove={(event) => {
        if (liftStart == null || !lifted) return;
        drags += 1;
        lift = {
          x: event.clientX - liftStart.x,
          y: event.clientY - liftStart.y,
        };
      }}
      onpointerup={() => {
        if (lifted) drags += 1;
        liftStart = null;
        lifted = false;
        lift = { x: 0, y: 0 };
      }}
      onpointercancel={() => {
        liftStart = null;
        lifted = false;
        lift = { x: 0, y: 0 };
      }}
    >
      Hold, then drag
    </p>
    <p testid="lift-result" font="caption" color="secondary">
      Picked up: {lifted ? "yes" : "no"}, drag events: {drags}
    </p>
  </div>
</div>
```

## Drag and drop

| Attribute     | Type                           | Description                                                                                                                                                                                                                                                                                                                                                                       |
| ------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `draggable`   | `boolean \| "true" \| "false"` | Set `true` to turn dragging on, which lets the user touch and hold the element and drag it onto another element, the way it works on the web. `ondragstart` puts the data to carry in `event.dataTransfer`, and other apps also accept data in `text/plain` as dropped text. If you want to show something other than the element under the finger, add an `sn-drag-image` child. |
| `slot`        | `string`                       | Places the element in a named part of its parent, not among its children, such as `preview` inside an `sn-context-menu`.                                                                                                                                                                                                                                                          |
| `ondragstart` | `EventHandler<DragEvent>`      | Runs when the user starts dragging the element, which needs `draggable`, so you can put the data to carry in `event.dataTransfer` with `setData(format, data)` (calling `preventDefault()` here sends the drag with no data).                                                                                                                                                     |
| `ondragenter` | `EventHandler<DragEvent>`      | Runs when a drag moves onto the element, so the element can highlight itself, and the element takes drops while it has `ondrop`, `ondragenter`, `ondragover`, or `ondragleave`.                                                                                                                                                                                                   |
| `ondragover`  | `EventHandler<DragEvent>`      | Runs when a drag moves over the element, right after `ondragenter`, and a drop is allowed without calling `preventDefault()` here, so web code that calls it still works.                                                                                                                                                                                                         |
| `ondragleave` | `EventHandler<DragEvent>`      | Runs when a drag leaves the element or drops on it.                                                                                                                                                                                                                                                                                                                               |
| `ondrop`      | `EventHandler<DragEvent>`      | Runs when the user drops on the element, with the dropped data in `event.dataTransfer`, where `getData(format)` returns the first item's data in that format and `items` lists every item's data, and with the drop position in `offsetX` and `offsetY`. Text and links from other apps arrive as `text/plain` (links also as `text/uri-list`).                                   |

```svelte
<script lang="ts">
  const fruits = [
    { name: "Apple", color: "#b91c1c" },
    { name: "Pear", color: "#15803d" },
    { name: "Plum", color: "#7e22ce" },
  ] as const;
  const basket: Array<string> = $state([]);
  let isTargeted = $state(false);
  let highlights = $state(0);

  function drop(event: DragEvent): void {
    const name = event.dataTransfer?.getData("text/plain") ?? "";
    if (name !== "") basket.push(name);
  }
</script>

<div class="flex flex-col items-start gap-4 w-full p-4">
  <p font="headline">Drag a fruit into the basket</p>
  <div class="flex flex-wrap gap-2 self-stretch">
    {#each fruits as fruit (fruit.name)}
      <p
        testid={`fruit-${fruit.name}`}
        padding
        color="white"
        background={fruit.color}
        radius={8}
        draggable="true"
        ondragstart={(event) => {
          event.dataTransfer?.setData(
            "application/json",
            JSON.stringify(fruit),
          );
          event.dataTransfer?.setData("text/plain", fruit.name);
        }}
      >
        {fruit.name}
      </p>
    {/each}
    <p
      testid="fruit-word"
      padding
      background="secondarySystemBackground"
      radius={8}
      draggable="true"
      ondragstart={(event) =>
        event.dataTransfer?.setData("text/plain", "Banana")}
    >
      Banana
    </p>
  </div>
  <div
    class="flex flex-col items-center justify-center gap-2 self-stretch box-content p-4"
    minheight={120}
    background={isTargeted ? "mint" : "secondarySystemBackground"}
    radius={12}
    ondragenter={() => {
      isTargeted = true;
      highlights += 1;
    }}
    ondragover={(event) => event.preventDefault()}
    ondragleave={() => (isTargeted = false)}
    ondrop={drop}
  >
    <sn-icon name="sf:basket" font="largeTitle" color="secondary" />
    <p testid="basket-contents" ios:fixed-size="vertical">
      {basket.length === 0 ? "The basket is empty" : basket.join(", ")}
    </p>
    <sn-context-menu>
      <button role="destructive" onclick={() => basket.splice(0)}>
        <sn-label title="Empty the basket" icon="sf:trash" />
      </button>
      <div class="flex flex-col items-center gap-2 w-fit p-6" slot="preview">
        <sn-icon name="sf:basket.fill" font="largeTitle" color="accent" />
        <p font="headline">{basket.length} in the basket</p>
      </div>
    </sn-context-menu>
  </div>
  <p testid="basket-highlights" font="caption" color="secondary">
    Highlights: {highlights}
  </p>
</div>
```

## Hardware keyboards

| Attribute          | Type                                 | Description                                                                                                                                                                                                                                                                                                                                                   |
| ------------------ | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `focusable`        | `boolean`                            | Lets the element take focus from a hardware keyboard, so `onkeydown`, `focused`, `onfocus`, and `onblur` work on it. Fields can always take focus.                                                                                                                                                                                                            |
| `focused`          | `boolean`                            | Whether the field, or an element with `focusable`, has keyboard focus.                                                                                                                                                                                                                                                                                        |
| `bind:focused`     | `boolean`                            | Keeps your state in sync with `focused`, in both directions.                                                                                                                                                                                                                                                                                                  |
| `onfocus`          | `(event: CustomEvent<null>) => void` | Runs when the field, or an element with `focusable`, gains keyboard focus.                                                                                                                                                                                                                                                                                    |
| `onblur`           | `(event: CustomEvent<null>) => void` | Runs when the field, or an element with `focusable`, loses keyboard focus.                                                                                                                                                                                                                                                                                    |
| `onkeydown`        | `EventHandler<KeyboardEvent>`        | Runs when the user presses a key on a hardware keyboard while this element or an element inside it has focus, and again while the key repeats, with `key` as the DOM key name (such as `ArrowLeft` or `Enter`), and `repeat` is `true` while it repeats. Calling `preventDefault()` handles the key, which keeps the elements around this one from seeing it. |
| `keys`             | `Array<KeyName>`                     | The keys that `onkeydown` handles, such as `["left", "right"]` or `["a"]`. These keys stop at this element, so nothing around it sees them. Without `keys`, `onkeydown` sees every key and still passes each one on.                                                                                                                                          |
| `onsubmit`         | `(event: CustomEvent<null>) => void` | Runs when the user presses Return in a text field inside the element, like `onsubmit` on the field itself.                                                                                                                                                                                                                                                    |
| `ios:submit-scope` | `boolean`                            | Stops Return in the text fields inside this element from running `onsubmit` on elements around it. The fields' own `onsubmit`, and this element's, still run.                                                                                                                                                                                                 |

```svelte
<script lang="ts">
  let saves = $state(0);
  let closes = $state(0);
  let position = $state(0);
  let lastKey = $state("none");
  let trackFocused = $state(false);
  let name = $state("");
  let naming = $state(false);
  let saved = $state("nothing");
  let query = $state("");
  let searches = $state(0);
</script>

<div class="overflow-y-auto">
  <div class="flex flex-col items-start gap-4 w-full p-4">
    <p font="headline">Shortcuts</p>
    <div class="flex items-center gap-3 w-fit">
      <button variant="bordered" shortcut="cmd+s" onclick={() => (saves += 1)}
        >Save</button
      >
      <button variant="bordered" shortcut="cancel" onclick={() => (closes += 1)}
        >Close</button
      >
    </div>
    <p testid="shortcut-result" font="caption" color="secondary">
      Saves: {saves}, closes: {closes}
    </p>
    <p font="headline">Key presses</p>
    <div
      class="flex items-center gap-2 w-fit p-4"
      testid="track"
      focusable
      focused={trackFocused}
      onfocus={() => (trackFocused = true)}
      onblur={() => (trackFocused = false)}
      keys={["left", "right"]}
      onkeydown={(event) => {
        position += event.key === "ArrowRight" ? 1 : -1;
        lastKey = [
          ...(event.metaKey ? ["cmd"] : []),
          ...(event.shiftKey ? ["shift"] : []),
          ...(event.altKey ? ["option"] : []),
          ...(event.ctrlKey ? ["ctrl"] : []),
          event.key,
        ].join("+");
      }}
      background={trackFocused ? "mint" : "quaternarySystemFill"}
      radius={8}
    >
      <p>Press ← or → to move: {position}</p>
    </div>
    <button variant="bordered" onclick={() => (trackFocused = true)}
      >Focus the track</button
    >
    <p testid="keypress-result" font="caption" color="secondary">
      Position: {position}, last key: {lastKey}
    </p>
    <p font="headline">Submitting a form</p>
    <div
      class="flex flex-col items-center gap-2 self-stretch"
      onsubmit={() => (saved = name)}
    >
      <input
        class="w-full"
        testid="name-field"
        placeholder="Name"
        bind:value={name}
        bind:focused={naming}
      />
      {#if naming}
        <p font="caption" color="secondary">Press Return to save the name.</p>
      {/if}
      <div
        class="flex flex-col items-center gap-0.5 self-stretch"
        ios:submit-scope
      >
        <input
          class="w-full"
          testid="search-field"
          placeholder="Search"
          bind:value={query}
          onchange={() => (searches += 1)}
        />
      </div>
    </div>
    <p testid="submit-result" font="caption" color="secondary">
      Saved: {saved}, searches: {searches}
    </p>
  </div>
</div>
```

## Focus across fields

| Attribute    | Type                       | Description                                                                                                                                                                 |
| ------------ | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `focus`      | `string \| number \| null` | The `focusid` of the field inside this element that has keyboard focus, or `null` when none does. Set it to move focus to that field, or to `null` to dismiss the keyboard. |
| `bind:focus` | `string \| number \| null` | Keeps your state in sync with `focus`, in both directions.                                                                                                                  |
| `focusid`    | `string \| number`         | The value that the `focus` of the element around this one takes while this field, or an element with `focusable`, has keyboard focus.                                       |

```svelte
<script lang="ts">
  let field: string | number | null = $state(null);
  let email = $state("");
  let password = $state("");
  let filter = $state("");
  let moves = $state(0);
  let last = $state("none");
</script>

<div class="overflow-y-auto">
  <div class="flex flex-col items-start gap-4 w-full p-4">
    <p font="headline">Sign up</p>
    <div
      class="flex flex-col items-center gap-2 self-stretch"
      bind:focus={field}
    >
      <input
        class="w-full"
        testid="email-field"
        focusid="email"
        placeholder="Email"
        bind:value={email}
        onchange={() => (field = "password")}
      />
      <input
        class="w-full"
        type="password"
        testid="password-field"
        focusid="password"
        placeholder="Password"
        bind:value={password}
      />
    </div>
    <div class="flex items-center gap-3 w-fit">
      <button variant="bordered" onclick={() => (field = "email")}
        >Edit email</button
      >
      <button variant="bordered" onclick={() => (field = null)}>Done</button>
    </div>
    <p testid="focus-result" font="caption" color="secondary">
      Focused: {field ?? "none"}
    </p>
    <p font="headline">Following focus</p>
    <div
      class="self-stretch"
      focus={null}
      onfocusin={(event) => {
        moves += 1;
        last = event.target.getAttribute("focusid") ?? "none";
      }}
      onfocusout={() => {
        moves += 1;
        last = "none";
      }}
    >
      <input
        testid="filter-field"
        focusid={1}
        placeholder="Filter"
        bind:value={filter}
      />
    </div>
    <p testid="follow-result" font="caption" color="secondary">
      Focus changes: {moves}, last: {last}
    </p>
  </div>
</div>
```

## Size and visibility

| Attribute                 | Type                                                  | Description                                                                                                                                                                                                                                                                                                |
| ------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `onresize`                | `(event: CustomEvent<Size>) => void`                  | Runs with the element's `{ width, height }` in points when it first appears and whenever its size changes.                                                                                                                                                                                                 |
| `onreservedregionschange` | `(event: CustomEvent<Array<ReservedRegion>>) => void` | Called with the reserved regions that overlap the element, such as an iPhone Duo's fold or the Dynamic Island, when the element first appears and whenever they change. Frames are in the element's coordinates, and inactive regions come with `active: false`. Before iOS 27.1 the list is always empty. |

```svelte
<script lang="ts">
  import { SvelteSet } from "svelte/reactivity";
  import type { ReservedRegion } from "@sveltenative/core";
  import { env } from "@sveltenative/core/env";

  const rows = Array.from({ length: 40 }, (_, index) => index + 1);
  let width = $state(0);
  let city = $state<string | number>("Paris");
  let status = $state("");
  const onScreen = new SvelteSet<Element>();
  const visible = $derived(onScreen.size);
  const rowObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) onScreen.add(entry.target);
      else onScreen.delete(entry.target);
    }
  });
  let regions = $state<Array<ReservedRegion>>();

  function describe(found: ReadonlyArray<ReservedRegion>): string {
    if (found.length === 0) return "none";
    return found
      .map(
        (region) =>
          `${region.kind}${region.active ? "" : " (inactive)"} at ${Math.round(region.x)}, ${Math.round(region.y)}, ${Math.round(region.width)}×${Math.round(region.height)}`,
      )
      .join("; ");
  }

  async function load(place: string | number, signal: AbortSignal) {
    status = "Loading…";
    await new Promise((resolve) => setTimeout(resolve, 500));
    if (!signal.aborted) status = `Loaded the weather for ${place}`;
  }
</script>

<div
  class="flex flex-col items-center gap-4 w-full p-4"
  onresize={({ detail: size }) => (width = Math.round(size.width))}
  onreservedregionschange={({ detail: found }) => (regions = found)}
>
  <p>This stack is {width} points wide.</p>
  <select
    class="w-full"
    value={city}
    variant="segmented"
    onchange={(event) => (city = event.currentTarget.value)}
  >
    <option value="Paris">Paris</option>
    <option value="Tokyo">Tokyo</option>
  </select>
  <p
    {@attach () => {
      const controller = new AbortController();
      void load(city, controller.signal);
      return () => controller.abort();
    }}
  >
    {status}
  </p>
  <div
    testid="lifecycle-rows"
    class="flex h-30 flex-col gap-2 self-stretch overflow-y-auto"
  >
    {#each rows as row (row)}
      <p
        {@attach (row) => {
          rowObserver.observe(row);
          return () => rowObserver.unobserve(row);
        }}
      >
        Row {row}
      </p>
    {/each}
  </div>
  <p testid="rows-on-screen" color="secondary">{visible} rows on screen</p>
  <p testid="root-regions">
    Screen, {Math.round(env.viewportWidth)}×{Math.round(env.viewportHeight)}: {describe(
      env.reservedRegions,
    )}
  </p>
  <p testid="stack-regions">
    This stack: {regions == null ? "waiting" : describe(regions)}
  </p>
</div>
```

## Accessibility

| Attribute                      | Type                                    | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------ | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `aria-label`                   | `string`                                | The label that VoiceOver reads for the element in place of its own label, which on a box or stack without a `role` also groups the children under that label.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `aria-valuetext`               | `string`                                | The value that VoiceOver reads for the element, such as a rating.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `aria-valuenow`                | `number`                                | The current value of a `role="slider"` element, which VoiceOver reads unless `aria-valuetext` is set.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `aria-valuemin`                | `number`                                | The lowest value of a `role="slider"` element.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `aria-valuemax`                | `number`                                | The highest value of a `role="slider"` element.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `aria-description`             | `string`                                | A description that VoiceOver reads after the label, such as what happens when the user activates the element.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `ios:input-labels`             | `Array<string>`                         | The names that Voice Control accepts for the element, in addition to its label.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `role`                         | `AriaRole`                              | What the element is to VoiceOver: `button`, `link`, `img`, `heading`, `searchbox`, a toggle as `switch` or `checkbox`, `slider`, or `group`. A role replaces the traits that the element has by default, such as an icon's image trait. On a box or stack, `group`, `button`, `link`, `checkbox`, and `switch` merge the children into one element that reads their labels together, and `img` reads only the element's `aria-label`. A `slider` reads as one element whose value is its `aria-valuetext` or `aria-valuenow`, and VoiceOver's swipe up and down reach its `onkeydown` as `ArrowUp` and `ArrowDown`. |
| `aria-level`                   | `1 \| 2 \| 3 \| 4 \| 5 \| 6`            | The level of a `role="heading"` element, from `1` to `6`. Without it, the heading has no level.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `aria-selected`                | `AriaBoolean`                           | Whether the element is selected, such as the current choice in a group of buttons.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `aria-pressed`                 | `AriaBoolean \| "mixed"`                | Makes the element a toggle button, which VoiceOver reads as selected while it's pressed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `aria-checked`                 | `AriaBoolean \| "mixed"`                | Whether a `checkbox` or `switch` is checked, which VoiceOver reads as selected.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `aria-modal`                   | `AriaBoolean`                           | Marks the element as modal, so VoiceOver ignores the elements beside it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `ios:traits`                   | `NativeTrait \| Array<NativeTrait>`     | Adds accessibility traits that no ARIA role or state covers, such as `startsMediaSession` or `keyboardKey`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `aria-hidden`                  | `AriaBoolean`                           | Hides the element from assistive technologies when `true`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `ona11yactivate`               | `(event: CustomEvent<null>) => void`    | Runs when VoiceOver activates the element by default, such as with a double tap.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `ona11yescape`                 | `(event: CustomEvent<null>) => void`    | Runs when the VoiceOver escape gesture is used on the element.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `ona11ymagictap`               | `(event: CustomEvent<null>) => void`    | Runs when the VoiceOver magic tap gesture is used on the element.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `ios:accessibility-focused`    | `boolean`                               | Whether VoiceOver focus is on the element, which you can move there by setting this to `true`, for example to the first result after a search.                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `onaccessibilityfocusedchange` | `(event: CustomEvent<boolean>) => void` | Runs when VoiceOver focus moves onto the element or off it, with whether the element has VoiceOver focus now.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `ios:rotor`                    | `string \| Array<string>`               | The custom VoiceOver rotors this element appears in, which VoiceOver offers on the screen that holds its elements, listing them in order, each read by its `aria-label` or its text.                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `ios:linked-group`             | `string`                                | Links this element with the other elements that have the same value, so that VoiceOver users can move between them even when they sit apart on screen.                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `testid`                       | `string`                                | The accessibility identifier for UI tests, which also applies to the children of a box or stack, unless an `aria-label` or a `role` groups them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

```svelte
<script lang="ts">
  let rating = $state(3);
  let favorite = $state(false);
  let playing = $state(false);
  let shared = $state(false);
  let isTitleFocused = $state(true);
  let isSummaryFocused = $state(false);
  let remember = $state(false);
  let size = $state("M");
  let showsCard = $state(false);

  function adjust(event: KeyboardEvent): void {
    const step = { ArrowUp: 1, ArrowDown: -1 }[event.key] ?? 0;
    rating = Math.min(5, Math.max(1, rating + step));
  }
</script>

<div
  class="flex flex-col items-start gap-4 w-full p-4"
  ona11ymagictap={() => (playing = !playing)}
  ona11yescape={() => (favorite = false)}
>
  <div
    class="flex flex-col items-center gap-0.5 w-fit"
    ios:accessibility-focused={isTitleFocused}
    onaccessibilityfocusedchange={({ detail: focused }) =>
      (isTitleFocused = focused)}
  >
    <p font="title2" weight="bold" role="heading" aria-level={1}>
      Accessibility
    </p>
  </div>
  <div
    class="flex items-center gap-2 w-fit"
    testid="rating"
    font="title"
    role="slider"
    aria-label="Rating"
    aria-valuenow={rating}
    aria-valuemin={1}
    aria-valuemax={5}
    aria-valuetext="{rating} of 5 stars"
    onkeydown={adjust}
  >
    {#each [1, 2, 3, 4, 5] as star (star)}
      <button variant="plain" onclick={() => (rating = star)}>
        <sn-icon
          name={star <= rating ? "sf:star.fill" : "sf:star"}
          color="yellow"
        />
      </button>
    {/each}
  </div>
  <div
    class="flex items-center gap-2 w-fit"
    testid="favorite"
    aria-description="Adds the article to your favorites"
    ios:input-labels={["Favorite", "Heart"]}
    role="button"
    aria-pressed={favorite}
    ona11yactivate={() => (favorite = !favorite)}
    onclick={() => (favorite = !favorite)}
  >
    <sn-icon name={favorite ? "sf:heart.fill" : "sf:heart"} color="pink" />
    <p>Favorite</p>
    <sn-actions>
      <button onclick={() => (shared = true)}>Share</button>
    </sn-actions>
  </div>
  <div
    class="flex items-center gap-2 w-fit"
    testid="remember"
    role="checkbox"
    aria-checked={remember}
    onclick={() => (remember = !remember)}
  >
    <sn-icon name={remember ? "sf:checkmark.square.fill" : "sf:square"} />
    <p>Remember me</p>
  </div>
  <div class="flex items-center gap-2 w-fit">
    {#each ["S", "M", "L"] as choice (choice)}
      <button
        variant="bordered"
        aria-selected={choice === size}
        onclick={() => (size = choice)}
      >
        {choice}
      </button>
    {/each}
  </div>
  <button variant="bordered" onclick={() => (showsCard = true)}>
    Show a modal card
  </button>
  {#if showsCard}
    <div
      class="flex flex-col items-center gap-0.5 w-fit p-4"
      testid="modal-card"
      aria-modal="true"
      background="secondarySystemBackground"
    >
      <p>VoiceOver stays inside this card until you close it.</p>
      <button onclick={() => (showsCard = false)}>Close</button>
    </div>
  {/if}
  <p style="reading-order: -1">VoiceOver reads this line first.</p>
  <sn-icon name="sf:sparkles" aria-hidden="true" />
  <button variant="bordered" onclick={() => (isSummaryFocused = true)}>
    Read the summary
  </button>
  <p
    testid="summary"
    ios:accessibility-focused={isSummaryFocused}
    onaccessibilityfocusedchange={({ detail: focused }) =>
      (isSummaryFocused = focused)}
  >
    3 items, $12.50 in total
  </p>
  <button
    variant="bordered"
    ios:traits="startsMediaSession"
    onclick={() => (playing = !playing)}
  >
    {playing ? "Pause" : "Play"}
  </button>
  <p color="secondary">
    {playing ? "Playing" : "Paused"}{shared ? ", shared" : ""}
  </p>
  <div class="flex flex-col items-center gap-1 w-fit">
    <p ios:rotor="Warnings" color="light-dark(#c2410c, #fb923c)">
      Battery is low
    </p>
    <p>Backup finished</p>
    <p
      ios:rotor="Warnings"
      aria-label="Storage almost full"
      color="light-dark(#c2410c, #fb923c)"
    >
      Storage: 95%
    </p>
  </div>
  <div class="flex items-center gap-6 w-full">
    <p ios:linked-group="total" weight="semibold">Total</p>
    <div class="flex-1"></div>
    <p testid="total-amount" ios:linked-group="total">$12.50</p>
  </div>
</div>
```

## List rows

| Attribute                | Type               | Description                                                                                                                  |
| ------------------------ | ------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `tag`                    | `string \| number` | Identifies a list row for selection, as a string or a number. `onselectionchange` receives this tag.                         |
| `ios:row-insets`         | `Insets`           | The insets of a list row: a number, or `{ top, leading, bottom, trailing }`, with `horizontal` and `vertical` as shorthands. |
| `ios:row-separator`      | `BarVisibility`    | Shows or hides the separator below a list row: `visible`, `hidden`, or `automatic`, or a boolean.                            |
| `ios:row-separator-tint` | `Color`            | The color of a list row's separator.                                                                                         |
| `ios:row-background`     | `ShapeStyle`       | The background style of a list row.                                                                                          |
| `ios:delete-disabled`    | `boolean`          | Keeps the user from deleting the row with a swipe or in edit mode.                                                           |
| `ios:move-disabled`      | `boolean`          | Keeps the user from moving the row in edit mode.                                                                             |
| `ios:selection-disabled` | `boolean`          | Keeps the user from selecting the row in a list that has a `selection`. The row still shows and takes taps.                  |

```svelte
<script lang="ts">
  import { move } from "@sveltenative/core";

  let rows = $state(["Pinned", "Second", "Third", "Fourth"]);
  let selected = $state<string | number | null>(null);
</script>

<sn-list
  selection={selected}
  onselectionchange={({ detail: tag }) => (selected = tag)}
  ondelete={({ detail: indices }) =>
    (rows = rows.filter((_, index) => !indices.includes(index)))}
  onmove={({ detail: { from, to } }) => move(rows, from, to)}
>
  {#each rows as row (row)}
    <p
      tag={row}
      ios:delete-disabled={row === "Pinned"}
      ios:selection-disabled={row === "Pinned"}
      ios:move-disabled={row === "Pinned"}
      ios:row-background={row === "Pinned" ? "#FFCC0033" : undefined}
      ios:row-separator-tint="orange"
    >
      {row}
    </p>
  {/each}
  <p
    testid="selected"
    color="secondary"
    ios:row-insets={{ vertical: 16, horizontal: 32 }}
    ios:row-separator="hidden"
    ios:delete-disabled
    ios:move-disabled
  >
    Selected: {selected ?? "nothing"}
  </p>
</sn-list>
```

## Environment and feedback

| Attribute                       | Type                                                                   | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lang`                          | `string`                                                               | The locale of the element and everything inside it, such as `ar` or `en-US`. SwiftUI uses it to format dates and numbers, and text inside the element is shaped for that language, so that Turkish `f` and dotted `i` stay apart. Without `lang`, text is shaped for the app's preferred localization, as SwiftUI shapes a string literal. An empty `lang=""` shapes text without a language, as SwiftUI shapes `Text(verbatim:)` and text from a `String` variable, so the font can join `f` and `i` into a ligature. |
| `dir`                           | `"ltr" \| "rtl"`                                                       | The layout direction of the element and everything inside it: `ltr` or `rtl`.                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `ios:dynamic-type-size`         | `DynamicTypeSize \| { min?: DynamicTypeSize; max?: DynamicTypeSize; }` | Pins the Dynamic Type size, such as `xLarge`, or keeps it within `{ min, max }`. _iOS-specific._                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `colorscheme`                   | `"light" \| "dark"`                                                    | Forces `light` or `dark` mode on the element and everything inside it.                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `ios:preferred-color-scheme`    | `"light" \| "dark"`                                                    | Asks the window, sheet, or popover that contains the element to use `light` or `dark` mode.                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `ios:redacted`                  | `boolean \| RedactionReason \| Array<RedactionReason>`                 | Draws the text and images inside the element as gray placeholder shapes, like SwiftUI's `redacted(reason:)`, for a loading skeleton. A bare attribute or `placeholder` hides everything except elements with `ios:unredacted` or `ios:privacy-sensitive`. `privacy` hides only `ios:privacy-sensitive` elements. Pass a list to combine reasons, or `false` to turn it off.                                                                                                                                            |
| `ios:unredacted`                | `boolean`                                                              | Shows the element normally inside a `ios:redacted` element.                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `ios:privacy-sensitive`         | `boolean`                                                              | Marks the element as private, like SwiftUI's `privacySensitive`. Only `redacted="privacy"` hides it, and a `placeholder` redaction leaves it visible.                                                                                                                                                                                                                                                                                                                                                                  |
| `ios:labels-hidden`             | `boolean`                                                              | Hides the built-in labels of the toggles, pickers, sliders, steppers, and date pickers inside the element, like SwiftUI's `labelsHidden`, so you can put your own label next to the control. VoiceOver still reads the hidden label. Set it to `false` on an element inside to show the labels there again.                                                                                                                                                                                                            |
| `disabled`                      | `boolean`                                                              | Disables every control inside the element.                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `ios:sensory-feedback`          | `SensoryFeedback`                                                      | The haptic feedback to play each time `ios:feedback-trigger` changes: a name such as `success` or `impact`, or an object describing an impact. _iOS-specific._                                                                                                                                                                                                                                                                                                                                                         |
| `ios:feedback-trigger`          | `unknown`                                                              | The value to watch for `ios:sensory-feedback`. Feedback plays each time it changes. _iOS-specific._                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `ios:scroll-dismisses-keyboard` | `"automatic" \| "immediately" \| "interactively" \| "never"`           | Whether scrolling hides the keyboard: `automatic`, `immediately`, `interactively`, or `never`. _iOS-specific._                                                                                                                                                                                                                                                                                                                                                                                                         |

```svelte
<script lang="ts">
  let taps = $state(0);
  let locked = $state(true);
  let darkSheet = $state(false);
  let note = $state("");
  let loading = $state(true);
  let hidden = $state(true);
  let wifi = $state(true);
  let guests = $state(2);
</script>

<div class="overflow-y-auto" ios:scroll-dismisses-keyboard="interactively">
  <div class="flex flex-col items-center gap-4 w-full p-4">
    <label class="w-full">
      <p>Japanese dates</p>
      <input type="date" value="2026-03-14" lang="ja-JP" />
    </label>
    <div class="flex items-center gap-2 w-fit" dir="rtl">
      <p>1</p>
      <p>2</p>
      <p>3</p>
    </div>
    <p testid="pinned-size" ios:dynamic-type-size="xxxLarge">
      Extra large text
    </p>
    <p testid="capped-size" ios:dynamic-type-size={{ max: "large" }}>
      Never larger than Large
    </p>
    <div
      class="flex flex-col items-center gap-0.5 w-fit p-4"
      colorscheme="dark"
      background="systemBackground"
      radius={12}
    >
      <p>Always dark</p>
    </div>
    <label class="w-full"
      ><input
        type="checkbox"
        checked={locked}
        onchange={(event) => (locked = event.currentTarget.checked)}
      />Lock</label
    >
    <div class="flex flex-col items-center gap-0.5 w-fit" disabled={locked}>
      <button
        variant="bordered"
        ios:sensory-feedback="success"
        ios:feedback-trigger={taps}
        onclick={() => taps++}
      >
        Tap for a haptic ({taps})
      </button>
    </div>
    <input
      class="w-full"
      testid="note-field"
      placeholder="Scroll to hide the keyboard"
      value={note}
      oninput={(event) => (note = event.currentTarget.value)}
    />
    <button onclick={() => (darkSheet = true)}>Show a dark sheet</button>
    <div
      class="flex flex-col items-center gap-2.5 self-stretch"
      ios:labels-hidden
    >
      <div class="flex items-center gap-2 self-stretch">
        <p>Wi-Fi</p>
        <div class="flex-1"></div>
        <label
          ><input
            type="checkbox"
            checked={wifi}
            onchange={(event) => (wifi = event.currentTarget.checked)}
          />Wi-Fi</label
        >
      </div>
      <div class="flex items-center gap-2 self-stretch">
        <p>Guests</p>
        <p color="secondary" monospaceddigit>{guests}</p>
        <input
          class="flex-1"
          type="number"
          aria-label="Guests"
          value={guests}
          min={1}
          max={10}
          onchange={(event) =>
            (guests = event.currentTarget.valueAsNumber || 1)}
        />
      </div>
    </div>
    <label class="w-full"
      ><input
        type="checkbox"
        checked={loading}
        onchange={(event) => (loading = event.currentTarget.checked)}
      />Show placeholders</label
    >
    <div
      class="flex flex-col items-start gap-1.5 w-fit"
      ios:redacted={loading ? "placeholder" : false}
      testid="order"
    >
      <p font="headline">Order #1042</p>
      <p color="secondary">Three items, arriving Tuesday</p>
      <p ios:unredacted font="caption" color="secondary">Updated just now</p>
    </div>
    <label class="w-full"
      ><input
        type="checkbox"
        checked={hidden}
        onchange={(event) => (hidden = event.currentTarget.checked)}
      />Hide private details</label
    >
    <div
      class="flex flex-col items-center gap-1.5 self-stretch"
      ios:redacted={hidden ? "privacy" : false}
    >
      <label class="w-full">
        Name on card
        <output><p>Alex Morgan</p></output>
      </label>
      <label class="w-full">
        Card number
        <output><p ios:privacy-sensitive>•••• 4242</p></output>
      </label>
    </div>
  </div>
</div>
<dialog bind:open={darkSheet} detents={["medium"]}>
  <p ios:preferred-color-scheme="dark">This sheet asks for dark mode.</p>
</dialog>
```

## Liquid Glass

| Attribute                         | Type                                                                                                                                                         | Description                                                                                                                                                                                                                                                                   |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ios:glass-effect`                | `boolean \| "regular" \| "clear" \| "identity" \| { variant?: "regular" \| "clear" \| "identity"; tint?: Color; interactive?: boolean; shape?: ClipShape; }` | Draws Liquid Glass behind the element on iOS 26 and later, in a capsule unless a `shape` is set. Earlier versions draw the element without glass. _iOS-specific._                                                                                                             |
| `ios:glass-id`                    | `string \| number`                                                                                                                                           | Identifies a glass shape inside an `ios:glass-effect`, so one shape can morph into another as elements appear and disappear. _iOS-specific._                                                                                                                                  |
| `ios:glass-union`                 | `string \| number`                                                                                                                                           | Groups elements inside an `ios:glass-effect` so that they share one glass shape. _iOS-specific._                                                                                                                                                                              |
| `ios:background-extension-effect` | `boolean`                                                                                                                                                    | Extends the element into the safe area around it on iOS 26 and later, with a mirrored, blurred copy of the element, like SwiftUI's `backgroundExtensionEffect`. Use it on a hero image under a sidebar or a navigation bar. Earlier iOS versions draw the element without it. |

```svelte
<script lang="ts">
  let expanded = $state(false);
</script>

<div class="flex flex-col items-center gap-6 size-full">
  <img
    src="asset:Logo"
    class="w-full"
    fit="fill"
    height={160}
    clipped
    ios:background-extension-effect
    alt="Svelte Native logo"
  />
  <div
    class="flex flex-col items-center gap-0.5 w-fit p-8"
    background={{
      linear: ["teal", "indigo"],
      start: "topLeading",
      end: "bottomTrailing",
    }}
    radius={24}
  >
    <ios:glass-effect spacing={20}>
      <div class="flex items-center gap-5 w-fit">
        <button onclick={() => (expanded = !expanded)}>
          <sn-icon
            name="sf:paintbrush.fill"
            font="title"
            width={56}
            height={56}
            ios:glass-effect={{ interactive: true }}
            ios:glass-id="brush"
          />
        </button>
        {#if expanded}
          <sn-icon
            name="sf:eraser.fill"
            font="title"
            width={56}
            height={56}
            ios:glass-effect
            ios:glass-id="eraser"
          />
          <sn-icon
            name="sf:scissors"
            font="title"
            width={56}
            height={56}
            ios:glass-effect="clear"
            ios:glass-union="tools"
          />
          <sn-icon
            name="sf:ruler"
            font="title"
            width={56}
            height={56}
            ios:glass-effect="clear"
            ios:glass-union="tools"
          />
        {/if}
      </div>
    </ios:glass-effect>
  </div>
</div>
```

## Phases and keyframes

| Attribute   | Type                                                                                                    | Description                                                                                                                                                                                                                                                                                                     |
| ----------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `phases`    | `Array<PhaseStep> \| { steps: Array<PhaseStep>; trigger?: string \| number \| boolean; }`               | Animates the element through a list of steps, like SwiftUI's `phaseAnimator`. An array loops while the element is on screen. `{ steps, trigger }` runs through the steps once each time `trigger` changes, and then rests on the first step. Swift runs the animation, so no JavaScript runs on each frame.     |
| `keyframes` | `{ [Effect in keyof SequenceEffects]?: Array<Keyframe>; } & { trigger?: string \| number \| boolean; }` | Animates each effect along its own track of keyframes, like SwiftUI's `keyframeAnimator`. Each effect, such as `scale` or `x`, takes an array of keyframes. The tracks play once each time `trigger` changes, or loop when there's no `trigger`. Swift runs the animation, so no JavaScript runs on each frame. |

```svelte
<script lang="ts">
  let bounces = $state(0);
  let shakes = $state(0);
</script>

<div class="flex flex-col items-center gap-8 w-fit p-4">
  <button
    testid="bounce-button"
    variant="prominent"
    onclick={() => bounces++}
    phases={{
      steps: [
        {},
        { scale: 1.4, animation: { type: "easeOut", duration: 400 } },
        { scale: 1, animation: { type: "bouncy", duration: 500 } },
      ],
      trigger: bounces,
    }}>Bounce</button
  >
  <div class="flex flex-col items-center gap-3 w-fit">
    <p
      testid="shake-label"
      keyframes={{
        x: [
          { value: -40, duration: 150, curve: "linear" },
          { value: 40, duration: 300, curve: "linear" },
          { value: -20, duration: 200, curve: "linear" },
          { value: 0, duration: 150 },
        ],
        trigger: shakes,
      }}
    >
      Shaken {shakes} times
    </p>
    <button testid="shake-button" variant="bordered" onclick={() => shakes++}
      >Shake</button
    >
  </div>
  <div class="flex items-center gap-2 w-fit">
    <sn-icon
      name="sf:heart.fill"
      color="pink"
      font="title"
      label="Heart"
      phases={[
        { opacity: 0.3, scale: 0.9 },
        { opacity: 1, scale: 1.1, animation: { duration: 700 } },
      ]}
    />
    <p color="secondary">Pulses on its own</p>
  </div>
</div>
```

## Metal shaders

| Attribute    | Type                                                                                                                                                      | Description                                                                                                                                                                                                                                                                               |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ios:shader` | `{ function: string; type?: "color" \| "distortion" \| "layer"; arguments?: Array<ShaderArgument>; maxSampleOffset?: number \| Size; library?: string; }` | Runs a Metal shader on the element, like SwiftUI's `colorEffect`, `distortionEffect`, and `layerEffect`. `function` names a `[[ stitchable ]]` function in the app's Metal library. The JavaScript side only names the function and passes its arguments, and the shader runs on the GPU. |

```svelte
<div class="overflow-y-auto">
  <div class="flex flex-col items-center gap-6 w-full p-4">
    <div class="flex flex-col items-center gap-2 self-stretch">
      <img
        class="w-full"
        testid="duotone-logo"
        src="asset:Logo"
        fit="fit"
        height={120}
        ios:shader={{
          function: "duotone",
          arguments: [{ color: "#1a0a3d" }, { color: "#00ff00" }],
        }}
        alt="Svelte Native logo in duotone"
      />
      <p font="caption" color="secondary">Color shader: duotone</p>
    </div>
    <div class="flex flex-col items-center gap-2 w-fit">
      <p
        font="largeTitle"
        weight="bold"
        padding={{ vertical: 12 }}
        ios:shader={{
          function: "wave",
          type: "distortion",
          arguments: ["time", 6],
          maxSampleOffset: { width: 0, height: 6 },
        }}
      >
        Waving text
      </p>
      <p font="caption" color="secondary">
        Distortion shader: a wave that moves over time
      </p>
    </div>
    <div class="flex flex-col items-center gap-2 self-stretch">
      <img
        class="w-full"
        src="asset:Logo"
        fit="fit"
        height={120}
        ios:shader={{ function: "pixelate", type: "layer", arguments: [8] }}
        alt="Svelte Native logo, pixelated"
      />
      <p font="caption" color="secondary">Layer shader: pixelate</p>
    </div>
  </div>
</div>
```

## Popover tips

| Attribute         | Type                                   | Description                                                                              |
| ----------------- | -------------------------------------- | ---------------------------------------------------------------------------------------- |
| `ios:popover-tip` | `Tip \| null`                          | A TipKit tip shown in a popover that points at the element, like SwiftUI's `popoverTip`. |
| `ontipaction`     | `(event: CustomEvent<string>) => void` | Runs when the user taps one of the tip's `actions`, with that action's `id`.             |

```svelte
<script lang="ts">
  let action = $state("none");
</script>

<div class="flex flex-col items-center gap-4 w-fit p-4">
  <button
    variant="bordered"
    ios:popover-tip={{
      id: "catalog-share",
      title: "Share a page",
      message: "Send this page to a friend.",
      icon: "sf:square.and.arrow.up",
      actions: [{ id: "later", title: "Maybe later" }],
    }}
    ontipaction={({ detail: id }) => (action = id)}
  >
    <sn-label title="Share" icon="sf:square.and.arrow.up"></sn-label>
  </button>
  <p testid="popover-tip-action" font="footnote" color="secondary">
    Action: {action}
  </p>
</div>
```

## Toolbar roles and customization

| Attribute          | Type                                                        | Description                                                                                                                                                                                   |
| ------------------ | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ios:toolbar-role` | `"automatic" \| "navigationStack" \| "browser" \| "editor"` | The role of the toolbar in the screen that contains this element: `automatic`, `navigationStack`, `browser`, or `editor`. On iPad, `browser` and `editor` move the title to the leading edge. |
| `id`               | `string \| number`                                          | Identifies the element as an item of an `sn-toolbar` with a `customizationid`, so the user's customization stays with it.                                                                     |

```svelte
<script lang="ts">
  let count = $state(0);
  let style = $state("Plain");
</script>

<div class="flex flex-col items-center gap-2 w-fit" ios:toolbar-role="editor">
  <p font="largeTitle" weight="bold">{count}</p>
  <p testid="text-style">Style: {style}</p>
  <sn-toolbar visibilitypriority="high">
    <button onclick={() => count++}>
      <sn-icon name="sf:plus" label="Add one"></sn-icon>
    </button>
  </sn-toolbar>
  <sn-toolbar placement="secondaryAction" customizationid="catalog-formatting">
    <button id="bold" onclick={() => (style = "Bold")}>
      <sn-label title="Bold" icon="sf:bold"></sn-label>
    </button>
    <button id="italic" onclick={() => (style = "Italic")}>
      <sn-label title="Italic" icon="sf:italic"></sn-label>
    </button>
    <button id="underline" onclick={() => (style = "Underline")}>
      <sn-label title="Underline" icon="sf:underline"></sn-label>
    </button>
  </sn-toolbar>
</div>
```

## Search suggestions

| Attribute        | Type     | Description                                                                                    |
| ---------------- | -------- | ---------------------------------------------------------------------------------------------- |
| `ios:completion` | `string` | The text that fills the search field when the user taps this suggestion inside an `sn-search`. |

```svelte
<script lang="ts">
  const cities = ["Amsterdam", "Berlin", "Chicago", "Lisbon", "Tokyo"];
  let query = $state("");
  const suggestions = $derived(
    query === ""
      ? []
      : cities.filter((city) =>
          city.toLowerCase().startsWith(query.toLowerCase()),
        ),
  );
</script>

<sn-list>
  <p color="secondary">Type a letter to see suggestions.</p>
</sn-list>
<sn-search
  value={query}
  oninput={({ detail: value }) => (query = value)}
  prompt="Cities"
>
  {#each suggestions as city (city)}
    <sn-label title={city} icon="sf:building.2" ios:completion={city} />
  {/each}
</sn-search>
```

## CSS

| Attribute | Type     | Description                                                                                                                                                                                                                                                                                                                                                          |
| --------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `style`   | `string` | CSS declarations, such as `padding: 8px; background-color: #eee`, that set this element's attributes. A fixed string compiles at build time, and a value that changes, such as `style="width: {w}px"` or a `style:` directive, maps at run time. Explicit attributes on the element take precedence, and declarations without a native equivalent produce a warning. |

```svelte
<script lang="ts">
  let width = $state(120);
</script>

<div class="flex flex-col items-center gap-0.5 w-fit card">
  <p class="title">Styled by a style block</p>
  <p>A descendant selector colors this text</p>
  <button class="action" onclick={() => {}}>Hover or press</button>
</div>
<p
  style="padding: 8px; background-color: lavender; border-radius: 8px; color: black"
>
  Styled by a style attribute
</p>
<input
  type="range"
  aria-label="Bar width"
  min={60}
  max={240}
  value={width}
  oninput={(event) => (width = event.currentTarget.valueAsNumber)}
/>
<p>Bar width</p>
<div
  class="flex flex-col items-center gap-0.5 w-fit"
  aria-hidden="true"
  style="height: 8px; background-color: #0284c7; border-radius: 4px"
  style:width="{width}px"
></div>
<p class="caption">The bar's width changes with the slider</p>

<style>
  .card {
    padding: 12px 16px;
    background: #f4f4f5;
    border-radius: 12px;
  }

  .card p {
    color: #3f3f46;
  }

  .title {
    font-weight: bold;
  }

  .card > .action:active {
    opacity: 0.6;
  }

  .caption {
    font-size: calc(12px * fontScale());
    color: #6c6c70;
  }

  @media (prefers-color-scheme: dark) {
    .card {
      background: #27272a;
    }

    .card p {
      color: #e4e4e7;
    }

    .caption {
      color: #98989f;
    }
  }
</style>
```

## Tailwind CSS

| Attribute   | Type                            | Description                                                                                                                                                                                                                                                                                                                                                              |
| ----------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `class`     | `string`                        | Tailwind CSS utility classes, such as `p-4 bg-white dark:bg-neutral-800`, that set this element's attributes. They're resolved at build time, and explicit attributes on the element take precedence. Utilities without a native equivalent produce a build warning.                                                                                                     |
| `margin`    | `Margin`                        | The space outside the element, in points. A number sets every edge, and an object such as `{ horizontal: 16, top: 4 }` sets each edge separately. An edge can also be `"auto"`, which shares the free space and centers the element along that axis, so `margin="auto"` centers it on both axes. Margin sits outside the background, border, and shadow, unlike padding. |
| `boxsizing` | `"content-box" \| "border-box"` | How a width or height is measured. `border-box` counts the padding and border inside the size, as CSS does, and `content-box` adds them outside it. The sizing classes set `border-box`, and the default is `content-box`.                                                                                                                                               |

```svelte
<div class="flex items-center w-fit mx-auto gap-2">
  <button
    class="cursor-pointer p-2 text-neutral-800 opacity-80 transition-opacity hover:opacity-100 active:opacity-100 dark:text-neutral-50"
    onclick={() => {}}
  >
    <sn-icon
      name="sf:plus.diamond"
      size={20}
      weight="semibold"
      label="Suggest a word"
    />
  </button>
  <button
    class="cursor-pointer p-2 text-neutral-800 opacity-80 transition-opacity hover:opacity-100 active:opacity-100 dark:text-neutral-50"
    onclick={() => {}}
  >
    <sn-icon
      name="sf:envelope"
      size={20}
      weight="semibold"
      label="Contact us"
    />
  </button>
</div>
<div
  testid="tailwind-text"
  class="@container mt-2 flex flex-col gap-2 rounded-lg border-t border-neutral-300 pt-2 dark:border-neutral-700"
>
  <p boxsizing="border-box" width={160} border={{ width: 2, color: "orange" }}>
    Sized with its border inside
  </p>
  <p
    margin={{ horizontal: "auto" }}
    balanced
    class="text-sm text-neutral-600 dark:text-neutral-300"
  >
    Centered with margin, and balanced across its lines
  </p>
  <p class="self-end text-sm text-neutral-600 dark:text-neutral-300">
    Aligned to the end of the stack
  </p>
  <p class="text-sm text-neutral-600 dark:text-neutral-300">
    Borders take space, like padding
  </p>
</div>
<div class="flex items-start w-fit mt-2 gap-3">
  <div class="flex flex-col items-center w-fit gap-1">
    <div
      class="flex flex-col items-center justify-center gap-0.5 h-12 w-12 rounded-lg bg-red-500"
      testid="original-tile"
      aria-label="Red tile"
    ></div>
    <p class="text-xs">Original</p>
  </div>
  <div class="flex flex-col items-center w-fit gap-1">
    <div
      class="flex flex-col items-center justify-center gap-0.5 h-12 w-12 rounded-lg bg-red-500 grayscale"
      testid="grayscale-tile"
      aria-label="Red tile in grayscale"
    ></div>
    <p class="text-xs">grayscale</p>
  </div>
  <div class="flex flex-col items-center w-fit gap-1">
    <div
      class="flex flex-col items-center justify-center gap-0.5 h-12 w-12 rounded-lg bg-red-500 saturate-50"
    ></div>
    <p class="text-xs">saturate-50</p>
  </div>
  <div class="flex flex-col items-center w-fit gap-1">
    <div
      class="flex flex-col items-center justify-center gap-0.5 h-12 w-12 rounded-lg bg-red-500 hue-rotate-90"
    ></div>
    <p class="text-xs">hue-rotate-90</p>
  </div>
  <div class="flex flex-col items-center w-fit gap-1">
    <div
      class="flex flex-col items-center justify-center gap-0.5 h-12 w-12 rounded-lg bg-red-500 invert"
    ></div>
    <p class="text-xs">invert</p>
  </div>
</div>
<div class="relative mt-2">
  <div class="flex items-center w-fit gap-4">
    <div class="size-16 rounded-full" background="orange"></div>
    <div class="size-16 rounded-full" background="teal"></div>
    <div class="size-16 rounded-full" background="purple"></div>
  </div>
  <p
    class="absolute inset-x-0 top-4 mx-auto w-fit rounded-xl bg-white/30 px-4 py-2 backdrop-blur-md"
    testid="frosted-glass"
  >
    Frosted with backdrop-blur-md
  </p>
</div>
<p
  testid="uppercase-caption"
  class="mt-2 text-xs font-semibold tracking-wide text-neutral-600 uppercase dark:text-neutral-400"
>
  Uppercase with Tailwind
</p>
```

## Tailwind native utilities

```svelte
<script lang="ts">
  import { theme } from "../../theme.ts";
</script>

<div
  class="flex flex-col items-center w-fit gap-3 rounded-xl corner-squircle bg-neutral-100 p-4 dark:bg-neutral-900"
>
  <p class="text-neutral-800 dark:text-neutral-50">Native variants</p>
  <p
    class="ios:text-blue-600 android:text-green-600 web:text-red-700 dark:web:text-red-400"
  >
    Blue on iOS, green on Android
  </p>
  <p
    class="contrast-more:font-bold portrait:text-neutral-700 landscape:text-neutral-600 dark:portrait:text-neutral-300 dark:landscape:text-neutral-400"
  >
    Bold with Increase Contrast
  </p>
  <p class="label-color">Label color from platformColor</p>
  <div class="flex items-center w-fit gap-2">
    <button
      class="cursor-pointer rounded-full bg-brand-500 p-2 text-white elevation-md ripple-brand-500"
      onclick={() => {}}
    >
      <sn-icon name="sf:star.fill" size={16} label="favorite" />
    </button>
    <p color="light-dark({theme.colorBrand700}, {theme.colorBrand500})">
      Brand color from the theme
    </p>
  </div>
  <div class="flex flex-col items-center gap-0.5 w-fit hairline rounded-lg p-3">
    <p class="text-sm text-neutral-600 dark:text-neutral-300">
      Hairline border
    </p>
  </div>
</div>
```
