# Layout engine

Status: accepted, December 2026.

## Decision

`div` lays out with [Taffy](https://github.com/DioxusLabs/taffy) 0.16.1, a Rust implementation of CSS block, flexbox, and grid layout, and the crate in `crates/layout` wraps it in a C interface. `pnpm run layout` builds it into `Frameworks/SvelteNativeLayout.xcframework` for iOS, the iOS simulator, macOS, Mac Catalyst, and visionOS, and each `div` is a SwiftUI `Layout` that owns one level of the tree, with leaf children that the engine measures through a callback, which calls `sizeThatFits` on the real SwiftUI subview.

If an element's parent is neither a `div` nor a lowered stack, the element isn't part of any engine tree, as with a row of `sn-section` or the root of a screen. A fixed size class still sizes it, because the class sends the plain attribute (`width`, `minwidth`, and so on) along with `boxstyle`. Sizes that have no attribute form, such as a percentage, `w-fit`, `w-min`, `w-max`, or `max-w-full`, only arrive in `boxstyle`, so `DeclaredFrame` applies them to the element the way CSS does. A percentage takes its share of the size that SwiftUI proposes. The content sizes come from `sizeThatFits` with a zero width and with no width, the same probes the engine sends to a leaf. An attribute on the element wins over the class, as it does inside a `div`.

The Android and web renderers will link the same crate, through JNI and WebAssembly, behind the same C interface, so that every platform computes the same frames.

## Candidates

- Taffy 0.16.1, built as a `no_std` static library.
- [Yoga](https://github.com/facebook/yoga) 3.2.1, the latest release, which React Native uses.
- The Swift engine from #38, at 9cb5f6b.
- Lynx's Starlight, at lynx-family/lynx 97c3a8f.

## Correctness

Each fixture in `test/layout/fixtures.ts` is a tree of elements with Tailwind classes, mostly `div` and `p`, plus headings and `img`. `pnpm run layout:fixtures` renders the fixtures in Chromium with the Ahem font, whose glyphs are 10-point squares, and records every element's frame in `Tests/SvelteNativeTests/Fixtures/layout-differential.json`. For a text element or an image that a fixture marks as inked, the file also records the bounding box of the pixels it draws, which shows where its text or image sits inside its frame. The box comes from a screenshot in Chromium and from the rendered view in `LayoutEngineTests`. The fixtures cover text whose height depends on its width, content-sized and nested containers, `col-span-full`, `repeat(auto-fill, 100px)`, grid tracks sized with `min-content` or `max-content`, margins, min and max sizes, baseline alignment, absolute positioning, right-to-left layout, heading sizes, text placed by `framealignment` or `align-content`, and images placed by `object-fit`. A frame matches when each of its four numbers is within 0.5 points of Chromium's.

| Engine | Fixtures that match Chromium                                   |
| ------ | -------------------------------------------------------------- |
| Taffy  | 27 of 27                                                       |
| Yoga   | 17 of 27                                                       |
| #38    | 103 of 103 of its own fixtures; it can't express 9 of these 27 |

`LayoutEngineTests` renders the same fixtures with real SwiftUI in an offscreen window and checks every frame, so the 27 Taffy results hold in the app as well as in the engine, and five more fixtures there check the stacks that lowering produces, described below.

Yoga fails the eight fixtures that use grid, because it has no grid layout, and it also fails text sized to its content with `w-fit` and the fixture that uses `order`. Yoga's main branch has `fit-content` sizing, but no release includes it yet, and Yoga has no block layout either, so the benchmark gives it a flex column in place of block layout.

Taffy sizes a flex row whose width is `fit-content` to its max-content width, even when that is wider than the space it has. If a `div` at the root of a tree has `w-fit` and comes out wider than the width SwiftUI proposes, the engine lays it out again at the larger of its min-content width and the proposed width, as Chromium does. A nested `div` doesn't need this, because it is a leaf of its parent's tree. The engine measures a leaf's `fit-content` width itself.

The #38 engine lays out one level of flex or grid children whose sizes are fixed, and it has no block layout, absolute positioning, or baseline alignment, which 9 of the 27 fixtures use.

## Performance

`pnpm run bench:layout` builds Taffy and Yoga into one C++ program and counts retired instructions with `proc_pid_rusage`. The scenario is a padded list of 300 rows, 1,801 nodes in all, where each row is a flex row with a label, a column of two wrapping texts, and a 40-point icon; the numbers are medians of 7 runs on Apple Silicon.

| Engine | First layout | Relayout with no change | Relayout after one text changes | Relayout with every leaf dirty |
| ------ | ------------ | ----------------------- | ------------------------------- | ------------------------------ |
| Taffy  | 39.5 M       | 84 K                    | 777 K                           | 38.8 M                         |
| Yoga   | 24.9 M       | 7.4 K                   | 1.52 M                          | 24.0 M                         |
| #38    | 117.2 M      |                         | 2.16 M                          | 116.6 M                        |

The #38 engine has no tree of its own, so its numbers come from a throwaway Swift test that runs its engine on the same scenario in a release build, where each node caches its measurements per proposal, the way SwiftUI caches a subview's size, and the single-text relayout clears only the changed text and its ancestors.

Taffy's first layout costs 1.6 times as much as Yoga's, and its relayout after a single change costs half as much. Most of the difference is text measurement, which comes from CSS giving every flex item an automatic minimum size (`min-width: auto`), so Taffy needs the min-content width of each text in a flex row or column. The scenario measures text 1,800 times, while Yoga, which skips that rule and lets a flex item shrink below its longest word, measures it 900 times. With a measure function that costs nothing, Taffy's first layout takes 27.7 M instructions and Yoga's takes 22.4 M. The engine already reuses an earlier measurement whenever it returned the width that Taffy needs, and it skips the height when Taffy needs only a width, so what remains is the cost of the CSS minimum size, which the engine keeps because Chromium applies it too.

Relayout after a change is the common case in an app, since a screen lays out once and then updates. In the app, `NodeStore` stamps a revision on each changed node and its ancestors, and the `Layout` cache keeps one leaf per child node, keyed by the node's ID, and marks only the leaves whose style, revision, or rendered content changed as dirty. When an environment value that affects measurement changes, such as the Dynamic Type size, the locale, the layout direction, or the font, the cache marks every leaf dirty.

## Size

The following compares an iOS arm64 executable linked with dead stripping against the same executable without an engine:

| Engine | Bytes added                                         |
| ------ | --------------------------------------------------- |
| Taffy  | 245,400                                             |
| Yoga   | 78,768                                              |
| #38    | about 120,000 bytes of `__TEXT` in its object files |

Taffy is built without the standard library, with its own allocator over `malloc` and a panic handler that aborts, and with the standard library its code was about twice as large.

## Build

- Taffy needs a Rust toolchain only when someone changes `crates/layout`; the built xcframework is committed, and `crates/layout/framework.sha256` records the SHA-256 of the crate's sources and of each static library, which CI checks with `pnpm run layout:check`. A rebuild with the same Rust toolchains gives the same bytes, but the toolchains aren't pinned, so the check compares these hashes and doesn't rebuild. visionOS is a tier 3 Rust target, so its slices build on nightly Rust with `-Zbuild-std`, and Android needs `cargo-ndk` and the web needs the `wasm32-unknown-unknown` target.
- Yoga ships a `Package.swift`, so SwiftPM compiles it directly, and Android and the web have official bindings; it would be the simplest to build, but it has no grid or block layout.
- The #38 engine is plain Swift, so Android and the web would need two more ports of it, and three engines can't guarantee identical frames.
- Starlight is about 9,400 lines of C++ in a GN source set inside the Lynx repository, and that source set depends on Lynx's base library and rapidjson. It has no release of its own, so adopting it means maintaining an extracted fork, which is why it isn't in the tables.

## Lowering

When a native stack gives the same frames as the flexbox engine, the Vite plugin compiles a `div` into an `sn:column` or `sn:row` node (Section 9.10 of `contributing/protocol.md`). `src/tailwind/lower.ts` parses the component with Svelte's parser, edits it with `magic-string`, and returns a source map. It lowers a `div` whose styles describe a flex row or column that doesn't wrap or reverse, with a fixed gap and start, center, or end alignment, and whose only other layout styles are padding, a border, `relative`, `w-fit`, or `w-full`. The styles can come from static classes, a fixed `style` attribute, or a rule in the component's `<style>` block. To resolve each element, the plugin uses a table that adds the component's compiled rules and its fixed style strings to the class table, the way the runtime merges them, so CSS and Tailwind lower the same way. The lowering writes the container styles as attributes and removes them from the source: a container class from the `class` attribute, a container declaration from the `style` attribute, and a container declaration from a rule whose selector is only classes. It also removes any rule that ends up empty, along with each class that no remaining rule names. A column can justify its children to the start, center, or end, and a row can use any `justify-*` class, but a row that stretches its children keeps the `div`.

The host renders a lowered column as `FlexColumn` and a lowered row as `FlexRow`, both inside `LoweredStack.swift`, and each one sizes its children the way the flexbox engine sizes a measured item. In a column, a stretched child takes the width of the column. Any other child takes its max-content width, or the width of the column when that is narrower, but never less than its min-content width. A row runs the flexbox engine's single-line algorithm (flex base sizes, automatic minimum sizes, grow and shrink factors, and justification) over the same max-content and min-content measurements. Both layouts keep each child's measurements in the layout cache until the children change. Like the flexbox engine, both layouts round each measurement up to a 32-bit float and compute child offsets in 32-bit floats from the padding box, so a child that lands near a device-pixel boundary rounds to the same pixel. A paragraph or heading child gets the same longest-word floor as a text child of a native stack (described below). An icon child gets no wrapper, and the host wraps any other child as a flexbox item. The frames match because both paths measure the children the same way.

A fit-content stack goes one step further when its children are only paragraphs, headings, and icons (without layout classes), or nested stacks of the same kind. The plugin marks such a stack `boxitems="native"` and keeps `w-fit` only on the outermost one. At render time, the host renders a native column as a real `VStack`, and a native row as a real `HStack` when at most one of its children can shrink (the next paragraph covers rows with more). When the children no longer qualify, the host falls back to `FlexColumn` or `FlexRow`. Each text child sits in `FitTextLayout`, which gives the text its own ideal width when that fits and otherwise the available width, widened to the text's longest word so that a word wider than the stack overflows instead of breaking. On iOS 26 and later, it measures that word with CoreText only when a word could be wider than the available width. On earlier systems it measures a hidden min-content text instead: the text's own styled string with each word on its own line. It also falls back to that hidden text when the text isn't a plain string (it has inline children such as `<strong>`, markdown, or a span attribute such as `tracking`), when the environment sets a weight, design, italic, case, capitalization, or font fallback, when the text sets `whitespace`, and when it uses a container's default font. The flexbox engine uses the same hidden text for a paragraph or heading that isn't a plain string. When the outermost stack sits in a block box, `FitSlot` sizes it to its content, so the box engine lays it out as a block without measuring it for fit-content first. `WordWidthTests` checks that the CoreText width of a word equals the width SwiftUI gives for the same `Text` across fonts, Dynamic Type sizes, display scales, and bold text.

A row that fills its width with `w-full` is native under the same conditions. Its direct children may also include empty `div` elements that only grow (`flex-1` or `grow`, with a zero or automatic basis and the same grow factor). Two more kinds of children keep a fixed width, so they may sit in any native row: a label that wraps only a checkbox, and a button whose only content is an icon. In CSS terms, every child of a native row either shrinks like text down to its longest word, keeps a fixed width, or takes an equal share of the free space. Chromium gives each child its max-content width and lets the growing `div` elements split what is left. When nothing is left, the children that can shrink give up width in proportion to their max-content widths, down to their min-content widths. An `HStack` gives the same frames when at most one child can shrink. The host renders each growing `div` as `Spacer(minLength: 0)` with a layout priority of -1, set outside the node's modifiers so that the stack sees it, which lets the text get all the width it needs before the spacers share the rest equally. It fixes a checkbox label or an icon button to its ideal width, which is the width `FlexRow` gives it, since a `Toggle` would otherwise take part of the free space. A full-width row without a spacer sits in a full-width frame aligned to the leading edge. With two or more children that can shrink, an `HStack` offers the space to the least flexible child first instead of shrinking the children in proportion, so its frames differ from Chromium's whenever the texts overflow. The host then lays out the same bare children with `FlexRow`, which runs the flexbox algorithm, and wraps only the spacers as flexbox items. The plugin keeps a full-width row out of a native parent stack, where it would widen the parent. It drops `w-full` from a lowered stack that is a row of `sn-list` or `sn-section` when the stack fills the row without the class: when the stack isn't native, or when it is a native row with a direct spacer. The class would only add frame modifiers to every row.

The plugin keeps the `div` when the children include text, a component, a snippet, or raw HTML, when the `div` or a child has a dynamic `class` or `style` or a `style:` directive, and when a child has a `min-w-*` class, a percentage width in a row, or `flex-grow` in a column. It also keeps it when a stylesheet rule selects it that the plugin can't resolve at build time: a global rule, a rule that names its tag, or a rule with an ancestor, a state such as `:hover`, a media query, or nesting. Because a rule whose selector is only classes can style several elements, the plugin edits it only when every element it can select lowers and drops the same declarations; otherwise it keeps all of those elements. `node scripts/lowering.ts --dump` lists every box in the example app along with the reason it didn't lower. The lowered fixtures in `LayoutEngineTests` render the stacks in SwiftUI and compare them with Chromium's frames for the original `div`. Each one has a twin that renders the same markup on the flexbox engine, so that a pattern that lowers matches both. Two of them also have twins styled by a `<style>` block and by `style` strings, which must lower to the same tree and frames.

## Reproducing

- `pnpm run layout` rebuilds the xcframework.
- `pnpm run layout:fixtures` measures the fixtures in Chromium again, and the weekly browser differential checks that the committed frames still match.
- `JSC_useJIT=0 xcrun swift test --filter LayoutEngineTests` compares SwiftUI with Chromium.
- `pnpm run bench:layout` downloads Yoga 3.2.1 and prints the correctness, instruction counts, and sizes above.
