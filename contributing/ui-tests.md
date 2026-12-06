# UI tests

The example app's UI tests live in `example/ios/SvelteHostUITests`. This page explains how a test gets a fresh app, and which check replaced each one that moved when the suite was made faster.

## Launches

Call `launch(_:)` instead of setting `launchArguments` and calling `XCUIApplication.launch()`. A test that never calls it gets `launch(["-resetStorage"])` the first time it touches `app`, so a class that opens a catalog page launches once instead of twice.

When the arguments start with `-resetStorage` and the running app was launched with the same arguments apart from `-resetStorage` and `-catalog <page>`, the app resets in place instead of relaunching. The test runner asks it over a loopback connection (`HostLink.swift` in the tests, `HostControl.swift` in the app, Debug builds only) to dismiss its presented view controllers, end editing, reset TipKit's datastore, clear the window's appearance override, stop every runtime, clear storage, and mount a new runtime with the requested page. The app answers once the new runtime has mounted and committed two frames. If any step fails or the app has more than one scene, the app refuses, and the runner relaunches it with the reason printed in the log. Any other arguments, such as a content size category, a language, or `-catalog` without `-resetStorage`, always relaunch the app.

`WarmLaunchUITests` fails if a reset in place leaves stored state, the selected tab, a presented sheet, the keyboard, or an appearance override behind.

## Probing a test or a page

`pnpm probe` runs the UI tests in a test runner that stays up between calls. A probe then answers in seconds, instead of paying for xcodebuild, a simulator boot, and an app launch each time:

```sh
pnpm probe FormControlsUITests/testOpensAndClosesDetails
pnpm probe CatalogFourthEighthUITests TodoUITests
pnpm probe page sn-toolbar-spacer
pnpm probe page sn-toolbar-spacer --largest
pnpm probe stop
```

Each argument names a test class or one test in it. `page` opens a catalog page with `-catalog`, fails on an unknown element, and audits the page at the default text size or, with `--largest`, at the largest. `stop` stops the runner and shuts down its simulator.

The first probe in a worktree creates and boots a simulator named `sn-probe-<hash>-iPhone`, bundles the example app, builds the app and its UI tests, and starts `ProbeServer/testServe` with xcodebuild, which listens on a local port. Later probes skip whatever hasn't changed: a change under `src` or `example/src` rebundles the app, which the running Debug app loads without a relaunch. A change to the Swift sources rebuilds and restarts the runner. The runner exits after an hour without a probe and shuts down its simulator. Its log stays in `build/probe/server.log`.

Probes run the same test code as the suite, with the same warm launches, so a test that passes in a probe can still fail in the suite only because of the order it runs in. `ProbeServer` adds no tests to a normal run.

## Inspecting and driving the probe's app

`pnpm probe` also runs the devtools tools of `sveltenative mcp` on the app that the probe keeps running. It prints each result as JSON on stdout and needs no MCP client and no dev server:

```sh
pnpm probe tree --page button
pnpm probe tap "label=Add one"
pnpm probe find text=1 '{"all":true}'
pnpm probe layout "label=Add one" --page button --largest
pnpm probe prefer '{"textSize":"accessibility5"}'
pnpm probe screenshot shot.png "label=Add one"
pnpm probe run_steps '{"steps":[{"op":{"op":"tap","target":{"label":"Add one"}}}]}'
```

The first argument names a tool: `tree`, `find`, `screenshot`, `tap`, `type_text`, `press_key`, `scroll`, `swipe`, `layout`, `environment`, `prefer`, `run_steps`, `record_start`, `record_stop`, or `replay`. Each `key=value` argument adds a key to the tool's selector (`id`, `testid`, `label`, `text`, `name`, or `index`). A JSON argument passes the tool's other arguments, which `sveltenative mcp` describes. `screenshot` writes the PNG to the file named after it, and `record_start` and `replay` take the recording's file the same way. Pass `--page` to open a catalog page before the tool runs; pass `--largest` to open it at the largest text size. Without them, the tool acts on whatever the last probe left on screen, and the first command launches the app if it isn't running.

The host's devtools inspector answers each operation. Each one goes from the runner to the app over the same loopback link that resets the app (`HostLink.swift` and `HostControl.swift`). The probe builds the example app with `svelteNative({ devtools: true })`, which also bundles the JavaScript devtools handlers that receive `logs`, `clock`, and `perf` from the inspector. A warm command answers in under a second. When `--largest` changes the app's text size, the app relaunches, which takes about 6 s.

## Queries and taps inside the app

`host` mirrors XCUITest's queries, such as `host.buttons["Add"]`, `host.staticTexts.matching(predicate)`, and `host.navigationBars.buttons["Back"]`, but the app answers them. Each read asks the app over the loopback link for a snapshot of its accessibility elements (the label, identifier, value, traits, and element type that XCUITest reads). A snapshot takes about 20 ms, while the same query in XCUITest takes 300 to 700 ms.

`tap()` asks the app to activate the element. The app first checks that the element is enabled and on screen and that a touch at its center would reach it. Then it activates the element through the accessibility API, or sends the action of the UIKit control under that point. The app answers once it is idle: the runtime has run the work that the tap queued and applied its updates, no view controller is in a transition, and the accessibility elements have not changed for three frames. If the app refuses, the test taps the element with XCUITest instead and prints the reason in the log.

