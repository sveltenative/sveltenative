---
title: CSS properties
---

The native core parses every declaration in your styles and keeps the ones it supports. A declaration it can't apply is a [compiler warning](compiler-warnings) (the web build still applies it, and the native app ignores it, just as a browser ignores a property it doesn't know).

The tables are generated from the core itself: for each property, the generator tries every value its syntax allows and records which ones the core accepts. A type in angle brackets, such as `<length-percentage>` or `<color>`, means the core accepts values of that type, including `calc()` where CSS allows it. Properties marked as accepted with no effect parse without a warning, but they don't change anything on native platforms, usually because the platform handles that behavior itself.

`writing-mode` and `text-orientation` lay out SVG `<text>` vertically, but on HTML elements, where `getComputedStyle` reports them, layout stays horizontal.

<!-- generated: css-properties -->

## Compositing and Blending

| Property         | Values                                                                                                                                                                                                                        | Not supported |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| `isolation`      | `auto`, `isolate`                                                                                                                                                                                                             |               |
| `mix-blend-mode` | `normal`, `multiply`, `screen`, `overlay`, `darken`, `lighten`, `color-dodge`, `color-burn`, `hard-light`, `soft-light`, `difference`, `exclusion`, `hue`, `saturation`, `color`, `luminosity`, `plus-darker`, `plus-lighter` |               |

These properties are not supported:

`background-blend-mode`

## CSS Anchor Positioning

These properties are not supported:

`anchor-name`, `anchor-scope`, `position-anchor`, `position-area`, `position-try`, `position-try-fallbacks`, `position-try-order`, `position-visibility`

## CSS Animations

| Property                    | Values                                                                                                                                                                                                                        | Not supported |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| `animation`                 | Shorthand for `animation-name`, `animation-duration`, `animation-timing-function`, `animation-delay`, `animation-direction`, `animation-iteration-count`, `animation-fill-mode`, `animation-play-state`, `animation-timeline` |               |
| `animation-composition`     | `replace`, `add`, `accumulate`                                                                                                                                                                                                |               |
| `animation-delay`           | `<time>`                                                                                                                                                                                                                      |               |
| `animation-direction`       | `normal`, `reverse`, `alternate`, `alternate-reverse`                                                                                                                                                                         |               |
| `animation-duration`        | `<time>`                                                                                                                                                                                                                      | `auto`        |
| `animation-fill-mode`       | `none`, `forwards`, `backwards`, `both`                                                                                                                                                                                       |               |
| `animation-iteration-count` | `infinite`, `<number>`                                                                                                                                                                                                        |               |
| `animation-name`            | `none`, `<custom-ident>`, `<string>`                                                                                                                                                                                          |               |
| `animation-play-state`      | `running`, `paused`                                                                                                                                                                                                           |               |
| `animation-timeline`        | `auto`, `none`, `<dashed-ident>`                                                                                                                                                                                              |               |
| `animation-timing-function` | `<easing-function>`                                                                                                                                                                                                           |               |

These properties are not supported:

`animation-trigger`, `timeline-trigger`, `timeline-trigger-activation-range`, `timeline-trigger-activation-range-end`, `timeline-trigger-activation-range-start`, `timeline-trigger-active-range`, `timeline-trigger-active-range-end`, `timeline-trigger-active-range-start`, `timeline-trigger-name`, `timeline-trigger-source`, `trigger-scope`

## CSS Backgrounds and Borders

| Property                     | Values                                                                                                                                                      | Not supported |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| `background`                 | Shorthand for `background-image`, `background-position`, `background-size`, `background-repeat`, `background-origin`, `background-clip`, `background-color` |               |
| `background-clip`            | `content-box`, `padding-box`, `border-box`, `text`                                                                                                          | `border-area` |
| `background-color`           | `<color>`                                                                                                                                                   |               |
| `background-image`           | `<image>`, `none`                                                                                                                                           |               |
| `background-origin`          | `content-box`, `padding-box`, `border-box`                                                                                                                  |               |
| `background-position`        | `<bg-position>`                                                                                                                                             |               |
| `background-repeat`          | `repeat-x`, `repeat-y`, `repeat`, `space`, `round`, `no-repeat`                                                                                             |               |
| `background-size`            | `<length-percentage>`, `auto`, `cover`, `contain`                                                                                                           |               |
| `border`                     | Shorthand for `border-width`, `border-style`, `border-color`                                                                                                |               |
| `border-bottom`              | Shorthand for `border-bottom-width`, `border-bottom-style`, `border-bottom-color`                                                                           |               |
| `border-bottom-color`        | `<color>`                                                                                                                                                   |               |
| `border-bottom-left-radius`  | `<length-percentage>`                                                                                                                                       |               |
| `border-bottom-right-radius` | `<length-percentage>`                                                                                                                                       |               |
| `border-bottom-style`        | `none`, `hidden`, `dotted`, `dashed`, `solid`, `double`, `groove`, `ridge`, `inset`, `outset`                                                               |               |
| `border-bottom-width`        | `<length>`, `thin`, `medium`, `thick`                                                                                                                       |               |
| `border-color`               | Shorthand for `border-top-color`, `border-right-color`, `border-bottom-color`, `border-left-color`                                                          |               |
| `border-left`                | Shorthand for `border-left-width`, `border-left-style`, `border-left-color`                                                                                 |               |
| `border-left-color`          | `<color>`                                                                                                                                                   |               |
| `border-left-style`          | `none`, `hidden`, `dotted`, `dashed`, `solid`, `double`, `groove`, `ridge`, `inset`, `outset`                                                               |               |
| `border-left-width`          | `<length>`, `thin`, `medium`, `thick`                                                                                                                       |               |
| `border-radius`              | Shorthand for `border-top-left-radius`, `border-top-right-radius`, `border-bottom-right-radius`, `border-bottom-left-radius`                                |               |
| `border-right`               | Shorthand for `border-right-width`, `border-right-style`, `border-right-color`                                                                              |               |
| `border-right-color`         | `<color>`                                                                                                                                                   |               |
| `border-right-style`         | `none`, `hidden`, `dotted`, `dashed`, `solid`, `double`, `groove`, `ridge`, `inset`, `outset`                                                               |               |
| `border-right-width`         | `<length>`, `thin`, `medium`, `thick`                                                                                                                       |               |
| `border-style`               | Shorthand for `border-top-style`, `border-right-style`, `border-bottom-style`, `border-left-style`                                                          |               |
| `border-top`                 | Shorthand for `border-top-width`, `border-top-style`, `border-top-color`                                                                                    |               |
| `border-top-color`           | `<color>`                                                                                                                                                   |               |
| `border-top-left-radius`     | `<length-percentage>`                                                                                                                                       |               |
| `border-top-right-radius`    | `<length-percentage>`                                                                                                                                       |               |
| `border-top-style`           | `none`, `hidden`, `dotted`, `dashed`, `solid`, `double`, `groove`, `ridge`, `inset`, `outset`                                                               |               |
| `border-top-width`           | `<length>`, `thin`, `medium`, `thick`                                                                                                                       |               |
| `border-width`               | Shorthand for `border-top-width`, `border-right-width`, `border-bottom-width`, `border-left-width`                                                          |               |
| `box-shadow`                 | `none`, `<shadow>`                                                                                                                                          |               |

