---
title: Menus
---

`DropdownMenu`, `ContextMenu`, and `Select` open the platform's own menus, which are `UIMenu` on iOS and `PopupMenu` on Android. You write the menu as Bits UI markup. When it opens, `@sveltenative/ui` reads the items from your content and hands them to the platform:

```svelte
<script lang="ts">
  import { DropdownMenu } from "bits-ui";

  let {
    onedit,
    onarchive,
    ondelete,
  }: { onedit: () => void; onarchive: () => void; ondelete: () => void } =
    $props();
  let isPinned = $state(false);
</script>

<DropdownMenu.Root>
  <DropdownMenu.Trigger>Options</DropdownMenu.Trigger>
  <DropdownMenu.Content>
    <DropdownMenu.Item onSelect={onedit}>Edit</DropdownMenu.Item>
    <DropdownMenu.Item onSelect={onarchive}>Archive</DropdownMenu.Item>
    <DropdownMenu.CheckboxItem bind:checked={isPinned}>
      Pinned
    </DropdownMenu.CheckboxItem>
    <DropdownMenu.Separator />
    <DropdownMenu.Item data-variant="destructive" onSelect={ondelete}>
      Delete
    </DropdownMenu.Item>
  </DropdownMenu.Content>
</DropdownMenu.Root>
```

A tap on the trigger opens the menu beside it, and choosing an item calls its `onSelect` and closes the menu. As in Bits UI, the menu stays open when the item sets `closeOnSelect={false}` or its `onSelect` calls `preventDefault()`. The platform's menu then updates in place, so a checkbox item shows its new state. A multiple `Select` stays open the same way; `bind:open` and `onOpenChange` follow the native menu.

## What becomes a menu item

`@sveltenative/ui` builds the native menu from these parts of your content:

- `Item`, with its text as the title (`textValue` replaces the title and `disabled` dims the item)
- `CheckboxItem` and `RadioGroup` with `RadioItem`, which show a check mark on the chosen items
- `Separator`, which starts a new section
- `GroupHeading`, which starts a section with a title
- `Sub`, with its `SubTrigger` and `SubContent`, which becomes a submenu

Since the platform draws the menu, only text and icons reach it. An `<svg>` at the start of an `Item` or a `SubTrigger` becomes the item's icon, which the platform tints like its own menu icons. Checkbox and radio items show the platform's check mark in place of any indicator in your markup. The menu does not show images, your own markup, or text inside an element with `aria-hidden="true"`. An item with `data-variant="destructive"` (which shadcn-svelte's `variant="destructive"` sets) is drawn in the platform's destructive style.

A keyboard shortcut is an element inside the item with `data-slot` ending in `shortcut` (as in shadcn-svelte's `DropdownMenu.Shortcut`), which iOS shows under the title and Android shows after it. As on the web, it's only a label; pressing the keys doesn't choose the item.

Because the platform places the menu next to the trigger on a device, the props that place the content (`side`, `align`, and Floating UI's options) are ignored.

## Context menus

A `ContextMenu` opens on a long press of its trigger:

```svelte
<script lang="ts">
  import { ContextMenu } from "bits-ui";

  let {
    text,
    oncopy,
    onreport,
  }: { text: string; oncopy: () => void; onreport: () => void } = $props();
</script>

<ContextMenu.Root>
  <ContextMenu.Trigger>
    <p>{text}</p>
  </ContextMenu.Trigger>
  <ContextMenu.Content>
    <ContextMenu.Item onSelect={oncopy}>Copy</ContextMenu.Item>
    <ContextMenu.Item onSelect={onreport}>Report</ContextMenu.Item>
  </ContextMenu.Content>
</ContextMenu.Root>
```

On iOS, this is `UIContextMenuInteraction`, which lifts the trigger out of the page and shows the menu beside it. On Android, the menu opens at the point the user pressed, with a haptic tap. A screen reader offers the menu on the trigger as a "Show Menu" action on iOS and a long-press action on Android, and it lists each item as an action of its own.

## Select

A `Select` opens a native menu of its items, like SwiftUI's menu-style `Picker` on iOS and a `PopupMenu` on Android. A single select shows its items as radio items, and a multiple select shows them as checkbox items:

```svelte
<script lang="ts">
  import { Select } from "bits-ui";

  let theme = $state("system");
</script>

<Select.Root type="single" name="theme" bind:value={theme}>
  <Select.Trigger>
    <Select.Value placeholder="Theme" />
  </Select.Trigger>
  <Select.Content>
    <Select.Item value="system" label="System">System</Select.Item>
    <Select.Item value="light" label="Light">Light</Select.Item>
    <Select.Item value="dark" label="Dark">Dark</Select.Item>
  </Select.Content>
</Select.Root>
```

Each item's `label` is its title in the menu. `Select.Value` shows the chosen label (or the labels of a multiple select, joined with commas), or the placeholder when nothing is chosen. A single select keeps its value when the user picks the chosen item again, unless you set `allowDeselect`.

The trigger keeps the `combobox` role and `aria-expanded` that Bits UI gives it. With `name`, the select renders hidden inputs that carry its value, so it submits with the [form](form-actions) around it.

On a device, `Select.ScrollUpButton` and `Select.ScrollDownButton` render nothing, because the platform's menu scrolls itself.

For a list of choices the user filters by typing, use `Combobox`, which [stays in the DOM](bits-ui#combobox).
