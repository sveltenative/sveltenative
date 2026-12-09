---
title: Accessibility
---

The semantic HTML and ARIA that make a component accessible on the web make it accessible on iOS and Android too. The core builds an accessibility tree from your elements by the same rules as Chromium. Each host presents that tree to VoiceOver or TalkBack:

```svelte
<button
  aria-pressed={isLiked}
  aria-label={isLiked ? "Liked" : "Like"}
  onclick={toggle}
>
  {isLiked ? "♥" : "♡"}
  {likes}
</button>

<img src={post.author.avatar} alt="" width="40" height="40" />
```

A screen reader reads the button as "Like", along with its pressed state. It skips the avatar, because the empty `alt` marks the image as decorative.

## The accessibility tree

The core computes roles from elements and `role`, and names and descriptions from content, `alt`, `<label>`, `title`, `aria-label`, `aria-labelledby`, and `aria-describedby`. States and values come from attributes like `checked`, `disabled`, `aria-expanded`, and `aria-valuenow`. The tree leaves out what Chromium leaves out, such as `display: none` and `inert` subtrees, `aria-hidden="true"`, and the contents of a closed `<details>`.

Its node model comes from [AccessKit](https://accesskit.dev). The [Chromium oracle](chromium-oracle) checks its roles, names, states, and focus order against Chromium's own tree.

Neither host asks for the tree while no screen reader is on, so it costs nothing then. When one is on, each update sends only the nodes that changed (refreshing after a like in a long feed takes about 0.2 ms on both platforms).

## VoiceOver and TalkBack

Each node that a screen reader presents gets a _kind_: text, button, link, heading, image, checkbox, radio, switch, text field, search field, adjustable, progress, popup button, tab, option, or menu item. A node with a kind is one element to the screen reader, with the elements inside it hidden. That's why the button above reads as its accessible name rather than as the icon and the count inside it.

Reading order follows the document, as in Safari and Chrome, and on iOS the host gives VoiceOver a flat list of elements. On Android, TalkBack sees lists, list items, and scroll containers as groups (with collection info and scroll actions) and everything else as flat nodes. Text fields are the real `UITextField` and `EditText` controls on both platforms, which is why editing works the way screen reader users expect.

The screen reader's gestures map onto web behavior:

- activating an element (a double tap) clicks it the way Chromium's accessibility click does, with the pointer and mouse events but without moving focus
- swiping up or down on an adjustable element, like `<input type="range">`, steps its value and fires `input` and `change`
- TalkBack's expand and collapse actions work on elements with `aria-expanded` and on `<details>`
- VoiceOver's escape gesture sends an `Escape` `keydown` to the focused element
- TalkBack's dismiss action closes a modal sheet or dialog
- a change in an `aria-live` region is announced, politely or assertively

VoiceOver follows focus when it moves. When a sheet or dialog from [`@sveltenative/ui`](dialogs-and-sheets) opens, VoiceOver moves into it.

## Keyboard focus

With a hardware keyboard, Tab and Shift-Tab move focus through the core's focus order, which follows Chromium's sequential navigation (including `tabindex`). Each press fires a `keydown` first, and if you cancel it, focus stays where it is. Focus that the keyboard moves matches `:focus-visible`, which is why a focus ring like this one shows for keyboard users but not after a tap:

```css
button:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
```

On Android, the first Tab after touch input only leaves touch mode, as it does in other Android apps.

## Checking accessibility

The driver has three operations for checking by hand:

- [`a11y`](driver#a11y) prints the tree the core computes (on the web device, Chromium's tree)
- [`reader`](driver#reader) prints what the platform's screen reader is actually given, read back from the platform's own objects
- [`prefer`](driver#prefer) turns on the largest text size or reduced motion without touching the device's settings

```sh
pnpm sveltenative drive reader --on ios
```

[`sveltenative verify`](verifying-an-app) runs these checks for you on every device, in light and dark mode, at the largest text size, and at tablet width. It reports each control with no accessible name. It also reports each place where the screen reader's tree disagrees with the core's tree about an element's kind, name, or checked, selected, or disabled state.

In [headless tests](headless-tests), `app.a11y()` returns the core's tree, so that you can assert on it directly:

```ts
import { walk } from "@sveltenative/core/a11y";
import { render } from "@sveltenative/core/headless";
import { expect, it } from "vitest";
import App from "./App.svelte";

it("names every button", async () => {
  const app = render(App);
  for (const node of walk(app.a11y())) {
    if (node.role === "button") expect(node.name).not.toBe("");
  }
  await app.destroy();
});
```

## Limits

- swipe navigation with a real screen reader is untested, because VoiceOver can't run in the iOS Simulator and `adb` input bypasses TalkBack's touch exploration
- neither host offers a long press or custom actions to the screen reader
- iOS presents lists flat, without list containers
- an inline `<svg>` is one image, and its children with a title or a role aren't exposed
- `<sub>` and `<sup>` get no role of their own
- `aria-relevant` isn't exposed
