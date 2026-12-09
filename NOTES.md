# Notes

The log holds two things: decisions, each with the facts behind it, and deferred bugs. Entries run newest first within each section. A decision takes a few lines; a deferred bug takes one line.

## Decisions

### 2026-12-09: documentation on mdsvex

- The site at sveltenative.dev compiles every page under `documentation/docs` with mdsvex 1.x, so each page is a Svelte component. Before Vite runs, the site copies this folder into its source tree, either at a pinned commit or from a local checkout through `DOCS_SOURCE`. A page with only a title is left out until it has a body.
- Pages keep the conventions of the Svelte docs: numbered folders and files, a `title` in the frontmatter, links by slug (`[CSS properties](css-properties)`), and `/// file:` or `<!--- file: --->` as the first line of a code block for its file name. Notes are mdsvex callouts (`:::note`), since mdsvex doesn't read GitHub's `> [!NOTE]`.
- A live example is a component in an `examples` folder next to the page, shown with a fence such as ` ```svelte src=./examples/Counter.svelte run `. The site renders the component above its code, both on the server and in the browser.
- `scripts/docs.ts` writes the generated reference tables into the pages themselves, between `<!-- generated: name -->` and `<!-- end generated -->`, in place of `@include` and the `.generated` folder. Each page then reads whole, both on GitHub and in the site's link checker and table of contents.
- The site build fails if a link points to a missing page or heading, or if two pages share the same slug.
- Prior art checked: svelte.dev's docs pipeline (its markdown renderer, `@include`, file headers, notes, and llms.txt) and the mdsvex 1.x docs on templates, components, highlighting, code that runs, links, and its first-party plugins.

### 2026-12-09: screen readers

- The hosts map the core's accessibility tree onto VoiceOver and TalkBack themselves, without AccessKit's platform adapters (accesskit_ios 0.3 and accesskit_android 0.10). Because those adapters expect the app to draw its own text inputs, they can't hand the screen reader our real UITextField and EditText. They would also add accesskit_consumer, objc2, and jni to the core. Prior art we checked: AccessKit's accesskit_ios and accesskit_android adapters, Flutter's semantics bridge on iOS and Android, Compose's AndroidComposeViewAccessibilityDelegateCompat, and React Native's per-view accessibility props.
- The core sends a platform kind with each node: text, button, link, heading, image, checkbox, radio, switch, text field, search field, adjustable, progress, popup button, tab, option, or menu item. A node with a kind is one element for the screen reader and hides its descendants. Both hosts and `verify` use this rule, so they can't drift apart.
- On iOS, the root view and each surface container return a flat list of UIAccessibilityElements (keyed by node ID) and the real UITextField for text fields. After the first query builds the list, each render applies `sn_core_a11y_changes`. The host posts `layoutChanged` when focus moves, `screenChanged` when a surface opens, and an announcement when a live region changes. It drops the model when VoiceOver turns off.
- On Android, the root view and each overlay pane return an AccessibilityNodeProvider whose virtual view IDs are node IDs. The real EditText joins the tree as a child view with a hint that carries the accessible name. Everything else is flat, while lists, list items, and scroll containers become group nodes with collection info and scroll actions. Hover events drive touch exploration. Because the provider exists only while an accessibility service is on, nothing runs when TalkBack is off.
- Reading order follows the document, as in Chrome and Safari. Tab and Shift-Tab follow the core's focus order on both platforms (key commands on iOS and the root's key dispatch on Android). Before focus moves, each press fires a `keydown` that the page can cancel. Focus that the keyboard moves matches `:focus-visible`.
- The `reader` driver op returns what the platform presents, which it reads back from the UIAccessibilityElements or AccessibilityNodeInfos. `verify` compares that with the core's tree for kind, name, checked, selected, and disabled.
- Measured on feed: with the reader on, a refresh takes about 0.2 ms after a like on both platforms. During a 2 s scroll sweep, Android refreshes about 110 times, and those refreshes take 5 to 16 ms in total with no frames dropped. With the reader off, neither host refreshes at all.

### 2026-12-09: Intl on Hermes

- On the iOS simulator, Hermes V1 has `Intl.getCanonicalLocales`, `NumberFormat`, `DateTimeFormat`, and `Collator`. It has no `Locale`, `PluralRules`, `RelativeTimeFormat`, `ListFormat`, `DisplayNames`, `Segmenter`, `DurationFormat`, or `supportedValuesOf`. Its `NumberFormat` ignores `notation` and `signDisplay`, formats `unit: "kilometer"` in miles, and has no `formatToParts` (its `DateTimeFormat` has no `formatRange`). Libraries hit these at startup: paraglide's runtime and chart utilities construct `Intl.Locale`, date libraries call `formatToParts`, and validation and schema libraries reach for `Segmenter` and `supportedValuesOf`.
- The Vite plugin adds a generated module to the native entry, ahead of the DOM. For each API, FormatJS's own `should-polyfill` decides at startup whether Hermes needs it. If Hermes needs an API, the module puts a placeholder constructor on `Intl` that installs the real one on first use, because FormatJS polyfills read their constructors from the values of `Intl`'s properties. Where FormatJS patches `toLocaleString` and its siblings, the module wraps them too. The first use installs the API's dependencies in FormatJS's documented order, then runs the API's `polyfill-force` (bundled into one script when the plugin starts) and its locale data. Locale data comes from the `intl.locales` option or, failing that, from the paraglide project's `locales`, and it always includes `en`, because libraries often ask for `en-US` by name. `DateTimeFormat` brings all time zone data and keeps the device's time zone. `intl: false` turns this off.
- The default locale follows the device, as in a browser. Each host passes its preferred languages (`Locale.preferredLanguages` on iOS, `LocaleList.getDefault()` on Android) to `navigator.languages`. The runtime picks the first language that a bundled locale covers, or else `en`, and gives it to FormatJS as its host default locale (`Symbol.for("@formatjs/intlHostDefaultLocale")` on `Intl`). The runtime module claims that property before FormatJS's `should-polyfill` modules load, because otherwise they would store Hermes's own default there for good.
- Minified, the size is 1.55 MB (423 KB gzipped) with one locale, plus about 330 KB for each extra locale. Loading every polyfill eagerly took 264 ms on the iOS simulator from source. Evaluating the lazy module takes 71 to 81 ms, most of it parsing.
- In a release build on the iOS simulator, the first `DateTimeFormat` takes about 160 ms, which installs `Locale`, `PluralRules`, `NumberFormat`, and `DateTimeFormat` with English and Turkish data and all time zones. The first Turkish `dateStyle` format then takes another 56 ms, after which `NumberFormat` and `PluralRules` cost nothing. From source, the parts are 30 ms for `Locale`, 6 ms for `PluralRules`, 17 ms for `NumberFormat` with two locales, 32 ms for the `DateTimeFormat` code, 52 ms for English date data, 36 ms for Turkish date data, and 17 ms for time zone data. `Intl.supportedValuesOf("timeZone")` takes 860 ms on first use.
- We keep the `DateTimeFormat` polyfill on iOS, even though Hermes has a native one. The native one matched Chromium in 44 of 87 probes. It splits literals in `formatToParts`, writes Turkish short dates without leading zeros, calls UTC "Greenwich Mean Time", and has no `dayPeriod` or `formatRange`. On Android, Hermes's `NumberFormat` and `DateTimeFormat` match Chromium except for `formatRange`, and we have not yet decided whether to wrap them there.
- We did not adopt FormatJS's native SDK (`@formatjs/react-native-hermes-intl`) for now. It costs about 30 MB per Android ABI with its 351 default locales, a smaller locale set means building it from source, and its guides cover React Native's autolinking but not embedding it into a plain Hermes runtime. It stays the candidate for an opt-in `intl: "native"` host option when an app needs full parity or Temporal.
- Prior art checked: FormatJS's Hermes guides and the per-API polyfill docs (order, `should-polyfill`, per-locale data), and React Native and Expo apps, which load the same polyfills from their entry point.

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

### 2026-12-09: packages

- Svelte Native installs from npm without a repo checkout. `pnpm create sveltenative` writes `^version` ranges for the Svelte Native packages and a `pnpm-workspace.yaml` that turns off the `core-js` postinstall script, because otherwise pnpm fails the install.
- `pnpm pack` (`scripts/pack.ts`) builds `@sveltenative/core`, `@sveltenative/ui`, `@sveltenative/cli`, and `create-sveltenative` with `svelte-package`, which compiles TypeScript to JavaScript with `.d.ts` files and keeps `.svelte` files as Svelte. Each package is staged in its `dist` folder with a generated `package.json` whose `exports`, `imports`, and `bin` point at the `.js` files, and `publishConfig.directory` publishes that folder. Vite and Svelte are peer dependencies, so that an app and Svelte Native share one copy of each.
- The core's Node binding ships as one optional dependency per platform, as napi-rs packages do: `@sveltenative/core-darwin-arm64`, `@sveltenative/core-darwin-x64`, and `@sveltenative/core-linux-x64-gnu`. `pnpm build:node` builds the binding for the current machine. The pack script cross-builds the others with `cargo-zigbuild` for Linux at glibc 2.28.
- `@sveltenative/ios` is the Swift package, with the core and Hermes as prebuilt XCFrameworks that hold only the device and simulator slices. The core's debug symbols are stripped. The generated Xcode project uses the package from `node_modules` as a local Swift package. `@sveltenative/android` holds the host AAR in a Maven repository inside the npm package, which the generated Gradle build adds as a repository. Hermes and the AndroidX libraries still come from Maven Central. In a repo checkout, the CLI builds from the host sources instead.
- The CLI generates the dev apps the same way it generates release apps, into `.sveltenative/dev-ios` and `.sveltenative/dev-android`. Outside a checkout, `sveltenative dev` builds and installs the dev app when the one on the device is missing or comes from another version. In a checkout, it still asks for `pnpm dev-app:ios` or `pnpm dev-app:android`.
- Every build has a default icon (the logo on white) and a launch screen showing that icon on white. `app.icon`, `app.splash.image`, and `app.splash.background` in the Vite plugin override them. iOS gets an asset catalog and `UILaunchScreen`. Android gets an adaptive icon and a layer list as the window background, plus `windowSplashScreenBackground` from API 31.
- `sveltenative build --driver` bundles the hub client, so `sveltenative drive` and `verify` work on a release app. The app connects only when it is launched with a server address (`-SNServer <url>` on iOS, `--es server <url>` on Android). The build also allows local networking on iOS and cleartext traffic on Android.
- During dev, Vite adds a `?v=` version query to every file it resolves under `node_modules`. So the plugin resolves its renderer and its Svelte shim through Vite as well. Without that, a component and `mount` get separate renderer modules, which makes Svelte throw `renderer_cannot_cross`.
- Packed sizes are: the core 103 KB, the UI package 18 KB, the CLI 43 KB, the create package 5 KB, each binding 1.9 to 2.0 MB, the iOS host 10.2 MB (31.6 MB unpacked), and the Android host 4.9 MB.
- Prior art checked: Svelte and SvelteKit (JavaScript with JSDoc, typed with `dts-buddy`), Bits UI (`svelte-package`), tsdown, pnpm's `publishConfig`, napi-rs's per-platform packages, React Native (a Maven repository and a podspec inside the npm package, with Hermes from Maven Central), Capacitor (a Swift package that points into `node_modules`), and the `pnpm-workspace.yaml` that `sv create` writes.

### 2026-12-09: release builds

- `sveltenative build ios` and `sveltenative build android` run a Vite production build of the `native` environment (minified, with a source map) and compile it to Hermes bytecode with `hermesc -O`. The compiler comes from the `hermes-compiler` npm package at the Hermes version the hosts link. The build folds its source map into the JavaScript one.
- The build also passes `-Xes6-block-scoping` to `hermesc`. The runtime turns block scoping on for source, but `hermesc` leaves it off. Without it, every iteration of a loop shares one `let` or `const` binding, so closures created in the loop all see the last value.
- Every build generates the native projects into `.sveltenative/ios` (an XcodeGen spec that uses the iOS host as a local Swift package) and `.sveltenative/android` (a Gradle build that uses the Android host). Apps gitignore both folders and never check them in. The Rust core builds in release with LTO and strips symbols at the final link.
- A release app has a page origin, set with `app.origin` in the Vite plugin, that defaults to `https://localhost`. The hosts answer GET and HEAD requests to that origin from the bundled files (for `fetch`, images, and fonts) and send every other request to the network so that asset URLs stay the same as on the web.
- A SvelteKit release app sets `app.origin` to its deployed server, and `__data.json`, form actions, and API routes go there over the network. The build copies prerendered `__data.json` files into the bundle so that prerendered routes load offline. The client router runs in the app as it does on the web: a navigation fetches route data from the origin, and a full-page navigation reruns the bundled bytecode at the new URL.
- The hosts load the bytecode without copying it. iOS maps `main.hbc` into memory, and Android stores it uncompressed and hands the asset's buffer to Hermes when it is 8-byte aligned. A release app opens no dev socket and loads no driver, unless it is built with `--driver`.
- On iOS the build makes an unsigned `.app` for the simulator or a device. With `--team` it archives and exports an `.ipa`. On Android it makes a release `.apk` and `.aab` for arm64-v8a and x86_64, shrunk with R8. The app is signed with the key named in the `snKeystore` Gradle properties, or with the debug key by default, as in the React Native template.
- `pnpm create sveltenative <dir>` scaffolds a plain Svelte app or a SvelteKit app (`--kit`), with Tailwind (`--tailwind`) and `@sveltenative/ui` (`--ui`) as options. TypeScript is always on. The app depends on the published versions of the Svelte Native packages.
- `pnpm size` builds an app for both platforms (apps/feed by default) and reports the bundle, bytecode, and app sizes. For apps/feed, `main.js` is 1.96 MB (0.54 MB gzipped) and `main.hbc` is 2.23 MB. The iOS device app is 12.3 MB (4.5 MB zipped), and the APK is 19.7 MB (12.1 MB with arm64-v8a alone). The R8 keep rules for Hermes's Intl classes account for 1 MB of it.
- Cold start to the first frame with content, as the median of 7 runs: 297 ms on the iOS simulator against 994 ms for the dev app, and 228 ms on the Android emulator against 2,409 ms for the dev app.
- Prior art checked: Expo's continuous native generation, Tauri's generated XcodeGen project, Capacitor's `capacitor://localhost` and `https://localhost` origins, Workbox precaching, and React Native's template and its `hermesc` flags.

