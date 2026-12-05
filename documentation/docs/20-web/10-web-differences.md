---
title: What works differently on the web
---

The web build renders the same components to HTML and CSS, but a few parts of the native vocabulary don't carry over. Each native element that has a web version becomes a Svelte component, HTML elements stay HTML, and SvelteKit renders every screen on the server before the browser hydrates it.

## Elements without a web version

These elements have web versions: `sn-screen`, `sn-stack`, `sn-link`, `sn-split`, `sn-tabs`, `sn-tab`, `sn-toolbar`, `sn-toolbar-spacer`, `sn-menu`, `sn-search`, `sn-list`, `sn-section`, `sn-swipe-actions`, `sn-section-actions`, `sn-edit-button`, `sn-table`, `sn-table-column`, `sn-table-row`, `sn-empty`, `sn-label`, `sn-icon`, `sn-control-group`, `sn-context-menu`, `sn-drag-image`, `sn-share`, `sn-date-picker`, `sn-timeline`, `sn-inspector`, `dialog`, and `time`.

The elements that `src/dom/unsupported.json` lists (such as `sn-bar` and `sn-tab-group`) have no web version. While you develop, each one shows a placeholder that names the element and links to this section, followed by its children. A production build renders only its children. Any other `sn-` element, such as a native component that the app registers, also renders only its children. `sn-actions` renders nothing, since its actions are for VoiceOver. Once your app passes the add-on's components to `svelteNativeWeb()`, the add-on's elements, such as `chart` and its marks or `mapview` and `mapmarker`, have web versions, as the sections on charts and maps show.

An `sn-table` renders as an HTML `<table>`, with its column titles in a `<thead>` and its rows in a `<tbody>`. When the table has `selection`, `onselectionchange`, or `multiple`, it becomes an ARIA grid: the arrow keys, Home, and End move between rows, and in a table that selects one row, the selection follows the focused row. In a table with `multiple`, a click or Space adds or removes a row, Shift with a click or an arrow key selects the range from the last row you picked, and Control-A or Command-A selects every row. When the window is narrower than 48rem, the table hides its headers and shows only its first column, as it does on iPhone.

In an `sn-list` or `sn-section`, a row with `sn-swipe-actions` slides open when the user drags it sideways with a mouse, a pen, or a finger, and shows the actions on the edge it moved away from, which follows the writing direction on a right-to-left page, and a long swipe runs the first action unless `fullswipe` is `false`. Once a row is open, a tap anywhere else closes it without activating the row. The actions are ordinary buttons placed after the row's content, so the Tab key reaches them, and the row opens when one of them takes focus. When the list or section has `ondelete`, a row without trailing actions gets a Delete action the same way it does on iOS. `sn-edit-button` turns edit mode on and off for every list on its screen, in step with each list's `editing`. In edit mode, rows show a delete control when the list or section has `ondelete` (the control shows a confirmation before it deletes), and a reorder handle when it has `onmove`. The handle moves the row when the user drags it or presses the Up or Down Arrow key, and `ondelete` and `onmove` receive the same positions that iOS sends. The buttons in `sn-section-actions` appear after the section's rows, and `sn-control-group` joins its controls into one `group` that its `title` or `label` names.

An `sn-split` works as it does on iPad when the window is at least 768 pixels wide, with its columns side by side, `visibility` picking the columns that show, and a sidebar button in the leading column's bar changing `visibility` (as on iOS, each element child of the split is a column, in the order it appears, except for a `dialog` or `sn-inspector`, an attachment such as `sn-search`, `sn-toolbar`, or `sn-bar`, and any child that has a `slot`, has `removed`, or is positioned `absolute` or `fixed`). In a narrower window, it shows only the `compactcolumn`, with a back control to the column before it, and the browser's Back button also returns to that column. An `sn-link` with a `value` in a column shows the next column, which is how a link in the sidebar opens the detail. An `sn-screen` or `sn-stack` column gets the back control, and the sidebar column is a `navigation` landmark inside the app's `main` landmark, even in the HTML that the server renders.

