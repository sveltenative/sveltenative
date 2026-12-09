# Notes

The log holds two things: decisions, each with the facts behind it, and deferred bugs. Entries run newest first within each section. A decision takes a few lines; a deferred bug takes one line.

## Decisions

### 2026-12-09: restart from first principles

The previous code is archived under the tags `archive/2026-12-08-main` and `archive/2026-12-08-next`. The axioms and architecture in AGENTS.md come from a design review that compared the candidates below.

- Foundations rejected, kept as references. Lynx has no block or inline layout, fixes its UI-thread engine to PrimJS (ES2019), has an unstable element API, and supports only Tailwind v3. One (onestack.dev v3) has a generic native core, but its source lives in a private repo and it is tied to an experimental Bun/JavaScriptCore AOT engine. Its iOS download is about 32 MB. Exact uses a new language (Contract) with no selectors or cascade. nitroUI is React only, with no CSS and no web target. We borrow One's binary stylesheet and commit rows, nitroUI's synchronous UI thread and pluggable layout, and Exact's driver operations, seekable clock, and `verify` command.
- Custom renderer over a native DOM. NativeScript's svelte-native 5 also moved to Svelte's custom renderer, which shipped in 5.59.0 as experimental. A native DOM would need nearly a whole browser to run bits-ui or melt, which use the DOM heavily.
- Hermes V1 everywhere. Standalone binaries are on Maven Central, one engine runs on both platforms, and apps load bytecode at launch.
- Native APIs. NativeScript's runtime (its Hermes JSI backend) gives reach to every platform API. Curated modules use the Expo Modules 2.0 annotation style, whose Android core is already engine-agnostic.
- Minimum OS: iOS 26 and Android API 28. Supporting anything below iOS 26 means a second, pre-Liquid Glass design for every surface. iOS 26 or later should be on about 93% of iPhones by mid-2027 on Apple's measure. API 28 or later covers about 97% of Android devices. A higher floor buys little, because AndroidX already handles older versions cheaply.
- Android Views for primitives, even though Google put Views in maintenance mode in May 2026. Maintenance means stable, retained views map onto Svelte's mutations, and Tier 2 uses Compose anyway. We revisit this if Google deprecates Views outright, or if a comparison with the native twin shows that Views hold us back.
- No compile-time thread placement. Because JavaScript runs on the UI thread, it updates a view in the same frame as the gesture that changed it.
- Linting. The owner's `@antfu/eslint-config` setup runs with `--fix` on staged files at commit, which took about 3 to 4 s cold for a few files. It runs over the whole repo only at rung checkpoints, which took about 190 s in the old repo. When a rule needs more than a couple of per-file exceptions, we change or drop the rule.

### 2026-12-09: implementation calls for rung 1

- The JS renderer keeps a mirror of the tree. Svelte's renderer API reads the tree synchronously (`getFirstChild`, `getNextSibling`, and `getParent`), so the renderer keeps light JS nodes and sends one-way ops to the core. Event propagation (capture, bubble, and `preventDefault`) runs over that mirror in JS. The core only needs to know which nodes have listeners.
- Because JS allocates node IDs, an op in the buffer never needs a return value.
- The headless host is Node plus the core, through an N-API binding (`crates/node`), which lets tests compile and mount components in-process in milliseconds. A headless host on Hermes follows once the device hosts exist, to catch differences between engines.
- Stylesheets ship as flattened CSS text in rung 1. The core parses them with `cssparser` and `selectors` after Lightning CSS compiles them at build time. The binary stylesheet format waits until parsing shows up in a startup measurement.
- Rust build cost stays low by design: one debug build of the core with its dependencies takes 122 MB, the crate registry takes 58 MB, and a rebuild after editing the core takes about a second. The old repo's disk use came from 36 worktrees, each with its own build folder, which one trunk removes. Dependencies build optimized and without debug info, and our own crates keep line tables only. The Cranelift backend and Cargo's build-folder cleanup are nightly-only, so we stay on stable.
- Because Taffy has no inline layout, the core wraps each run of inline-level content in an anonymous flex row that wraps and aligns items on their baselines. Its `justify-content` follows `text-align`. An inline element that holds only text becomes one measured text leaf.
- Layout snaps every length to Chromium's LayoutUnit (1/64 px, truncated) before Taffy sees it, and keeps the fractional positions that result. Each platform rounds them to device pixels when it draws.
- The Chromium oracle (`tools/oracle`) renders each fixture and the root component of each ladder app twice: once in the headless core, and once as plain DOM Svelte in headless Chromium through Playwright. It then compares every element's border box and a list of computed properties, within a tolerance of 1/64 px. Because it reuses Playwright's cached Chromium, the oracle downloads nothing and runs in `pnpm test` in about a second.
- Both sides of the oracle measure text with Ahem. Instead of downloading one, the repo generates its own Ahem font with opentype.js. The headless measurer copies Chromium's rounding for that font: the glyph advance is the font size truncated to 1/100 px, a run's width is rounded up to 1/64 px, and the normal line height is the ascent and the descent, each rounded to whole pixels.
- Computed values follow `getComputedStyle`: numbers keep 6 significant digits, and colors written with `lab()`, `lch()`, `oklab()`, `oklch()`, or `color()` keep that syntax. Margins report their used value only when they are `auto` or a percentage. Flex and grid items, the root element, and absolutely positioned elements are blockified.
- Native hosts talk to the core through a C ABI (`crates/core/include/sveltenative.h`, generated by cbindgen and checked in `pnpm fast`). The host measures text, hit-tests through the core, and sets `:active` itself with `sn_core_press`, so a press never waits on JavaScript.
- Both hosts pin Hermes V1 `260318099.0.9`, each in one place. iOS takes the `hermes-ios` tarball from Maven Central, which holds the runtime xcframework and the matching `hermesc`. Android links `hermes-android` from Maven Central and compiles bytecode with `hermesc` from the npm package of the same version. Because the Android runtime ships without JSI, its build compiles JSI from the Hermes sources at the matching tag. The build scripts check every download against its published checksum.
- The bundle needs no syntax lowering for Hermes V1: the es2019 build compiles as is, and the hosts provide `performance`, timers, `queueMicrotask`, and `console`.
- Android builds only `arm64-v8a` in rung 1. Because the counter app builds the host library through a Gradle composite build, the library has no wrapper of its own.

## Deferred bugs

- A `calc()` that mixes a length and a percentage resolves to the length alone.
- A text leaf's frame spans the full line width rather than its widest line.
- Because inline elements with element children lay out as nested flex rows, a line cannot break inside them.
- Every update restyles every element against every rule, with no rule index or invalidation.
- `color-mix()` serializes as `rgb()`, while Chromium keeps the mix's color space.
- The `xyz`, `a98-rgb`, `prophoto-rgb`, and `rec2020` color spaces convert as if they were sRGB.
- A percentage `border-radius` resolves against the shorter side of the box instead of each axis.
- Hit testing ignores `z-index` and `pointer-events`, and `:active` ignores controls disabled by a `<fieldset disabled>` ancestor.
- Neither host applies safe-area insets yet, so content can sit under the status bar.
- The Android host draws right-to-left text and `text-align: justify` as left-aligned.
- The hosts provide `setTimeout` but not `setInterval`.
- The root canvas stays white in dark mode.
- The user-agent stylesheet lets buttons inherit `font-family`, while Chromium sets `Arial` on them.
- The iOS host draws CSS radii with circular corner curves, and clips overflow to the border box instead of the padding box.
