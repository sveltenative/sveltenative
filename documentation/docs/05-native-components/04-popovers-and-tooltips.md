---
title: Popovers and tooltips
---

`Popover`, `Tooltip`, and `LinkPreview` present their content in a native popover anchored to the trigger: `UIPopoverPresentationController` on iOS and a `PopupWindow` on Android. On iOS, the popover stays a popover on a phone rather than turning into a sheet:

```svelte
<script lang="ts">
  import { Popover } from "bits-ui";
</script>

<Popover.Root>
  <Popover.Trigger>Due date</Popover.Trigger>
  <Popover.Portal>
    <Popover.Content side="top" sideOffset={8}>
      <p>Due on Friday</p>
      <Popover.Close>Done</Popover.Close>
    </Popover.Content>
  </Popover.Portal>
</Popover.Root>
```

A tap on the trigger toggles the popover, which `Popover.Close` closes. A tap outside calls `onInteractOutside`, and Android's back calls `onEscapeKeydown`, which lets you cancel either one, as with [dialogs](dialogs-and-sheets#dismissing). Because a popover isn't modal, the page behind it stays live.

Your markup is the content, laid out inside the popover at up to 32px narrower than the screen. The popover itself draws the background, the corners, and the shadow.

## Placement

Two props set where the popover goes: `side` picks the side it opens on, and `sideOffset` sets the gap from the trigger. The platforms differ in the rest:

- iOS draws the system popover with its arrow, opens on the side you asked for or the opposite one when there isn't room, and ignores `align` and `alignOffset`
- Android honors `align` and `alignOffset`, flips to the opposite side when there isn't room, keeps the popover 16 dp from the screen's edges, and draws no arrow

Either way, `Popover.Arrow` renders nothing in your markup, and Floating UI's options (`avoidCollisions`, `collisionPadding`, `sticky`, and the rest) are ignored because the platform does that work.

## Tooltips and long press

Phones have no hover, so a `Tooltip` opens on a long press of its trigger: once the finger has stayed down for 500 ms, the tooltip opens above the trigger with a haptic tap:

```svelte
<script lang="ts">
  import { Tooltip } from "bits-ui";
</script>

<Tooltip.Provider>
  <Tooltip.Root>
    <Tooltip.Trigger>Synced</Tooltip.Trigger>
    <Tooltip.Content>Last synced a minute ago</Tooltip.Content>
  </Tooltip.Root>
</Tooltip.Provider>
```

A short tap is an ordinary click. When a long press ends in a `click`, the trigger calls your `onclick` before it cancels the click, which is why a tooltip works best on a trigger whose click is harmless.

The tooltip stays open until the user taps outside it. Neither `Tooltip.Provider` nor the delay props have any effect on a device.

As on the web, the tooltip's content describes its trigger through `aria-describedby` while it's open.

## Link previews

A `LinkPreview` opens the same way, on a long press with a haptic tap, below its trigger by default. A short tap follows the link as usual. When a long press ends in a `click`, the trigger cancels it, which means the preview opens without leaving the page.

## Known issues

- on iOS, an open popover doesn't follow its trigger when the trigger moves through a CSS transition or animation
