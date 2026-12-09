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
- Layout keeps fractional positions, as Chromium does, and leaves snapping them to pixels to each platform.

## Deferred bugs

- A `calc()` that mixes a length and a percentage resolves to the length alone.
- A text leaf's frame spans the full line width rather than its widest line.
- Because inline elements with element children lay out as nested flex rows, a line cannot break inside them.
- Every update restyles every element against every rule, with no rule index or invalidation.