Because the app's snapshot holds only the accessibility elements themselves, it misses some elements that XCUITest reports (such as a text inside a button, a progress view, or an item in a system menu). When the snapshot doesn't have an element, `exists`, `appears`, and `disappears` also ask XCUITest. If XCUITest finds it, the test fails and names the element, so a missing element can never pass an absence check by accident. For such elements, query them through `app` instead.

Each host element keeps its XCUITest element in `xcui`. Use that element for what needs real input or what only XCUITest can see: typing and the keyboard, swipes, presses, drags, and other gestures, system UI outside the app, accessibility audits, hit-testability, and frames on screen.

## The catalog walk

`openCatalog(from:to:visit:)` walks the catalog list once, from the top. It reads the rows on screen from the app's accessibility snapshot, opens each row in its range through `host`, and closes the page the same way. To move the list, it asks the app over the same loopback link to scroll by an exact distance, with no drag, fling, or animation. The walk scrolls a row that is only partly on screen fully into view before the tap. It also scrolls a row clear when a touch at its center wouldn't reach it (as happens under the tab bar). If a scroll leaves a gap between the rows it has already seen and the rows now on screen, the walk scrolls back instead of skipping rows. Every walk checks that it opened each row in its range. A walk that reaches the end also checks the number of rows.

At the largest text size, the catalog list re-measures its rows when a page closes. The list can land several screens away from the last row the walk saw (often at a section header). The walk then scrolls back half a screen at a time until that row is on screen again.

## Coverage map

| Old check                                                                                                                                                                                | New check                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Every `app.terminate()`, `app.launchArguments = ["-resetStorage", …]`, `app.launch()`                                                                                                    | `launch(["-resetStorage", …])`: a reset in place with the same fresh storage, runtime, TipKit datastore, presentations, and appearance, or a real launch when the arguments differ. `WarmLaunchUITests` guards the reset.                                                                                                                                                                      |
| A launch in `setUp`, then a second launch with `-catalog <page>`                                                                                                                         | One `launch(["-resetStorage", "-catalog", page])`.                                                                                                                                                                                                                                                                                                                                             |
| `ShareLinkUITests` relaunched with `-catalog sn-share` before each share sheet                                                                                                           | `launch(["-resetStorage", "-catalog", "sn-share"])`, which also starts from empty storage.                                                                                                                                                                                                                                                                                                     |
| `ListUITests.testOpensAContextMenuWithAPreview` waited for animations to finish after the long press and after tapping the menu item, and timed out after 60 s each time                 | The same assertions, with `Quiescence.ignoringAnimations` around those two events. UIKit keeps a pacing animation running while a list row's context menu is open, so the wait could never finish. XCUITest still waits for the main run loop to go idle.                                                                                                                                      |
| Private `soon` helpers in `CatalogUITests` and `MapsUITests`                                                                                                                             | The shared `UITestCase.soon`, which polls the same way.                                                                                                                                                                                                                                                                                                                                        |
| Each catalog quarter dragged through the whole list to collect every row before opening its first page, then dragged back to each row                                                    | One pass that collects rows as it opens them and scrolls by exact distances. Each row is still opened with a tap, checked for an unknown element, and closed.                                                                                                                                                                                                                                  |
| `testAuditsEveryCatalogPageAtTheDefaultTextSize` and `testAuditsEveryCatalogPageAtTheLargestTextSize` audited every page in one test each                                                | Sixteen classes each audit a contiguous eighth of the rows at one size, so that parallel runs spread them across clones: `Catalog…EighthUITests` at the default size and `LargestSizeAudit…EighthUITests` at the largest. They use the same excuses and open and close each page the same way. After any finding, they audit again a second later.                                             |
| `CatalogFirstQuarterUITests` through `CatalogFourthQuarterUITests` opened every page, and the default-size audit opened every page again                                                 | `Catalog…EighthUITests` open each page once with the same tap, unknown-element check, and close, then audit it at the default size on iPhones. On iPads and the iPhone Duo, where the excuses don't apply, they only open the pages, as the quarters did.                                                                                                                                      |
| `audit(_:)` waited a second after every audit                                                                                                                                            | The audit waits a second only before the second audit of a page that had findings, which is when the old wait mattered.                                                                                                                                                                                                                                                                        |
| XCUITest queries, reads, and taps in the tests that don't need real input, such as `PlaygroundUITests`, `NavigationUITests`, `FormControlsUITests`, `TodoUITests`, and `SettingsUITests` | The same queries through `host`, which reads them from the app's accessibility snapshot. For taps, the app checks that the element is enabled, on screen, and reachable, then performs the tap. A tap that the app refuses, such as a tap on a row's text that only a real touch selects, still goes through XCUITest. Typing, gestures, system alerts, menus, and file pickers stay on `app`. |

These launches stay real: the restoration test in `ListUITests`, `TipUITests` with `-catalog ios:tip`, `RouterUITests`, `NavigationUITests` (which opens a URL), `MountFailureUITests`, `ChartsUITests.testReportsWhatTheFingerSelectsOnAnAxisAndOnAPie` (a chart in a later runtime of the same process doesn't report selections yet), and launches with a content size category, a language, or a hardware keyboard setting.