A `dialog` is the browser's own `<dialog>`: `open`, `bind:open`, `showModal()`, and `close()` drive it, and `bind:this` gives the `HTMLDialogElement`, so the page behind a presented dialog is inert, and focus moves into the dialog and goes back to the element that had it when the dialog closes, while `presentation` and `role` only pick its style. In a window narrower than 768 pixels, a sheet slides up from the bottom, rests at the smallest of its `detents`, and shows a grabber that moves it through the other heights when the user drags it, clicks it, or presses Enter on it; in a wider window, a sheet is a centered card sized by `sizing`. A sheet with `backgroundinteraction` opens with `show()`, so the page behind it stays usable. `presentation="full-screen"` covers the window, and `presentation="popover"` sits next to the element that contains it through CSS anchor positioning, and opens as a sheet in a narrow window unless `adaptation` is `none` or `popover`. With `role="alertdialog"`, the dialog is an alert, or with `presentation="sheet"` an action sheet, which a wide window anchors like a popover and a narrow window shows at the bottom with its Cancel button, and any button in either closes it after its click handler runs.

Escape, or a click outside a sheet, popover, or action sheet, dismisses a dialog the way a swipe does on iOS: it fires `cancel` and then `close`, unless `closedby` is `none`. With `confirmdismiss`, the `cancel` event is cancelable, so the app's `oncancel` can call `preventDefault()` and open its own alert instead, and closing a dialog also closes the dialogs it presents. The server renders an open dialog with the `open` attribute, so its content shows without JavaScript, and hydration presents it as a modal; the server leaves a closed dialog's content out, and the browser adds it once the page hydrates.

`sn-inspector` is a column at the trailing edge of its screen, `columnwidth` wide, in a window at least 768 pixels wide, and a sheet with the same presentation options in a narrower window, and it moves between the two as the window resizes; dismissing the sheet sets `presented` to `false` and fires `presentedchange`.

`sn-share` is a button that passes its `item` to the browser's Web Share API, with `subject` as the share's title and `message` in its text; it shares files only when `navigator.canShare` accepts them. The browser's share sheet shows no preview, so `preview` does nothing on the web. In a browser without the Web Share API, the button copies the link to the clipboard instead, or the text when the item has no link, and shows Copied for a moment. Only `http`, `https`, `mailto`, `tel`, and `sms` URLs count as links, the button never shares or copies a `javascript:`, `vbscript:`, or `data:` URL, and it's disabled when nothing is left that it can share or copy.

`sn-date-picker` shows a month as a calendar grid that follows the WAI-ARIA date picker pattern: the arrow keys move by a day or a week, Home and End move to the start and end of the week, Page Up and Page Down move by a month, Shift with Page Up or Page Down moves by a year, and Enter or Space picks the focused day. Weeks start on the first day of the user's locale, with the month and weekday names taken from `Intl`. The `value` is a `YYYY-MM-DD` string, or an array of them with `multiple`, that names the same day in every time zone, while a `min` or `max` given as a `Date` or as an ISO 8601 time is read as a day in the user's time zone. Days outside `min` and `max` can't be picked, and a value that isn't a real day, such as `2026-02-30`, leaves the calendar with no day picked and the value as it was. The children label the calendar for screen readers but don't show, as on iOS.

`sn-timeline` redraws its `time` children on its schedule without running the app's code again. The `everysecond`, `everyminute`, and `{ periodic }` schedules tick on whole intervals, as they do on iOS, `animation` redraws on every animation frame, and `paused` holds the last tick. A `time` element formats its date with `Intl` in the `date`, `time`, and `style` formats that it takes on iOS, and its `relative`, `offset`, and `timer` styles update every second.

The elements with web versions ignore the attributes that exist only on iOS, such as the tokens and scopes of an `sn-search` or the `effect` of an `sn-icon`.

## HTML controls

On the web, HTML controls stay HTML elements, and their handlers receive the browser's own events, such as `input`, `change`, `submit`, and `reset`.

`bind:selection` on an `input` or `textarea` works as it does on iOS, where the bound range follows the caret and the selected text, and setting it moves them.

A checkbox with `switch` has the `switch` role, which Safari draws as its own switch and other browsers draw with CSS. On the web, a checkbox without `switch` stays a checkbox, though iOS draws every checkbox as a toggle.

