---
title: Tiers of UI
---

Svelte Native gives you three kinds of UI to build with, which we call _tiers_:

- Tier 1: HTML elements, which the core lays out and each platform draws with its own views
- Tier 2: `@sveltenative/ui`, which presents the platform's own dialogs, sheets, popovers, and menus behind the Bits UI API, and renders Bits UI itself on the web
- Tier 3: any native view or API you write in Swift or Kotlin and call from your components

Most of an app is Tier 1. We recommend starting there and moving up only for a control that users expect the platform to draw.

## Tier 1: HTML elements

Everything you write as markup is Tier 1:

```svelte
<!--- file: Settings.svelte --->
<script lang="ts">
  let name = $state("");
  let notifications = $state(true);
</script>

<form>
  <label>
    Name
    <input bind:value={name} autocomplete="name" />
  </label>

  <label>
    <input type="checkbox" bind:checked={notifications} />
    Notifications
  </label>

  <button>Save</button>
</form>
```

On a device, the core lays out each element by the same rules Chromium uses. UIKit or Android Views draw the result. The text field is a real `UITextField` or `EditText`, so the keyboard, selection, and autofill work as users expect, and form controls behave as they do in mobile Safari and Chrome. On the web, the same markup is ordinary DOM. You can find each element's defaults in the [HTML elements](html-elements) reference.

Tier 1 isn't limited to markup you write yourself. A library component made of HTML elements (a Bits UI combobox, for example) runs on a device too, because Svelte Native implements the DOM APIs those components use.

## Tier 2: `@sveltenative/ui`

Some controls only feel right when the platform draws them (a sheet the user can drag down, a context menu, or a picker). `@sveltenative/ui` mirrors [Bits UI](bits-ui) part for part and presents the native control on iOS and Android.

You don't import it directly. When `@sveltenative/ui` is a dependency of your app, the Vite plugin resolves `bits-ui` and `vaul-svelte` to it in the native build, which keeps your imports the same:

```svelte
<!--- file: EditProfile.svelte --->
<script lang="ts">
  import { Dialog } from "bits-ui";
</script>

<Dialog.Root>
  <Dialog.Trigger>Edit profile</Dialog.Trigger>
  <Dialog.Portal>
    <Dialog.Content>
      <Dialog.Title>Edit profile</Dialog.Title>
      <!-- ... -->
      <Dialog.Close>Done</Dialog.Close>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
```

On the web, the build stays Bits UI, and so do the shadcn-svelte components that wrap it. Only the container is native: the dialog's content is still Tier 1 HTML, laid out by the core inside a native sheet.

These parts have native versions:

- `Dialog` and `AlertDialog`
- `Drawer` from `vaul-svelte`, as a native sheet with its snap points
- `Popover`, `Tooltip`, and `LinkPreview`
- `DropdownMenu` and `ContextMenu`
- `Select`, which opens a native menu

Every other part comes straight from Bits UI and renders HTML, which makes it Tier 1. `Combobox` stays that way on purpose, since neither platform has a native pattern that fits both. [Dialogs and sheets](dialogs-and-sheets), [menus](menus), and [popovers and tooltips](popovers-and-tooltips) cover each control.

If you'd rather keep Bits UI's HTML versions on a device too, turn the aliasing off with `sveltenative({ ui: false })`.

## Tier 3: native views and APIs

Tier 3 covers anything else the platform offers, such as a map view, a camera, haptics, or a vendor SDK. You write the native part in Swift or Kotlin, declare its types once in TypeScript, and use it from your components. Because you attach a native view to an element, CSS sizes it and the core lays it out like any other box:

```svelte
<div class="map" {@attach map(() => ({ center, onmove }))}></div>
```

A native module is an object whose functions return a value, or a Promise when the native side does the work in the background:

```ts
Device.haptic("light");
const level = await Device.battery();
```

Each one also needs a web version, since the web build has no native code. [Custom native code](custom-native-code) covers views, modules, linking, and testing.

## Further reading

- [Styling](styling)
- [Events](events)
- [Bits UI](bits-ui)