These properties are not supported:

`background-attachment`, `background-position-x`, `background-position-y`, `border-image`, `border-image-outset`, `border-image-repeat`, `border-image-slice`, `border-image-source`, `border-image-width`, `border-shape`, `corner-block-end-shape`, `corner-block-start-shape`, `corner-bottom-left-shape`, `corner-bottom-right-shape`, `corner-bottom-shape`, `corner-end-end-shape`, `corner-end-start-shape`, `corner-inline-end-shape`, `corner-inline-start-shape`, `corner-left-shape`, `corner-right-shape`, `corner-shape`, `corner-start-end-shape`, `corner-start-start-shape`, `corner-top-left-shape`, `corner-top-right-shape`, `corner-top-shape`

## CSS Basic User Interface

| Property         | Values                                                                                                               | Not supported                      |
| ---------------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| `accent-color`   | `auto`, `<color>`                                                                                                    |                                    |
| `appearance`     | `none`, `auto`, `searchfield`, `textarea`, `checkbox`, `radio`, `menulist`, `button`, `textfield`, `menulist-button` | `listbox`, `meter`, `progress-bar` |
| `caret-color`    | `auto`, `<color>`                                                                                                    |                                    |
| `cursor`         | Accepted, with no effect                                                                                             |                                    |
| `outline`        | Shorthand for `outline-width`, `outline-style`, `outline-color`                                                      |                                    |
| `outline-color`  | `auto`, `<color>`                                                                                                    |                                    |
| `outline-offset` | `<length>`                                                                                                           |                                    |
| `outline-style`  | `auto`, `none`, `dotted`, `dashed`, `solid`, `double`, `groove`, `ridge`, `inset`, `outset`                          |                                    |
| `outline-width`  | `<length>`, `thin`, `medium`, `thick`                                                                                |                                    |
| `pointer-events` | `auto`, `none`, `visiblePainted`, `visibleFill`, `visibleStroke`, `visible`, `painted`, `fill`, `stroke`, `all`      |                                    |
| `resize`         | `none`, `both`, `horizontal`, `vertical`, `block`, `inline`                                                          |                                    |
| `user-select`    | `auto`, `text`, `none`, `all`                                                                                        |                                    |

These properties are not supported:

`caret`, `caret-animation`, `caret-shape`, `field-sizing`, `interactivity`, `interest-delay`, `interest-delay-end`, `interest-delay-start`, `window-drag`

## CSS Box Alignment

| Property        | Values                                                                                                                                                                      | Not supported   |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| `gap`           | Shorthand for `row-gap`, `column-gap`                                                                                                                                       |                 |
| `justify-items` | `normal`, `stretch`, `first`, `last`, `baseline`, `unsafe`, `safe`, `center`, `start`, `end`, `self-start`, `self-end`, `flex-start`, `flex-end`, `left`, `right`, `legacy` | `anchor-center` |
| `justify-self`  | `auto`, `normal`, `stretch`, `first`, `last`, `baseline`, `unsafe`, `safe`, `center`, `start`, `end`, `self-start`, `self-end`, `flex-start`, `flex-end`, `left`, `right`   | `anchor-center` |
| `place-content` | Shorthand for `align-content`, `justify-content`                                                                                                                            |                 |
| `place-items`   | Shorthand for `align-items`, `justify-items`                                                                                                                                |                 |
| `place-self`    | Shorthand for `align-self`, `justify-self`                                                                                                                                  |                 |
| `row-gap`       | `normal`, `<length-percentage>`                                                                                                                                             |                 |

## CSS Box Model

| Property         | Values                                                                         | Not supported |
| ---------------- | ------------------------------------------------------------------------------ | ------------- |
| `margin`         | Shorthand for `margin-bottom`, `margin-left`, `margin-right`, `margin-top`     |               |
| `margin-bottom`  | `<length-percentage>`, `auto`                                                  |               |
| `margin-left`    | `<length-percentage>`, `auto`                                                  |               |
| `margin-right`   | `<length-percentage>`, `auto`                                                  |               |
| `margin-top`     | `<length-percentage>`, `auto`                                                  |               |
| `padding`        | Shorthand for `padding-bottom`, `padding-left`, `padding-right`, `padding-top` |               |
| `padding-bottom` | `<length-percentage>`                                                          |               |
| `padding-left`   | `<length-percentage>`                                                          |               |
| `padding-right`  | `<length-percentage>`                                                          |               |
| `padding-top`    | `<length-percentage>`                                                          |               |

These properties are not supported:

`margin-trim`

## CSS Box Sizing

