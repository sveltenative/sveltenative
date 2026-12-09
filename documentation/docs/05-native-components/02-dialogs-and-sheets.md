---
title: Dialogs and sheets
---

`Dialog`, `AlertDialog`, and the `Drawer` from `vaul-svelte` open in the platform's own modal containers, with your content inside. You write them as you would with [Bits UI](bits-ui):

```svelte
<script lang="ts">
  import { AlertDialog } from "bits-ui";

  let { ondelete }: { ondelete: () => void } = $props();
</script>

<AlertDialog.Root>
  <AlertDialog.Trigger>Delete</AlertDialog.Trigger>
  <AlertDialog.Portal>
    <AlertDialog.Content>
      <AlertDialog.Title>Delete this todo?</AlertDialog.Title>
      <AlertDialog.Cancel>Cancel</AlertDialog.Cancel>
      <AlertDialog.Action onclick={ondelete}>Delete</AlertDialog.Action>
    </AlertDialog.Content>
  </AlertDialog.Portal>
</AlertDialog.Root>
```

Each one maps onto a native container:

- `Dialog` is a sheet sized to its content on iOS (`UISheetPresentationController`) and a centered Material card on Android
- `AlertDialog` is a centered card on both platforms, up to 400 points wide on iOS and 560 dp on Android
- `Drawer` is a sheet with detents on iOS and a `BottomSheetDialog` on Android

The container draws the background, the corners, and the dim behind it, so `Dialog.Overlay`, `AlertDialog.Overlay`, `Drawer.Overlay`, and `Drawer.Handle` render nothing on a device. The content element lays out at the container's width, with its own safe-area insets, and grows to the height of its content. Its background color fills the container, while its own position, margins, transforms, borders, radius, and shadow don't apply (so shadcn-svelte's centering classes are harmless).

## Focus and the page behind

While a dialog or a modal sheet is open, the rest of the page is `inert`, which takes it out of the accessibility tree and stops taps from reaching it. Focus moves into the content when it opens, and returns to the trigger when it closes, as Bits UI does on the web.

## Dismissing

The user can dismiss a container the platform's way:

- on iOS, by swiping a sheet down, tapping the dim behind a card, or pressing Escape on a hardware keyboard
- on Android, by tapping outside, or pressing back

Each of those becomes the event that Bits UI would see on the web. A tap or swipe outside calls `onInteractOutside`, and back or Escape calls `onEscapeKeydown`, synchronously and before anything closes. So you can keep the container open by canceling the event:

```svelte
<script lang="ts">
  import { Dialog } from "bits-ui";

  let isDirty = $state(false);
</script>

<Dialog.Root>
  <Dialog.Trigger>Edit</Dialog.Trigger>
  <Dialog.Content
    onInteractOutside={(event) => {
      if (isDirty) event.preventDefault();
    }}
  >
    <input aria-label="Title" oninput={() => (isDirty = true)} />
    <Dialog.Close>Save</Dialog.Close>
  </Dialog.Content>
</Dialog.Root>
```

`interactOutsideBehavior` and `escapeKeydownBehavior` work the same way. As in Bits UI, an `AlertDialog` ignores taps outside by default, while back and Escape still close it.

## Snap points

A `Drawer` turns its `snapPoints` into detents. A number is a fraction of the screen's height; a string ending in `px` is a height in pixels. `activeSnapPoint` follows the user as they drag the sheet between detents:

```svelte
<script lang="ts">
  import { Drawer } from "vaul-svelte";

  let snap = $state<number | string | null>(0.5);
</script>

<Drawer.Root snapPoints={[0.5, 1]} bind:activeSnapPoint={snap}>
  <Drawer.Trigger>Filters</Drawer.Trigger>
  <Drawer.Portal>
    <Drawer.Content>
      <Drawer.Title>Filters</Drawer.Title>
      <!-- ... -->
    </Drawer.Content>
  </Drawer.Portal>
</Drawer.Root>
```

The sheet always shows a grabber, and without snap points it is as tall as its content.

On Android, if a sheet has more than three snap points, the ones between the first and the last rest at the middle height, because Android's bottom sheet has at most three resting heights (collapsed, half expanded, and expanded).

`dismissible={false}` keeps the sheet from being swiped away. `modal={false}` leaves the page behind the sheet interactive, which is the usual way to build a sheet that sits over a map or a list.

## Known issues

- at the largest text size, an open dialog lays out wider than the screen on both platforms
- a native sheet with no snap points can open taller than its content, which leaves a blank band below it
- on Android, a sheet's grabber and theme are fixed when the sheet is created
