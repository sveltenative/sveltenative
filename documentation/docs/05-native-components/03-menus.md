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

A tap on the trigger opens the menu next to it, and choosing an item calls its `onSelect` and closes the menu. `bind:open` and `onOpenChange` follow the native menu.

## What becomes a menu item

`@sveltenative/ui` builds the native menu from these parts of your content:

- `Item`, with its text as the title (`textValue` replaces the title and `disabled` dims the item)
- `CheckboxItem` and `RadioGroup` with `RadioItem`, which show a check mark on the chosen items
- `Separator`, which starts a new section
- `GroupHeading`, which starts a section with a title
- `Sub`, with its `SubTrigger` and `SubContent`, which becomes a submenu

Since the platform draws the menu, only text reaches it. Icons, images, and your own markup inside the menu don't appear, and neither do elements with `aria-hidden="true"` inside an item. An item with `data-variant="destructive"` (which shadcn-svelte's `variant="destructive"` sets) is drawn in the platform's destructive style.

A keyboard shortcut is an element inside the item with `data-slot` ending in `shortcut` (as in shadcn-svelte's `DropdownMenu.Shortcut`). iOS shows it under the title. Android registers it with the item, but phones don't draw menu shortcuts.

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

On iOS, this is `UIContextMenuInteraction`, which lifts the trigger out of the page and shows the menu beside it. On Android, the menu opens at the point the user pressed, with a haptic tap.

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

## Known issues

- native menus drop the icons inside menu items
- on Android, pressing a shortcut while the menu is open closes the menu without selecting the item