| Property                        | Values                                                                     | Not supported |
| ------------------------------- | -------------------------------------------------------------------------- | ------------- |
| `aspect-ratio`                  | `auto`, `<ratio>`                                                          |               |
| `box-sizing`                    | `content-box`, `border-box`                                                |               |
| `contain-intrinsic-block-size`  | `auto`, `none`, `<length>`                                                 |               |
| `contain-intrinsic-height`      | `auto`, `none`, `<length>`                                                 |               |
| `contain-intrinsic-inline-size` | `auto`, `none`, `<length>`                                                 |               |
| `contain-intrinsic-size`        | Shorthand for `contain-intrinsic-width`, `contain-intrinsic-height`        |               |
| `contain-intrinsic-width`       | `auto`, `none`, `<length>`                                                 |               |
| `height`                        | `auto`, `<length-percentage>`, `min-content`, `max-content`, `fit-content` |               |
| `max-height`                    | `none`, `<length-percentage>`, `min-content`, `max-content`, `fit-content` |               |
| `max-width`                     | `none`, `<length-percentage>`, `min-content`, `max-content`, `fit-content` |               |
| `min-height`                    | `auto`, `<length-percentage>`, `min-content`, `max-content`, `fit-content` |               |
| `min-width`                     | `auto`, `<length-percentage>`, `min-content`, `max-content`, `fit-content` |               |
| `width`                         | `auto`, `<length-percentage>`, `min-content`, `max-content`, `fit-content` |               |

These properties are not supported:

`frame-sizing`

## CSS Cascading and Inheritance

These properties are not supported:

`all`

## CSS Color

| Property       | Values                            | Not supported    |
| -------------- | --------------------------------- | ---------------- |
| `color`        | `<color>`                         |                  |
| `color-scheme` | `normal`, `light`, `dark`, `only` | `<custom-ident>` |
| `opacity`      | `<number>`, `<percentage>`        |                  |

These properties are not supported:

`dynamic-range-limit`, `forced-color-adjust`, `print-color-adjust`

## CSS Conditional Rules

| Property         | Values                                           | Not supported  |
| ---------------- | ------------------------------------------------ | -------------- |
| `container`      | Shorthand for `container-name`, `container-type` |                |
| `container-name` | `none`, `<custom-ident>`                         |                |
| `container-type` | `normal`, `size`, `inline-size`                  | `scroll-state` |

## CSS Containment

| Property  | Values                                                                         | Not supported |
| --------- | ------------------------------------------------------------------------------ | ------------- |
| `contain` | `none`, `strict`, `content`, `size`, `inline-size`, `layout`, `style`, `paint` |               |

These properties are not supported:

`content-visibility`

## CSS Display

| Property  | Values                                                                                                                                                                                                                                                                                                  | Not supported                                                                                                        |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `display` | `block`, `inline`, `flow-root`, `table`, `flex`, `grid`, `list-item`, `table-row-group`, `table-header-group`, `table-footer-group`, `table-row`, `table-cell`, `table-column-group`, `table-column`, `table-caption`, `contents`, `none`, `inline-block`, `inline-table`, `inline-flex`, `inline-grid` | `run-in`, `flow`, `ruby`, `ruby-base`, `ruby-text`, `ruby-base-container`, `ruby-text-container`, `inline-list-item` |

These properties are not supported:

`order`, `reading-flow`, `reading-order`

## CSS Flexible Box Layout

| Property          | Values                                                                                                                                                      | Not supported               |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| `align-content`   | `normal`, `space-between`, `space-around`, `space-evenly`, `stretch`, `unsafe`, `safe`, `center`, `start`, `end`, `flex-start`, `flex-end`                  | `first`, `last`, `baseline` |
| `align-items`     | `normal`, `stretch`, `first`, `last`, `baseline`, `unsafe`, `safe`, `center`, `start`, `end`, `self-start`, `self-end`, `flex-start`, `flex-end`            | `anchor-center`             |
| `align-self`      | `auto`, `normal`, `stretch`, `first`, `last`, `baseline`, `unsafe`, `safe`, `center`, `start`, `end`, `self-start`, `self-end`, `flex-start`, `flex-end`    | `anchor-center`             |
| `flex`            | Shorthand for `flex-grow`, `flex-shrink`, `flex-basis`                                                                                                      |                             |
| `flex-basis`      | `content`, `auto`, `<length-percentage>`, `min-content`, `max-content`, `fit-content`                                                                       |                             |
| `flex-direction`  | `row`, `row-reverse`, `column`, `column-reverse`                                                                                                            |                             |
| `flex-flow`       | Shorthand for `flex-direction`, `flex-wrap`                                                                                                                 |                             |
| `flex-grow`       | `<number>`                                                                                                                                                  |                             |
| `flex-shrink`     | `<number>`                                                                                                                                                  |                             |
| `flex-wrap`       | `nowrap`, `wrap`, `wrap-reverse`                                                                                                                            | `balance`                   |
| `justify-content` | `normal`, `space-between`, `space-around`, `space-evenly`, `stretch`, `unsafe`, `safe`, `center`, `start`, `end`, `flex-start`, `flex-end`, `left`, `right` |                             |

These properties are not supported:

`flex-line-count`

## CSS Fonts

| Property                  | Values                                                                                                                                                         | Not supported                                        |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `font`                    | Shorthand for `font-style`, `font-weight`, `font-stretch`, `font-size`, `line-height`, `font-family`                                                           |                                                      |
| `font-family`             | `<family-name>`, `<generic-family>`                                                                                                                            |                                                      |
| `font-feature-settings`   | `normal`                                                                                                                                                       | `<string>`, `<integer>`, `on`, `off`                 |
| `font-optical-sizing`     | `auto`, `none`                                                                                                                                                 |                                                      |
| `font-size`               | `xx-small`, `x-small`, `small`, `medium`, `large`, `x-large`, `xx-large`, `xxx-large`, `larger`, `smaller`, `<length-percentage>`                              | `math`                                               |
| `font-stretch`            | `normal`, `ultra-condensed`, `extra-condensed`, `condensed`, `semi-condensed`, `semi-expanded`, `expanded`, `extra-expanded`, `ultra-expanded`, `<percentage>` |                                                      |
| `font-style`              | `normal`, `italic`, `oblique`                                                                                                                                  | `<angle>`                                            |
| `font-variant-numeric`    | `normal`, `lining-nums`, `oldstyle-nums`, `proportional-nums`, `tabular-nums`, `slashed-zero`                                                                  | `diagonal-fractions`, `stacked-fractions`, `ordinal` |
| `font-variation-settings` | `normal`                                                                                                                                                       | `<string>`, `<number>`                               |
| `font-weight`             | `normal`, `bold`, `<number>`, `bolder`, `lighter`                                                                                                              |                                                      |