### 2026-12-09: Tier 2 overlays

- An element with `data-sn-surface` (`fit` or `fill`) is a separate layout root. It leaves the main flow and lays out at the width the host sets with `sn_core_set_surface`, with its own safe-area insets and a height that matches its content. Hit testing stays inside each surface. Because the native container draws the chrome, a UA rule drops position, inset, margin, max sizes, transforms, borders, radius, and shadow from a surface root. The host fills the container with the root's background color. Prior art checked: RN Modal and react-native-screens (a separate native root per modal) and Flutter's `Overlay`.
- The Tier 3 seam is one call each way. JS calls `host.native(handle, name, method, json)`, and the host answers with `nativeEvent(handle, type, detail)`, whose string result lets JS answer synchronously. Hosts register factories by name (`sheet`, `dialog`, `alert`, `popover`, and `menu`). Dismiss requests and menu building run synchronously; `dismissed`, `select`, and `detent` reach the component as DOM events. Prior art checked: Expo Modules views and events, plus the synchronous JSI calls of React Native's new architecture.
- `@sveltenative/ui` mirrors Bits UI part for part, so moving from `bits-ui` is an import change and shadcn-svelte wrappers keep working. The Vite plugin's `ui` option resolves `bits-ui` and `vaul-svelte` to it in the native environment only, when the app has `@sveltenative/ui` installed. Parts without a native version re-export Bits UI. It is on by default, because it changes nothing in the web build and nothing for apps without the package. Prior art checked: Zeego and the Bits UI source.
- Sheets use UISheetPresentationController with custom detents from vaul snap points (a fit detent from the content height when there are none) and BottomSheetDialog. Dialogs use a sheet with a fit detent on iOS and a Material card on Android. Alerts use a centered card. Popovers, tooltips, and link previews use UIPopoverPresentationController with the `.none` adaptive style and PopupWindow. Menus whose items are plain data are fully native (UIMenu and PopupMenu). Context menus open from UIContextMenuInteraction and a long press. Prior art checked: Expo UI, @gorhom/bottom-sheet, react-native-ios-context-menu, NativeScript modals, and Flutter's `showModalBottomSheet`.
- Select is built on the native menu. On iOS it is a UIMenu opened from a button, like SwiftUI's menu-style Picker, and on Android it is a PopupMenu. The menu uses radio items for a single value and checkbox items for several values. The trigger keeps the `combobox` role and `aria-expanded` that Bits UI uses. Hidden inputs carry the value for forms. Prior art checked: Zeego, Expo UI's Picker, SwiftUI's Picker styles, and Material's exposed dropdown menu.
- Combobox stays in the DOM, because no native pattern fits both platforms. Neither Zeego nor Expo UI has a combobox. Android's exposed dropdown menu has no iOS counterpart (iOS search suggestions belong to navigation search bars). To make the DOM version work with the soft keyboard, `visualViewport` shrinks by the keyboard height and fires `resize`, which lets Floating UI flip the list above the keyboard. Typing on the soft keyboard fires `keydown` and `keyup` with key `Unidentified` and keyCode 229, as Chrome on Android does. A canceled `pointerdown` keeps focus where it is, as in Chromium, so that tapping a suggestion doesn't close the keyboard first. Prior art checked: Zeego, Expo UI, UISearchController suggestions, and Material's exposed dropdown menu.
- The core sends each side's border style to the hosts. Dashed, dotted, and double borders (when 3px or wider) draw as in Chromium, and the other styles draw solid.
- On Android, the driver's screenshot draws every other window of the app over the host's PixelCopy, including the dim behind modal windows, so that `verify` sees presented overlays.

