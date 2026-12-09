---
title: Events
---

A tap on a device fires the same events, in the same order, as a tap in Chrome on a phone:

```
pointerdown → touchstart → pointerup → touchend → mousedown → mouseup → click
```

You handle them with the usual `onclick`, `onpointerdown`, and so on. You can see their order in your browser by tapping the button below. With a mouse you won't see the touch events, and with a touchscreen (or touch emulation in your browser's dev tools) you'll see the full sequence a device fires:

```svelte src=./examples/EventOrder.svelte run

```

Every pointer event has a `pointerType` of `"touch"`, and each one describes a single touch point (`pointerId` is `1`). `clientX` and `clientY` are where the finger is, in `px` from the top left of the viewport.

On a device, a tap doesn't fire `pointerover`, `pointerenter`, `pointerout`, `pointerleave`, the matching mouse events, or `mousemove`. Neither `:hover` nor the `(hover: hover)` media query ever matches. The host sets `:active` to match the moment the finger lands, without waiting on JavaScript.

## When a tap is a click

A tap becomes a `click` only if the finger stays close to where it landed and lifts over the same element. The tolerance is the _tap slop_: 10px on iOS, and the system's touch slop on Android (8dp on most devices). If the finger moves further, the touch turns into a drag, which never fires `click`.

During a drag, `pointermove` and `touchmove` go to the element where the touch started, wherever the finger goes, as with touch input in a browser.

If a scroll view takes over the gesture (because the user started scrolling a list, for example), the target gets `pointercancel` and `touchcancel`, and gets no `click`. Disabled controls get no pointer events at all.

## Canceling a tap

The host calls into JavaScript for each event as the touch happens and waits for your handlers to return. Because the handlers run synchronously, `preventDefault` has its usual effect:

- canceling `pointerdown` skips `mousedown` and `mouseup`, but `click` still fires
- canceling `touchend` skips the mouse events and `click`
- canceling `click` undoes a checkbox or radio toggle and stops a link, a submit button, or a `<label>` from acting

Since `mousedown` is what moves focus, canceling `pointerdown` also keeps focus where it is. That's how you let the user tap a suggestion without closing the keyboard:

```svelte
<!--- file: Suggestions.svelte --->
<script lang="ts">
  let {
    suggestions,
    onpick,
  }: { suggestions: Array<string>; onpick: (suggestion: string) => void } =
    $props();
</script>

<ul>
  {#each suggestions as suggestion (suggestion)}
    <li>
      <button
        onpointerdown={(event) => event.preventDefault()}
        onclick={() => onpick(suggestion)}
      >
        {suggestion}
      </button>
    </li>
  {/each}
</ul>
```

As on the web, Svelte attaches `ontouchstart` and `ontouchmove` as passive listeners, which means `preventDefault` does nothing in them. Cancel `pointerdown` or `touchend` instead.

## Focus

A tap moves focus on `mousedown`, to the nearest focusable element that contains the target, or away from the focused element when there isn't one. Focusable elements are the same as in a browser: inputs (other than hidden ones), `<textarea>`, `<select>`, `<button>`, links with an `href`, `<summary>`, and anything with a `tabindex`, unless it's disabled or inside an `inert` element.

Moving focus fires `blur` and `focusout` on the old element and `focus` and `focusin` on the new one, each with its `relatedTarget`. When the user leaves a text field they've edited, it fires `change`.

Focusing a text field opens the keyboard, whether the user tapped it or you called `element.focus()`. Blurring it closes the keyboard, unless focus moves straight to another text field. As in Chromium, a text field matches `:focus-visible` whenever it's focused, and other elements match it only when focus came from a hardware keyboard.

With a hardware keyboard, Tab and Shift-Tab move focus in the same order as in a browser. Each press fires a `keydown` first, which you can cancel.

## Keys

Typing on the soft keyboard fires `keydown`, `input`, and `keyup` for each change, with `key` set to `"Unidentified"` and `keyCode` set to `229`, as in Chrome on Android. Because the keyboard has already changed the text by then, listen to `input` rather than `keydown` to follow what the user types.

The return key is different, because the host asks JavaScript before acting on it. It fires a `keydown` with `key` set to `"Enter"`, and if you cancel it, the text field doesn't insert a line break or submit its form.