These properties are not supported:

`font-kerning`, `font-language-override`, `font-palette`, `font-size-adjust`, `font-smooth`, `font-synthesis`, `font-synthesis-position`, `font-synthesis-small-caps`, `font-synthesis-style`, `font-synthesis-weight`, `font-variant`, `font-variant-alternates`, `font-variant-caps`, `font-variant-east-asian`, `font-variant-emoji`, `font-variant-ligatures`, `font-variant-position`, `font-width`

## CSS Fragmentation

These properties are not supported:

`box-decoration-break`, `break-after`, `break-before`, `break-inside`, `orphans`, `widows`

## CSS Generated Content

| Property  | Values                                                                                                  | Not supported |
| --------- | ------------------------------------------------------------------------------------------------------- | ------------- |
| `content` | `normal`, `none`, `<image>`, `<string>`, `open-quote`, `close-quote`, `no-open-quote`, `no-close-quote` |               |
| `quotes`  | `none`, `auto`                                                                                          | `<string>`    |

## CSS Grid Layout

| Property                | Values                                                                                                                                                                                                  | Not supported                                       |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `grid`                  | Shorthand for `grid-template-rows`, `grid-template-columns`, `grid-template-areas`, `grid-auto-rows`, `grid-auto-columns`, `grid-auto-flow`, `grid-column-gap`, `grid-row-gap`, `column-gap`, `row-gap` |                                                     |
| `grid-area`             | Shorthand for `grid-row-start`, `grid-column-start`, `grid-row-end`, `grid-column-end`                                                                                                                  |                                                     |
| `grid-auto-columns`     | `<track-size>`                                                                                                                                                                                          |                                                     |
| `grid-auto-flow`        | `row`, `column`, `dense`                                                                                                                                                                                |                                                     |
| `grid-auto-rows`        | `<track-size>`                                                                                                                                                                                          |                                                     |
| `grid-column`           | Shorthand for `grid-column-start`, `grid-column-end`                                                                                                                                                    |                                                     |
| `grid-column-end`       | `<grid-line>`                                                                                                                                                                                           |                                                     |
| `grid-column-gap`       | `<length-percentage>`                                                                                                                                                                                   |                                                     |
| `grid-column-start`     | `<grid-line>`                                                                                                                                                                                           |                                                     |
| `grid-gap`              | Shorthand for `grid-row-gap`, `grid-column-gap`                                                                                                                                                         |                                                     |
| `grid-row`              | Shorthand for `grid-row-start`, `grid-row-end`                                                                                                                                                          |                                                     |
| `grid-row-end`          | `<grid-line>`                                                                                                                                                                                           |                                                     |
| `grid-row-gap`          | `<length-percentage>`                                                                                                                                                                                   |                                                     |
| `grid-row-start`        | `<grid-line>`                                                                                                                                                                                           |                                                     |
| `grid-template`         | Shorthand for `grid-template-columns`, `grid-template-rows`, `grid-template-areas`                                                                                                                      |                                                     |
| `grid-template-areas`   | `none`, `<string>`                                                                                                                                                                                      |                                                     |
| `grid-template-columns` | `none`, `<track-list>`, `<auto-track-list>`                                                                                                                                                             | `subgrid`, `<line-names>`, `<integer>`, `auto-fill` |
| `grid-template-rows`    | `none`, `<track-list>`, `<auto-track-list>`                                                                                                                                                             | `subgrid`, `<line-names>`, `<integer>`, `auto-fill` |

These properties are not supported:

`align-tracks`, `justify-tracks`, `masonry-auto-flow`

## CSS Images

| Property          | Values                                           | Not supported |
| ----------------- | ------------------------------------------------ | ------------- |
| `object-fit`      | `fill`, `contain`, `cover`, `none`, `scale-down` |               |
| `object-position` | `<position>`                                     |               |

These properties are not supported:

`image-orientation`, `image-rendering`, `image-resolution`, `object-view-box`

## CSS Inline

| Property             | Values                                                                                                              | Not supported |
| -------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------- |
| `alignment-baseline` | `baseline`, `alphabetic`, `ideographic`, `middle`, `central`, `mathematical`, `text-before-edge`, `text-after-edge` |               |
| `baseline-shift`     | `<length-percentage>`, `sub`, `super`, `baseline`                                                                   |               |
| `line-height`        | `normal`, `<number>`, `<length>`, `<percentage>`                                                                    |               |
| `vertical-align`     | `baseline`, `sub`, `super`, `text-top`, `text-bottom`, `middle`, `top`, `bottom`, `<percentage>`, `<length>`        |               |

These properties are not supported:

`baseline-source`, `initial-letter`, `initial-letter-align`, `text-box`, `text-box-edge`, `text-box-trim`

## CSS Lists and Counters

| Property              | Values                                                                     | Not supported |
| --------------------- | -------------------------------------------------------------------------- | ------------- |
| `counter-increment`   | `<custom-ident>`, `none`                                                   | `<integer>`   |
| `counter-reset`       | `<custom-ident>`, `none`                                                   | `<integer>`   |
| `counter-set`         | `<custom-ident>`, `none`                                                   | `<integer>`   |
| `list-style`          | Shorthand for `list-style-image`, `list-style-position`, `list-style-type` |               |
| `list-style-image`    | `none`                                                                     | `<image>`     |
| `list-style-position` | `inside`, `outside`                                                        |               |
| `list-style-type`     | `<counter-style-name>`, `<string>`, `none`                                 |               |

## CSS Logical Properties and Values