### 2026-12-09: implementation calls for rung 3

- `sn_core_changes` replaces the full render. It returns the render nodes added or changed since the last call, in tree order with each node's index among its siblings, plus the IDs of removed nodes. The core compares every node's fingerprint only after layout has run. Otherwise it reports the restyled nodes and the nodes whose attributes changed. Because each host keeps its own model of the render tree, a flush costs the host time in proportion to what changed.
- Restyling is incremental: each op marks the element, its subtree, or its descendants for restyle. From the selectors in the stylesheets, the core works out how far a change reaches among siblings (the adjacent sibling, or every following or preceding sibling), the way Blink's sibling invalidation sets do. `:has()` falls back to a full restyle. A child is recomputed only when its parent's computed style changed, except for a change to the root font size, which recomputes everything. A randomized test replays op sequences and checks that the styles and layout match a full update.
- Each element keeps its Taffy node between updates. Only dirty subtrees are rebuilt, together with their anonymous line boxes and text leaves. Because Taffy's `new_with_children` does not detach a child from its old parent and `mark_dirty` stops at the first empty cache, the core attaches children with `set_children` and marks ancestors dirty itself. In a release build with 1,000 posts, liking a post takes 56 µs, a flush with no changes takes 42 ns, appending 20 posts takes 7.5 ms, and a text change that needs layout takes 7.7 ms.
- For long lists, a host synchronously creates platform views in the native scroll callback, only for nodes inside the visible rect of their nearest scroll container plus one viewport length on each side. Views are reused by kind from pools (Android keeps at most 256 of each kind). Prior art checked: UICollectionView and RecyclerView.
- The core lays out images. From the natural size that the host reports for an image, the core computes `object-fit` and `object-position` into the rect the host draws. Before the image loads, the `width` and `height` attributes, which act as presentational hints, give the aspect ratio. In Taffy, images and form controls are replaced elements whose content never counts as scrollable overflow. Every line box gets a strut from its block's font, as in Chromium.
- Hosts load images with Nuke 14.0.0 on iOS and Coil 3.6.3 on Android, which shares the app's OkHttp client. Both decode off the main thread, downsample to the view size, and keep a disk cache. Prior art checked: Expo Image (SDWebImage and Glide) and React Native core (its own loader and Fresco).
- `fetch`, `Headers`, `Request`, `Response`, and `AbortController` run in JS over a small host transport. JS calls `request` and `cancelRequest`, which the host answers with `responded`, `received`, and `completed`. The hosts use URLSession and OkHttp 5.5.1 with their default cookie stores and HTTP caches. `URL` comes from whatwg-url-minimum and `structuredClone` from `@ungap/structured-clone`, as in Expo. Prior art checked: React Native's `fetch` (whatwg-fetch over XHR) and `expo/fetch`.
- `IntersectionObserver` runs in JS. It checks its targets after every flush and every scroll report, using the core's rects (viewport coordinates with scroll applied), clipped by ancestors that hide overflow. It supports `root`, `rootMargin` in px and percent, and `threshold` lists.
- Since Hermes V1 lacks `Array.prototype.toSorted`, `Array.fromAsync`, and the typed array `toSorted`, `toReversed`, and `with`, the globals load those core-js modules.
- On iOS, CoreText draws characters such as ↩ with Apple Color Emoji, while WebKit draws them as text. The iOS text engine adds U+FE0E after an emoji whose default presentation is text, unless a selector, a skin tone, or a zero-width joiner already follows it, or a joiner comes before it.
- The `frames` driver op scrolls a container over a distance and duration on the display link (CADisplayLink, Choreographer, or `requestAnimationFrame`), and reports long and dropped frames. Scrolling the feed 5,000 px in 3 s dropped no frames on the iOS simulator or in Chromium. Since the Android emulator draws with SwiftShader, its numbers mostly measure CPU rasterization. The emulator dropped one frame when freshly booted and 20 to 30 when busy, all reported as slow draw commands, while our scroll work stayed under 4 ms a frame.
- Because the oracle stubs `fetch` on both sides, app pages render their loading state. The headless harness takes an `images` option that gives each `src` a natural size, loads images as it settles, and resets the root scroll for each render.
- `sveltenative verify` reports every error logged since the app started, so a crash at startup fails the check.