A `select` with `variant="segmented"` shows its options as a row of segments, which screen readers announce as a radio group, and the arrow keys move the choice while skipping disabled options. The `select` itself stays in the form, so `bind:value`, the form's data, and the `input` and `change` events work as they do without a variant. `inline` shows every option in a list box, `wheel` shows five rows of one, and `menu`, `navigation`, and `automatic` use the browser's drop-down. A `select` with `multiple` shows every option unless its `variant` is `menu` or `navigation`; a `variant` that iOS doesn't know works like `automatic`.

An `input type="number"` with a `format` shows its number as text in that format, using the separators of the user's locale from `Intl.NumberFormat`. When the field loses focus or the user presses Return, the web build reads the text the same way iOS does: it accepts the locale's group and decimal separators and the format's currency or percent sign, a blank field clears the value, and other text sets `validity.badInput` with the message "Enter a number." and keeps the last number. The input's `value` and the form's data hold the plain number, which the Up and Down Arrow keys step. The text field takes the focus and the keys, so `document.activeElement` is the text field, and `keydown` handlers on the input don't run. A `format` that isn't an object adds no formatting, and a currency without a three-letter code formats as a plain number. The browser checks `step` on a number input without a `format`, which iOS doesn't, so give it `step="any"` when it takes fractions.

An `img` with `fit` sets its `object-fit`: `fit` contains the image, `fill` covers the box, `stretch` fills it, and `tile` repeats the image from the top-left corner. An `img` without `fit` contains its image, as a framed image does on iOS; a `fit` that iOS doesn't know adds no style.

A `label` that holds an `input`, `select`, `textarea`, or `output` lays out as a row, with its text at the start and the control at the end, and an `output` shows in the secondary color.

Since a `form` never navigates or reloads the page, read its data in `onsubmit` with `new FormData(event.currentTarget)`. Pressing Return in a field submits the form, as it does on iOS, and a reset fires `onreset` without restoring the controls' default values, so set the state the controls show in `onreset`.

A `fieldset` with `disabled` disables the controls inside it, except the ones in its first `legend`, and gives the links and segmented selects inside it `aria-disabled` and a `tabindex` of -1, as `disabled` does on other elements.

## Icons

`svelteNativeWeb()` takes the same `icons` option as `svelteNative()`, and an `sn-icon` draws as an inline SVG with paths from the same icon sets the native build draws. On the web, a name without a set resolves in Lucide unless the option names another default set for `web`, so add `@iconify-json/lucide` to the app's dev dependencies. SF Symbols draw only on Apple platforms, so an `sf:` name draws the icon of the alias whose `sf` name matches it, such as Lucide's heart for `sf:heart.fill` through the built-in `favorite` alias. When no alias matches, give the `sn-icon` a `web` name or add an alias to the `icons` option; otherwise the build fails with an error that names the icon and the file. An `sn-label`, `sn-menu`, `sn-empty`, or `sn-tab` takes only one `icon`, so an `sf:` name there needs an alias.

The build bundles only the icons that the app names in an icon attribute, such as an `sn-icon`'s `name` or an `sn-label`'s `icon`, including each name in a conditional expression, so a string elsewhere in the app that happens to match an icon's name adds nothing. As on iOS, a name that the app computes from data has to be in `icons.include`: while you develop, an `sn-icon` whose name isn't in the build stops the page with an error that names it, and in production it draws nothing. The paths come only from the icon sets, so the name itself never becomes markup, and an app's SVG file can hold only shapes, without scripts, event handlers, or links.

An icon without a `label` is hidden from screen readers, as it is on iOS, and an icon with one is an image with that name. `size` sets the icon's width and height in pixels, `color` sets the color of every path that uses the current color, and `strokewidth` replaces the width of each stroke. The attributes that only SF Symbols use, such as `variant`, `rendering`, `colors`, and `effect`, have no effect on the web.

## Images

An `img` or `sn-label` whose `src` is an `asset:` name, such as `asset:Logo`, draws the same image set that iOS draws from the app's asset catalog. `svelteNativeWeb()` reads every `.xcassets` folder under `ios/`, or the folders that its `images.catalogs` option lists, and takes each image set's universal or iPhone images in the light appearance. The image's `srcset` lists each scale, such as `2x` and `3x`, so the browser picks the file that suits the screen's pixel ratio and draws it at the same size in points as iOS does. A folder in the catalog that provides a namespace adds its name, as in `asset:Icons/Badge`, and since browsers can't draw PDF or HEIC files, naming an image set that holds only those formats fails the build.