| Property                    | Values                                                                                              | Not supported |
| --------------------------- | --------------------------------------------------------------------------------------------------- | ------------- |
| `block-size`                | `auto`, `<length-percentage>`, `min-content`, `max-content`, `fit-content`                          |               |
| `border-block`              | Shorthand for `border-block-width`, `border-block-style`, `border-block-color`                      |               |
| `border-block-color`        | Shorthand for `border-block-start-color`, `border-block-end-color`                                  |               |
| `border-block-end`          | Shorthand for `border-block-end-width`, `border-block-end-style`, `border-block-end-color`          |               |
| `border-block-end-color`    | `<color>`                                                                                           |               |
| `border-block-end-style`    | `none`, `hidden`, `dotted`, `dashed`, `solid`, `double`, `groove`, `ridge`, `inset`, `outset`       |               |
| `border-block-end-width`    | `<length>`, `thin`, `medium`, `thick`                                                               |               |
| `border-block-start`        | Shorthand for `border-block-start-width`, `border-block-start-style`, `border-block-start-color`    |               |
| `border-block-start-color`  | `<color>`                                                                                           |               |
| `border-block-start-style`  | `none`, `hidden`, `dotted`, `dashed`, `solid`, `double`, `groove`, `ridge`, `inset`, `outset`       |               |
| `border-block-start-width`  | `<length>`, `thin`, `medium`, `thick`                                                               |               |
| `border-block-style`        | Shorthand for `border-block-start-style`, `border-block-end-style`                                  |               |
| `border-block-width`        | Shorthand for `border-block-start-width`, `border-block-end-width`                                  |               |
| `border-end-end-radius`     | `<length-percentage>`                                                                               |               |
| `border-end-start-radius`   | `<length-percentage>`                                                                               |               |
| `border-inline`             | Shorthand for `border-inline-width`, `border-inline-style`, `border-inline-color`                   |               |
| `border-inline-color`       | Shorthand for `border-inline-start-color`, `border-inline-end-color`                                |               |
| `border-inline-end`         | Shorthand for `border-inline-end-width`, `border-inline-end-style`, `border-inline-end-color`       |               |
| `border-inline-end-color`   | `<color>`                                                                                           |               |
| `border-inline-end-style`   | `none`, `hidden`, `dotted`, `dashed`, `solid`, `double`, `groove`, `ridge`, `inset`, `outset`       |               |
| `border-inline-end-width`   | `<length>`, `thin`, `medium`, `thick`                                                               |               |
| `border-inline-start`       | Shorthand for `border-inline-start-width`, `border-inline-start-style`, `border-inline-start-color` |               |
| `border-inline-start-color` | `<color>`                                                                                           |               |
| `border-inline-start-style` | `none`, `hidden`, `dotted`, `dashed`, `solid`, `double`, `groove`, `ridge`, `inset`, `outset`       |               |
| `border-inline-start-width` | `<length>`, `thin`, `medium`, `thick`                                                               |               |
| `border-inline-style`       | Shorthand for `border-inline-start-style`, `border-inline-end-style`                                |               |
| `border-inline-width`       | Shorthand for `border-inline-start-width`, `border-inline-end-width`                                |               |
| `border-start-end-radius`   | `<length-percentage>`                                                                               |               |
| `border-start-start-radius` | `<length-percentage>`                                                                               |               |
| `inline-size`               | `auto`, `<length-percentage>`, `min-content`, `max-content`, `fit-content`                          |               |
| `margin-block`              | Shorthand for `margin-block-start`, `margin-block-end`                                              |               |
| `margin-block-end`          | `<length-percentage>`, `auto`                                                                       |               |
| `margin-block-start`        | `<length-percentage>`, `auto`                                                                       |               |
| `margin-inline`             | Shorthand for `margin-inline-start`, `margin-inline-end`                                            |               |
| `margin-inline-end`         | `<length-percentage>`, `auto`                                                                       |               |
| `margin-inline-start`       | `<length-percentage>`, `auto`                                                                       |               |
| `max-block-size`            | `none`, `<length-percentage>`, `min-content`, `max-content`, `fit-content`                          |               |
| `max-inline-size`           | `none`, `<length-percentage>`, `min-content`, `max-content`, `fit-content`                          |               |
| `min-block-size`            | `auto`, `<length-percentage>`, `min-content`, `max-content`, `fit-content`                          |               |
| `min-inline-size`           | `auto`, `<length-percentage>`, `min-content`, `max-content`, `fit-content`                          |               |
| `padding-block`             | Shorthand for `padding-block-start`, `padding-block-end`                                            |               |
| `padding-block-end`         | `<length-percentage>`                                                                               |               |
| `padding-block-start`       | `<length-percentage>`                                                                               |               |
| `padding-inline`            | Shorthand for `padding-inline-start`, `padding-inline-end`                                          |               |
| `padding-inline-end`        | `<length-percentage>`                                                                               |               |
| `padding-inline-start`      | `<length-percentage>`                                                                               |               |

## CSS Masking

| Property         | Values                                                                                                                             | Not supported |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| `clip-path`      | `<url>`, `<basic-shape>`, `content-box`, `padding-box`, `border-box`, `margin-box`, `fill-box`, `stroke-box`, `view-box`, `none`   |               |
| `clip-rule`      | `nonzero`, `evenodd`                                                                                                               |               |
| `mask`           | Shorthand for `mask-image`, `mask-mode`, `mask-repeat`, `mask-position`, `mask-clip`, `mask-origin`, `mask-size`, `mask-composite` |               |
| `mask-clip`      | `content-box`, `padding-box`, `border-box`, `fill-box`, `stroke-box`, `view-box`, `no-clip`                                        |               |
| `mask-composite` | `add`, `subtract`, `intersect`, `exclude`                                                                                          |               |
| `mask-image`     | `none`, `<image>`, `<url>`                                                                                                         |               |
| `mask-mode`      | `alpha`, `luminance`, `match-source`                                                                                               |               |
| `mask-origin`    | `content-box`, `padding-box`, `border-box`, `fill-box`, `stroke-box`, `view-box`                                                   |               |
| `mask-position`  | `<position>`                                                                                                                       |               |
| `mask-repeat`    | `repeat-x`, `repeat-y`, `repeat`, `space`, `round`, `no-repeat`                                                                    |               |
| `mask-size`      | `<length-percentage>`, `auto`, `cover`, `contain`                                                                                  |               |

These properties are not supported:

`mask-border`, `mask-border-mode`, `mask-border-outset`, `mask-border-repeat`, `mask-border-slice`, `mask-border-source`, `mask-border-width`, `mask-type`

## CSS Mobile Text Size Adjustment

| Property           | Values                   | Not supported |
| ------------------ | ------------------------ | ------------- |
| `text-size-adjust` | Accepted, with no effect |               |

## CSS Multi-column Layout