### 2026-12-09: implementation calls for rung 2

- Svelte's custom renderer does not support `bind:` on elements yet, so a pre-transform in the native Vite environment rewrites `bind:value`, `bind:checked`, and `bind:group` into an attribute and an event handler. The pre-transform parses each component with `svelte/compiler` and edits the source with magic-string. It handles function bindings, turns the values of number and range inputs into numbers, and runs the component's own `oninput` or `onchange` handler after the write. We delete it when Svelte gives custom renderers a binding hook. Prior art checked: NativeScript's svelte-native, which also rewrites bindings in a preprocessor.
- Native `{@html}`, `innerHTML`, `outerHTML`, and `insertAdjacentHTML` parse markup with parse5, which follows the HTML spec's fragment parsing algorithm. The native pre-transform rewrites `{@html expr}` into a small block that inserts the parsed nodes before Svelte's anchor and removes them when the markup changes, because Svelte's custom renderer rejects `{@html}`. We delete the block once Svelte supports `{@html}` in custom renderers. Prior art checked: parse5 (MIT, used by jsdom), htmlparser2 (faster, but it does not build the spec's tree), and html5ever in the Rust core (spec-compliant, but the JS mirror would need the parsed tree sent back across the bridge).
- A form control keeps its state in attributes (`value` and `checked`). JS owns the behavior a browser gives controls: checkbox and radio toggling (which a click handler can undo with `preventDefault`), label activation, submit and reset buttons, implicit submission (under the HTML rule, Enter submits a form that has no submit button only when the form has a single text field), focus and blur events, and `change` (which fires only after the user edits a field).
- A native tap fires `pointerdown`, `touchstart`, `pointerup`, `touchend`, then the compatibility mouse events and `click`, with real coordinates, in the order mobile Chromium uses. A drag fires `pointermove` and `touchmove`. When a scroll view takes over the gesture, the target gets `pointercancel` and `touchcancel`. Canceling `pointerdown` skips the mouse events; canceling `touchstart` or `touchend` also skips `click`.
- `localStorage` and `sessionStorage` are synchronous in-memory maps. `localStorage` loads once from the host's SQLite store at launch and writes each change through to it, with a quota of 5,000,000 characters. Prior art checked: expo-sqlite's `localStorage`.
- `crypto.getRandomValues` and `crypto.randomUUID` read from the host's secure random source (`setInterval` and `requestAnimationFrame` are provided natively by both hosts).
- The core owns scroll offsets and content sizes. Each host draws native scroll views and reports their offsets back to JS synchronously. `html` scrolls the viewport.
- `env(safe-area-inset-*)` resolves after `var()` (native apps behave as if the page set `viewport-fit=cover`).
- The core supports `text-decoration` (line, style, color, and the shorthand) and propagates it to descendant text. The user-agent stylesheet underlines `a[href]`, `u`, and `ins`, and strikes through `s`, `strike`, and `del`.
- The core supports `color-scheme`, `light-dark()`, and dark system colors. Each node tells its host whether it uses dark colors, and the host draws controls and the root canvas to match. Like Chromium, controls stay light unless the page opts into dark.
- The Vite plugin warns at compile time about each CSS declaration that the core does not support yet. The core answers through `supports_declaration`.
- The driver matches selectors with the core's own selector engine (`sn_core_query`), which the cascade also uses, instead of a parser of its own.
- The headless test harness shares one core across renders, because an unmounted Svelte root can keep a branch node alive.
- `build:node` replaces the Node binding with an atomic rename, because macOS kills a process whose loaded library is overwritten in place.