A relative `src`, such as `photos/beach.jpg`, draws the image at that path inside one of the folders that the `images.resources` option lists (the folders whose files the app bundle holds), and a file named with `@2x` or `@3x` draws at that scale, as it does on iOS:

```ts
svelteNativeWeb({ images: { resources: ["ios/App/Resources"] } });
```

Any other relative path, and any URL such as an `https:` or `data:` URL, stays as the app wrote it, so the browser loads it from the app's `static` folder or from the network.

The build copies these images into its assets under hashed file names, and an `asset:` name written in the markup that isn't in a catalog fails the build with an error that names both the name and the file. Because iOS also resolves a `src` that the app computes at run time, the build includes every image in the catalogs and the resources folders, and a computed `asset:` name that isn't among them draws nothing, as on iOS; while you develop, it also logs an error. Only the names in that table resolve, so a name such as `asset:../secret` or `asset:javascript:alert(1)` never turns into a URL.

## Charts

The `@sveltenative/charts` add-on draws its charts as inline SVG on the web. Pass its components to `svelteNativeWeb()`, the same way a native app passes `SvelteCharts.components` to its `SvelteView`:

```ts
import { charts } from "@sveltenative/charts/web";
import { svelteNativeWeb } from "@sveltenative/core/web";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [svelteNativeWeb({ components: charts })],
});
```

