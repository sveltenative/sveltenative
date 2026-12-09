---
title: Tiers of UI
---

Svelte Native gives you three kinds of UI to build with, which we call _tiers_:

- Tier 1: HTML elements, which the core lays out and each platform draws with its own views
- Tier 2: `@sveltenative/ui`, which presents the platform's own dialogs, sheets, popovers, and menus behind the Bits UI API, and renders Bits UI itself on the web
- Tier 3: any native view or API, through a seam that only `@sveltenative/ui` can use so far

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

Tier 3 is for anything else the platform offers, such as a map view or a camera. For now, it's the seam that Tier 2 is built on, and it isn't open to apps yet: you can't register a view or a module of your own.

The seam is the `NativeView` class from `@sveltenative/core/native`. It makes one synchronous call each way: JavaScript calls the host with a view name, a method (`create`, `update`, or `destroy`, for example), and props as JSON. The host sends events back to a listener. The listener's return value reaches the host synchronously too, which is how a dismiss request gets its answer before the sheet starts to move.

Each host keeps a fixed table of names (`sheet`, `dialog`, `alert`, `popover`, and `menu`) and creates the matching UIKit or Android controller for each. `hasNativeView(name)` asks the host whether it knows a name.

## Further reading

- [Styling](styling)
- [Events](events)
- [Bits UI](bits-ui)