### 2026-12-09: implementation calls for rung 1

- The JS renderer keeps a mirror of the tree. Svelte's renderer API reads the tree synchronously (`getFirstChild`, `getNextSibling`, and `getParent`), so the renderer keeps light JS nodes and sends one-way ops to the core. Event propagation (capture, bubble, and `preventDefault`) runs over that mirror in JS. The core only needs to know which nodes have listeners.
- Because JS allocates node IDs, an op in the buffer never needs a return value.
- The headless host is Node plus the core, through an N-API binding (`crates/node`), which lets tests compile and mount components in-process in milliseconds. A headless host on Hermes follows once the device hosts exist, to catch differences between engines.
- Stylesheets ship as flattened CSS text in rung 1. The core parses them with `cssparser` and `selectors` after Lightning CSS compiles them at build time. The binary stylesheet format waits until parsing shows up in a startup measurement.
- Rust build cost stays low by design: one debug build of the core with its dependencies takes 122 MB, the crate registry takes 58 MB, and a rebuild after editing the core takes about a second. The old repo's disk use came from 36 worktrees, each with its own build folder, which one trunk removes. Dependencies build optimized and without debug info, and our own crates keep line tables only. The Cranelift backend and Cargo's build-folder cleanup are nightly-only, so we stay on stable.
- The core implements Taffy's low-level layout traits on its own tree. Block, flex, and grid layout go to Taffy, and the core lays out each inline formatting context itself, with UAX #14 line breaking and UAX #9 bidi. It emits one fragment per text node per line, and hosts draw each fragment as a single unwrapped line.
- Layout snaps every length to Chromium's LayoutUnit (1/64 px, truncated) before Taffy sees it, and keeps the fractional positions that result. Each platform rounds them to device pixels when it draws.
- The Chromium oracle (`tools/oracle`) renders each fixture and the root component of each ladder app twice: once in the headless core, and once as plain DOM Svelte in headless Chromium through Playwright. It then compares every element's border box and a list of computed properties, within a tolerance of 1/64 px. Because it reuses Playwright's cached Chromium, the oracle downloads nothing and runs in `pnpm test` in about a second.
- Both sides of the oracle measure text with Ahem. Instead of downloading one, the repo generates its own Ahem font with opentype.js. The headless measurer copies Chromium's rounding for that font: the glyph advance is the font size truncated to 1/100 px, a run's width is rounded up to 1/64 px, and the normal line height is the ascent and the descent, each rounded to whole pixels.
- Computed values follow `getComputedStyle`: numbers keep 6 significant digits, and colors written with `lab()`, `lch()`, `oklab()`, `oklch()`, or `color()` keep that syntax. Margins report their used value only when they are `auto` or a percentage. Flex and grid items, the root element, and absolutely positioned elements are blockified.
- Native hosts talk to the core through a C ABI (`crates/core/include/sveltenative.h`, generated by cbindgen and checked in `pnpm fast`). The host measures text, hit-tests through the core, and sets `:active` itself with `sn_core_press`, so a press never waits on JavaScript.
- Both hosts pin Hermes V1 `260318099.0.9`, each in one place. iOS takes the `hermes-ios` tarball from Maven Central, which holds the runtime xcframework and the matching `hermesc`. Android links `hermes-android` from Maven Central and compiles bytecode with `hermesc` from the npm package of the same version. Because the Android runtime ships without JSI, its build compiles JSI from the Hermes sources at the matching tag. The build scripts check every download against its published checksum.
- Hermes V1 rejects async generators, which Svelte uses in dev, so the build and the dev server both lower syntax to ES2017. The hosts provide `performance`, timers, `queueMicrotask`, and `console`.
- Android builds only `arm64-v8a` in rung 1. The host library and the dev app (`hosts/android/devapp`) form one Gradle build with its own wrapper, which pins the Gradle daemon to JDK 21.
- The dev loop runs on one Vite dev server with two environments: `client` for the web and `native` for Hermes. The native environment's hot channel is a WebSocket hub at `/__sveltenative`. Devices (the dev apps, the headless host, and a headless Chromium page) and controllers (the `sveltenative` CLI) connect to that hub.
- A device fetches a small client from `/__sveltenative/client.js` and runs Vite's module runner over the hub, which leaves Svelte's HMR working unchanged. Because the driver loads into the same module graph as the app, it reads the app's own renderer.
- The dev client prefetches a module's static imports as soon as the module arrives, up to 32 at a time, so that a cold start no longer waits on one round trip per module. An HMR update drops whatever it prefetched.
- All devices share one module graph, which Vite assumes belongs to a single client: once one device fetches an edited module, Vite tells every other device that its old copy is still current. So the hub answers Vite's `cached` and `invalidate` flags for each device by comparing the code it serves with the code that device last received.
- The dev client answers the module runner's repeated requests for a module it already holds from its own cache, until an HMR update or a full reload. That cut the cold start of the largest test app on the iOS simulator from about 40,900 requests to 8,700, and from 27 s to 21.5 s. The hub also marks the module that accepts an HMR update as invalid, so that the runner evaluates it again with its dependencies' new code.
- Hermes V1 cannot parse dynamic `import()`. The dev client build replaces each import expression with a function that rejects, because the code paths that use it (external modules and lazy chunks) never run on a device.
- Driver operations run inside the app: `tree`, `a11y`, `layout`, `styles`, `screenshot`, `tap`, `eval`, `logs`, `clock`, `perf`, and `prefer`, plus `type` and `scroll` for text inputs and scroll views. Because a tap goes through the host's own touch path (hit test, press state, release, and click), neither XCUITest nor Espresso is involved. The web device answers the same operations through Playwright and the Chrome DevTools Protocol.
- Against the running server, `sveltenative dev --ios` and `--android` launch the dev apps (`hosts/ios/DevApp` and `hosts/android/devapp`), which load any app from a server address.
- `sveltenative verify` checks each device in light and dark mode, at the largest text size, and, where the viewport can change, at tablet width. Each pass saves a screenshot and reports controls with an empty name in the accessibility tree, elements that overflow the viewport, and errors logged during the run.
- Prior art checked: Expo Go and the Expo dev client (a prebuilt app that loads bundles from a dev server), Vite's Environment API and module runner, and Exact's driver operations and seekable clock.