A `chart` lays out its marks the way Swift Charts does, with each axis fitting the data: a numeric axis includes zero and ends on a round tick unless `xdomain` or `ydomain` sets its range, a date axis puts its ticks on calendar boundaries, and each series takes its color from `colors` or from the default palette in the order the series first appears, with a legend at the bottom unless `legend` moves or hides it. Every mark draws on the web, with its `label` drawn as a caption, including `barmark` with its stacking and corner radius, `linemark` and `areamark` with their interpolation, `pointmark` with its symbol and size, `rulemark`, and `sectormark` with its inner radius, angular inset, and corner radius. The web build skips the marks that iOS skips (such as a mark with a `NaN` value or with an x that doesn't match the axis) and logs the same warning while you develop. Colors go through the same checks as modifier colors, so a color that the web build can't check draws in the default color, and labels and series names are always plain text.

Screen readers read the chart as an image whose label is a summary like the one VoiceOver reads for a Swift Charts audio graph, which names the kind of chart, its series, and the range of each axis, and a visually hidden table after the image lists the values of every mark. When the pointer moves over the chart, the chart sets `xselection` and fires `xselectionchange`, or sets `sectorselection` and fires `sectorselectionchange` over a pie, and the value goes back to `null` when the pointer leaves the chart or a finger lifts from it.

The server renders each chart at 400 by 200 pixels, and the browser scales that drawing to fit the chart's box, so the chart shows without JavaScript. Once the page hydrates, the chart redraws at the size of its box and again whenever the box resizes. The server can't know the user's locale and time zone, so it formats numbers and dates in `en-US` and UTC until the page hydrates, when the chart switches to the user's own.

## Maps

The `@sveltenative/maps` add-on draws its maps with [MapLibre GL JS](https://maplibre.org) on the web. Install `maplibre-gl` first, then pass the add-on's components to `svelteNativeWeb()` together with the URL of a MapLibre style, the same way a native app passes `SvelteMaps.components` to its `SvelteView`:

```ts
import { maps } from "@sveltenative/maps/web";
import { svelteNativeWeb } from "@sveltenative/core/web";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    svelteNativeWeb({
      components: maps({ style: "https://tiles.example.com/style.json" }),
    }),
  ],
});
```

Svelte Native doesn't pick a tile provider for you, because MapKit's maps only draw on Apple platforms, OpenStreetMap's tile servers don't allow apps to use them as a map backend, and an API key can't ship inside a library. We recommend OpenFreeMap's MapLibre styles, which are free and need no API key or sign-up. Use `https://tiles.openfreemap.org/styles/liberty` for the standard look, and `https://tiles.openfreemap.org/styles/positron` or `https://tiles.openfreemap.org/styles/bright` as alternatives:

```ts
maps({ style: "https://tiles.openfreemap.org/styles/liberty" });
```

MapLibre displays the attribution that OpenFreeMap requires, and you can also use another hosted provider, such as MapTiler or Stadia Maps, or tiles that you host yourself, such as a Protomaps build. To give each `mapstyle` its own map, pass an object such as `{ standard, imagery, hybrid }`, and a `mapstyle` without a URL shows the standard style. Without any style, the map draws its markers on a plain background and logs a warning while you develop, and the style URL comes only from this option, never from the app's markup. MapLibre loads in its own chunk when a page first shows a `mapview`, so pages without a map never download it.

A `mapview` shows the region around `latitude` and `longitude` with `span` degrees across, and it fires `regionchange` with the region it shows each time the camera stops moving. As on iOS, it doesn't move again when the app sets its center to the region that it reported, and without a center it frames its markers. The web build skips a marker or center whose coordinate isn't a finite number on Earth and logs a warning while you develop. A marker's `tint` goes through the same checks as modifier colors and draws in red when the web build can't check it, its `title` is always plain text, and the web build looks up its `symbol` in your icon sets like any other icon, so an SF Symbol name such as `building.columns` needs an alias for the web.

The map takes keyboard focus, where the arrow keys pan and the plus and minus keys zoom. Each marker is a button, named by its title, that follows the map in the tab order, and Enter or Space selects it and enlarges its balloon, while Escape clears the selection. Until the map shows them, markers outside the visible region stay hidden from the keyboard and from screen readers.

The server renders the map's box at its size with its markers as a list of buttons, so the places show without JavaScript. Once the page hydrates, MapLibre draws the map in that box and places each marker on it.

## Platform elements

In a web build, `platform` from `@sveltenative/core/platform` is `"web"`, and as in an Android build, an `ios:` or `android:` element or attribute fails the build with an error that names its line, unless it sits inside an `{#if}` that rules out the web, such as `{#if platform === "ios"}`, or in a file named for its platform, such as `Tip.ios.svelte`. The web build leaves those elements out, so they render nothing, and an import of `Foo.svelte` picks `Foo.web.svelte` when that file exists.

An app that uses these elements and attributes outside such a branch, such as in the example app's catalog, can pass `platformMarkup: "placeholder"` to `svelteNativeWeb()` instead. The build then leaves out each `ios:` or `android:` attribute, and each `ios:` or `android:` element shows a placeholder while you develop and renders nothing in production.

## Modifier attributes

The web build turns most modifier attributes into CSS on the element itself, so the HTML that the server renders already carries them. A value that's fixed in the markup, such as `padding={16}`, becomes part of the element's `style` attribute at build time, and a value that changes with state, such as `opacity={faded ? 0.5 : 1}`, updates the style at run time. The modifiers come after the element's own `style`, so they win over it, as they do on iOS. Lengths are in CSS pixels, which match iOS points; a bare `padding` adds 16 pixels, and named colors such as `red`, `secondary`, and `systemGray` use their iOS light and dark values. A value that the web build can't check as a whole CSS value, such as a color with `url(` or a `;` in it, adds no style at all. On an element that isn't a form control, `disabled` works as it does on iOS: it sets `aria-disabled` and turns off pointer events, disables the form controls inside the element, and gives the links and other focusable elements inside it `aria-disabled` and a `tabindex` of -1, so the keyboard can't reach or activate them while screen readers still read them as dimmed, and turning `disabled` off restores them, and the `focusable` modifier also sets `tabindex`.

Some values draw nothing on the web: a negative `padding`, a `clipshape` path, a mesh gradient, a color's `.gradient`, and a linear gradient whose start and end points aren't opposite each other. Materials draw as a blurred, translucent fill, corners are circular rather than continuous, and a `circle` clip shape also clips the element's box shadow.

The package's `src/dom/unsupported.json` lists the modifiers that have no effect on the web, along with the reason for each. They include the animation attributes such as `transition`, `phases`, and `matchedid`, and `pressed` and `hovered` (whose looks you can set with the `active:` and `hover:` classes), as well as `brightness`, `cornerstyle`, `framealignment`, `position`, `fontname`, and `fontfallbacks`.

## Modifier events and bindings

The native components pass their event handlers, ARIA attributes, `role`, `id`, and `{@attach}` attachments on to their root element, so `onclick` on an `sn-label` works as it does on a `div`. As on iOS, the events that Svelte Native adds don't bubble, and their handlers receive a `CustomEvent` whose `detail` holds the payload.

`onresize` receives the element's `width` and `height` in CSS pixels, rounded to two decimals, when the element first appears and whenever its size changes. The size includes the element's padding and border but not its transforms, as on iOS, and an element that the browser doesn't render, such as one with `display: none`, reports nothing until it shows.

On a `div` that scrolls, or on an `sn-list`, which uses the scrolling element around it, such as its screen, `scrollid` scrolls the row whose `tag` it names to the top, or to the leading edge in a box that scrolls only sideways. When the user scrolls a different tagged row to the top, `bind:scrollid` and `onscrollidchange` receive its `tag`, or `null` when no tagged row shows, and setting `scrollid` yourself doesn't fire `scrollidchange`. `scrolldisabled` sets the box's `overflow` to `hidden`, which keeps its scroll position and stops the user from scrolling it, while `scrollTo()` still works. `onsnscrollphase` reports `tracking` while a finger rests on the box, `interacting` while a finger, the mouse, or a wheel scrolls it, `decelerating` while it keeps moving after the touch or the wheel ends, `animating` for a smooth scroll that the app starts, and `idle` once scrolling stops, with a `velocity` in pixels per second for `interacting` and `decelerating`; a jump, such as setting `scrollTop`, reports no phase.

`bind:focus` works as it does on iOS: setting it to a `focusid` focuses that field, or the first element that can take focus inside an element with that `focusid`, and setting it to `null` takes focus away from the fields inside. When the user moves focus, the binding and `onfocuschange` receive the `focusid` of the field that has focus, or `null`, and a field belongs to the closest element around it that has `focus`. Setting `focused` to `true` or `false` focuses or blurs the element, with `bind:focused` following it both ways. `tag` and `focusid` keep the type of their value (a number stays a number) and also show as attributes of the same name, and an `sn-list` doesn't select rows by `tag` on the web.

## Tailwind classes

When you pass `svelteNativeWeb()` a `tailwind` option, which takes the same options as the native `tailwind()` plugin, the web build checks the app's classes the way the native build does. It warns about each class that native can't draw, or fails the build when `strict` is set, so that a class the web build accepts also works on iOS.

The web build turns the native CSS functions into CSS: `hairlineWidth()` is the width of one device pixel, `pixelRatio()` is the screen's pixel ratio, `roundToNearestPixel()` rounds to a whole device pixel, `platformColor()` uses the light and dark values of the system color, and `fontScale()` is 1, because `rem` sizes already follow the browser's text size.

A `dark:` variant that the app's CSS declares with the `.dark` class, such as `@custom-variant dark (&:is(.dark *));`, follows the color scheme on the web as it does on iOS, because the app's root element gets the `dark` class while the scheme is dark. The scheme comes from the browser, unless mode-watcher sets `light` or `dark` on the `html` element.

## Server-only modules

A Svelte Native app has no server, so the SvelteKit checks that stop browser code from importing `$lib/server` modules and `*.server.*` files don't apply to the app's own files in a web build, just as those checks don't exist in a native build. Since the web build bundles those files into the code that runs in the browser like any other module, you should keep secrets out of them.

On the server, `localStorage` and `sessionStorage` are empty and keep none of what the app writes to them, so a module that reads them as it loads renders the screen the way a first visit would, and the browser reads the stored values once the page hydrates.

## Signals and mode-watcher

The `drag()` and `scroll()` signals from `@sveltenative/core/signals` follow pointer and scroll events, so the values that the app reads from them update in JavaScript on every frame. A drag starts once the pointer moves `distance` pixels (10 by default), and when it ends, the values go back to rest with the `release` animation, which JavaScript computes from the same springs and curves that iOS uses, or at once when the signal has no `release` or the user prefers reduced motion. `ModeWatcher` from `@sveltenative/core/mode-watcher` adds a `light` or `dark` class to the `html` element, which sets the page's color scheme.

## Native modules

There is no native host in a browser, so every call to a native module rejects with a `NativeError` whose `code` is `"unavailable"`; catch it where the app can go on without the module:

```ts
import { haptics, NativeError } from "@sveltenative/core/native";

export async function tick(): Promise<void> {
  try {
    await haptics.selection();
  } catch (error) {
    if (!(error instanceof NativeError && error.code === "unavailable"))
      throw error;
  }
}
```