| Property     | Values                          | Not supported |
| ------------ | ------------------------------- | ------------- |
| `column-gap` | `normal`, `<length-percentage>` |               |

These properties are not supported:

`column-count`, `column-fill`, `column-height`, `column-rule`, `column-rule-color`, `column-rule-style`, `column-rule-width`, `column-span`, `column-width`, `column-wrap`, `columns`

## CSS Overflow

| Property             | Values                                        | Not supported |
| -------------------- | --------------------------------------------- | ------------- |
| `-webkit-line-clamp` | `none`, `<integer>`                           |               |
| `overflow`           | Shorthand for `overflow-x`, `overflow-y`      |               |
| `overflow-x`         | `visible`, `hidden`, `clip`, `scroll`, `auto` |               |
| `overflow-y`         | `visible`, `hidden`, `clip`, `scroll`, `auto` |               |
| `text-overflow`      | `clip`, `ellipsis`                            | `<string>`    |

These properties are not supported:

`line-clamp`, `max-lines`, `overflow-block`, `overflow-clip-margin`, `overflow-inline`, `scroll-axis-lock`, `scroll-behavior`, `scroll-marker-group`, `scroll-target-group`, `scrollbar-gutter`

## CSS Overscroll Behavior

| Property                | Values                                                         | Not supported |
| ----------------------- | -------------------------------------------------------------- | ------------- |
| `overscroll-behavior`   | Shorthand for `overscroll-behavior-x`, `overscroll-behavior-y` |               |
| `overscroll-behavior-x` | `contain`, `none`, `auto`                                      |               |
| `overscroll-behavior-y` | `contain`, `none`, `auto`                                      |               |

These properties are not supported:

`overscroll-behavior-block`, `overscroll-behavior-inline`

## CSS Paged Media

These properties are not supported:

`page`

## CSS Positioned Layout

| Property             | Values                                                 | Not supported |
| -------------------- | ------------------------------------------------------ | ------------- |
| `bottom`             | `auto`, `<length-percentage>`                          |               |
| `inset`              | Shorthand for `top`, `bottom`, `left`, `right`         |               |
| `inset-block`        | Shorthand for `inset-block-start`, `inset-block-end`   |               |
| `inset-block-end`    | `auto`, `<length-percentage>`                          |               |
| `inset-block-start`  | `auto`, `<length-percentage>`                          |               |
| `inset-inline`       | Shorthand for `inset-inline-start`, `inset-inline-end` |               |
| `inset-inline-end`   | `auto`, `<length-percentage>`                          |               |
| `inset-inline-start` | `auto`, `<length-percentage>`                          |               |
| `left`               | `auto`, `<length-percentage>`                          |               |
| `position`           | `static`, `relative`, `absolute`, `sticky`, `fixed`    |               |
| `right`              | `auto`, `<length-percentage>`                          |               |
| `top`                | `auto`, `<length-percentage>`                          |               |
| `z-index`            | `auto`, `<integer>`                                    |               |

These properties are not supported:

`clear`, `float`, `overlay`

## CSS Rhythmic Sizing

These properties are not supported:

`line-height-step`

## CSS Ruby

These properties are not supported:

`ruby-align`, `ruby-merge`, `ruby-overhang`, `ruby-position`

## CSS Scroll Anchoring

These properties are not supported:

`overflow-anchor`

## CSS Scroll Snap

| Property                      | Values                                                                                                     | Not supported |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------- |
| `scroll-margin`               | Shorthand for `scroll-margin-bottom`, `scroll-margin-left`, `scroll-margin-right`, `scroll-margin-top`     |               |
| `scroll-margin-block`         | Shorthand for `scroll-margin-block-start`, `scroll-margin-block-end`                                       |               |
| `scroll-margin-block-end`     | `<length>`                                                                                                 |               |
| `scroll-margin-block-start`   | `<length>`                                                                                                 |               |
| `scroll-margin-bottom`        | `<length>`                                                                                                 |               |
| `scroll-margin-inline`        | Shorthand for `scroll-margin-inline-start`, `scroll-margin-inline-end`                                     |               |
| `scroll-margin-inline-end`    | `<length>`                                                                                                 |               |
| `scroll-margin-inline-start`  | `<length>`                                                                                                 |               |
| `scroll-margin-left`          | `<length>`                                                                                                 |               |
| `scroll-margin-right`         | `<length>`                                                                                                 |               |
| `scroll-margin-top`           | `<length>`                                                                                                 |               |
| `scroll-padding`              | Shorthand for `scroll-padding-bottom`, `scroll-padding-left`, `scroll-padding-right`, `scroll-padding-top` |               |
| `scroll-padding-block`        | Shorthand for `scroll-padding-block-start`, `scroll-padding-block-end`                                     |               |
| `scroll-padding-block-end`    | `auto`, `<length-percentage>`                                                                              |               |
| `scroll-padding-block-start`  | `auto`, `<length-percentage>`                                                                              |               |
| `scroll-padding-bottom`       | `auto`, `<length-percentage>`                                                                              |               |
| `scroll-padding-inline`       | Shorthand for `scroll-padding-inline-start`, `scroll-padding-inline-end`                                   |               |
| `scroll-padding-inline-end`   | `auto`, `<length-percentage>`                                                                              |               |
| `scroll-padding-inline-start` | `auto`, `<length-percentage>`                                                                              |               |
| `scroll-padding-left`         | `auto`, `<length-percentage>`                                                                              |               |
| `scroll-padding-right`        | `auto`, `<length-percentage>`                                                                              |               |
| `scroll-padding-top`          | `auto`, `<length-percentage>`                                                                              |               |
| `scroll-snap-align`           | `none`, `start`, `end`, `center`                                                                           |               |
| `scroll-snap-stop`            | `normal`, `always`                                                                                         |               |
| `scroll-snap-type`            | `none`, `x`, `y`, `block`, `inline`, `both`, `mandatory`, `proximity`                                      |               |

These properties are not supported:

`scroll-initial-target`

## CSS Scrollbars Styling

These properties are not supported:

`scrollbar-color`, `scrollbar-width`

## CSS Shapes

These properties are not supported:

`shape-image-threshold`, `shape-margin`, `shape-outside`