## Deferred bugs

- Swipe navigation is untested, since VoiceOver can't run in the iOS Simulator and `adb input` events bypass TalkBack's touch exploration on API 37. Tests read the platform tree through the `reader` op. On Android, they also read it through `uiautomator dump` and TalkBack's own initial focus.
- Neither host offers a long press or custom actions to the screen reader, because the core never sets ShowContextMenu or CustomAction.
- iOS presents lists flat, without list containers.
- On Android, the first Tab after touch input only leaves touch mode, as in other Android apps.
- At the largest text size, an open dialog lays out wider than the screen on both platforms (48 to 464 of 411 on Android).
- iOS driver screenshots miss the keyboard window and the popover's arrow and chrome.
- Android menus register each item's shortcut, but the system draws shortcuts only where menu shortcuts are turned on, which phones don't do. Pressing a shortcut while the menu is open closes the menu without selecting the item.
- The Android driver screenshot draws the other windows in software, which loses their rounded clipping and elevation shadows. On Android 9, it still captures only the host view.
- On iOS, when the anchor moves through a native-driven transition or animation, an open popover doesn't follow it.
- On Android, a sheet's grabber and theme are fixed when the sheet is created.
- Text decorations still propagate into inline-blocks and out-of-flow descendants.
- A textarea's intrinsic width comes from `cols` times the average character width, while Chromium gives the default textarea 271px.
- Android does not draw `:active` styles on controls, because the node data has no pressed state.
- On iOS, a text field's placeholder shrinks at the largest text sizes.
- When two dev servers serve the same app, the second overwrites the app's `.sveltenative/dev.json`. Unless the CLI gets `--port`, it talks to the second server.
- In dev, an app outside the repo needs `server.fs.allow` to load `@sveltenative/core` from the workspace.
- `color-mix()` serializes as `rgb()`, while Chromium keeps the mix's color space.
- The `xyz`, `a98-rgb`, `prophoto-rgb`, and `rec2020` color spaces convert as if they were sRGB.
- A percentage `border-radius` resolves against the shorter side of the box instead of each axis.
- `:active` ignores controls disabled by a `<fieldset disabled>` ancestor.
- Hit testing and `paint_order` sort siblings within each parent, so a `z-index` cannot lift an element above content outside a parent that is not a stacking context.
- 3D transforms are flattened to 2D, and `perspective()` is dropped from rects and hit testing.
- A `url()` in `background-image` serializes as written, while Chromium resolves it against the document URL.
- `container-type: size` and `inline-size` do not apply size containment to layout.
- Container query units used only in `style` attributes do not mark the container dependency.
- A gradient's interpolation hint becomes a single midpoint stop.
- The user-agent stylesheet lets buttons inherit `font-family`, while Chromium sets `Arial` on them.
- The iOS host draws CSS radii with circular corner curves.
- The iOS host does not draw the `blur()` filter.
- The iOS host applies color filters to each painted color instead of to the rasterized element, which leaves images and inline SVG unfiltered and can make `saturate()` and `brightness()` differ from Chromium on blended pixels.
- No host draws `url()` images in `background-image`.
- No host draws `background-clip: text`.
- On Android 9 through 11, the host skips `blur()` and `drop-shadow()`. It draws the color filters through a hardware layer, which clips overflowing shadows and outlines.
- `groove`, `ridge`, `inset`, and `outset` outlines draw as `solid`.
- Every `font-display` value behaves as `swap`.
- `background-repeat: space` and `round` behave as `repeat`.
- On iOS, when a parent that clips or scrolls has a negative `z-index` child, the child draws above the parent's background instead of below it.
- On Android, a web font's glyph coverage comes from its `cmap` only for format 4 and 12 tables; for other fonts, every character in the `unicode-range` counts as covered.
- On Android, a scroll container with `pointer-events: none` still scrolls under a drag.
- No host draws an image's `alt` text when the image fails to load.
- Nuke's memory cache on iOS keeps its default limit (768 MB on the simulator).
- When any rule depends on an ancestor's state (such as `:hover` or `:focus-within` on an ancestor), a state change restyles every ancestor's whole subtree.
- `sveltenative drive` reads a negative number argument as an option unless it comes after `--`.
- A native SvelteKit build never checks its version against the server, so an installed app keeps calling a server that may have moved on (version skew).
- A native SvelteKit app's first frame waits on the network, because the first route's server data arrives over `__data.json` before anything renders.
- `MutationObserver` is a stub that never reports a mutation.
- On native, `FormData` leaves out file inputs.
- On native, `sessionStorage` lives in the JS context, so a full-page navigation loses the scroll positions and snapshots that SvelteKit keeps there.
- Like `createElement`, `cloneNode` creates core nodes that stay in the core when nobody inserts them.
- The `back` driver op returns as soon as `popstate` fires, without waiting for SvelteKit to finish the navigation, while `goto` waits.
- SvelteKit's router handling of GET forms is untested on native.
- A POST form submitted without `use:enhance` loses the action's result, because the facade posts with `fetch` and then reloads at the response URL.
- `avdmanager` writes `target=android-0` into a new AVD's config.
- When the Android dev app reloads, it drops a driver reply sent in the same turn.
- In dev on Hermes, SvelteKit's `history_api_conflict` warning fires for Kit's own history calls, because Hermes stack frames defeat Kit's caller check.
- Editing `@sveltenative/core` source while a device is connected can leave Kit's root and a route on different renderer instances (`renderer_cannot_cross`) until the dev server restarts.
- Inline SVG does not draw masks, filters, patterns, `marker-mid`, `<text>`, or `<style>`.
- The iOS host draws SVG gradients with a `reflect` or `repeat` spread method as `pad`.
- The Android host ignores the focal point of a radial SVG gradient below API 31.
- SVG children ignore `transform-box` and any percentage in `transform-origin`.
- The user-agent `title { display: none }` rule also matches SVG `<title>` elements.
- The SVG geometry properties (`r`, `cx`, `d`, and CSS `width` on `<rect>`) only work as attributes.
- `clip-path`, `clip-rule`, and `mask` on SVG children only work as attributes.
- If an `<svg>` flex item has only a CSS height and a `viewBox`, it gets the ratio width, while Chromium gives it 0.
- The core ignores `@starting-style`, so an element's first style never starts a transition.
- Custom properties always animate discretely, even when `@property` registers a syntax.
- Keyframe `composite: add`, `accumulate`, and `animation-composition` behave as `replace`.
- Gradient stops in `background-image` animate discretely.
- Background position and size lists of different lengths animate discretely.
- `animation-timeline` with scroll and view timelines is not supported.
- Both hosts tick animations on the main thread; neither hands transforms or opacity to Core Animation or the RenderThread.
- In native dev, a module fetch once hit Vite's 60-second transport timeout, which took the dev server down.
- The accessibility tree exposes an inline `<svg>` as one image and leaves out its children, while Chromium exposes the children that have a title or a role.
- Because AccessKit has no subscript or superscript role, `<sub>` and `<sup>` get no role of their own.
- The accessibility tree does not expose `aria-relevant`, because AccessKit has no property for it.
- In a release build, resizing the feed app with 1,000 posts costs about 28 ms of core time, while Chromium lays out the same tree in 7.4 ms. Taffy and line breaking take about 10 ms of that; the rest goes to the host frame diff and the accessibility bounds, both of which revisit every node that moved.
- On Android, a view with an outer box shadow and opacity below 1 applies its opacity to each child separately instead of as a group, so overlapping children show through each other while the view fades.
- On native, `document.fonts` holds only the faces that come from `@font-face` rules: the `FontFace` constructor throws a `TypeError`. `add()` accepts only faces that are already in the set.
- The user-agent stylesheet lacks three of Chromium's rules: `overflow: clip` on `img`, `appearance: auto` on `button`, and `border-radius: 50%` on radio inputs.
- The `width` and `height` attributes of an image do not produce Chromium's `aspect-ratio: auto <width> / <height>`.
- The cascade maps logical properties such as `margin-inline-start` to the left or right side without looking at `direction`, so in right-to-left text they land on the wrong side.
- A relatively positioned inline element ignores a percentage `top` or `bottom`.
- `getComputedStyle` reports the sizes of `min-content`, `max-content`, and `fit-content` as `auto` or `none`, `break-spaces` as `pre-wrap`, and `oblique` as `italic`. It also drops the `unsafe` alignment keyword. Both happen because the core collapses some values when it parses them.
- `getComputedStyle` returns an empty string for `cursor`, `float`, `text-shadow`, or `text-decoration-thickness`, because the core does not store them. The core also does not serialize the `grid` or `list-style` shorthands.
- An element with no `font-family` reports `system-ui` from `getComputedStyle`, because that is what both hosts draw, while Chromium reports its default font.
- The core ignores images in `content` and `@counter-style` rules.
- A `::before` or `::after` with only spaces as its content gets an empty accessible name, while Chromium keeps the spaces.
- An absolutely positioned box inside a relatively positioned inline box uses the wrong containing block.
- When an outside list marker is taller than the first line and pushes the content down, the extra height is missing from the list item's min-content and max-content sizes.
- Hosts paint a table's background and border over its captions too, while Chromium paints them only around the grid.
- Hosts draw collapsed table borders as two half-width borders in the winning edge's color, so double, dotted, and dashed collapsed borders look different from Chromium.
- Hosts paint borders on table rows and row groups in the separated border model, where Chromium paints none.
- Tables ignore `visibility: collapse` on rows and columns, `empty-cells` and `position: relative` on cells and rows, and percentage heights inside cells.
- An absolutely positioned child of a table, row group, or row lands in an anonymous cell instead of leaving the flow.
- A table part inside an inline box is not wrapped in an anonymous inline table.
- `text-align: -webkit-center` on captions centers their text but not their block children.
- Only the darwin-arm64 binding has run, while the darwin-x64 and linux-x64-gnu bindings build but are untested. There is no binding for Windows or for Linux on arm64.
- The `.ipa` export with `--team` is untested.
- The host's R8 keep rules cover the JNI entry points found so far; a class that R8 strips by mistake only shows up as a crash at runtime.
- A full-page navigation in a release app is untested on a device.
- Native has no `Intl.DurationFormat`.
- Native menus drop the icons inside menu items.
- A native sheet with no snap points can open taller than its content, which leaves a blank band below it.
