---
title: Bits UI on native
---

`@nativium/ui` is [Bits UI](https://bits-ui.com) for native apps, with the same parts and props. On iOS and Android, its dialogs, sheets, menus, and popovers are the platform's own; on the web, it renders Bits UI itself. Install it next to `bits-ui` (and `vaul-svelte`, if you use its drawer):

```sh
pnpm add @nativium/ui bits-ui
```

Then keep writing Bits UI:

```svelte
<script lang="ts">
  import { Dialog } from "bits-ui";
</script>

<Dialog.Root>
  <Dialog.Trigger>Edit profile</Dialog.Trigger>
  <Dialog.Portal>
    <Dialog.Overlay />
    <Dialog.Content>
      <Dialog.Title>Edit profile</Dialog.Title>
      <input name="name" aria-label="Name" />
      <Dialog.Close>Save</Dialog.Close>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
```

On a device, `Dialog.Content` appears as a native sheet on iOS and a Material card on Android. On the web, it's Bits UI's dialog.

## The `ui` option

You don't need to change your imports, since the Svelte integration aliases them. When `@nativium/ui` is installed, the native build resolves `bits-ui` and `vaul-svelte` to the native components of `@nativium/ui`, while the web build resolves both to the real packages.

Because the alias covers imports in your own source files and in workspace packages, the shadcn-svelte components in `src/lib/components/ui` get the native versions without any edits. Packages installed in `node_modules` keep the real Bits UI.

It's on by default, since it changes nothing on the web or in an app without `@nativium/ui`. You can turn it off with the `ui` option of `svelte`...

```ts
/// file: vite.config.ts
import { svelte } from "@nativium/svelte/vite";
import { nativium } from "@nativium/vite";
import { defineConfig } from "vite";

export default defineConfig({ plugins: [svelte({ ui: false }), nativium()] });
```

...and import from `@nativium/ui` where you want the native components, which picks the right version for each build:

```ts
import { Dialog, Drawer } from "@nativium/ui";
```

In a SvelteKit app, pass `ui` to `sveltekit` next to your [SvelteKit config](sveltekit-on-native).

## What's native

`@nativium/ui` is the second of the [tiers of UI](tiers-of-ui), where these components are native on both platforms:

- `Dialog` and `AlertDialog`, and `Drawer` from `vaul-svelte`, as [dialogs and sheets](dialogs-and-sheets)
- `DropdownMenu`, `ContextMenu`, and `Select`, as [menus](menus)
- `Popover`, `Tooltip`, and `LinkPreview`, as [popovers](popovers-and-tooltips)

Every other part of Bits UI (`Accordion`, `Tabs`, `Checkbox`, `Slider`, `Combobox`, and the rest) is the real Bits UI component, re-exported. It renders plain HTML elements, which a device draws like the rest of your markup, so your CSS applies the same way on every platform.

The trigger of a native component is still your element, styled with your classes. The content of a dialog, sheet, popover, or tooltip is your markup too, laid out inside a native container that draws the chrome (the background, corners, shadow, and the dim behind it). On a device, the content element's own `position`, insets, margins, max sizes, transforms, borders, `border-radius`, and `box-shadow` don't apply. The content element's background color fills the container. A menu's content becomes native menu items, which means only its text reaches the screen.

Because the platform places, draws, and animates the content itself, Floating UI's options are ignored on a device. `Overlay` and `Drawer.Handle` render nothing there, since they only draw in the browser.

## Combobox

`Combobox` stays in the DOM, since no native pattern fits both platforms. Android's exposed dropdown menu has no iOS counterpart, and iOS search suggestions belong to navigation search bars, not to a field in a form.

The DOM version works with the soft keyboard on a device:

- when the keyboard opens, `visualViewport` shrinks by its height and fires `resize`, which lets Floating UI flip the list of suggestions above the keyboard
- typing on the soft keyboard fires `keydown` and `keyup` with the key `Unidentified` and a `keyCode` of 229, as Chrome on Android does
- a canceled `pointerdown` keeps focus where it is, as in Chromium, so that tapping a suggestion doesn't close the keyboard first