## CSS Speech

These properties are not supported:

`speak-as`

## CSS Table

| Property          | Values                 | Not supported |
| ----------------- | ---------------------- | ------------- |
| `border-collapse` | `separate`, `collapse` |               |
| `border-spacing`  | `<length>`             |               |
| `caption-side`    | `top`, `bottom`        |               |
| `empty-cells`     | `show`, `hide`         |               |
| `table-layout`    | `auto`, `fixed`        |               |

## CSS Text

| Property         | Values                                                            | Not supported                                                        |
| ---------------- | ----------------------------------------------------------------- | -------------------------------------------------------------------- |
| `letter-spacing` | `normal`, `<length>`                                              |                                                                      |
| `overflow-wrap`  | `normal`, `break-word`, `anywhere`                                |                                                                      |
| `text-align`     | `start`, `end`, `left`, `right`, `center`, `justify`              | `match-parent`                                                       |
| `text-indent`    | `<length-percentage>`                                             | `hanging`, `each-line`                                               |
| `white-space`    | `normal`, `pre`, `pre-wrap`, `pre-line`, `break-spaces`, `nowrap` | `collapse`, `preserve`, `preserve-breaks`, `preserve-spaces`, `wrap` |
| `word-break`     | `normal`, `break-all`, `keep-all`, `break-word`                   | `auto-phrase`                                                        |
| `word-spacing`   | `normal`, `<length>`                                              |                                                                      |
| `word-wrap`      | `normal`, `break-word`                                            |                                                                      |

These properties are not supported:

`hanging-punctuation`, `hyphenate-character`, `hyphenate-limit-chars`, `hyphens`, `line-break`, `tab-size`, `text-align-last`, `text-autospace`, `text-fit`, `text-justify`, `text-spacing-trim`, `text-wrap`, `text-wrap-mode`, `text-wrap-style`, `white-space-collapse`

## CSS Text Decoration

| Property                | Values                                                                                 | Not supported                              |
| ----------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------ |
| `text-decoration`       | Shorthand for `text-decoration-line`, `text-decoration-style`, `text-decoration-color` |                                            |
| `text-decoration-color` | `<color>`                                                                              |                                            |
| `text-decoration-line`  | `none`, `underline`, `overline`, `line-through`                                        | `blink`, `spelling-error`, `grammar-error` |
| `text-decoration-style` | `solid`, `double`, `dotted`, `dashed`, `wavy`                                          |                                            |

These properties are not supported:

`text-decoration-inset`, `text-decoration-skip`, `text-decoration-skip-ink`, `text-decoration-thickness`, `text-emphasis`, `text-emphasis-color`, `text-emphasis-position`, `text-emphasis-style`, `text-shadow`, `text-underline-offset`, `text-underline-position`

## CSS Transforms

| Property              | Values                                                                        | Not supported             |
| --------------------- | ----------------------------------------------------------------------------- | ------------------------- |
| `backface-visibility` | `visible`, `hidden`                                                           |                           |
| `perspective`         | `none`, `<length>`                                                            |                           |
| `perspective-origin`  | `<position>`                                                                  |                           |
| `rotate`              | `none`, `<angle>`                                                             | `x`, `y`, `z`, `<number>` |
| `scale`               | `none`, `<number>`, `<percentage>`                                            |                           |
| `transform`           | `none`, `<transform-list>`                                                    |                           |
| `transform-box`       | `content-box`, `border-box`, `fill-box`, `stroke-box`, `view-box`             |                           |
| `transform-origin`    | `<length-percentage>`, `left`, `center`, `right`, `top`, `bottom`, `<length>` |                           |
| `transform-style`     | `flat`, `preserve-3d`                                                         |                           |
| `translate`           | `none`, `<length-percentage>`, `<length>`                                     |                           |

## CSS Transitions

| Property                     | Values                                                                                                                              | Not supported |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| `transition`                 | Shorthand for `transition-delay`, `transition-duration`, `transition-property`, `transition-timing-function`, `transition-behavior` |               |
| `transition-behavior`        | `normal`, `allow-discrete`                                                                                                          |               |
| `transition-delay`           | `<time>`                                                                                                                            |               |
| `transition-duration`        | `<time>`                                                                                                                            |               |
| `transition-property`        | `none`, `<single-transition-property>`                                                                                              |               |
| `transition-timing-function` | `<easing-function>`                                                                                                                 |               |

## CSS Values and Units

These properties are not supported:

`interpolate-size`, `link-parameters`

## CSS View Transitions

These properties are not supported:

`view-transition-class`, `view-transition-name`, `view-transition-scope`

## CSS Viewport

These properties are not supported:

`zoom`

## CSS Will Change

| Property      | Values                                                  | Not supported |
| ------------- | ------------------------------------------------------- | ------------- |
| `will-change` | `auto`, `scroll-position`, `contents`, `<custom-ident>` |               |

## CSS Writing Modes

| Property           | Values                                                                         | Not supported |
| ------------------ | ------------------------------------------------------------------------------ | ------------- |
| `direction`        | `ltr`, `rtl`                                                                   |               |
| `text-orientation` | `mixed`, `upright`, `sideways`                                                 |               |
| `unicode-bidi`     | `normal`, `embed`, `isolate`, `bidi-override`, `isolate-override`, `plaintext` |               |
| `writing-mode`     | `horizontal-tb`, `vertical-rl`, `vertical-lr`, `sideways-rl`, `sideways-lr`    |               |

These properties are not supported:

`text-combine-upright`

## Filter Effects

| Property          | Values          | Not supported |
| ----------------- | --------------- | ------------- |
| `backdrop-filter` | `none`          | `<url>`       |
| `filter`          | `none`, `<url>` |               |

These properties are not supported:

`color-interpolation-filters`, `flood-color`, `flood-opacity`, `lighting-color`

## MathML

| Property         | Values                                         | Not supported                               |
| ---------------- | ---------------------------------------------- | ------------------------------------------- |
| `text-transform` | `none`, `capitalize`, `uppercase`, `lowercase` | `full-width`, `full-size-kana`, `math-auto` |

These properties are not supported:

`math-depth`, `math-shift`, `math-style`

## Motion Path

These properties are not supported:

