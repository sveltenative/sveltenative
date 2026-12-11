---
title: Chromium oracle
---

Any native difference is a bug, because within the CSS that Svelte Native supports, Chromium emulating a phone is correct by definition for layout, CSS, paint, the DOM, and events. The _oracle_ is how the project holds itself to that. It renders the same Svelte component in two places: the Rust core, through the [headless host](headless-tests), and plain DOM in headless Chromium. It compares every element.

## What it compares

The oracle walks both trees in document order and, for each element, compares:

- the tag, so that both sides built the same tree
- the border box, and the box of each line or fragment of an inline element
- the box of each line of text
- which element a hit test at the box's center lands on
- about 170 computed properties, read with `getComputedStyle` in Chromium and from the core on the other side
- the boxes and computed styles of `::before`, `::after`, and `::marker`
- for SVG shapes, the bounding box and the transform matrix

Boxes match when they're within 1/64px, which is the precision Chromium lays out at. Computed values must match exactly, as strings.

Chromium runs as a phone: a 390 by 844 viewport, touch input with a coarse pointer and no hover, a mobile user agent, and Android's editing behavior. Media queries such as `(pointer: coarse)` and `(hover: none)` answer the way they do on a device.

Two smaller suites use the same setup. One pauses the animations in a fixture and seeks them to a series of times, then compares the animated values. The other compares the accessibility tree (roles, names, and states) with Chromium's, along with the order that Tab moves focus in.

## Text on both sides

Real fonts measure differently on every machine, so both sides use Ahem, a test font in which every character is a square as wide as the font size. In Chromium, the page loads an Ahem font that the repo generates itself and forces it onto every element. The headless host measures text with the same metrics, rounding them the way Chromium does, which makes text layout, line breaking included, exactly comparable.

## Fixtures

A _fixture_ is a Svelte component in `tools/oracle/fixtures`, named for the area it covers (for example `Flex.svelte`, `Tables.svelte`, or `Bidi.svelte`):

```svelte
<!--- file: tools/oracle/fixtures/Buttons.svelte --->
<button>Default</button>
<button class="styled">Styled</button>
<button disabled>Off</button>

<style>
  .styled {
    padding: 8px 16px;
    border: none;
    border-radius: 8px;
    background: oklch(0.6 0.2 260);
    color: white;
    font-size: 16px;
  }
</style>
```

The oracle picks up every component in that folder, along with the accessibility fixtures in `tools/oracle/a11y` and each app's `src/App.svelte` in `apps`. To cover a new case, add a component and run the oracle. Both sides render at 390 by 844. Because `fetch` never resolves on either side, an app renders its loading state.

## Running it

The oracle is part of the repo's test suite:

```sh
pnpm test
```

This builds the core's Node binding and runs every test, the oracle included. To run only the oracle after the binding is built, point Vitest at its folder:

```sh
pnpm exec vitest run tools/oracle
```

Because Chromium comes from Playwright's cache on your machine, the oracle downloads nothing. A fixture that differs fails with one line per difference:

```
#3 <button> rect: chromium 8, 8, 82, 34; core 8, 8, 82, 33
#3 <button> line-height: chromium normal; core 17px
```

Each line names the element's index and tag, then what Chromium reported and what the core reported.

## Platform references

Some behavior belongs to the platform rather than the engine: editing, selection, the UI and values of form controls, and the keyboard. There, each platform follows its own mobile browser (Chrome on Android and Safari on iOS), and the headless host follows whichever one its [`profile`](headless-tests#options) names.

Because desktop Chromium can't stand in for those browsers, the repo keeps a capture of each. A _probe_ in `tools/oracle/src/platform-probes.ts` builds a few elements, acts on them, and returns what it saw (the validation messages of an input, for example, or the keys a text field receives, or a date input's computed styles and the text its chooser shows). To capture them, run every probe in the real browsers:

```sh
pnpm capture-platform
```

The script runs the probes in Chrome on a running Android emulator and in Safari on a booted iOS simulator, then writes `tools/oracle/platform/android.json` and `ios.json` with each browser's version. For the hardware keyboard probe, it registers a keyboard on the emulator through `uinput`, so that Chrome and the system keyboard treat its keys as coming from a real external keyboard. Because Safari on the simulator takes hardware keys only through the Simulator app, this probe runs in Playwright's WebKit with a phone viewport and touch instead. `ios.json` names that browser in `keysBrowser`. Because Playwright's WebKit runs WebKit's macOS key handling with Playwright's own key layout, `ios-source.json` lists each case where iOS takes another code path, with the result iOS gives. NOTES.md cites the WebKit source for each one. `platform.test.ts` runs the same probes in the headless host under each profile and compares the results with the captures, so that `pnpm fast` can check them without a device. You need to recapture after a browser update or when you add a probe. Because Safari doesn't let a page read a chooser's text, the iOS capture records `null` there. The tests in the repo check that text against what the simulator showed.

When a platform-shaped element differs from desktop Chromium's, the oracle leaves it out by name: `PLATFORM_SHAPED` in `tools/oracle/src/properties.ts` lists each selector with the reason. Date and time inputs are on that list, because phones show one chooser button in place of desktop Chromium's segmented fields. Because the oracle's page still sizes them with Chrome on Android's rules, the layout around them stays checked.

## Web gaps

A second tool, `pnpm web-gaps`, finds the edges of the supported subset, while the oracle checks behavior within it. It takes every CSS property, value, selector, at-rule, media feature, and container feature, every HTML element, attribute, and attribute value, and every Web API interface and member, from the W3C's machine-readable specs (`@webref/css`, `@webref/elements`, and `@webref/idl`) and from MDN's browser compatibility data. It then asks the pinned Chromium which of them it ships, and asks the core, the DOM facade, and a headless worker which of them they support.

Each area has a snapshot (`tools/oracle/css-support.json`, `html-support.json`, and `api-support.json`) and a scope file next to it. The scope file lists what's left out on purpose (print-only features, and platform limits with a fallback for each) and gives the reason. If Chromium ships a feature and the native side lacks it, the feature is a gap, unless the scope file lists it. Where Chromium's runtime answer and MDN's data disagree, the snapshot says so instead of picking one.

The snapshots generate the [reference pages](css-properties) and the list of features that cause [compiler warnings](compiler-warnings), so that the docs, the warnings, and the code can't drift apart. A test in `pnpm fast` probes the native side again and fails when it gains or loses support without a new snapshot. `pnpm web-gaps` regenerates every snapshot and prints what changed: features Chromium newly ships, features the native side newly supports, regressions, and disagreements. Run it after you upgrade Playwright (which brings a new Chromium) or the webref and MDN packages.

The snapshots cover only whether a feature is there; how it behaves is the oracle's job.
