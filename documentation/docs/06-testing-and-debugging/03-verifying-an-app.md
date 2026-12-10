---
title: Verifying an app
---

`sveltenative verify` runs every connected device through the settings that most often break a layout and reports what it finds. Start the dev server and connect your devices (see [driving a device](driving-a-device)), then run it from your app's directory:

```sh
pnpm sveltenative verify
```

```
iPhone 17 largest-text: <nav class="toolbar svelte-1n46o8q"> overflows the viewport (0..431 of 402)
chromium dark: button at 16,320 has no accessible name
verify: 2 problems on iPhone 17, chromium; screenshots in /Users/you/todo/.sveltenative/verify
```

It exits with an error when it finds a problem, which makes it a useful check before you commit or in CI. To check only some devices, pass `--on` with a device's name or a platform.

## The passes

Each device goes through these passes in turn, with its preferences switched for each one, the same way the [`prefer`](driver#prefer) operation does:

- `light`: light mode at the default text size
- `dark`: dark mode
- `largest-text`: light mode with the text size doubled (`font-scale=2`)
- `tablet`: an 820 by 1180 viewport

Simulators and emulators keep their own screen size, which is why only the web page and the headless host run the `tablet` pass. The other passes run at a 390 by 844 viewport on those two devices. Once the last pass finishes, `verify` puts every device back in light mode at the default text size.

## The checks

In every pass, `verify` looks for:

- elements that overflow the viewport horizontally, which is usually the first thing to break at a large text size
- controls (buttons, links, text fields, checkboxes, menu items, and the like) with no accessible name, which a screen reader would announce as just "button"
- differences between the accessibility tree the core computes and what the platform's screen reader actually gets: a missing element, a different kind of element, a different label, a different state (checked, selected, or disabled), a different list or number of actions, or a swipe order that doesn't follow the document.

After the passes, it reads the device's recent console output and counts every error the app logged as a problem. That includes errors from startup. An app that throws while it launches fails the check even if it looks fine.

If a device can't answer a check, it skips that check. The screen reader comparison only runs on simulators and emulators, because the web page and the headless host have no screen reader.

The headless host skips the overflow check, because it measures text with fixed metrics (see [headless tests](headless-tests#text-metrics)) rather than a device's.

## Screenshots

Each pass also saves a screenshot to `.sveltenative/verify`, named after the device and the pass (`iPhone 17-dark.png`, for example). The checks catch what can be measured, and the screenshots cover everything else (contrast in dark mode, a truncated label, or an icon that's the wrong color). We recommend looking through them before a release, which takes a minute.

The headless host draws nothing, so it saves no screenshots.

The [CLI reference](cli) lists the options for `verify`.