`offset`, `offset-anchor`, `offset-distance`, `offset-path`, `offset-position`, `offset-rotate`

## Mozilla Extensions

These properties are not supported:

`overflow-clip-box`

## Pointer Events

| Property       | Values                                                         | Not supported                                 |
| -------------- | -------------------------------------------------------------- | --------------------------------------------- |
| `touch-action` | `auto`, `none`, `pan-x`, `pan-y`, `pinch-zoom`, `manipulation` | `pan-left`, `pan-right`, `pan-up`, `pan-down` |

## Scalable Vector Graphics

| Property            | Values                                                                              | Not supported                                        |
| ------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `cx`                | `<length>`, `<percentage>`                                                          |                                                      |
| `cy`                | `<length>`, `<percentage>`                                                          |                                                      |
| `d`                 | `none`                                                                              | `<string>`                                           |
| `dominant-baseline` | `auto`, `alphabetic`, `ideographic`, `middle`, `central`, `mathematical`, `hanging` | `text-bottom`, `text-top`                            |
| `fill`              | `none`, `<color>`, `<url>`                                                          | `context-fill`, `context-stroke`                     |
| `fill-opacity`      | `<number>`, `<percentage>`                                                          |                                                      |
| `fill-rule`         | `nonzero`, `evenodd`                                                                |                                                      |
| `r`                 | `<length>`, `<percentage>`                                                          |                                                      |
| `rx`                | `<length-percentage>`, `auto`                                                       |                                                      |
| `ry`                | `<length-percentage>`, `auto`                                                       |                                                      |
| `stop-color`        | `<color>`                                                                           |                                                      |
| `stop-opacity`      | `<number>`, `<percentage>`                                                          |                                                      |
| `stroke`            | `none`, `<color>`, `<url>`                                                          | `context-fill`, `context-stroke`                     |
| `stroke-dasharray`  | `none`, `<length-percentage>`, `<number>`                                           |                                                      |
| `stroke-dashoffset` | `<length-percentage>`, `<number>`                                                   |                                                      |
| `stroke-linecap`    | `butt`, `round`, `square`                                                           |                                                      |
| `stroke-linejoin`   | `miter`, `round`, `bevel`                                                           | `miter-clip`, `arcs`                                 |
| `stroke-miterlimit` | `<number>`                                                                          |                                                      |
| `stroke-opacity`    | `<number>`, `<percentage>`                                                          |                                                      |
| `stroke-width`      | `<length-percentage>`, `<number>`                                                   |                                                      |
| `text-anchor`       | `start`, `middle`, `end`                                                            |                                                      |
| `text-rendering`    | Accepted, with no effect                                                            |                                                      |
| `vector-effect`     | `none`, `non-scaling-stroke`                                                        | `non-scaling-size`, `non-rotation`, `fixed-position` |
| `visibility`        | `visible`, `hidden`, `collapse`                                                     |                                                      |
| `x`                 | `<length>`, `<percentage>`                                                          |                                                      |
| `y`                 | `<length>`, `<percentage>`                                                          |                                                      |

These properties are not supported:

`color-interpolation`, `marker`, `marker-end`, `marker-mid`, `marker-start`, `paint-order`, `path-length`, `shape-rendering`, `stroke-color`

## Scroll-driven Animations

| Property                | Values                                                                                                  | Not supported |
| ----------------------- | ------------------------------------------------------------------------------------------------------- | ------------- |
| `animation-range`       | Shorthand for `animation-range-start`, `animation-range-end`                                            |               |
| `animation-range-end`   | `normal`, `<length-percentage>`, `cover`, `contain`, `entry`, `exit`, `entry-crossing`, `exit-crossing` |               |
| `animation-range-start` | `normal`, `<length-percentage>`, `cover`, `contain`, `entry`, `exit`, `entry-crossing`, `exit-crossing` |               |
| `scroll-timeline`       | Shorthand for `scroll-timeline-name`, `scroll-timeline-axis`                                            |               |
| `scroll-timeline-axis`  | `block`, `inline`, `x`, `y`                                                                             |               |
| `scroll-timeline-name`  | `none`, `<dashed-ident>`                                                                                |               |
| `view-timeline`         | Shorthand for `view-timeline-name`, `view-timeline-axis`                                                |               |
| `view-timeline-axis`    | `block`, `inline`, `x`, `y`                                                                             |               |
| `view-timeline-inset`   | `auto`, `<length-percentage>`                                                                           |               |
| `view-timeline-name`    | `none`, `<dashed-ident>`                                                                                |               |

These properties are not supported:

`timeline-scope`

## WebKit Extensions

| Property                      | Values                                                                                                       | Not supported                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `-webkit-appearance`          | `none`, `button`, `checkbox`, `menulist`, `menulist-button`, `radio`, `searchfield`, `textarea`, `textfield` | `button-bevel`, `caret`, `default-button`, `inner-spin-button`, `listbox`, `listitem`, `media-controls-background`, `media-controls-fullscreen-background`, `media-current-time-display`, `media-enter-fullscreen-button`, `media-exit-fullscreen-button`, `media-fullscreen-button`, `media-mute-button`, `media-overlay-play-button`, `media-play-button`, `media-seek-back-button`, `media-seek-forward-button`, `media-slider`, `media-sliderthumb`, `media-time-remaining-display`, `media-toggle-closed-captions-button`, `media-volume-slider`, `media-volume-slider-container`, `media-volume-sliderthumb`, `menulist-text`, `menulist-textfield`, `meter`, `progress-bar`, `progress-bar-value`, `push-button`, `searchfield-cancel-button`, `searchfield-decoration`, `searchfield-results-button`, `searchfield-results-decoration`, `slider-horizontal`, `slider-vertical`, `sliderthumb-horizontal`, `sliderthumb-vertical`, `square-button`, `apple-pay-button` |
| `-webkit-tap-highlight-color` | Accepted, with no effect                                                                                     |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `-webkit-user-select`         | `auto`, `text`, `none`, `all`                                                                                |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

These properties are not supported:

`box-align`, `box-direction`, `box-flex`, `box-flex-group`, `box-lines`, `box-ordinal-group`, `box-orient`, `box-pack`

<!-- end generated -->
