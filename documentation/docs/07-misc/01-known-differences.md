---
title: Known differences
---

Within the supported subset of HTML and CSS, Chromium's behavior is the spec, and anything a native app does differently is a bug. These are the differences you can run into today, grouped by area, with a workaround where there is one. The [CSS properties](css-properties) and [HTML elements](html-elements) references list what's outside the subset, and the [compiler warnings](compiler-warnings) flag most of it at build time.

## Animations

- animations run on the main thread with your JavaScript, which means a long task can stall them (break heavy work into smaller pieces). On iOS, `transform` and `opacity` animations keep running through a long task, except on an element with a `filter` or a `backdrop-filter` (and in a few rarer cases)

## DOM and web APIs

These are the differences you're most likely to hit (the [web APIs](web-apis) guide covers the DOM facade in detail):

- `<canvas>`, `<video>`, and `<audio>` have a few gaps, which the [canvas and media](canvas-and-media) guide lists
- an iframe's `contentDocument` is always `null`, even for a same-origin `srcdoc` frame
- `document.all` is truthy and its `typeof` is `"function"`, where a browser makes it falsy with a `typeof` of `"undefined"`, because Hermes can't make an object falsy. Code that tests `document.all` to detect old browsers takes the old-browser branch. Because `document.all` exists only for that kind of legacy detection, use `document.querySelectorAll("*")` to list every element
- a custom element's `formStateRestoreCallback` never runs, because nothing restores form state
- a classic script's top-level `let`, `const`, or `class` shows up on `window` (`window.x`, `"x" in window`, and `Object.getOwnPropertyNames(window)`), though `Object.keys(window)` and `for...in` leave it out
- when a classic script's first statement is on line one and the script throws, its top-level `let`, `const`, and `class` declarations don't reach later scripts
- reading another script's `let` or `const` before its declaration runs gives `undefined` instead of a `ReferenceError`, because Hermes doesn't check the temporal dead zone
- in a module script, `error.stack` reports shifted columns on line one and after an imported name on the same line, though the `lineno` and `colno` of an `error` event match Chromium
- in an import cycle, an export declared with `let`, `const`, or `class` reads as `undefined` until its module runs, while Chromium throws a `ReferenceError`
- `HTMLScriptElement.supports("speculationrules")` returns `false`, because speculation rules don't run
- a syntax error in code passed to `eval`, or to the async and generator function constructors, reports Hermes's message (such as `1:3:';' expected`) instead of Chromium's
- an error thrown by a call reports the column of the call's opening parenthesis in `colno` and `error.stack`, where Chromium reports the column of the function name or of `new`

## Text

- when emphasis marks (`text-emphasis`) reach past the first or last line of a block, the block grows to fit them, while Chromium lets them hang into the space before or after the block, or into the margins above it (the block's own padding absorbs them on both sides).
- the document ignores the `lang` attribute on `<html>`, so `hyphens: auto` and the language-dependent `line-break` rules only apply inside an element that sets `lang` itself (set `lang` on your root element)
- `font-language-override` computes as in Chrome, but the glyphs of the font follow the content language (`lang`) instead.
- `font-synthesis-weight` and `font-synthesis-style` compute as in Chrome, but whether a missing bold or italic face gets synthesized follows the platform: Android synthesizes it even when the value is `none`, and iOS draws the nearest real face.
