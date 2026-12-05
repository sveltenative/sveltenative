---
title: Elements
---

These reference pages list every element and modifier in Svelte Native, with the type of each attribute and an example of its use. A script generates them from the TSDoc in [`src/elements.ts`](https://github.com/sveltenative/sveltenative/blob/main/src/elements.ts) and the examples in [`example/src/catalog`](https://github.com/sveltenative/sveltenative/blob/main/example/src/catalog), which the example app shows in its Catalog tab; to change the pages, edit those files and run `pnpm run docs`.

Every element also takes the [modifiers](modifiers), unless its entry says it doesn't.

Descriptions that end in _iOS-specific_ use iOS names or features, so a host for another platform might not support them.

- [Navigation](#Navigation): [`sn-stack`](#Navigation-sn-stack), [`sn-link`](#Navigation-sn-link), [`sn-screen`](#Navigation-sn-screen), [`sn-split`](#Navigation-sn-split), [`sn-tabs`](#Navigation-sn-tabs), [`sn-tab`](#Navigation-sn-tab), [`sn-tab-group`](#Navigation-sn-tab-group), [`ios:tab-accessory`](#Navigation-ios:tab-accessory), [`ios:sidebar-bottom-bar`](#Navigation-ios:sidebar-bottom-bar)
- [Toolbars and search](#Toolbars-and-search): [`sn-toolbar`](#Toolbars-and-search-sn-toolbar), [`sn-toolbar-spacer`](#Toolbars-and-search-sn-toolbar-spacer), [`sn-search`](#Toolbars-and-search-sn-search)
- [Presentations](#Presentations): [`dialog`](#Presentations-dialog), [`sn-inspector`](#Presentations-sn-inspector), [`sn-context-menu`](#Presentations-sn-context-menu), [`sn-drag-image`](#Presentations-sn-drag-image), [`sn-actions`](#Presentations-sn-actions), [`ios:scene-accessory`](#Presentations-ios:scene-accessory)
- [Stacks and grids](#Stacks-and-grids): [`div`](#Stacks-and-grids-div), [`hr`](html-and-svg#hr), [`sn-bar`](#Stacks-and-grids-sn-bar), [`ios:arrangement`](#Stacks-and-grids-ios:arrangement), [`primary`](#Stacks-and-grids-primary), [`secondary`](#Stacks-and-grids-secondary)
- [Lists and forms](#Lists-and-forms): [`sn-list`](#Lists-and-forms-sn-list), [`sn-table`](#Lists-and-forms-sn-table), [`sn-table-column`](#Lists-and-forms-sn-table-column), [`sn-table-row`](#Lists-and-forms-sn-table-row), [`sn-edit-button`](#Lists-and-forms-sn-edit-button), [`sn-section`](#Lists-and-forms-sn-section), [`sn-swipe-actions`](#Lists-and-forms-sn-swipe-actions), [`sn-section-actions`](#Lists-and-forms-sn-section-actions), [`form`](#Lists-and-forms-form), [`fieldset`](#Lists-and-forms-fieldset), [`details`](#Lists-and-forms-details), [`label`](#Lists-and-forms-label), [`sn-control-group`](#Lists-and-forms-sn-control-group)
- [Text and images](#Text-and-images): [`p`](html-and-svg#p), [`time`](#Text-and-images-time), [`sn-timeline`](#Text-and-images-sn-timeline), [`sn-icon`](#Text-and-images-sn-icon), [`sn-label`](#Text-and-images-sn-label), [`img`](html-and-svg#img), [`iframe`](#Text-and-images-iframe), [`sn-empty`](#Text-and-images-sn-empty)
- [Controls](#Controls): [`button`](#Controls-button), [`a`](html-and-svg#a), [`sn-share`](#Controls-sn-share), [`sn-menu`](#Controls-sn-menu), [`ios:tip`](#Controls-ios:tip), [`input`](#Controls-input), [`progress`](#Controls-progress), [`meter`](#Controls-meter)
- [Text input](#Text-input): [`textarea`](#Text-input-textarea)
- [Pickers](#Pickers): [`select`](#Pickers-select), [`sn-date-picker`](#Pickers-sn-date-picker)
- [Drawing](#Drawing): [`svg`](html-and-svg#svg)
- [Liquid Glass](#Liquid-Glass): [`ios:glass-effect`](#Liquid-Glass-ios:glass-effect)
- [HTML and SVG](html-and-svg)
- [Modifiers](modifiers): [typography](modifiers#Typography), [color and style](modifiers#Color-and-style), [frame and layout](modifiers#Frame-and-layout), [transforms and shapes](modifiers#Transforms-and-shapes), [animation and transitions](modifiers#Animation-and-transitions), [gestures](modifiers#Gestures), [gesture composition](modifiers#Gesture-composition), [drag and drop](modifiers#Drag-and-drop), [hardware keyboards](modifiers#Hardware-keyboards), [focus across fields](modifiers#Focus-across-fields), [size and visibility](modifiers#Size-and-visibility), [accessibility](modifiers#Accessibility), [list rows](modifiers#List-rows), [environment and feedback](modifiers#Environment-and-feedback), [liquid glass](modifiers#Liquid-Glass), [phases and keyframes](modifiers#Phases-and-keyframes), [metal shaders](modifiers#Metal-shaders), [popover tips](modifiers#Popover-tips), [toolbar roles and customization](modifiers#Toolbar-roles-and-customization), [search suggestions](modifiers#Search-suggestions), [css](modifiers#CSS), [tailwind css](modifiers#Tailwind-CSS), [tailwind native utilities](modifiers#Tailwind-native-utilities)
- [Events](events)
- [Value types](value-types)

## Navigation

### `sn-stack`

A `NavigationStack`: the root of a navigation hierarchy, where each `sn-screen` after the first is pushed on top of the stack.

| Attribute             | Type                                                    | Description                                                                                                                                                                                                 |
| --------------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `onpop`               | `(event: CustomEvent<number>) => void`                  | Runs when the user pops a screen, with the number of pushed screens that are left, so you can trim your state to match.                                                                                     |
| `path`                | `Array<string \| number>`                               | The values of the pushed screens, one for each `sn-screen` after the first. Render an `sn-screen` for each value. An `sn-link` with a `value` adds to the path, and going back removes values from the end. |
| `onpathchange`        | `(event: CustomEvent<Array<string \| number>>) => void` | Runs when an `sn-link` pushes a screen or the user goes back, with the new path.                                                                                                                            |
| `bind:path`           | `Array<string \| number>`                               | Keeps your state in sync with `path`, in both directions.                                                                                                                                                   |
| `columnwidth`         | `ColumnWidth`                                           | The width of the stack when it's a column of an `sn-split`, in points, or `{ min, ideal, max }`.                                                                                                            |
| `containerbackground` | `ShapeStyle`                                            | The `containerbackground` for every screen in the stack. An `sn-screen` with its own `containerbackground` uses that instead.                                                                               |

```svelte
<script lang="ts">
  const fruits = ["Apples", "Pears", "Plums"];
  let path: Array<string | number> = $state([]);
</script>

<sn-stack bind:path containerbackground="orange.gradient">
  <sn-screen title="Fruits">
    <sn-list scrollcontentbackground="hidden">
      {#each fruits as fruit (fruit)}
        <sn-link value={fruit}>{fruit}</sn-link>
      {/each}
    </sn-list>
  </sn-screen>
  {#each path as fruit, depth (depth)}
    <sn-screen title={String(fruit)}>
      <p>{fruit} are in season.</p>
    </sn-screen>
  {/each}
</sn-stack>
```

### `sn-link`

A link that adds its `value` to the `path` of the `sn-stack` around it. Outside a stack, it only runs `onclick`. For routes and web addresses, use `a`.

| Attribute | Type                                 | Description                                                                             |
| --------- | ------------------------------------ | --------------------------------------------------------------------------------------- |
| `value`   | `string \| number`                   | The value to add to the `path` of the `sn-stack` around the link when the user taps it. |
| `onclick` | `(event: CustomEvent<null>) => void` | Runs when the user taps the link.                                                       |

```svelte
<script lang="ts">
  const folders = ["Documents", "Photos", "Music"];
  let path: Array<string | number> = $state([]);
</script>

<sn-stack bind:path>
  <sn-screen title="Files">
    <sn-list>
      {#each folders as folder (folder)}
        <sn-link value={folder}>{folder}</sn-link>
      {/each}
    </sn-list>
  </sn-screen>
  {#each path as folder, depth (depth)}
    <sn-screen title={String(folder)}>
      {#if depth === 0}
        <sn-list>
          <sn-link value={`${folder} archive`}>Archive</sn-link>
        </sn-list>
      {:else}
        <p padding>
          Each link you follow adds a level to the path, so you can go as deep
          as you like.
        </p>
      {/if}
    </sn-screen>
  {/each}
</sn-stack>
```

### `sn-screen`

A screen in a navigation stack, a tab, or a split view column, with options for its title and bars.

| Attribute              | Type                                 | Description                                                                                                                                                                                                                                                                                                         |
| ---------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `columnwidth`          | `ColumnWidth`                        | The width of the screen when it's a column of an `sn-split`, in points, or `{ min, ideal, max }`.                                                                                                                                                                                                                   |
| `title`                | `string`                             | The title in the navigation bar.                                                                                                                                                                                                                                                                                    |
| `subtitle`             | `string`                             | A line under the title, shown on iOS 26 and later.                                                                                                                                                                                                                                                                  |
| `titledisplaymode`     | `"automatic" \| "inline" \| "large"` | How the title is displayed: `automatic`, `inline`, or `large`.                                                                                                                                                                                                                                                      |
| `backbuttonhidden`     | `boolean`                            | Hides the back button.                                                                                                                                                                                                                                                                                              |
| `navbarvisibility`     | `BarVisibility`                      | Shows, hides, or automates the navigation bar: `visible`, `hidden`, or `automatic`.                                                                                                                                                                                                                                 |
| `tabbarvisibility`     | `BarVisibility`                      | Shows, hides, or automates the tab bar: `visible`, `hidden`, or `automatic`.                                                                                                                                                                                                                                        |
| `navbarbackground`     | `ShapeStyle`                         | Fills the navigation bar with a color or a material.                                                                                                                                                                                                                                                                |
| `containerbackground`  | `ShapeStyle`                         | Fills the navigation container behind the screen's content, including under the bars, with a color, a gradient, or a material, like SwiftUI's `containerBackground(_:for: .navigation)`. An `sn-list` or `form` draws its own background over it unless you set `scrollcontentbackground="hidden"` on it. iOS only. |
| `navigationtransition` | `NavigationTransition`               | How the screen or presentation appears. `{ zoom: id }` zooms it out of the element whose `matchedtransitionsource` is that ID, and back into that element when it goes away. iOS only. Other platforms use the standard transition.                                                                                 |

```svelte
<sn-stack>
  <sn-screen
    title="Library"
    subtitle="Three books"
    titledisplaymode="inline"
    navbarbackground="regularMaterial"
    containerbackground="mint.gradient"
  >
    <sn-list scrollcontentbackground="hidden">
      <p>The Iliad</p>
      <p>The Odyssey</p>
      <p>The Aeneid</p>
    </sn-list>
  </sn-screen>
</sn-stack>
```

### `sn-split`

A `NavigationSplitView`: a sidebar, content, and detail layout that collapses into a stack on iPhone.

| Attribute               | Type                                             | Description                                                                                                                  |
| ----------------------- | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `visibility`            | `SplitVisibility`                                | The visibility of the columns: `automatic`, `all`, `doubleColumn`, or `detailOnly`.                                          |
| `onvisibilitychange`    | `(event: CustomEvent<SplitVisibility>) => void`  | Runs when SwiftUI or the user changes the column visibility, with the new value.                                             |
| `bind:visibility`       | `SplitVisibility`                                | Keeps your state in sync with `visibility`, in both directions.                                                              |
| `compactcolumn`         | `SplitColumn`                                    | The column that shows on iPhone, where the columns collapse into a stack: `sidebar`, `content`, or `detail`. _iOS-specific._ |
| `oncompactcolumnchange` | `(event: CustomEvent<SplitColumn>) => void`      | Runs when the user goes back to another column on iPhone, with the column they went back to.                                 |
| `bind:compactcolumn`    | `SplitColumn`                                    | Keeps your state in sync with `compactcolumn`, in both directions.                                                           |
| `variant`               | `"automatic" \| "balanced" \| "prominentDetail"` | The split view style: `automatic`, `balanced`, or `prominentDetail`.                                                         |

```svelte
<script lang="ts">
  const folders = ["Inbox", "Drafts", "Sent"];
  let folder = $state<string | number | null>("Inbox");
</script>

<sn-split>
  <sn-screen title="Mail">
    <sn-list
      selection={folder}
      onselectionchange={({ detail: tag }) => (folder = tag)}
    >
      {#each folders as name (name)}
        <sn-label tag={name} title={name} icon="sf:folder" />
      {/each}
    </sn-list>
  </sn-screen>
  <sn-screen title={String(folder ?? "Mail")}>
    <p color="secondary">No messages</p>
  </sn-screen>
</sn-split>
```

### `sn-tabs`

A `TabView` that shows the `sn-tab` whose `value` matches `selection`.

| Attribute           | Type                                                          | Description                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `selection`         | `string \| number`                                            | The `value` of the selected tab. Without it, the first tab is selected.                                                                                                                                                                                                                                                                                                     |
| `onselectionchange` | `(event: CustomEvent<string \| number>) => void`              | Runs when the user switches tabs, with the `value` of the new tab.                                                                                                                                                                                                                                                                                                          |
| `bind:selection`    | `string \| number`                                            | Keeps your state in sync with `selection`, in both directions.                                                                                                                                                                                                                                                                                                              |
| `variant`           | `"automatic" \| "page" \| "sidebarAdaptable" \| "tabBarOnly"` | The tab view style: `automatic`, `page`, `sidebarAdaptable`, or `tabBarOnly`.                                                                                                                                                                                                                                                                                               |
| `indexdisplay`      | `BarVisibility`                                               | Shows page dots below the tabs when `variant` is `page`: `automatic`, `visible`, or `hidden`, or a boolean.                                                                                                                                                                                                                                                                 |
| `minimize`          | `"automatic" \| "never" \| "onScrollDown" \| "onScrollUp"`    | On iOS 26 and later, shrinks the tab bar while the user scrolls: `automatic`, `never`, `onScrollDown`, or `onScrollUp`.                                                                                                                                                                                                                                                     |
| `customizationid`   | `string`                                                      | Lets the user rearrange and hide tabs on iPad, where the sidebar shows an Edit button, and saves their choices under this ID. Give each tab a `value` so it keeps its place when you change your tabs.                                                                                                                                                                      |
| `defaultplacement`  | `"automatic" \| "tabBar" \| "sidebar"`                        | Where the tabs start when `variant` is `sidebarAdaptable`: `sidebar`, `tabBar`, or `automatic` to let the system decide. On iPad the user can still switch between the two. On iOS 27, macOS 27, and visionOS 27 and later, devices that show only one of the two use it to pick which one, though an iPhone in compact width keeps the tab bar and macOS has no `sidebar`. |

```svelte
<script lang="ts">
  const pages = ["Welcome", "Sync", "Done"];
  let page = $state<string | number>("Welcome");
</script>

<sn-tabs
  variant="page"
  indexdisplay="visible"
  selection={page}
  onselectionchange={({ detail: value }) => (page = value)}
  background="indigo"
  ios:ignores-safe-area
>
  {#each pages as title (title)}
    <sn-tab {title} value={title}>
      <p font="largeTitle" weight="bold" color="white">{title}</p>
    </sn-tab>
  {/each}
</sn-tabs>
```

### `sn-tab`

A `Tab` that appears in the nearest `sn-tabs`.

| Attribute           | Type                                         | Description                                                                                                                                                                              |
| ------------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `title`             | `string`                                     | The title of the tab.                                                                                                                                                                    |
| `icon`              | `IconName`                                   | The tab's icon, as an icon name such as `sf:house` or `lucide:house`. _iOS-specific._                                                                                                    |
| `value`             | `string \| number`                           | The value that `selection` and `onselectionchange` use for this tab. Without it, the tab's position, starting at 0, is used.                                                             |
| `badge`             | `string \| number`                           | A number or a short label shown on the tab. `0` or an empty string hides it.                                                                                                             |
| `role`              | `"search"`                                   | `search` makes this the search tab, which iOS 26 sets apart at the end of the tab bar.                                                                                                   |
| `defaultvisibility` | `"automatic" \| "visible" \| "hidden"`       | Whether the tab starts in the tab bar. `hidden` shows it only in the sidebar until the user adds it to the tab bar. _iOS-specific._                                                      |
| `customization`     | `"automatic" \| "reorderable" \| "disabled"` | What the user can change about the tab when the `sn-tabs` has a `customizationid`: `reorderable` lets them move it but not hide it, and `disabled` keeps it where it is. _iOS-specific._ |

```svelte
<script lang="ts">
  let unread = $state(5);
  let hasDrafts = $state(false);
</script>

<sn-tabs>
  {#if hasDrafts}
    <sn-tab title="Drafts" icon="sf:doc">
      <p color="secondary">No drafts</p>
    </sn-tab>
  {/if}
  <sn-tab title="Inbox" icon="sf:tray" badge={unread}>
    <button variant="bordered" onclick={() => (unread = 0)}
      >Mark all as read</button
    >
  </sn-tab>
  <sn-tab title="Archive" icon="lucide:archive">
    <div class="flex flex-col items-center gap-3 w-fit">
      <p color="secondary">Nothing archived</p>
      {#if !hasDrafts}
        <button variant="bordered" onclick={() => (hasDrafts = true)}>
          Add a Drafts tab
        </button>
      {/if}
    </div>
  </sn-tab>
  <sn-tab title="Search" icon="sf:magnifyingglass" role="search">
    <p color="secondary">Search your mail</p>
  </sn-tab>
</sn-tabs>
```

### `sn-tab-group`

A `TabSection` that groups `sn-tab` children under a heading.

| Attribute       | Type                                         | Description                                                                                                                                                                                  |
| --------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `title`         | `string`                                     | The title of the section. On iPad with `sidebarAdaptable`, it's a group in the sidebar.                                                                                                      |
| `customization` | `"automatic" \| "reorderable" \| "disabled"` | What the user can change about the section when the `sn-tabs` has a `customizationid`: `reorderable` lets them move it but not hide it, and `disabled` keeps it where it is. _iOS-specific._ |

This element doesn't take modifiers.

```svelte
<script lang="ts">
  let added = $state(0);
</script>

<sn-tabs
  variant="sidebarAdaptable"
  defaultplacement="sidebar"
  customizationid="catalog-tab-group"
>
  <sn-tab title="Home" icon="sf:house" value="home" customization="disabled">
    <p>Home</p>
    <p testid="collections-added" color="secondary">Added: {added}</p>
  </sn-tab>
  <sn-tab-group title="Collections">
    <sn-tab title="Favorites" icon="sf:star" value="favorites">
      <p>Favorites</p>
    </sn-tab>
    <sn-tab title="Recent" icon="sf:clock" value="recent">
      <p>Recent</p>
    </sn-tab>
    <sn-tab
      title="Archive"
      icon="sf:archivebox"
      value="archive"
      defaultvisibility="hidden"
    >
      <p>Archive</p>
    </sn-tab>
    <sn-section-actions>
      <button onclick={() => (added += 1)}>
        <sn-label title="New collection" icon="sf:plus"></sn-label>
      </button>
    </sn-section-actions>
  </sn-tab-group>
</sn-tabs>
```

### `ios:tab-accessory`

A `.tabViewBottomAccessory` on iOS 26: a bar above the tab bar, such as a now-playing control, that moves into the tab bar when the tab bar shrinks. Put it inside an `sn-tabs`. Its children are its content, and it shows for as long as it's rendered. _iOS-specific._

| Attribute           | Type                                                   | Description                                                                                                                                           |
| ------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `onplacementchange` | `(event: CustomEvent<"expanded" \| "inline">) => void` | Runs with `expanded` when the accessory sits above the tab bar and with `inline` when it moves into the shrunken tab bar, so you can show less in it. |

This element doesn't take modifiers.

```svelte
<script lang="ts">
  let placement = $state<"expanded" | "inline" | null>(null);
  const tracks = Array.from({ length: 40 }, (_, index) => `Track ${index + 1}`);
</script>

<sn-tabs minimize="onScrollDown">
  <sn-tab title="Library" icon="sf:music.note.list">
    <sn-list>
      {#each tracks as track (track)}
        <p>{track}</p>
      {/each}
    </sn-list>
  </sn-tab>
  <sn-tab title="Radio" icon="sf:dot.radiowaves.left.and.right">
    <p color="secondary">Nothing on the radio</p>
  </sn-tab>
  <ios:tab-accessory
    onplacementchange={({ detail: value }) => (placement = value)}
  >
    <div class="flex items-center gap-2 px-4">
      <sn-icon name="sf:play.fill" />
      <p testid="now-playing-track" class="truncate">Track 1</p>
      {#if placement === "expanded"}
        <p testid="now-playing-artist" class="truncate" color="secondary">
          The Catalog Band
        </p>
      {/if}
      <p
        testid="accessory-placement"
        class="truncate"
        font="caption"
        color="secondary"
      >
        {placement ?? "unknown"}
      </p>
    </div>
  </ios:tab-accessory>
</sn-tabs>
```

### `ios:sidebar-bottom-bar`

A `.tabViewSidebarBottomBar`: content pinned to the bottom of an `sn-tabs`'s sidebar on iPad, such as an account button. Its children are its content.

This element has no attributes of its own.

This element doesn't take modifiers.

```svelte
<sn-tabs variant="sidebarAdaptable">
  <sn-tab title="Home" icon="sf:house">
    <p>Home</p>
  </sn-tab>
  <sn-tab title="Settings" icon="sf:gearshape">
    <p>Settings</p>
  </sn-tab>
  <ios:sidebar-bottom-bar>
    <sn-label title="Signed in as Sam" icon="sf:person.crop.circle" />
  </ios:sidebar-bottom-bar>
</sn-tabs>
```

## Toolbars and search

### `sn-toolbar`

A `.toolbar` whose children become toolbar items of the element it sits in, such as a screen, a dialog, or a section of a page. Put it next to an `input` with `placement="keyboard"` to show a bar above the keyboard while the field has focus.

| Attribute            | Type                             | Description                                                                                                                                            |
| -------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `placement`          | `ToolbarPlacement`               | Where the toolbar items go: `trailing` (the default), `leading`, `principal`, `bottom`, `keyboard`, or a semantic placement such as `primaryAction`.   |
| `visibilitypriority` | `"automatic" \| "low" \| "high"` | Which items stay in the bar when it can't fit them all, on iOS 27 and later: `high` items stay longest, and `low` items move into the More menu first. |
| `customizationid`    | `string`                         | Lets the user rearrange and remove the toolbar's items on iPad, and saves their choices under this ID. Give each item an `id`.                         |

This element doesn't take modifiers.

```svelte
<script lang="ts">
  let count = $state(0);
</script>

<div class="flex flex-col items-center gap-0.5 w-full">
  <p font="largeTitle" weight="bold">{count}</p>
  <sn-toolbar>
    <button onclick={() => count++}>
      <sn-icon name="sf:plus" label="Add one" />
    </button>
  </sn-toolbar>
  <sn-toolbar placement="bottom">
    <button onclick={() => (count = 0)}>Reset</button>
  </sn-toolbar>
  <input
    class="w-full"
    testid="keyboard-field"
    placeholder="Toolbar above the keyboard"
    value=""
    oninput={() => {}}
  />
  <sn-toolbar placement="keyboard">
    <div class="flex-1"></div>
    <button>Done</button>
  </sn-toolbar>
</div>
```

### `sn-toolbar-spacer`

A `ToolbarSpacer` that separates toolbar items on iOS 26 and later.

| Attribute   | Type                    | Description                                                                                                  |
| ----------- | ----------------------- | ------------------------------------------------------------------------------------------------------------ |
| `placement` | `ToolbarPlacement`      | The placement of the toolbar that the spacer sits in. Use the same placement as the toolbar items around it. |
| `variant`   | `"flexible" \| "fixed"` | `flexible` pushes the items apart, and `fixed` leaves a fixed gap between them.                              |

This element doesn't take modifiers.

```svelte
<div class="flex flex-col items-center gap-0.5 w-fit">
  <p color="secondary">The bottom toolbar has two groups.</p>
  <sn-toolbar placement="bottom">
    <button><sn-icon name="sf:square.and.arrow.up" label="Share" /></button>
  </sn-toolbar>
  <sn-toolbar-spacer placement="bottom" />
  <sn-toolbar placement="bottom">
    <button><sn-icon name="sf:heart" label="Like" /></button>
    <button><sn-icon name="sf:bookmark" label="Save" /></button>
  </sn-toolbar>
</div>
```

### `sn-search`

An `sn-search` search field, added to the navigation bar of the nearest screen.

| Attribute           | Type                                                             | Description                                                                                                                                                                                                                              |
| ------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `value`             | `string`                                                         | The text in the search field.                                                                                                                                                                                                            |
| `debounce`          | `number`                                                         | Milliseconds to wait after the user stops typing before `oninput` runs, such as `300` for a search that calls a server. Defaults to 0, which runs it on every change. Pressing Search or picking a suggestion sends the text right away. |
| `oninput`           | `(event: CustomEvent<string>) => void`                           | Runs with the new text on each change, or after the `debounce` delay.                                                                                                                                                                    |
| `bind:value`        | `string`                                                         | Keeps your state in sync with `value`, in both directions.                                                                                                                                                                               |
| `onsubmit`          | `(event: CustomEvent<null>) => void`                             | Runs when the user presses Search or picks a suggestion.                                                                                                                                                                                 |
| `prompt`            | `string`                                                         | The placeholder text of the search field.                                                                                                                                                                                                |
| `placement`         | `"automatic" \| "toolbar" \| "sidebar" \| "navigationBarDrawer"` | Where the search field appears: `automatic`, `sn-toolbar`, `sidebar`, or `navigationBarDrawer`.                                                                                                                                          |
| `drawer`            | `"automatic" \| "always"`                                        | In the `navigationBarDrawer` placement, `always` keeps the field showing on iOS 26 and later. `automatic` lets it hide until the user scrolls down.                                                                                      |
| `presented`         | `boolean`                                                        | Whether the user is searching, such as after tapping the field.                                                                                                                                                                          |
| `onpresentedchange` | `(event: CustomEvent<boolean>) => void`                          | Runs when the user starts or cancels a search, with the new `presented` value.                                                                                                                                                           |
| `bind:presented`    | `boolean`                                                        | Keeps your state in sync with `presented`, in both directions.                                                                                                                                                                           |
| `tokens`            | `Array<SearchToken>`                                             | The tokens in the search field.                                                                                                                                                                                                          |
| `ontokenschange`    | `(event: CustomEvent<Array<SearchToken>>) => void`               | Runs when the user adds or removes a token, with the new list of tokens.                                                                                                                                                                 |
| `bind:tokens`       | `Array<SearchToken>`                                             | Keeps your state in sync with `tokens`, in both directions.                                                                                                                                                                              |
| `suggestedtokens`   | `Array<SearchToken>`                                             | Tokens the user can add, shown as suggestions.                                                                                                                                                                                           |
| `scopes`            | `Array<SearchScope>`                                             | The scope buttons shown below the search field.                                                                                                                                                                                          |
| `scope`             | `string`                                                         | The `value` of the selected scope.                                                                                                                                                                                                       |
| `onscopechange`     | `(event: CustomEvent<string>) => void`                           | Runs when the user picks a scope, with the scope's value.                                                                                                                                                                                |
| `bind:scope`        | `string`                                                         | Keeps your state in sync with `scope`, in both directions.                                                                                                                                                                               |
| `scopeactivation`   | `"automatic" \| "onTextEntry" \| "onSearchPresentation"`         | When the scope buttons appear: `automatic`, `onTextEntry`, or `onSearchPresentation`.                                                                                                                                                    |
| `minimize`          | `"automatic" \| "always"`                                        | On iOS 26 and later, `always` collapses the search field into a toolbar button. Defaults to `automatic`, which lets the system decide.                                                                                                   |

This element doesn't take modifiers.

```svelte
<script lang="ts">
  const fruits = ["Apple", "Banana", "Cherry", "Grape", "Mango", "Peach"];
  let query = $state("");
  let searches = $state(0);
  const matches = $derived(
    fruits.filter((fruit) =>
      fruit.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  );
</script>

<sn-list>
  <p testid="search-count">Searches: {searches}</p>
  {#each matches as fruit (fruit)}
    <p>{fruit}</p>
  {/each}
  {#if matches.length === 0}
    <sn-empty variant="search" {query} />
  {/if}
</sn-list>
<sn-search
  value={query}
  debounce={1000}
  oninput={({ detail: value }) => {
    query = value;
    searches += 1;
  }}
  prompt="Fruits"
></sn-search>
```

## Presentations

### `dialog`

A `dialog` that the nearest screen, tab, or dialog presents while it has `open`, shown as a sheet unless `presentation` or `role` picks another style. `showModal()` and `close()` on its handle open and close it, and when the user dismisses it, it fires `cancel` and then `close`, the same as in the browser.

| Attribute                | Type                                                                 | Description                                                                                                                                                                                                                                                                                                                    |
| ------------------------ | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `detents`                | `Array<Detent>`                                                      | The heights the user can drag the presentation to: `medium`, `large`, `{ fraction }` such as `{ fraction: 0.25 }`, or `{ points }` such as `{ points: 300 }`. Defaults to `large`. _iOS-specific._                                                                                                                             |
| `dragindicator`          | `BarVisibility`                                                      | Shows the drag handle at the top: `visible`, `hidden`, or `automatic`, or a boolean. _iOS-specific._                                                                                                                                                                                                                           |
| `closedby`               | `"any" \| "closerequest" \| "none"`                                  | Sets how the user can close the presentation: `any` or `closerequest` lets them swipe it away or tap outside it, while `none` keeps it open until your code closes it.                                                                                                                                                         |
| `backgroundinteraction`  | `boolean \| "automatic" \| "enabled" \| "disabled" \| Detent`        | Whether the user can use the content behind the presentation: `true`, `false`, or a detent such as `{ fraction: 0.25 }` to allow it only up to that height.                                                                                                                                                                    |
| `cornerradius`           | `number`                                                             | The corner radius of the presentation in points.                                                                                                                                                                                                                                                                               |
| `contentinteraction`     | `"automatic" \| "resizes" \| "scrolls"`                              | What a swipe on the presentation's scrollable content does when the presentation has more than one detent: `resizes` grows or shrinks the presentation first, and `scrolls` scrolls the content. Defaults to `automatic`.                                                                                                      |
| `presentationbackground` | `ShapeStyle \| "clear" \| { glass?: "regular" \| "clear"; }`         | The background behind the content: a color, material, or gradient, `clear` for none, or `{ glass }` for a Liquid Glass background (`regular` or `clear` on iOS 26, and a material before that). _iOS-specific._                                                                                                                |
| `open`                   | `boolean`                                                            | Whether the dialog is presented.                                                                                                                                                                                                                                                                                               |
| `bind:open`              | `boolean`                                                            | Keeps your state in sync with `open`, in both directions.                                                                                                                                                                                                                                                                      |
| `presentation`           | `"sheet" \| "full-screen" \| "popover"`                              | How the dialog appears: `sheet` is the default, `full-screen` gives a cover over the whole screen, or `popover` gives a popover anchored to the element it's inside, and with `role="alertdialog"`, `sheet` shows an action sheet anchored the same way.                                                                       |
| `role`                   | `"dialog" \| "alertdialog"`                                          | `alertdialog` shows the dialog as an alert, with its first heading as the title, its `p` children as the message, `input` children with a text `type` as fields to type in, and `button` children as its actions, with any action closing it. Add `presentation="sheet"` to show an action sheet instead, which has no fields. |
| `confirmdismiss`         | `boolean`                                                            | Asks your code first when the user swipes the dialog away or taps outside it: the dialog stays open and fires `cancel`, and it closes unless your handler calls `preventDefault()`, which lets the handler open an alert that asks whether to discard changes. Set it only while there are unsaved changes.                    |
| `sizing`                 | `"automatic" \| "page" \| "form" \| "fitted"`                        | How big the sheet is on iPad and Mac: `page` for roughly the size of a page, `form` for a smaller size that fits a form, `fitted` for the size of its content, or `automatic`. On iPhone, a sheet always fills the width of the screen.                                                                                        |
| `navigationtransition`   | `NavigationTransition`                                               | How the screen or presentation appears. `{ zoom: id }` zooms it out of the element whose `matchedtransitionsource` is that ID, and back into that element when it goes away. iOS only. Other platforms use the standard transition.                                                                                            |
| `arrowedge`              | `Edge`                                                               | The edge of the anchor that the arrow points from: `top`, `bottom`, `leading`, or `trailing`.                                                                                                                                                                                                                                  |
| `adaptation`             | `"automatic" \| "none" \| "popover" \| "sheet" \| "fullScreenCover"` | How the popover adapts on iPhone, where it opens as a sheet by default: `automatic`, `none`, `popover`, `sheet`, or `fullScreenCover`. _iOS-specific._                                                                                                                                                                         |
| `ontoggle`               | `EventHandler<ToggleEvent, DialogElement>`                           | Runs when the dialog opens or closes, with the new value in `currentTarget.open`.                                                                                                                                                                                                                                              |
| `oncancel`               | `EventHandler<Event, DialogElement>`                                 | This runs when the user dismisses the dialog, or when your code calls `requestClose()`, before it closes. Calling `preventDefault()` keeps it open only for `requestClose()`, or for a dialog that has `confirmdismiss`, because a swipe without `confirmdismiss` has already dismissed it.                                    |
| `onclose`                | `EventHandler<Event, DialogElement>`                                 | Runs after the dialog closes, whether the user dismissed it or your code called `close()`.                                                                                                                                                                                                                                     |

```svelte
<script lang="ts">
  let sheet = $state(false);
  let cover = $state(false);
  let popover = $state(false);
  let clearing = $state(false);
  let cleared = $state(false);
  let renaming = $state(false);
  let album = $state("Lisbon");
  let draft = $state("");
  let choosing = $state(false);
  let source = $state("nothing yet");
  let writing = $state(false);
  let note = $state("Buy milk");
  let asking = $state(false);
  let outcome = $state("none");
</script>

<div class="flex flex-col items-center gap-3 w-fit">
  <button variant="bordered" onclick={() => (sheet = true)}>
    Show the sheet
  </button>
  <button variant="bordered" onclick={() => (cover = true)}>
    Show the cover
  </button>
  <button variant="bordered" onclick={() => (popover = true)}>
    What's new?
    <dialog
      bind:open={popover}
      presentation="popover"
      adaptation="popover"
      arrowedge="top"
    >
      <p padding width={240}>Popovers point at the button that opens them.</p>
    </dialog>
  </button>
  <button
    variant="bordered"
    role="destructive"
    onclick={() => (clearing = true)}
  >
    Clear history
  </button>
  {#if cleared}
    <p color="secondary">History cleared</p>
  {/if}
  <button
    variant="bordered"
    onclick={() => {
      draft = album;
      renaming = true;
    }}
  >
    Rename album
  </button>
  <p color="secondary" testid="album-name">Album: {album}</p>
  <button variant="bordered" onclick={() => (choosing = true)}>
    Change the photo
    <dialog bind:open={choosing} role="alertdialog" presentation="sheet">
      <h2>Change the photo</h2>
      <button onclick={() => (source = "the camera")}>Take a photo</button>
      <button onclick={() => (source = "the library")}>
        Choose from the library
      </button>
      <button role="cancel">Cancel</button>
    </dialog>
  </button>
  <p color="secondary">Picked {source}</p>
  <button variant="bordered" onclick={() => (writing = true)}>
    Write a note
  </button>
  <p testid="draft-outcome" color="secondary">{outcome}</p>
</div>

<dialog
  bind:open={sheet}
  detents={["medium", "large"]}
  dragindicator="visible"
  presentationbackground={{ glass: "regular" }}
>
  <div class="flex flex-col items-center gap-3 w-fit p-4">
    <p font="title2" weight="semibold">A sheet</p>
    <p color="secondary">Drag it up, or swipe it away.</p>
    <button onclick={() => (sheet = false)}>Done</button>
  </div>
</dialog>

<dialog
  bind:open={cover}
  presentation="full-screen"
  closedby="none"
  presentationbackground="clear"
>
  <div class="flex flex-col items-center gap-4 w-fit p-4">
    <p font="title2" weight="semibold">A full-screen cover</p>
    <button variant="prominent" onclick={() => (cover = false)}>Close</button>
  </div>
</dialog>

<dialog bind:open={clearing} role="alertdialog">
  <h2>Clear your history?</h2>
  <p>This can't be undone.</p>
  <button role="cancel">Cancel</button>
  <button role="destructive" onclick={() => (cleared = true)}>Clear</button>
</dialog>

<dialog bind:open={renaming} role="alertdialog">
  <h2>Rename the album</h2>
  <input placeholder="Album name" bind:value={draft} />
  <button role="cancel">Cancel</button>
  <button onclick={() => (album = draft)}>Rename</button>
</dialog>

<dialog
  bind:open={writing}
  detents={["medium", "large"]}
  sizing="form"
  contentinteraction="scrolls"
  confirmdismiss={note !== ""}
  oncancel={(event) => {
    if (note === "") return;
    event.preventDefault();
    asking = true;
  }}
>
  <sn-stack>
    <sn-screen title="New note">
      <form>
        <sn-section>
          <input testid="draft-field" placeholder="Note" bind:value={note} />
          <p color="secondary">
            Swipe the sheet down while the note has text in it.
          </p>
        </sn-section>
        <sn-section>
          {#each Array.from({ length: 20 }, (_, index) => index + 1) as line (line)}
            <p>Line {line}</p>
          {/each}
        </sn-section>
      </form>
    </sn-screen>
  </sn-stack>
  <dialog bind:open={asking} role="alertdialog" presentation="sheet">
    <h2>Discard this note?</h2>
    <p>The note hasn't been saved.</p>
    <button
      role="destructive"
      onclick={() => {
        note = "";
        outcome = "discarded";
        writing = false;
      }}
    >
      Discard
    </button>
    <button role="cancel" onclick={() => (outcome = "kept")}>
      Keep editing
    </button>
  </dialog>
</dialog>
```

### `sn-inspector`

An `.inspector` shown as a column beside the content on iPad and as a sheet on iPhone, for as long as it's rendered.

| Attribute                | Type                                                          | Description                                                                                                                                                                                                               |
| ------------------------ | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `detents`                | `Array<Detent>`                                               | The heights the user can drag the presentation to: `medium`, `large`, `{ fraction }` such as `{ fraction: 0.25 }`, or `{ points }` such as `{ points: 300 }`. Defaults to `large`. _iOS-specific._                        |
| `dragindicator`          | `BarVisibility`                                               | Shows the drag handle at the top: `visible`, `hidden`, or `automatic`, or a boolean. _iOS-specific._                                                                                                                      |
| `closedby`               | `"any" \| "closerequest" \| "none"`                           | Sets how the user can close the presentation: `any` or `closerequest` lets them swipe it away or tap outside it, while `none` keeps it open until your code closes it.                                                    |
| `backgroundinteraction`  | `boolean \| "automatic" \| "enabled" \| "disabled" \| Detent` | Whether the user can use the content behind the presentation: `true`, `false`, or a detent such as `{ fraction: 0.25 }` to allow it only up to that height.                                                               |
| `cornerradius`           | `number`                                                      | The corner radius of the presentation in points.                                                                                                                                                                          |
| `contentinteraction`     | `"automatic" \| "resizes" \| "scrolls"`                       | What a swipe on the presentation's scrollable content does when the presentation has more than one detent: `resizes` grows or shrinks the presentation first, and `scrolls` scrolls the content. Defaults to `automatic`. |
| `presentationbackground` | `ShapeStyle \| "clear" \| { glass?: "regular" \| "clear"; }`  | The background behind the content: a color, material, or gradient, `clear` for none, or `{ glass }` for a Liquid Glass background (`regular` or `clear` on iOS 26, and a material before that). _iOS-specific._           |
| `columnwidth`            | `ColumnWidth`                                                 | The width of the inspector column on iPad, in points, or `{ min, ideal, max }`.                                                                                                                                           |
| `onpresentedchange`      | `(event: CustomEvent<boolean>) => void`                       | Runs with `false` when the user dismisses the inspector, so you can update your state.                                                                                                                                    |
| `bind:presented`         | `boolean`                                                     | Presents the inspector while the bound value is true, and sets the value to false when the user dismisses it.                                                                                                             |

```svelte
<script lang="ts">
  let open = $state(false);
</script>

<button variant="bordered" onclick={() => (open = !open)}
  >Show the inspector</button
>
{#if open}
  <sn-inspector
    columnwidth={{ min: 240, ideal: 300 }}
    detents={["medium", "large"]}
    onpresentedchange={() => (open = false)}
  >
    <form>
      <label>Kind <output>PNG image</output></label>
      <label>Size <output>2.4 MB</output></label>
    </form>
  </sn-inspector>
{/if}
```

### `sn-context-menu`

A `.contextMenu` that opens its children as a menu when the user touches and holds the element that contains it (or right-clicks it on the Mac). A child with `slot="preview"` is shown above the menu in place of the element, and on the web the menu opens on the element's `contextmenu` event.

This element has no attributes of its own.

This element doesn't take modifiers.

```svelte
<script lang="ts">
  let pinned = $state(false);
  let opened = $state("Nothing opened yet");
</script>

<div class="flex flex-col items-start gap-4 w-fit p-4">
  <div
    class="flex items-center gap-2 w-fit p-4"
    background="secondarySystemBackground"
    radius={12}
  >
    <sn-icon name={pinned ? "sf:pin.fill" : "sf:doc"} color="accent" />
    <p testid="report">Quarterly report</p>
    <sn-context-menu>
      <button onclick={() => (pinned = !pinned)}>
        <sn-label title={pinned ? "Unpin" : "Pin"} icon="sf:pin" />
      </button>
      <hr />
      <button role="destructive">
        <sn-label title="Delete" icon="sf:trash" />
      </button>
    </sn-context-menu>
  </div>
  <div
    class="flex flex-col items-center gap-0.5 w-fit p-4"
    testid="photo"
    background="secondarySystemBackground"
    radius={12}
  >
    <p>Touch and hold for a preview</p>
    <sn-context-menu>
      <button onclick={() => (opened = "Opened Beach.jpg")}>
        <sn-label title="Open" icon="sf:arrow.up.forward.app" />
      </button>
      <div
        class="flex flex-col items-center gap-2 box-content p-6"
        slot="preview"
        width={260}
      >
        <sn-icon name="sf:photo" font="largeTitle" color="accent" />
        <p font="headline">Beach.jpg</p>
      </div>
    </sn-context-menu>
  </div>
  <p testid="menu-status">{pinned ? "Pinned" : "Not pinned"}, {opened}</p>
</div>
```

### `sn-drag-image`

Its children are drawn under the finger in place of its parent, which has `draggable`, while the user drags the parent, and on the web it's passed to `dataTransfer.setDragImage()` when the drag starts.

This element has no attributes of its own.

This element doesn't take modifiers.

```svelte
<script lang="ts">
  let moved = $state("Drag the ticket onto the board");
</script>

<div class="flex flex-col items-start gap-4 w-full p-4">
  <div
    class="flex items-center gap-2 w-fit p-4"
    testid="ticket"
    role="group"
    background="orange"
    color="black"
    radius={8}
    draggable="true"
    ondragstart={(event) =>
      event.dataTransfer?.setData("text/plain", "Ticket 42")}
  >
    <sn-icon name="sf:ticket" />
    <p>Ticket 42</p>
    <sn-drag-image>
      <sn-label
        title="Moving ticket 42"
        icon="sf:arrow.up.and.down.and.arrow.left.and.right"
        padding
        background="yellow"
        radius={16}
      />
    </sn-drag-image>
  </div>
  <div
    class="flex flex-col items-center justify-center gap-0.5 self-stretch box-content p-4"
    minheight={120}
    background="secondarySystemBackground"
    radius={12}
    ondrop={(event) =>
      (moved = `Moved ${event.dataTransfer?.getData("text/plain") ?? ""} to the board`)}
  >
    <p testid="board-status">{moved}</p>
  </div>
</div>
```

### `sn-actions`

Custom actions for the element that contains it, which VoiceOver lists in its Actions rotor. Each `button` inside is one action, named by its `aria-label` or its text, and picking it runs the button's `onclick` (nothing inside is drawn, and the web doesn't show it).

This element has no attributes of its own.

This element doesn't take modifiers.

```svelte
<script lang="ts">
  let status = $state("Unread");
</script>

<div class="flex flex-col items-start gap-4 w-fit p-4">
  <div
    class="flex items-center gap-3 w-fit p-4"
    testid="message"
    role="group"
    background="secondarySystemBackground"
    radius={12}
  >
    <sn-icon name="sf:envelope" />
    <div class="flex flex-col items-start gap-0.5 w-fit">
      <p weight="semibold">Weekly report</p>
      <p color="secondary">{status}</p>
    </div>
    <sn-actions>
      <button onclick={() => (status = "Read")}>Mark as read</button>
      <button onclick={() => (status = "Archived")}>Archive</button>
    </sn-actions>
  </div>
  <p color="secondary">
    To pick an action, turn on VoiceOver and swipe up or down on the message.
  </p>
</div>
```

### `ios:scene-accessory`

A `.sceneAccessory`: content the system can show outside the app's window, on an external display (`external`) or while the app is capturing from the camera (`camera`). Put it inside any element, and its children become its content. The system decides when to show it, so the app must work without it. iOS 27 and later, and iOS 27.1 for `camera`. _iOS-specific._

| Attribute              | Type                                    | Description                                                                                                                                                                                                                |
| ---------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `variant`              | `"external" \| "camera"`                | `external` shows non-interactive content on an external display or over AirPlay. `camera` shows content the user can interact with while the app captures from the camera, such as a teleprompter. Defaults to `external`. |
| `enabled`              | `boolean`                               | Whether the system may show the accessory when it's available. Defaults to `true`.                                                                                                                                         |
| `onenabledchange`      | `(event: CustomEvent<boolean>) => void` | Runs with the new value when the system turns the accessory on or off.                                                                                                                                                     |
| `bind:enabled`         | `boolean`                               | Keeps your state in sync with `enabled`, in both directions.                                                                                                                                                               |
| `onavailabilitychange` | `(event: CustomEvent<boolean>) => void` | Runs with `true` when the system can show the accessory, such as when an external display connects, and with `false` when it no longer can.                                                                                |

This element doesn't take modifiers.

```svelte
<script lang="ts">
  let isEnabled = $state(true);
  let isAvailable = $state(false);
</script>

<div class="flex flex-col items-center gap-4 w-full p-4">
  <p>When an external display connects, the system can show this card on it.</p>
  <p testid="accessory-availability" color="secondary">
    {isAvailable
      ? "An external display is connected."
      : "No external display is connected."}
  </p>
  <label class="w-full"
    ><input
      type="checkbox"
      testid="accessory-enabled"
      bind:checked={isEnabled}
    />Show on the external display</label
  >
  <ios:scene-accessory
    bind:enabled={isEnabled}
    onavailabilitychange={({ detail: available }) => (isAvailable = available)}
  >
    <div
      class="flex flex-col items-center gap-0.5 w-fit p-4"
      background="indigo"
    >
      <p testid="accessory-content" font="largeTitle" color="white">
        Up next: Quarterly review
      </p>
    </div>
  </ios:scene-accessory>
</div>
```

## Stacks and grids

### `div`

A CSS box that lays out its children with block, flexbox, or grid layout, based on its classes and `style`, the same way a browser does. With `overflow-y-auto`, `overflow-x-auto`, `overflow-auto`, or `overflow-scroll`, or the same `overflow` in `style`, it scrolls its children like a SwiftUI `ScrollView`, along each axis that scrolls. Its size, border, background, and margin then belong to the scroll container, and its padding and the layout of its children belong to the content that scrolls. When its parent isn't a CSS box, a box that scrolls vertically fills the height it's offered, unless it has a height or a maximum height. The scrolling attributes, such as `indicators`, `snap`, and `onscroll`, only take effect while it scrolls. The sectioning elements `section`, `header`, `footer`, `nav`, `main`, `article`, and `aside` render as the same CSS box as `div`.

| Attribute          | Type                                                            | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------ | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `indicators`       | `boolean \| "automatic" \| "visible" \| "hidden" \| "never"`    | Whether the scroll indicators show: `automatic`, `visible`, `hidden`, or `never`, or a boolean where `false` hides them. `hidden` hides them where the system allows it, and `never` hides them even where the system would otherwise show them.                                                                                                                                                                                                                                                                                                                                                                                                   |
| `bounce`           | `"automatic" \| "always" \| "basedOnSize"`                      | When the content bounces past its edges: `automatic`, `always`, or `basedOnSize`, which bounces only when the content is larger than the view.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `anchor`           | `UnitPointName`                                                 | The point the scroll starts at, as a unit point such as `bottom`, which suits a chat.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `onscroll`         | `(event: CustomEvent<ScrollGeometry>) => void`                  | Runs as the content scrolls, with the scroll position and sizes in points, at most 30 times a second and always for the final position. To change how an element looks as it scrolls, use `scrolltransition` or `parallax`, which run in Swift on every frame.                                                                                                                                                                                                                                                                                                                                                                                     |
| `onrefresh`        | `(event: CustomEvent<AbortSignal>) => Promise<unknown> \| void` | Runs when the user pulls to refresh. If it returns a promise, the spinner stays until the promise settles. The signal aborts when the view goes away before the refresh finishes, so pass it to `fetch` to cancel the request.                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `scrolldisabled`   | `boolean`                                                       | Stops the content from scrolling, and keeps it in place.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `scrollid`         | `string \| number \| null`                                      | The `tag` of the row at the top of the scrolled content, or `null` when no tagged row is there. Set it to scroll that row to the top. Rows are the tagged children of a scrolling `div` or the rows of an `sn-list`.                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `bind:scrollid`    | `string \| number \| null`                                      | Keeps your state in sync with `scrollid`, in both directions.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `onscrollidchange` | `(event: CustomEvent<string \| number \| null>) => void`        | Runs with the `tag` of the row at the top when the user scrolls a different row there, or with `null` when no tagged row is there.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `onscrollend`      | `EventHandler`                                                  | Runs when scrolling stops, as on the web.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `onsnscrollphase`  | `(event: CustomEvent<ScrollPhaseValue>) => void`                | Runs when the scroll phase changes, with `phase`: `idle`, `tracking` (a finger is on the content), `interacting`, `decelerating`, or `animating`, and the scroll's `velocity` in points per second when SwiftUI reports one.                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `snap`             | `"paging" \| "view"`                                            | Stops a scrolling box at each screen-sized page when set to `paging`, or at the start of each of its children when set to `view`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `lazy`             | `boolean`                                                       | Creates the children of a scrolling box only as they scroll into view, the way SwiftUI's `LazyVStack` and `LazyHStack` do. The build turns it on for a box that scrolls on one axis when its children come from an `{#each}` over a list it can't count, or over more than 20 items; set `lazy` if you want it on for a shorter list, or `lazy={false}` if you want every child built up front. A lazy box stacks its children along the axis it scrolls, with the gap between them, its padding, and `items-*` for their alignment across that axis, and it keeps a `sticky` header or footer of an `sn-section` on screen while its rows scroll. |
| `container`        | `string`                                                        | Makes the element a size container for container variants such as `@sm:`, which compare the width of its content box. An empty string is the unnamed container, and any other value names it. The `@container` class sets an empty string, and `@container/name` sets `name`.                                                                                                                                                                                                                                                                                                                                                                      |

```svelte
<script lang="ts">
  import { untrack } from "svelte";
  import { withAnimation } from "@sveltenative/core";

  const tiles = ["One", "Two", "Three"];
  const colors = [
    "red",
    "orange",
    "yellow",
    "green",
    "blue",
    "purple",
  ] as const;
  let isRow = $state(false);
  let created = $state(0);
  let offset = $state(0);
  let column = $state<HTMLElement | null>(null);
  let locked = $state(false);
  let phase = $state("idle");
  let lastShown = $state(0);
  let topRow: string | number | null = $state(null);
  const letters = ["A", "B", "C", "D"];
  const numbers = Array.from({ length: 12 }, (_, index) => index + 1);
  const cards = Array.from({ length: 50 }, (_, index) => index + 1);
  const plans = [
    { name: "Basic", price: "Free" },
    { name: "Pro", price: "$4.99" },
  ];
  const cells = Array.from({ length: 90 }, (_, index) => index + 1);
  const tags = ["Svelte", "SwiftUI", "Layout", "Wrapping rows", "Spacing"];
</script>

<article class="flex flex-col gap-3">
  <header class="flex items-center gap-2">
    <div class="size-8 shrink-0 rounded-full bg-blue-500"></div>
    <p class="grow font-semibold">Ada Lovelace</p>
    <p class="text-gray-600 dark:text-gray-400">1815</p>
  </header>
  <section class="grid grid-cols-3 gap-2">
    <div class="col-span-full rounded-md bg-gray-200 p-2 dark:bg-gray-800">
      <p>Analyst</p>
    </div>
    <div class="rounded-md bg-gray-200 p-2 dark:bg-gray-800"><p>Poet</p></div>
    <div class="col-span-2 rounded-md bg-gray-200 p-2 dark:bg-gray-800">
      <p>Mathematician</p>
    </div>
  </section>
  <div class="flex flex-wrap gap-x-2 gap-y-3" testid="tags">
    {#each tags as tag (tag)}
      <p class="rounded-lg bg-blue-700 px-2.5 py-1.5 text-white">{tag}</p>
    {/each}
  </div>
  <div class="flex items-center gap-2 w-full">
    <p>Total</p>
    <div class="flex-1"></div>
    <p class="font-semibold" testid="total-price">$42.00</p>
  </div>
  <div class="grid grid-cols-[auto_auto] justify-items-start gap-x-6 gap-y-2">
    <p class="font-semibold">Plan</p>
    <p class="font-semibold" testid="price-heading">Price</p>
    {#each plans as plan (plan.name)}
      <p>{plan.name}</p>
      <p testid="plan-price">{plan.price}</p>
    {/each}
  </div>
  <div
    class="grid h-48 grid-cols-[repeat(auto-fill,minmax(64px,1fr))] gap-2 overflow-y-auto"
    testid="cells"
  >
    {#each cells as cell (cell)}
      <p
        class="h-16 rounded-lg bg-teal-700 p-2 font-bold text-white"
        testid="cell-{cell}"
      >
        {cell}
      </p>
    {/each}
  </div>
  <div class="@container flex flex-col gap-2">
    <div class="flex flex-col gap-2 @sm:flex-row">
      <button variant="bordered">Save the draft</button>
      <button variant="prominent">Publish it now</button>
    </div>
    <p testid="container-note" class="text-sm text-gray-600 dark:text-gray-400">
      The buttons sit side by side when their container is at least 384 points
      wide.
    </p>
  </div>
  <div class="flex flex-col items-start gap-2">
    <button
      variant="bordered"
      onclick={() => withAnimation(() => (isRow = !isRow), "bouncy")}
      >Switch layout</button
    >
    <div class={isRow ? "flex gap-3" : "flex flex-col gap-3"}>
      {#each tiles as tile (tile)}
        <p
          class="min-h-16 min-w-16 rounded-lg bg-indigo-600 p-2 text-white"
          testid="tile-{tile}"
          {@attach () => {
            untrack(() => created++);
          }}
        >
          {tile}
        </p>
      {/each}
    </div>
    <p class="text-gray-600 dark:text-gray-400" testid="tiles-created">
      Tiles created: {created}
    </p>
  </div>
  <div
    class="flex gap-3 overflow-x-auto"
    snap="view"
    indicators={false}
    ios:safe-area-padding={{ horizontal: 16 }}
    onscroll={({ detail: scroll }) => (offset = Math.round(scroll.x))}
  >
    {#each colors as color (color)}
      <div class="w-55 h-35 rounded-[20px]" background={color}></div>
    {/each}
  </div>
  <p font="caption" color="secondary">Scrolled {offset} points</p>
  <div class="flex gap-3">
    <button
      variant="bordered"
      onclick={() => column?.scrollTo({ top: 0, behavior: "smooth" })}
      >Top</button
    >
    <button variant="bordered" onclick={() => column?.scrollTo({ top: 400 })}
      >Offset 400</button
    >
    <button variant="bordered" onclick={() => (locked = !locked)}>
      {locked ? "Unlock" : "Lock"}
    </button>
  </div>
  <div class="flex items-center gap-3">
    <button variant="bordered" onclick={() => (topRow = 15)}>Show row 15</button
    >
    <p testid="scroll-top" font="caption" color="secondary">
      Top row: {topRow ?? "none"}
    </p>
  </div>
  <div
    bind:this={column}
    class="flex h-40 flex-col gap-2 overflow-y-auto p-4"
    testid="rows"
    bind:scrollid={topRow}
    scrolldisabled={locked}
    onsnscrollphase={({ detail: event }) => (phase = event.phase)}
  >
    {#each Array.from({ length: 20 }, (_, index) => index + 1) as row (row)}
      <p
        tag={row}
        padding
        background="secondarySystemBackground"
        radius={8}
        {@attach (shown) => {
          const observer = new IntersectionObserver(([entry]) => {
            if (entry?.isIntersecting === true) lastShown = row;
          });
          observer.observe(shown);
          return () => observer.disconnect();
        }}
      >
        Row {row}
      </p>
    {/each}
  </div>
  <p font="caption" color="secondary">
    Phase: {phase}. Last row shown: {lastShown}.
  </p>
  <div
    class="grid h-60 grid-flow-col grid-rows-3 gap-3 overflow-x-auto p-4"
    indicators={false}
  >
    {#each cells as cell (cell)}
      <p class="size-16 rounded-lg bg-emerald-200 p-2">{cell}</p>
    {/each}
  </div>
  <div class="flex gap-3 overflow-x-auto p-4" indicators={false}>
    {#each cards as card (card)}
      <div
        class="flex size-24 items-center justify-center rounded-2xl bg-orange-500"
        testid="card-{card}"
      >
        <p class="text-2xl font-bold text-white">{card}</p>
      </div>
    {/each}
  </div>
  <div class="flex h-60 flex-col gap-2 overflow-y-auto" lazy testid="letters">
    {#each letters as letter (letter)}
      <sn-section>
        <header class="sticky top-0">
          <p
            font="headline"
            padding={8}
            maxwidth="infinity"
            framealignment="leading"
            background="bar"
          >
            {letter}
          </p>
        </header>
        {#each numbers as number (number)}
          <p class="px-2">{letter}{number}</p>
        {/each}
      </sn-section>
    {/each}
  </div>
</article>
```

### `sn-bar`

A bar pinned to one edge of its parent, like SwiftUI's `.safeAreaBar`. The parent's content makes room for the bar, and on iOS 26 and later the content that scrolls under it fades out with the scroll edge effect, while earlier iOS versions use `.safeAreaInset`. If you want to pad content by the device's safe area instead, use `env(safe-area-inset-*)` in `style`, or the Tailwind `*-safe` utilities.

| Attribute   | Type                                       | Description                                                                                        |
| ----------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| `edge`      | `Edge`                                     | The edge of the parent to pin the bar to: `top`, `bottom` (the default), `leading`, or `trailing`. |
| `alignment` | `HorizontalAlignment \| VerticalAlignment` | The alignment of the bar's content along the edge.                                                 |
| `spacing`   | `number`                                   | The gap, in points, between the bar and the rest of the parent's content.                          |

This element doesn't take modifiers.

```svelte
<script lang="ts">
  const rows = Array.from({ length: 30 }, (_, index) => index + 1);
</script>

<div class="overflow-y-auto">
  <div class="flex flex-col items-start gap-2 w-full p-4">
    {#each rows as row (row)}
      <p>Row {row}</p>
    {/each}
  </div>
  <sn-bar edge="bottom">
    <button
      testid="checkout-button"
      variant="prominent"
      ios:control-size="large"
      onclick={() => {}}
    >
      Check out
    </button>
  </sn-bar>
</div>
```

### `ios:arrangement`

An `ArrangementView` (iOS 27.1 and later): arranges a `primary` and a `secondary` child for the space it gets, such as side by side on the open iPhone Duo and stacked when it's closed. Before iOS 27.1, and on Mac Catalyst, macOS, and visionOS, it falls back to a stack. Don't put it inside an `sn-list`, a scrolling `div`, or a `form`, or around an `sn-stack`, `sn-split`, or `sn-tabs`; SwiftUI doesn't support those, and a debug build warns about them.

| Attribute | Type                   | Description                                                                                                                                                                                                                                   |
| --------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `variant` | `"split" \| "overlay"` | How it arranges its parts: `split` (the default) puts them side by side or one above the other, and `overlay` layers the primary part over the secondary part and can move them side by side when there's room, as on an unfolded iPhone Duo. |
| `axes`    | `ContainerAxes`        | The directions it may split in: `horizontal`, `vertical`, or `both` (the default).                                                                                                                                                            |

```svelte
<script lang="ts">
  type Placement = { zindex: number; axis: "horizontal" | "vertical" | null };

  const variants = ["split", "overlay"] as const;
  let index = $state(0);
  let primary = $state<Placement>();
  let secondary = $state<Placement>();

  function describe(placement: Placement | undefined) {
    if (placement == null) return "not reported";
    return `${placement.axis ?? "not split"}, layer ${placement.zindex}`;
  }
</script>

<div class="flex flex-col items-center gap-3 size-full p-4">
  <button
    variant="bordered"
    onclick={() => (index = (index + 1) % variants.length)}
    >Switch variant</button
  >
  <p font="headline" design="monospaced" testid="arrangement-variant">
    {variants[index]}
  </p>
  <ios:arrangement class="flex-1 self-stretch" variant={variants[index]}>
    <primary
      ratio={0.6}
      overlayedge="leading"
      onarrangementchange={({ detail: placement }) => (primary = placement)}
    >
      <p
        font="title2"
        color="white"
        background="indigo"
        radius={12}
        maxwidth="infinity"
        maxheight="infinity"
        testid="arrangement-primary"
      >
        Now playing
      </p>
    </primary>
    <secondary
      overlayedge="trailing"
      onarrangementchange={({ detail: placement }) => (secondary = placement)}
    >
      <p
        font="title2"
        background="orange"
        radius={12}
        opacity={0.85}
        maxwidth="infinity"
        maxheight="infinity"
        testid="arrangement-secondary"
      >
        Lyrics
      </p>
    </secondary>
  </ios:arrangement>
  <p color="secondary" testid="primary-placement">
    Primary: {describe(primary)}
  </p>
  <p color="secondary" testid="secondary-placement">
    Secondary: {describe(secondary)}
  </p>
</div>
```

### `primary`

The main part of an `ios:arrangement`. In an `overlay` arrangement, it's in front.

| Attribute             | Type                                                                                                                           | Description                                                                                                                                                                                                                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ratio`               | `number`                                                                                                                       | The share of the split that this part prefers, from 0 to 1, such as `0.3`.                                                                                                                                                                                                                                 |
| `ios:fixed-size`      | `boolean \| "horizontal" \| "vertical"`                                                                                        | Keeps this part at its ideal size in a split: `true` for both directions, or `horizontal` or `vertical`.                                                                                                                                                                                                   |
| `splitsize`           | `{ minWidth?: number; idealWidth?: number; maxWidth?: number; minHeight?: number; idealHeight?: number; maxHeight?: number; }` | The size limits of this part in a split, in points: `minWidth`, `idealWidth`, and `maxWidth` for a side-by-side split, and `minHeight`, `idealHeight`, and `maxHeight` for a split one above the other.                                                                                                    |
| `ios:layout-priority` | `number`                                                                                                                       | Sets which part the split sizes first. The higher priority goes first. Defaults to 0.                                                                                                                                                                                                                      |
| `overlayedge`         | `"top" \| "bottom" \| "leading" \| "trailing"`                                                                                 | The edge this part moves to when an `overlay` arrangement puts its parts side by side: `top`, `bottom`, `leading`, or `trailing`.                                                                                                                                                                          |
| `onarrangementchange` | `(event: CustomEvent<{ zindex: number; axis: "horizontal" \| "vertical" \| null; }>) => void`                                  | Runs when the part's place in the arrangement changes, with `zindex`, its layer in an `overlay` arrangement (higher is in front), and `axis`, the direction of the split, which is `horizontal`, `vertical`, or `null` when the parts aren't split. Use it to show less in a part that's behind or narrow. |

This element doesn't take modifiers.

```svelte
<ios:arrangement variant="split" maxheight={320} padding>
  <primary
    splitsize={{
      minWidth: 160,
      idealWidth: 220,
      minHeight: 120,
      idealHeight: 180,
    }}
    ios:layout-priority={1}
  >
    <p
      color="white"
      background="#0f766e"
      radius={12}
      maxwidth="infinity"
      maxheight="infinity"
    >
      Chart
    </p>
  </primary>
  <secondary>
    <p
      background="systemGray5"
      radius={12}
      maxwidth="infinity"
      maxheight="infinity"
    >
      News
    </p>
  </secondary>
</ios:arrangement>
```

### `secondary`

The second part of an `ios:arrangement`. In an `overlay` arrangement, it's behind the primary part.

| Attribute             | Type                                                                                                                           | Description                                                                                                                                                                                                                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ratio`               | `number`                                                                                                                       | The share of the split that this part prefers, from 0 to 1, such as `0.3`.                                                                                                                                                                                                                                 |
| `ios:fixed-size`      | `boolean \| "horizontal" \| "vertical"`                                                                                        | Keeps this part at its ideal size in a split: `true` for both directions, or `horizontal` or `vertical`.                                                                                                                                                                                                   |
| `splitsize`           | `{ minWidth?: number; idealWidth?: number; maxWidth?: number; minHeight?: number; idealHeight?: number; maxHeight?: number; }` | The size limits of this part in a split, in points: `minWidth`, `idealWidth`, and `maxWidth` for a side-by-side split, and `minHeight`, `idealHeight`, and `maxHeight` for a split one above the other.                                                                                                    |
| `ios:layout-priority` | `number`                                                                                                                       | Sets which part the split sizes first. The higher priority goes first. Defaults to 0.                                                                                                                                                                                                                      |
| `overlayedge`         | `"top" \| "bottom" \| "leading" \| "trailing"`                                                                                 | The edge this part moves to when an `overlay` arrangement puts its parts side by side: `top`, `bottom`, `leading`, or `trailing`.                                                                                                                                                                          |
| `onarrangementchange` | `(event: CustomEvent<{ zindex: number; axis: "horizontal" \| "vertical" \| null; }>) => void`                                  | Runs when the part's place in the arrangement changes, with `zindex`, its layer in an `overlay` arrangement (higher is in front), and `axis`, the direction of the split, which is `horizontal`, `vertical`, or `null` when the parts aren't split. Use it to show less in a part that's behind or narrow. |

This element doesn't take modifiers.

```svelte
<ios:arrangement variant="overlay" maxheight={320} padding>
  <primary overlayedge="bottom">
    <div
      class="flex items-center gap-6 w-fit p-4"
      background="regularMaterial"
      radius={16}
    >
      <sn-icon name="sf:backward.fill" />
      <sn-icon name="sf:pause.fill" font="title" />
      <sn-icon name="sf:forward.fill" />
    </div>
  </primary>
  <secondary overlayedge="top" ios:fixed-size="vertical">
    <p
      font="largeTitle"
      color="white"
      background="indigo"
      radius={16}
      maxwidth="infinity"
      maxheight="infinity"
    >
      Video
    </p>
  </secondary>
</ios:arrangement>
```

## Lists and forms

### `sn-list`

A `List`: a scrolling list of rows that can be selected, edited, and refreshed.

| Attribute                 | Type                                                                                                                  | Description                                                                                                                                                                                                                                                    |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `indicators`              | `boolean \| "automatic" \| "visible" \| "hidden" \| "never"`                                                          | Whether the scroll indicators show: `automatic`, `visible`, `hidden`, or `never`, or a boolean where `false` hides them. `hidden` hides them where the system allows it, and `never` hides them even where the system would otherwise show them.               |
| `bounce`                  | `"automatic" \| "always" \| "basedOnSize"`                                                                            | When the content bounces past its edges: `automatic`, `always`, or `basedOnSize`, which bounces only when the content is larger than the view.                                                                                                                 |
| `anchor`                  | `UnitPointName`                                                                                                       | The point the scroll starts at, as a unit point such as `bottom`, which suits a chat.                                                                                                                                                                          |
| `onscroll`                | `(event: CustomEvent<ScrollGeometry>) => void`                                                                        | Runs as the content scrolls, with the scroll position and sizes in points, at most 30 times a second and always for the final position. To change how an element looks as it scrolls, use `scrolltransition` or `parallax`, which run in Swift on every frame. |
| `onrefresh`               | `(event: CustomEvent<AbortSignal>) => Promise<unknown> \| void`                                                       | Runs when the user pulls to refresh. If it returns a promise, the spinner stays until the promise settles. The signal aborts when the view goes away before the refresh finishes, so pass it to `fetch` to cancel the request.                                 |
| `scrolldisabled`          | `boolean`                                                                                                             | Stops the content from scrolling, and keeps it in place.                                                                                                                                                                                                       |
| `scrollid`                | `string \| number \| null`                                                                                            | The `tag` of the row at the top of the scrolled content, or `null` when no tagged row is there. Set it to scroll that row to the top. Rows are the tagged children of a scrolling `div` or the rows of an `sn-list`.                                           |
| `bind:scrollid`           | `string \| number \| null`                                                                                            | Keeps your state in sync with `scrollid`, in both directions.                                                                                                                                                                                                  |
| `onscrollidchange`        | `(event: CustomEvent<string \| number \| null>) => void`                                                              | Runs with the `tag` of the row at the top when the user scrolls a different row there, or with `null` when no tagged row is there.                                                                                                                             |
| `onscrollend`             | `EventHandler`                                                                                                        | Runs when scrolling stops, as on the web.                                                                                                                                                                                                                      |
| `onsnscrollphase`         | `(event: CustomEvent<ScrollPhaseValue>) => void`                                                                      | Runs when the scroll phase changes, with `phase`: `idle`, `tracking` (a finger is on the content), `interacting`, `decelerating`, or `animating`, and the scroll's `velocity` in points per second when SwiftUI reports one.                                   |
| `ondelete`                | `(event: CustomEvent<Array<number>>) => void`                                                                         | Runs when the user deletes rows, with the positions of the deleted rows among the element's children.                                                                                                                                                          |
| `onmove`                  | `(event: CustomEvent<RowMove>) => void`                                                                               | Runs when the user moves a row, with the rows that moved and the position they moved to.                                                                                                                                                                       |
| `multiple`                | `false \| true`                                                                                                       | Set to `false`, or leave it out, to allow only one selected row. Set to `true` to let the user select several rows.                                                                                                                                            |
| `selection`               | `string \| number \| null \| Array<string \| number>`                                                                 | The `tag` of the selected row, or `null` when nothing is selected. The `tag`s of the selected rows.                                                                                                                                                            |
| `onselectionchange`       | `((event: CustomEvent<string \| number \| null>) => void) \| ((event: CustomEvent<Array<string \| number>>) => void)` | Runs when the selection changes, with the selected row's `tag`, or `null`. Runs when the selection changes, with the array of selected `tag`s.                                                                                                                 |
| `bind:selection`          | `string \| number \| null \| Array<string \| number>`                                                                 | Keeps your state in sync with `selection`, in both directions.                                                                                                                                                                                                 |
| `variant`                 | `"automatic" \| "plain" \| "inset" \| "grouped" \| "insetGrouped" \| "sidebar"`                                       | The list style: `automatic`, `plain`, `inset`, `grouped`, `insetGrouped`, or `sidebar`.                                                                                                                                                                        |
| `editing`                 | `boolean`                                                                                                             | Turns edit mode on or off.                                                                                                                                                                                                                                     |
| `oneditingchange`         | `(event: CustomEvent<boolean>) => void`                                                                               | Runs when SwiftUI turns edit mode on or off, with the new `editing` value.                                                                                                                                                                                     |
| `bind:editing`            | `boolean`                                                                                                             | Keeps your state in sync with `editing`, in both directions.                                                                                                                                                                                                   |
| `sectionindex`            | `BarVisibility`                                                                                                       | Shows or hides the section index along the trailing edge, for sections that have an `indexlabel`.                                                                                                                                                              |
| `scrollcontentbackground` | `BarVisibility`                                                                                                       | `hidden` or `false` removes the system background behind the rows, so a `containerbackground` or the element's own background shows through, like SwiftUI's `scrollContentBackground(.hidden)`. Also takes `automatic` and `visible`.                          |
| `rowspacing`              | `number`                                                                                                              | The space between rows in points, like SwiftUI's `listRowSpacing`. iOS and visionOS only.                                                                                                                                                                      |

```svelte
<script lang="ts">
  import { move } from "@sveltenative/core";

  let tasks = $state([
    "Write",
    "Edit",
    "Publish",
    ...Array.from({ length: 27 }, (_, index) => `Task ${index + 4}`),
  ]);
  let editing = $state(false);
  let topTask: string | number | null = $state(null);
</script>

<sn-list
  variant="insetGrouped"
  ios:content-margins={{ top: 24 }}
  testid="tasks"
  {editing}
  bind:scrollid={topTask}
  oneditingchange={({ detail: next }) => (editing = next)}
  ondelete={({ detail: indices }) =>
    (tasks = tasks.filter((_, index) => !indices.includes(index)))}
  onmove={({ detail: { from, to } }) => move(tasks, from, to)}
  onrefresh={() => new Promise((resolve) => setTimeout(resolve, 1000))}
>
  {#each tasks as task (task)}
    <p tag={task}>{task}</p>
  {/each}
  <sn-bar edge="bottom">
    <div class="flex items-center gap-3 p-4" background="systemBackground">
      <button
        testid="show-task"
        variant="bordered"
        onclick={() => (topTask = "Task 25")}>Show task 25</button
      >
      <p testid="list-top" font="caption" color="secondary">
        Top: {topTask ?? "none"}
      </p>
    </div>
  </sn-bar>
</sn-list>
<sn-toolbar>
  <sn-edit-button />
</sn-toolbar>
```

### `sn-table`

A `Table`: rows of data in columns with headers, which the user can select and sort. Its `sn-table-column` children define the columns, and each `sn-table-row` child is a row. On iPhone and in other compact widths, a table shows only its first column.

| Attribute           | Type                                                                                                                  | Description                                                                                                                                                                                                                                                                                                  |
| ------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `multiple`          | `false \| true`                                                                                                       | Set to `false`, or leave it out, to allow only one selected row. Set to `true` to let the user select several rows.                                                                                                                                                                                          |
| `selection`         | `string \| number \| null \| Array<string \| number>`                                                                 | The `tag` of the selected row, or `null` when nothing is selected. The `tag`s of the selected rows.                                                                                                                                                                                                          |
| `onselectionchange` | `((event: CustomEvent<string \| number \| null>) => void) \| ((event: CustomEvent<Array<string \| number>>) => void)` | Runs when the selection changes, with the selected row's `tag`, or `null`. Runs when the selection changes, with the array of selected `tag`s.                                                                                                                                                               |
| `bind:selection`    | `string \| number \| null \| Array<string \| number>`                                                                 | Keeps your state in sync with `selection`, in both directions.                                                                                                                                                                                                                                               |
| `sort`              | `TableSort \| null`                                                                                                   | The column the rows are sorted by, as `{ column, order }`: the column's `id` (or its position when it has none) and `forward` or `reverse`. Setting `sort`, `onsortchange`, or `bind:sort` makes the column headers sortable. The table doesn't reorder the rows itself, so sort your array when it changes. |
| `onsortchange`      | `(event: CustomEvent<TableSort>) => void`                                                                             | Runs when the user taps a column header to sort by it, with the new `{ column, order }`.                                                                                                                                                                                                                     |
| `bind:sort`         | `TableSort \| null`                                                                                                   | Keeps your state in sync with `sort`, in both directions.                                                                                                                                                                                                                                                    |

```svelte
<script lang="ts">
  import type { TableSort } from "@sveltenative/core";

  const files = $state([
    { name: "Budget.numbers", kind: "Spreadsheet", size: 48 },
    { name: "Notes.txt", kind: "Text", size: 2 },
    { name: "Trip.key", kind: "Presentation", size: 1200 },
  ]);
  let selected = $state<string | number | null>(null);
  let sort = $state<TableSort | null>({ column: "name", order: "forward" });

  function sortBy(next: TableSort): void {
    sort = next;
    const direction = next.order === "forward" ? 1 : -1;
    files.sort((a, b) =>
      next.column === "size"
        ? (a.size - b.size) * direction
        : a.name.localeCompare(b.name) * direction,
    );
  }
</script>

<div class="flex flex-col items-center gap-0 size-full">
  <sn-table
    class="flex-1 self-stretch"
    testid="files"
    bind:selection={selected}
    {sort}
    onsortchange={({ detail }) => sortBy(detail)}
  >
    <sn-table-column id="name" title="Name" width={{ min: 160 }} />
    <sn-table-column id="kind" title="Kind" />
    <sn-table-column id="size" title="Size" width={80} />
    {#each files as file (file.name)}
      <sn-table-row tag={file.name}>
        <sn-label title={file.name} icon="sf:doc"></sn-label>
        <p color="secondary">{file.kind}</p>
        <p monospaceddigit>{file.size} KB</p>
      </sn-table-row>
    {/each}
  </sn-table>
  <p testid="table-status" font="footnote" color="secondary" padding>
    Selected: {selected ?? "nothing"}, first: {files[0]?.name}
  </p>
</div>
```

### `sn-table-column`

A `TableColumn` in an `sn-table`: a column with a header. Each row's child elements fill the columns in order.

| Attribute | Type                                                        | Description                                                                                                     |
| --------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `id`      | `string`                                                    | Identifies the column in the table's `sort`. Without it, the column's position, counting from 0, identifies it. |
| `title`   | `string`                                                    | The header of the column.                                                                                       |
| `width`   | `number \| { min?: number; ideal?: number; max?: number; }` | The width of the column in points, or `{ min, ideal, max }` for a range.                                        |

This element doesn't take modifiers.

```svelte
<sn-table>
  <sn-table-column title="City" width={{ min: 120, ideal: 200 }} />
  <sn-table-column title="Country" />
  <sn-table-column title="Population" width={110} />
  {#each [["Tokyo", "Japan", "37.1M"], ["Delhi", "India", "33.8M"], ["Shanghai", "China", "29.9M"]] as [city, country, population] (city)}
    <sn-table-row>
      <p>{city}</p>
      <p color="secondary">{country}</p>
      <p monospaceddigit>{population}</p>
    </sn-table-row>
  {/each}
</sn-table>
```

### `sn-table-row`

A `TableRow` in an `sn-table`. Its child elements are its cells, one for each `sn-table-column` in order.

| Attribute | Type               | Description                                                        |
| --------- | ------------------ | ------------------------------------------------------------------ |
| `tag`     | `string \| number` | The value the table's `selection` holds when this row is selected. |

This element doesn't take modifiers.

```svelte
<script lang="ts">
  let picked = $state<Array<string | number>>([]);
</script>

<sn-table multiple bind:selection={picked}>
  <sn-table-column title="Task" />
  <sn-table-column title="Owner" />
  {#each [["Draft the brief", "Ada"], ["Review the budget", "Grace"], ["Book the venue", "Alan"]] as [task, owner] (task)}
    <sn-table-row tag={task}>
      <sn-label title={task} icon="sf:checklist"></sn-label>
      <p color="secondary">{owner}</p>
    </sn-table-row>
  {/each}
</sn-table>
```

### `sn-edit-button`

An `EditButton`: switches the lists on its screen in and out of edit mode, labeled Edit or Done in the user's language. Put it in an `sn-toolbar`. A list's `editing`, `oneditingchange`, and `bind:editing` follow it. It works on iOS and the web, where it's labeled in English.

This element has no attributes of its own.

```svelte
<script lang="ts">
  let books = $state(["The Iliad", "The Odyssey", "The Aeneid"]);
  let editing = $state(false);
</script>

<div class="flex flex-col items-center gap-0 size-full">
  <p testid="edit-status" padding font="footnote" color="secondary">
    {editing ? "Editing" : "Not editing"}
  </p>
  <sn-list
    class="flex-1 self-stretch"
    bind:editing
    ondelete={({ detail: indices }) =>
      (books = books.filter((_, index) => !indices.includes(index)))}
  >
    {#each books as book (book)}
      <p>{book}</p>
    {/each}
  </sn-list>
</div>
<sn-toolbar>
  <sn-edit-button />
</sn-toolbar>
```

### `sn-section`

A `Section`: groups rows under an optional `header` and `footer`, in a `form` or an `sn-list`.

| Attribute          | Type                                          | Description                                                                                                                                                                                                                                                           |
| ------------------ | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ondelete`         | `(event: CustomEvent<Array<number>>) => void` | Runs when the user deletes rows, with the positions of the deleted rows among the element's children.                                                                                                                                                                 |
| `onmove`           | `(event: CustomEvent<RowMove>) => void`       | Runs when the user moves a row, with the rows that moved and the position they moved to.                                                                                                                                                                              |
| `header`           | `string`                                      | The header shown above the rows. A `header` child can replace it with custom content.                                                                                                                                                                                 |
| `footer`           | `string`                                      | The footer shown below the rows. A `footer` child can replace it with custom content. Collapsible sections leave it out.                                                                                                                                              |
| `indexlabel`       | `string`                                      | A letter for this section in the list's section index, on iOS 26 and later.                                                                                                                                                                                           |
| `expanded`         | `boolean`                                     | Whether the section shows its rows. Setting `expanded`, `onexpandedchange`, or `bind:expanded` makes the section collapsible, like SwiftUI's `Section(isExpanded:)`. In a `sidebar` list, the user collapses it from its header. A collapsible section has no footer. |
| `onexpandedchange` | `(event: CustomEvent<boolean>) => void`       | Runs when the user expands or collapses the section, with the new `expanded` value.                                                                                                                                                                                   |
| `bind:expanded`    | `boolean`                                     | Keeps your state in sync with `expanded`, in both directions.                                                                                                                                                                                                         |

```svelte
<script lang="ts">
  let note = $state("");
</script>

<sn-list rowspacing={8}>
  <sn-section header="Fruits" footer="In season this week.">
    <p>Apples</p>
    <p>Pears</p>
  </sn-section>
  <sn-section>
    <header>
      <sn-label title="Vegetables" icon="sf:carrot"></sn-label>
    </header>
    <p>Carrots</p>
  </sn-section>
  <sn-section>
    <input placeholder="Note" bind:value={note} />
    {#if note !== ""}
      <footer>
        <p>{note.length} characters</p>
      </footer>
    {/if}
  </sn-section>
</sn-list>
```

### `sn-swipe-actions`

A `.swipeActions` modifier that adds its `button` children as the swipe actions of the enclosing list row. A row can have one for each edge.

| Attribute   | Type                      | Description                                                                                                   |
| ----------- | ------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `edge`      | `"leading" \| "trailing"` | The edge of the row that the swipe starts from: `leading` or `trailing`.                                      |
| `fullswipe` | `boolean`                 | Set to `false` so a long swipe only reveals the actions instead of running the first one. Defaults to `true`. |

This element doesn't take modifiers.

```svelte
<script lang="ts">
  let messages = $state(["Lunch?", "Invoice", "Photos"]);
  let flagged: Array<string> = $state([]);

  function toggleFlag(message: string) {
    flagged = flagged.includes(message)
      ? flagged.filter((other) => other !== message)
      : [...flagged, message];
  }
</script>

<sn-list>
  {#each messages as message (message)}
    <div class="flex items-center gap-2 w-full">
      <p>{message}</p>
      {#if flagged.includes(message)}
        <div class="flex-1"></div>
        <sn-icon name="sf:flag.fill" color="orange" label="Flagged" />
      {/if}
      <sn-swipe-actions fullswipe={false}>
        <button
          role="destructive"
          onclick={() =>
            (messages = messages.filter((other) => other !== message))}
        >
          <sn-label title="Delete" icon="sf:trash" />
        </button>
      </sn-swipe-actions>
      <sn-swipe-actions edge="leading">
        <button tint="orange" onclick={() => toggleFlag(message)}>
          <sn-label title="Flag" icon="sf:flag" />
        </button>
      </sn-swipe-actions>
    </div>
  {/each}
</sn-list>
```

### `sn-section-actions`

Buttons for an `sn-section` or `sn-tab-group`, like SwiftUI's `sectionActions`. Its `button` children appear after the section's rows on iOS, and when the pointer is over the section on macOS.

This element has no attributes of its own.

This element doesn't take modifiers.

```svelte
<script lang="ts">
  let vegetables = $state(["Carrots"]);
</script>

<sn-list>
  <sn-section header="Vegetables">
    {#each vegetables as vegetable (vegetable)}
      <p>{vegetable}</p>
    {/each}
    <sn-section-actions>
      <button
        onclick={() =>
          (vegetables = [...vegetables, `Vegetable ${vegetables.length + 1}`])}
      >
        <sn-label title="Add a vegetable" icon="sf:plus"></sn-label>
      </button>
    </sn-section-actions>
  </sn-section>
</sn-list>
```

### `form`

A `Form`: a screen with the grouped look of the Settings app that a `button` with `type="submit"` submits once its constraints pass.

| Attribute    | Type                                     | Description                                                                                                                                                                                             |
| ------------ | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `novalidate` | `boolean`                                | Skips the constraint checks when the form submits.                                                                                                                                                      |
| `onsubmit`   | `EventHandler<SubmitEvent, FormElement>` | Runs when the form submits, once its controls pass their constraints, and you can use `currentTarget.elements` to list the controls inside it and `elements.namedItem(name)` to find one by its `name`. |
| `onreset`    | `EventHandler<Event, FormElement>`       | Because the form doesn't restore values on its own, reset your state in the handler that runs when a `button` with `type="reset"` resets the form.                                                      |
| `oninput`    | `EventHandler<Event, FormElement>`       | Runs when a control inside the form runs `oninput`, after the control's own handler.                                                                                                                    |
| `onchange`   | `EventHandler<Event, FormElement>`       | Runs when a control inside the form runs `onchange`, after the control's own handler.                                                                                                                   |

```svelte
<script lang="ts">
  let name = $state("");
  let submitted = $state("");
  let resets = $state(0);
  let notify = $state(false);
  let taps = $state(0);
  let pair = $state("");
</script>

<form
  onsubmit={(event) => {
    submitted = JSON.stringify(
      Object.fromEntries(new FormData(event.currentTarget)),
    );
  }}
  onreset={() => {
    name = "";
    notify = false;
    resets += 1;
  }}
>
  <input
    name="name"
    placeholder="Name"
    required
    value={name}
    oninput={(event) => (name = event.currentTarget.value)}
  />
  <label
    ><input
      name="notify"
      type="checkbox"
      checked={notify}
      onchange={(event) => (notify = event.currentTarget.checked)}
    />Notify me</label
  >
  <button type="submit">Submit</button>
  <button type="reset">Reset</button>
  <button type="button" onclick={() => (taps += 1)}>Tap</button>
  <p>Taps: {taps}</p>
  <div class="flex items-center gap-2 w-fit">
    <button type="button" onclick={() => (pair += "A")}>Left</button>
    <button type="button" onclick={() => (pair += "B")}>Right</button>
  </div>
  <p>Pair: {pair}</p>
  <p>Submitted: {submitted}</p>
  <p>Resets: {resets}</p>
</form>
```

### `fieldset`

A group of controls under a `legend`, which draws a `Section` inside a `form`, and a `GroupBox` elsewhere.

| Attribute  | Type      | Description                                                                                                     |
| ---------- | --------- | --------------------------------------------------------------------------------------------------------------- |
| `disabled` | `boolean` | Disables every control inside the element. Turns off every control in the group, so the user can't change them. |
| `name`     | `string`  | The name of the group.                                                                                          |

```svelte
<script lang="ts">
  let locked = $state(false);
  let city = $state("");
</script>

<form>
  <fieldset disabled={locked}>
    <legend>Address</legend>
    <input
      placeholder="City"
      value={city}
      oninput={(event) => (city = event.currentTarget.value)}
    />
  </fieldset>
  <label
    ><input
      type="checkbox"
      checked={locked}
      onchange={(event) => (locked = event.currentTarget.checked)}
    />Lock the address</label
  >
</form>
```

### `details`

A `DisclosureGroup` that shows its content when the user expands it, with its `summary` child as the title.

| Attribute   | Type                                        | Description                                                                                      |
| ----------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `open`      | `boolean`                                   | Whether the details are expanded.                                                                |
| `bind:open` | `boolean`                                   | Keeps your state in sync with `open`, in both directions.                                        |
| `ontoggle`  | `EventHandler<ToggleEvent, DetailsElement>` | Runs when the user expands or collapses the details, with the new value in `currentTarget.open`. |

```svelte
<script lang="ts">
  type Item = { name: string; children?: Array<Item> };

  const files: Array<Item> = [
    {
      name: "Documents",
      children: [
        {
          name: "Taxes",
          children: [{ name: "2025.pdf" }, { name: "2026.pdf" }],
        },
        { name: "Resume.pages" },
      ],
    },
    { name: "Photos", children: [{ name: "Beach.heic" }] },
  ];
  let selected = $state<string | number | null>(null);
  let recents = $state(true);
  let open = $state(false);
  let logging = $state(false);
</script>

{#snippet outline(items: Array<Item>)}
  {#each items as item (item.name)}
    {#if item.children == null}
      <sn-label tag={item.name} title={item.name} icon="sf:doc" />
    {:else}
      <details>
        <summary><sn-label title={item.name} icon="sf:folder" /></summary>
        {@render outline(item.children)}
      </details>
    {/if}
  {/each}
{/snippet}

<sn-list variant="sidebar" bind:selection={selected}>
  <sn-section header="Recents" bind:expanded={recents}>
    <sn-label
      testid="recent-file"
      tag="Notes.txt"
      title="Notes.txt"
      icon="sf:doc"
    />
  </sn-section>
  <sn-section header="Files">
    {@render outline(files)}
  </sn-section>
  <sn-section header="Settings">
    <details {open} ontoggle={(event) => (open = event.currentTarget.open)}>
      <summary>Advanced</summary>
      <label>
        Debug logging
        <input type="checkbox" bind:checked={logging} />
      </label>
    </details>
    <p testid="details-open" font="footnote" color="secondary">
      Advanced: {open ? "open" : "closed"}
    </p>
    <p testid="outline-status" font="footnote" color="secondary">
      Selected: {selected ?? "nothing"}, recents {recents ? "shown" : "hidden"}
    </p>
  </sn-section>
</sn-list>
```

### `label`

A label is the text of a control, or a row that holds one, and tapping the text activates the control with the `for` id, or the first control inside the label. Inside `sn-menu` and `sn-control-group`, a label draws a custom row, with its text on the leading side and its control on the trailing side.

| Attribute | Type     | Description                                    |
| --------- | -------- | ---------------------------------------------- |
| `for`     | `string` | The `id` of the control that the label is for. |

```svelte
<script lang="ts">
  let width = $state(40);
  let wifi = $state(true);
</script>

<form>
  <label>Width <output>{width}</output></label>
  <input
    id="width"
    type="range"
    aria-label="Width"
    min={0}
    max={100}
    value={width}
    oninput={(event) => (width = event.currentTarget.valueAsNumber)}
  />
  <label for="wifi"
    ><input
      id="wifi"
      type="checkbox"
      checked={wifi}
      onchange={(event) => (wifi = event.currentTarget.checked)}
    />Wi-Fi</label
  >
  <label>Nickname <input placeholder="Your nickname" /></label>
  <label>Version <output>1.2</output></label>
</form>
```

### `sn-control-group`

A `ControlGroup`: joins its controls, such as buttons, into one control.

| Attribute | Type     | Description                                                                                                |
| --------- | -------- | ---------------------------------------------------------------------------------------------------------- |
| `title`   | `string` | The title of the group, which a `label` child that holds no control replaces when you want a custom title. |

```svelte
<script lang="ts">
  let zoom = $state(100);
</script>

<div class="flex flex-col items-center gap-3 w-full">
  <sn-control-group class="self-stretch" title="Zoom">
    <button onclick={() => (zoom -= 10)}>
      <sn-icon name="sf:minus.magnifyingglass" label="Zoom out" />
    </button>
    <button onclick={() => (zoom += 10)}>
      <sn-icon name="sf:plus.magnifyingglass" label="Zoom in" />
    </button>
  </sn-control-group>
  <p color="secondary">{zoom}%</p>
</div>
```

## Text and images

### `time`

A `Text` that shows a date, formatted for the user's locale and time zone. Inside an `sn-timeline`, it shows the time of each tick unless `datetime` is set.

| Attribute         | Type                                                              | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `style`           | `string`                                                          | CSS declarations, such as `padding: 8px; background-color: #eee`, that set this element's attributes. A fixed string compiles at build time, and a value that changes, such as `style="width: {w}px"` or a `style:` directive, maps at run time. Explicit attributes on the element take precedence, and declarations without a native equivalent produce a warning. Shows the date in one of SwiftUI's styles: `time`, `date`, `relative` (such as 2 minutes ago), `offset` (such as +2 minutes), or `timer` (a running count, such as 2:05), of which only the `relative`, `offset`, and `timer` styles keep updating. |
| `datetime`        | `Date \| string`                                                  | The moment to show, as a `Date` or an ISO 8601 string. Without it, the element shows the timeline's tick, or the time it was drawn outside an `sn-timeline`.                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `date`            | `"numeric" \| "abbreviated" \| "long" \| "complete" \| "omitted"` | How the date part is written: `numeric`, `abbreviated`, `long`, `complete`, or `omitted`, defaulting to `numeric`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `time`            | `"shortened" \| "standard" \| "complete" \| "omitted"`            | How the time part is written: `shortened`, `standard`, `complete`, or `omitted`, defaulting to `shortened`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `monospaceddigit` | `boolean`                                                         | Uses digits of equal width, so the text doesn't shift as the time changes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

```svelte
<form>
  <label
    >Start <time
      datetime="2026-12-01T09:30:00Z"
      style="date"
      date="long"
    /></label
  >
  <label
    >Updated <time datetime="2026-12-01T09:30:00Z" style="relative" /></label
  >
  <label
    >Clock <time
      datetime="2026-12-01T09:30:00Z"
      style="time"
      time="standard"
    /></label
  >
</form>
```

### `sn-timeline`

A `TimelineView`: redraws its children on a schedule that runs in Swift, so a clock can tick without JavaScript updating it each time. `time` children without a `value` show the time of each tick.

| Attribute  | Type                                                                     | Description                                                                                                                                                                                                                 |
| ---------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `schedule` | `"everysecond" \| "everyminute" \| "animation" \| { periodic: number; }` | How often the children redraw: `everysecond`, `everyminute`, `animation` (every frame), or `{ periodic: seconds }`. Ticks land on whole intervals, so `everyminute` ticks as each minute starts. Defaults to `everysecond`. |
| `paused`   | `boolean`                                                                | Stops the ticks. The children keep showing the time of the last tick.                                                                                                                                                       |

```svelte
<script lang="ts">
  let paused = $state(false);
</script>

<div class="flex flex-col items-center gap-5 w-full p-4">
  <sn-timeline {paused}>
    <time
      date="omitted"
      time="standard"
      font="largeTitle"
      weight="semibold"
      monospaceddigit
      testid="clock"
    />
  </sn-timeline>
  <sn-timeline schedule="everyminute">
    <time date="long" color="secondary" />
  </sn-timeline>
  <label class="w-full"
    ><input
      type="checkbox"
      checked={paused}
      onchange={(event) => (paused = event.currentTarget.checked)}
    />Pause the clock</label
  >
</div>
```

### `sn-icon`

An icon from an icon set: an SF Symbol on Apple platforms, or a vector icon drawn as a native path.

| Attribute     | Type                                                                                                                | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `size`        | `number`                                                                                                            | A font size in points. Without `fontname`, it's a fixed size, like `.system(size:)`, and it doesn't follow Dynamic Type. When an element has both, it replaces `font`, and development builds warn. With `fontname` and `font`, it's the base size that scales with Dynamic Type relative to that text style. The side length in points. An SF Symbol uses it as its font size, and a vector icon uses it as its frame.                                                                                                                                                                                                                                                                                                                                                                          |
| `name`        | `IconName`                                                                                                          | You can give the icon as `set:name` such as `lucide:heart`, `sf:heart.fill`, or `app:logo`, or as an alias such as `favorite`. A name without a set has to be an alias or appear in the plugin's `icons.include`, in which case it resolves in the platform's default set. If the plugin has no `icons` option, the default set is `sf` on iOS, `material-symbols` on Android, and `lucide` on the web. Since SF Symbols draw only on Apple platforms, an `sf:` name used anywhere else draws the icon of the alias whose `sf` name matches it, so `sf:heart.fill` draws `favorite`; when no alias names it, you have to set `android` or `web`, otherwise the build fails. Without `name`, the `sn-icon` draws its children instead, which is how an `sn-label` gets an icon you draw yourself. |
| `ios`         | `IconName`                                                                                                          | The icon on iOS, when it differs from `name`, such as `sf:heart.fill`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `android`     | `IconName`                                                                                                          | The icon on Android, when it differs from `name`, such as `material-symbols:favorite`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `web`         | `IconName`                                                                                                          | The icon on the web, when it differs from `name`, such as `lucide:heart`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `strokewidth` | `number`                                                                                                            | The stroke width of a vector icon, in the icon's own units, where most sets use 24. A smaller value draws a lighter line. SF Symbols ignore it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `label`       | `string`                                                                                                            | The accessibility label that VoiceOver reads, such as `Delete to-do`. Without it, VoiceOver reads the symbol's built-in description.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `value`       | `number`                                                                                                            | A value from 0 to 1 that fills a variable symbol, such as `wifi`, part of the way.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `variant`     | `SymbolVariant \| `${SymbolVariant} ${SymbolVariant}``                                                              | Symbol variants: `fill`, `slash`, `circle`, `square`, or `rectangle`. Combine them with a space, such as `circle fill`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `rendering`   | `"monochrome" \| "hierarchical" \| "palette" \| "multicolor"`                                                       | The rendering mode: `monochrome`, `hierarchical`, `palette`, or `multicolor`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `colors`      | `Array<Color>`                                                                                                      | Up to three colors for the `palette` rendering mode.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `effect`      | `"bounce" \| "pulse" \| "variableColor" \| "breathe" \| "rotate" \| "wiggle" \| "scale" \| "appear" \| "disappear"` | An animation for the symbol: `bounce`, `pulse`, `variableColor`, `breathe`, `rotate`, `wiggle`, `scale`, `appear`, or `disappear`. Without `trigger`, it repeats while `active` is `true`. `appear` draws the symbol in when it first shows up and whenever `active` turns `true`, and keeps it hidden while `active` is `false`. `disappear` hides the symbol while `active` is `true` and draws it back in when `active` turns `false`. Both ignore `trigger`.                                                                                                                                                                                                                                                                                                                                 |
| `trigger`     | `string \| number \| boolean`                                                                                       | When this value changes, `effect` plays once instead of repeating. `scale` scales the symbol up and back down.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `active`      | `boolean`                                                                                                           | Whether a repeating `effect` runs. Defaults to `true`. With `appear`, the symbol shows while `active` is `true`, and with `disappear`, it's hidden while `active` is `true`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `effectscope` | `"byLayer" \| "wholeSymbol"`                                                                                        | Whether `effect` animates the symbol's layers one after another (`byLayer`) or the whole symbol at once (`wholeSymbol`). Without it, each effect uses its own default. `variableColor` always animates by layer.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

```svelte
<script lang="ts">
  let rings = $state(0);
  let shown = $state(true);
</script>

<div class="flex flex-col items-start gap-5 w-fit">
  <div class="flex items-center gap-5 w-fit" font="largeTitle">
    <sn-icon name="sf:heart" variant="circle fill" color="pink" />
    <sn-icon name="sf:wifi" value={0.5} label="Wi-Fi at half strength" />
    <sn-icon
      name="sf:cloud.sun.rain"
      rendering="palette"
      colors={["gray", "yellow", "blue"]}
    />
    <button onclick={() => rings++}>
      <sn-icon name="sf:bell" effect="bounce" trigger={rings} label="Ring" />
    </button>
    <button onclick={() => rings++}>
      <sn-icon name="sf:star" effect="scale" trigger={rings} label="Grow" />
    </button>
  </div>
  <p font="headline">Icon sets</p>
  <div class="flex items-center gap-5 w-fit" font="largeTitle">
    <sn-icon name="favorite" label="Favorite" />
    <sn-icon name="lucide:heart" size={34} color="pink" label="Lucide heart" />
    <sn-icon
      name="lucide:star"
      size={34}
      strokewidth={1}
      color="orange"
      label="Lucide star, thin"
    />
    <sn-icon
      name="hugeicons:favourite"
      size={34}
      color="red"
      label="Hugeicons heart"
    />
    <sn-icon
      name="material-symbols:favorite"
      size={34}
      color="pink"
      label="Material Symbols heart"
    />
    <sn-icon name="app:logo" size={34} color="indigo" label="App logo" />
    <sn-icon
      name="lucide:heart"
      ios="sf:heart.fill"
      size={34}
      color="pink"
      label="Heart, with an SF Symbol on iOS"
    />
  </div>
  <div class="flex items-center gap-5 w-fit">
    <button testid="appear-toggle" onclick={() => (shown = !shown)}
      >Show or hide</button
    >
    <sn-icon
      testid="appear-symbol"
      name="sf:sparkles"
      font="largeTitle"
      color="#ff0000"
      effect="appear"
      active={shown}
      label="Sparkles"
    />
    <button onclick={() => rings++}>
      <sn-icon
        name="sf:square.stack.3d.up"
        font="largeTitle"
        effect="bounce"
        effectscope="byLayer"
        trigger={rings}
        label="Bounce each layer"
      />
    </button>
  </div>
</div>
```

### `sn-label`

A `Label` shows a title with an icon, which it takes from its `icon` attribute or an `sn-icon` child.

| Attribute | Type                                                         | Description                                                                                                                                                                                                |
| --------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `title`   | `string`                                                     | The title of the label.                                                                                                                                                                                    |
| `icon`    | `IconName`                                                   | The icon, as an icon name such as `lucide:inbox` or `sf:tray`, which the build resolves the same way as an `sn-icon`'s `name`. If you draw the icon yourself, put an `sn-icon` child in the label instead. |
| `src`     | `string`                                                     | The icon as an `asset:` URL of an image in the asset catalog, such as `asset:Logo`.                                                                                                                        |
| `variant` | `"automatic" \| "titleOnly" \| "iconOnly" \| "titleAndIcon"` | What the label shows: `automatic`, `titleOnly`, `iconOnly`, or `titleAndIcon`.                                                                                                                             |

```svelte
<div class="flex flex-col items-start gap-3 w-fit">
  <sn-label title="Favorites" icon="sf:star.fill" />
  <sn-label title="Inbox" icon="lucide:inbox" />
  <sn-label testid="logo-label" title="Svelte Native" src="asset:Logo" />
  <sn-label title="Online">
    <sn-icon>
      <div class="size-[10px] rounded-full" background="green"></div>
    </sn-icon>
  </sn-label>
  <sn-label title="Alerts" icon="sf:bell" variant="iconOnly" />
</div>
```

### `iframe`

A `WKWebView` that shows the web page at `src`, or the HTML in `srcdoc`. It needs iOS 26 or later, and on earlier versions it stays empty and runs `onerror`.

| Attribute           | Type                                     | Description                                                                                                                                                                                        |
| ------------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src`               | `string`                                 | The URL of the page, such as `https://example.com`, which must be a full `http` or `https` URL. Each time it changes, a new page loads.                                                            |
| `srcdoc`            | `string`                                 | HTML to show instead of a page from `src`, which loads again each time it changes, with `srcdoc` winning when both are set, as on the web.                                                         |
| `loading`           | `"eager" \| "lazy"`                      | When to load the page: `eager` (loads it right away) or `lazy` (waits until it's near the screen).                                                                                                 |
| `contentbackground` | `BarVisibility`                          | `hidden` or `false` removes the page's default background, so the element's own background shows through wherever the page is transparent, and the attribute also takes `automatic` and `visible`. |
| `onload`            | `EventHandler<Event, FrameElement>`      | Runs when the page finishes loading, with its URL and title in `currentTarget.contentDocument`.                                                                                                    |
| `onerror`           | `EventHandler<ErrorEvent, FrameElement>` | Runs with the error `message` when the page can't load, and it also runs when neither `src` nor `srcdoc` is set, when `src` isn't a full `http` or `https` URL, and on versions before iOS 26.     |

```svelte
<script lang="ts">
  const sources = ["html", "notes", "site"] as const;

  function page(title: string, heading: string, body: string): string {
    return `<!doctype html><meta name="viewport" content="width=device-width"><title>${title}</title><body style="font: -apple-system-body; margin: 16px"><h1>${heading}</h1><p>${body}</p></body>`;
  }

  const pages = {
    html: page(
      "Welcome",
      "Hello from HTML",
      "This page is a string of HTML in the Svelte component, shown in a native WebView.",
    ),
    notes: page(
      "Notes",
      "Release notes",
      "Switching the picker swaps the srcdoc attribute and loads the new page in place.",
    ),
  };
  const absoluteBase = `<base href="https://example.com/docs/"><p id="out"></p><script>document.getElementById("out").textContent = "Absolute base: " + document.baseURI;<\/script>`;
  const relativeBase = `<base href="/docs/"><p id="out"></p><script>document.getElementById("out").textContent = "Relative base: " + document.baseURI;<\/script>`;

  let source: (typeof sources)[number] = $state("html");
  let status = $state("Loading…");
</script>

<form>
  <select
    value={source}
    variant="segmented"
    onchange={(event) => {
      source =
        sources.find((name) => name === event.currentTarget.value) ?? source;
      status = "Loading…";
    }}
  >
    <option value="html">HTML</option>
    <option value="notes">Notes</option>
    <option value="site">example.com</option>
  </select>
  <p testid="iframe-status" font="footnote" color="secondary">{status}</p>
  <iframe
    height={240}
    srcdoc={source === "site" ? undefined : pages[source]}
    src={source === "site" ? "https://example.com" : undefined}
    onload={(event) =>
      (status = `Loaded “${event.currentTarget.contentDocument?.title ?? ""}”`)}
    onerror={(event) => (status = event.message)}
  ></iframe>
  <iframe srcdoc={absoluteBase} height={60}></iframe>
  <iframe srcdoc={relativeBase} height={60}></iframe>
</form>
```

### `sn-empty`

A `ContentUnavailableView`: an empty state with a symbol, a title, a description, and optional action buttons.

| Attribute     | Type                      | Description                                                                           |
| ------------- | ------------------------- | ------------------------------------------------------------------------------------- |
| `title`       | `string`                  | The title of the empty state.                                                         |
| `icon`        | `IconName`                | The icon shown above the title, as an icon name such as `sf:star`. _iOS-specific._    |
| `description` | `string`                  | Explanatory text shown below the title.                                               |
| `variant`     | `"automatic" \| "search"` | `search` shows the system's "No Results" message, and mentions `query` when it's set. |
| `query`       | `string`                  | The search text to mention in the `search` message.                                   |

```svelte
<sn-empty
  testid="empty-favorites"
  title="No favorites"
  icon="sf:star"
  description="Tap the star on any item to keep it here."
>
  <button variant="bordered">Browse items</button>
</sn-empty>
```

## Controls

### `button`

A `Button`: runs `onclick` when tapped.

| Attribute     | Type                                                                                                 | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `onclick`     | `EventHandler<PointerEvent>`                                                                         | Runs when the user taps the element, and gives you the tap's position in the element's coordinates in `offsetX` and `offsetY`. The click bubbles up to the elements around it, except an element with its own `onclick`, which runs only when its own tap wins under `ios:gesture`. On a span inside a `p`, `event.currentTarget.getBoundingClientRect()` and `getClientRects()` give you the span's bounds in window coordinates, so you can place a popover or a highlight next to it. Runs when the button is tapped. |
| `type`        | `"submit" \| "reset" \| "button"`                                                                    | What the button does in a `form`: `submit` submits it, `reset` resets it, and `button` does neither, but inside a `form` it defaults to `submit`.                                                                                                                                                                                                                                                                                                                                                                        |
| `name`        | `string`                                                                                             | The name that `new FormData(form, submitter)` gives the button's `value` when the button submits the form.                                                                                                                                                                                                                                                                                                                                                                                                               |
| `value`       | `string`                                                                                             | The value that `new FormData(form, submitter)` records under the button's `name`.                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `variant`     | `"automatic" \| "borderless" \| "plain" \| "bordered" \| "prominent" \| "glass" \| "glassProminent"` | The button style:`automatic`, `borderless` (the default), `plain`, `bordered`, `prominent`, `glass`, or `glassProminent`. The glass styles need iOS 26 and fall back to `bordered` and `prominent` on earlier versions.                                                                                                                                                                                                                                                                                                  |
| `role`        | `"destructive" \| "cancel" \| "confirm" \| "close"`                                                  | The role of the button: `destructive` or `cancel`, or `confirm` and `close` on iOS 26 and later.                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `bordershape` | `"automatic" \| "capsule" \| "roundedRectangle" \| "circle" \| number`                               | The shape of a bordered or glass button: `automatic`, `capsule`, `roundedRectangle`, `circle`, or a corner radius in points.                                                                                                                                                                                                                                                                                                                                                                                             |
| `repeat`      | `boolean`                                                                                            | Runs `onclick` again and again while the button is held down, as a stepper does.                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `shortcut`    | `"default" \| "cancel" \| (string & {})`                                                             | A keyboard shortcut that triggers the button from a hardware keyboard, such as `cmd+s`, `cmd+shift+n`, or `escape`. Join modifiers (`cmd`, `shift`, `option`, and `ctrl`) and a key with `+`. `default` makes the button the default for the Return key, and `cancel` makes it the cancel button for the Escape key. On iPad, holding Command lists the shortcuts of buttons in menus and toolbars.                                                                                                                      |

```svelte
<script lang="ts">
  let count = $state(0);
</script>

<div class="flex flex-col items-center gap-3 w-full">
  <p font="largeTitle" weight="bold">{count}</p>
  <button variant="prominent" onclick={() => count++}>Add one</button>
  <button
    variant="bordered"
    bordershape="capsule"
    repeat
    onclick={() => count++}
  >
    Hold to keep adding
  </button>
  <button variant="glass" role="destructive" onclick={() => (count = 0)}
    >Reset</button
  >
  <button
    pressed={{
      scale: 0.95,
      opacity: 0.8,
      "ios:color-multiply": "#dddddd",
      shadow: false,
      animation: "snappy",
    }}
    hovered={{
      brightness: 0.1,
      shadow: { color: "#00000033", radius: 8, y: 4 },
      animation: {
        type: "timingCurve",
        curve: [0.42, 0, 0.58, 1],
        duration: 200,
      },
    }}
    onclick={() => count++}
  >
    <p
      color="white"
      background="#1d4ed8"
      radius={8}
      shadow={{ color: "#00000026", radius: 2, y: 1 }}
      padding={{ horizontal: 16, vertical: 8 }}
    >
      Press feedback
    </p>
  </button>
  <button onclick={() => count++}>
    <div class="relative inline-flex">
      <div
        class="flex items-center gap-2 w-fit px-4 py-3"
        background="white"
        radius={12}
        shadow={{ color: "#00000033", radius: 6, y: 3 }}
        pressed={{ shadow: false }}
        hovered={{ "ios:lighten": 0.125 }}
      >
        <p color="black" pressed={{ color: "red" }}>Nested press</p>
        <sn-icon name="sf:arrow.right" hovered={{ offset: { x: 2 } }} />
      </div>
      <div
        class="absolute inset-0 rounded-xl"
        background="clear"
        boxshadow={{ inset: true, y: 2, blur: 6, color: "#00000026" }}
        opacity={0}
        pressed={{ opacity: 1 }}
      ></div>
    </div>
  </button>
  <p
    testid="untracked-press"
    padding
    font="caption"
    color="secondary"
    pressed={{ color: "red" }}
  >
    This text has pressed styles, but nothing tracks presses on it, so Debug
    builds show a warning on the left edge of the screen.
  </p>
</div>
```

### `sn-share`

A `ShareLink`: opens the share sheet for its `item` when tapped.

| Attribute | Type                                          | Description                                                                                                                                                                                               |
| --------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `item`    | `string \| Blob \| Array<string \| Blob>`     | What to share: a URL or text, a `File` or `Blob`, or an array of them to share together.                                                                                                                  |
| `preview` | `{ title?: string; image?: Blob \| string; }` | The title and image that the share sheet shows when you share one item. `image` takes a `File`, a `Blob`, or a `blob:` or `file:` URL. A file's preview shows its name, and a photo is used as the image. |
| `subject` | `string`                                      | The subject line of a shared email.                                                                                                                                                                       |
| `message` | `string`                                      | The message that is shared with the item.                                                                                                                                                                 |
| `title`   | `string`                                      | The text of the link. Use children instead to set a custom label.                                                                                                                                         |

```svelte
<script lang="ts">
  const notes = new File(["Buy milk\nCall Sam"], "Notes.txt", {
    type: "text/plain",
  });
  const swatch = new File(
    [
      Uint8Array.from(
        atob(
          "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR42mP4P5WBJMQwqmFUw/DVAADGVZQQuhZ5CgAAAABJRU5ErkJggg==",
        ),
        (character) => character.codePointAt(0) ?? 0,
      ),
    ],
    "Swatch.png",
    { type: "image/png" },
  );
</script>

<div class="flex flex-col items-start gap-4 w-fit">
  <sn-share
    item="https://svelte.dev"
    subject="Svelte"
    message="Have a look at Svelte."
  >
    <sn-label title="Share Svelte" icon="sf:square.and.arrow.up" />
  </sn-share>
  <sn-share
    testid="share-preview"
    item="https://svelte.dev"
    preview={{ title: "Svelte, in orange", image: swatch }}
    title="Share Svelte with a preview"
  />
  <sn-share testid="share-notes" item={notes} title="Share the notes" />
  <sn-share
    testid="share-all"
    item={[notes, swatch, "https://svelte.dev"]}
    title="Share the notes, the swatch, and the link"
  />
</div>
```

### `sn-menu`

A `Menu`: opens a menu of its children when tapped.

| Attribute         | Type                                            | Description                                                                                                                 |
| ----------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `title`           | `string`                                        | The menu shows its label with `symbol`, and a `label` child that holds no control replaces it when you want a custom label. |
| `icon`            | `IconName`                                      | The icon shown beside the title, as an icon name such as `sf:ellipsis.circle`. _iOS-specific._                              |
| `variant`         | `"automatic" \| "button" \| "borderlessButton"` | The menu button style: `automatic`, `button`, or `borderlessButton`.                                                        |
| `order`           | `"automatic" \| "fixed" \| "priority"`          | The order of the menu items: `automatic`, `fixed`, or `priority`.                                                           |
| `onprimaryaction` | `(event: CustomEvent<null>) => void`            | Runs when the menu is tapped, instead of opening it. A long press still opens the menu.                                     |

```svelte
<script lang="ts">
  let sort = $state<string | number>("name");
  let action = $state("none yet");
</script>

<div class="flex flex-col items-center gap-3 w-fit">
  <sn-menu title="Options" icon="sf:ellipsis.circle">
    <button onclick={() => (action = "Duplicate")}>
      <sn-label title="Duplicate" icon="sf:plus.square.on.square" />
    </button>
    <label>
      Sort by
      <select
        value={sort}
        onchange={(event) => (sort = event.currentTarget.value)}
      >
        <option value="name">Name</option>
        <option value="date" icon="lucide:calendar">Date</option>
      </select>
    </label>
    <sn-menu title="More">
      <button onclick={() => (action = "Archive")}>Archive</button>
    </sn-menu>
    <hr />
    <button role="destructive" onclick={() => (action = "Delete")}>
      <sn-label title="Delete" icon="sf:trash" />
    </button>
  </sn-menu>
  <p font="caption" color="secondary">Last action: {action}</p>
</div>
```

### `ios:tip`

A `TipView`: shows a TipKit tip inline, with a button that closes it.

| Attribute | Type  | Description      |
| --------- | ----- | ---------------- |
| `tip`     | `Tip` | The tip to show. |

```svelte
<script lang="ts">
  let action = $state("none");
  let saved = $state(false);
</script>

<div class="flex flex-col items-start gap-4 w-fit p-4">
  <ios:tip
    testid="favorites-tip"
    tip={{
      id: "catalog-favorites",
      title: "Save favorites",
      message: "Tap the star to keep a page at the top of your list.",
      icon: "sf:star",
      actions: [{ id: "learn", title: "Learn more" }],
      invalidated: saved,
    }}
    ontipaction={({ detail: id }) => (action = id)}
  />
  <button variant="bordered" onclick={() => (saved = true)}>
    <sn-label title="Save to favorites" icon="sf:star"></sn-label>
  </button>
  <p testid="tip-action" font="footnote" color="secondary">Action: {action}</p>
</div>
```

### `input`

A `TextField` or `SecureField` is a form control for one line of text. Its `type` picks the keyboard, the autofill, and whether the text is hidden.

| Attribute           | Type                                                                                                                                                                                                                                                                                                                                               | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `disabled`          | `boolean`                                                                                                                                                                                                                                                                                                                                          | Disables every control inside the element. Turns the control off, so the user can't change it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `name`              | `string`                                                                                                                                                                                                                                                                                                                                           | The name of the control, which its `form`'s `onsubmit` data uses as the `name` key.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `required`          | `boolean`                                                                                                                                                                                                                                                                                                                                          | Requires a value, so the `form` doesn't submit while the control is empty.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `oninvalid`         | `EventHandler<Event, ControlElement>`                                                                                                                                                                                                                                                                                                              | Runs when the control fails its constraints at submit, which stops the `form` from submitting, with the message in the control's `validationMessage`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `value`             | `string \| number \| null \| `#${string}``                                                                                                                                                                                                                                                                                                         | The text in the field. Leave it out to let the field keep whatever the user types. The number in the field, which is `null` when the field is empty. The current value of the slider. The value that the `form`'s `onsubmit` data gets when the box is checked, which defaults to `on`. The value that the `form`'s `onsubmit` data gets when this button is picked. The picked value, in the format of `type`. The picked color, as `#rrggbb`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `bind:value`        | `string \| number \| null \| `#${string}``                                                                                                                                                                                                                                                                                                         | Keeps your state in sync with `value`, in both directions.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `debounce`          | `number`                                                                                                                                                                                                                                                                                                                                           | Milliseconds to wait after the user stops typing before `oninput` runs. Defaults to 0, which runs it on every keystroke.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `oninput`           | `EventHandler<InputEvent, TextControlElement> \| EventHandler<InputEvent, NumberControlElement> \| EventHandler<Event, NumberControlElement> \| EventHandler<Event, CheckControlElement> \| EventHandler<Event, ValueControlElement<string>> \| EventHandler<Event, ValueControlElement<`#${string}`>> \| EventHandler<Event, FileControlElement>` | Runs on each keystroke, or after the `debounce` delay, with the new text in `currentTarget.value`. Runs on each change, with `currentTarget.valueAsNumber` as the number, or `NaN` when the field is empty or doesn't hold one. Runs while the user drags the slider, with the new value in `currentTarget.valueAsNumber`. Runs when the user checks or unchecks the box, with the new value in `currentTarget.checked`. Runs when the user picks this button, with its new value in `currentTarget.checked`. Runs on each change, with the new value in `currentTarget.value`. Runs on each change, with the hex color in `currentTarget.value`. Runs when the user picks files, with them in `currentTarget.files`.                                                                                                                                                                                                                                                                                                                                                          |
| `selection`         | `TextRange`                                                                                                                                                                                                                                                                                                                                        | The selected text, or the insertion point when `start` and `end` are equal. Set it to move the cursor or select part of the text, such as `{ start: 0, end: value.length }` to select everything.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `bind:selection`    | `TextRange`                                                                                                                                                                                                                                                                                                                                        | Keeps your state in sync with `selection`, in both directions.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `onselectionchange` | `EventHandler<Event, TextControlElement>`                                                                                                                                                                                                                                                                                                          | Runs when the user moves the insertion point or changes the selection, with the new range in `currentTarget.selectionStart` and `selectionEnd`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `placeholder`       | `string`                                                                                                                                                                                                                                                                                                                                           | The text shown while the control is empty. The text shown in the field while it's empty.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `placeholdercolor`  | `ShapeStyle`                                                                                                                                                                                                                                                                                                                                       | Sets the color of the placeholder text, such as a named color or a CSS color. If you leave it out, the placeholder uses the system's secondary color.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `readonly`          | `boolean`                                                                                                                                                                                                                                                                                                                                          | Lets the user read, select, and copy the text but not change it, and as on the web, a read-only control skips validation. Lets the user read and copy the number but not change it, and as on the web, a read-only control skips validation. Shows the value as text that the user can read but not change, and as on the web, a read-only control skips validation.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `autocomplete`      | `FullAutoFill`                                                                                                                                                                                                                                                                                                                                     | What the text is, such as `email`, `username`, `current-password`, `new-password`, or `one-time-code`, so the system can offer autofill.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `autocapitalize`    | `"off" \| "none" \| "on" \| "sentences" \| "words" \| "characters"`                                                                                                                                                                                                                                                                                | Sets how the text is capitalized: `off` or `none`, `on` or `sentences`, `words`, or `characters`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `autocorrect`       | `"on" \| "off"`                                                                                                                                                                                                                                                                                                                                    | Whether autocorrection is on: `on` or `off`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `inputmode`         | `"text" \| "decimal" \| "numeric" \| "tel" \| "search" \| "email" \| "url"`                                                                                                                                                                                                                                                                        | Sets the keyboard to show: `text`, `decimal`, `numeric`, `tel`, `search`, `email`, or `url`. The `type` of an `input` already picks a keyboard, so set this only when you want to override it. _iOS-specific._                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `enterkeyhint`      | `"enter" \| "done" \| "go" \| "next" \| "search" \| "send"`                                                                                                                                                                                                                                                                                        | The label on the Return key: `enter`, `done`, `go`, `next`, `search`, or `send`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `minlength`         | `number`                                                                                                                                                                                                                                                                                                                                           | The fewest characters the text can have to pass validation.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `maxlength`         | `number`                                                                                                                                                                                                                                                                                                                                           | The most characters the user can type.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `donelabel`         | `string`                                                                                                                                                                                                                                                                                                                                           | Shows a button with this label above the keyboard while the control has focus, such as `Done`, where tapping it hides the keyboard. _iOS-specific._ Shows a button with this label above the keyboard while the field has focus, such as `Done`, where tapping it hides the keyboard, which matters for number keyboards that have no Return key. _iOS-specific._                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `pattern`           | `string`                                                                                                                                                                                                                                                                                                                                           | A regular expression that the whole text must match to pass validation, such as `[A-Z]{3}`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `variant`           | `FieldVariant \| "automatic" \| "compact" \| "graphical" \| "wheel"`                                                                                                                                                                                                                                                                               | The look of the field: `automatic`, `plain`, or `roundedBorder`. The look of the picker: `automatic`, `compact`, `graphical`, or `wheel`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `onchange`          | `EventHandler<Event, TextControlElement> \| EventHandler<Event, NumberControlElement> \| EventHandler<Event, CheckControlElement> \| EventHandler<Event, ValueControlElement<string>> \| EventHandler<Event, ValueControlElement<`#${string}`>> \| EventHandler<Event, FileControlElement>`                                                        | Runs when the user presses Return or leaves the field after changing the text. Runs when the user presses Return or leaves the field. Runs when the user lets go of the slider, with the final value in `currentTarget.valueAsNumber`. Runs when the user checks or unchecks the box, with the new value in `currentTarget.checked`. Runs when the user picks this button, with its new value in `currentTarget.checked`. Runs when the user picks a value, with the new value in `currentTarget.value`. Runs when the user picks a color, with the hex color in `currentTarget.value`. Runs when the user picks files, with them in `currentTarget.files`.                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `type`              | `"text" \| "email" \| "search" \| "tel" \| "url" \| "password" \| "number" \| "range" \| "checkbox" \| "radio" \| "date" \| "time" \| "datetime-local" \| "month" \| "week" \| "color" \| "file"`                                                                                                                                                  | The kind of text: `text`, `email`, `search`, `tel`, or `url`. Hides what the user types, and a password field doesn't report its selection, because the system's secure field doesn't expose one. A number field, with a stepper beside it. A slider that lets the user pick a number between `min` and `max`. A `Toggle` that the user turns on or off. One choice in a group of radio buttons: every button in the group takes the same `name`, with `checked` set on the one that's picked. A date, time, or month picker, which uses the value format of its `type`: `date` as `YYYY-MM-DD`, `time` as `HH:mm`, `datetime-local` as `YYYY-MM-DDTHH:mm`, `month` as `YYYY-MM`, or `week` as `YYYY-Www`. A `ColorPicker` that lets the user pick a color, as a hex string. A button that opens a picker: the photo library when every `accept` type is an image or video type, such as `image/*`, and the system's file browser for anything else. The picked files arrive in `currentTarget.files`, and the button shows their names beside it, just as it does on the web. |
| `min`               | `number \| string`                                                                                                                                                                                                                                                                                                                                 | The lowest number that passes validation, which is also the stepper's lower limit. The lowest value, which defaults to 0. The earliest value the user can pick, in the format of `type`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `max`               | `number \| string`                                                                                                                                                                                                                                                                                                                                 | The highest number that passes validation, which is also the stepper's upper limit. The highest value, which defaults to 100. The latest value the user can pick, in the format of `type`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `step`              | `number \| "any"`                                                                                                                                                                                                                                                                                                                                  | The amount that each stepper press adds or subtracts, which defaults to 1. Set it to `any` to allow any number. Snaps the value to multiples of this number, which defaults to 1.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `format`            | `NumberFormat`                                                                                                                                                                                                                                                                                                                                     | How the number is shown and parsed, with the `Intl.NumberFormatOptions` names: `style` as `decimal`, `percent`, or `currency`, with `currency` such as `USD`, and the fraction digit bounds. Text that doesn't parse under it makes the field invalid at submit.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `checked`           | `boolean`                                                                                                                                                                                                                                                                                                                                          | Whether the box is checked. Whether this button is picked, which your state decides, so set it on every button in the group.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `bind:checked`      | `boolean`                                                                                                                                                                                                                                                                                                                                          | Keeps your state in sync with `checked`, in both directions.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `switch`            | `boolean`                                                                                                                                                                                                                                                                                                                                          | Draws the box as a switch, which forms already do by default, so this matters only where the default is a checkbox. _iOS-specific._                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `accept`            | `string`                                                                                                                                                                                                                                                                                                                                           | The kinds of file the user can pick, given as a comma-separated list of MIME types such as `image/*` or `application/pdf`, file extensions such as `.csv`, or uniform type identifiers such as `public.json`, with any file allowed when you leave it out.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `multiple`          | `boolean`                                                                                                                                                                                                                                                                                                                                          | Lets the user pick more than one file.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `capture`           | `boolean \| "user" \| "environment"`                                                                                                                                                                                                                                                                                                               | Opens the camera instead of the photo library when `accept` takes only images or videos and the device has a camera: `user` for the front camera, and `environment` or no value for the back one (the app's `Info.plist` also needs an `NSCameraUsageDescription`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `files`             | `FileList \| null`                                                                                                                                                                                                                                                                                                                                 | The picked files, which you can clear by setting it to `null`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `bind:files`        | `FileList \| null`                                                                                                                                                                                                                                                                                                                                 | Keeps your state in sync with the picked files.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `oncancel`          | `EventHandler<Event, FileControlElement>`                                                                                                                                                                                                                                                                                                          | Runs when the user closes the picker without picking anything.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

```svelte
<script lang="ts">
  let email = $state("");
  let code = $state("");
  let bio = $state("");
  let saved = $state("");
  let secret = $state("");
  let search = $state("");
  let status = $state("");
</script>

<form onsubmit={() => (status = "Submitted")}>
  <input
    type="email"
    placeholder="Email"
    autocomplete="email"
    autocapitalize="none"
    autocorrect="off"
    enterkeyhint="next"
    value={email}
    oninput={(event) => (email = event.currentTarget.value)}
  />
  <input
    placeholder="Code"
    autocapitalize="characters"
    minlength={4}
    maxlength={4}
    value={code}
    oninput={(event) => (code = event.currentTarget.value.toUpperCase())}
  />
  <input
    placeholder="Secret"
    type="password"
    autocomplete="new-password"
    value={secret}
    oninput={(event) => (secret = event.currentTarget.value)}
  />
  <input
    type="search"
    placeholder="Search"
    enterkeyhint="search"
    value={search}
    oninput={(event) => (search = event.currentTarget.value)}
  />
  <input
    type="url"
    placeholder="Website"
    required
    pattern="https://.*"
    oninvalid={(event) => (status = event.currentTarget.validationMessage)}
  />
  <input
    placeholder="Bio"
    debounce={1000}
    value={bio}
    oninput={(event) => (bio = event.currentTarget.value)}
  />
  <button type="button" onclick={() => (saved = bio)}>Save bio</button>
  <p>Saved bio: {saved}</p>
  <button>Sign up</button>
  {#if status !== ""}
    <p>Status: {status}</p>
  {/if}
</form>
```

### `progress`

A `ProgressView`: shows a bar filled to `value` out of `max`, or a spinner when there's no `value`.

| Attribute | Type     | Description                                                   |
| --------- | -------- | ------------------------------------------------------------- |
| `value`   | `number` | The progress so far, up to `max`. Leave it out for a spinner. |
| `max`     | `number` | The value that means complete. Defaults to 1.                 |

```svelte
<script lang="ts">
  let uploaded = $state(3);
</script>

<div class="flex flex-col items-center gap-4 w-full p-4">
  <progress class="w-full" value={uploaded} max={10}>
    <p>{uploaded} of 10 files</p>
  </progress>
  <button variant="bordered" onclick={() => (uploaded = (uploaded + 1) % 11)}>
    Upload one more
  </button>
  <progress>
    <p>Loading</p>
  </progress>
</div>
```

### `meter`

A `meter` shows a value between `min` and `max` on a circular or linear scale.

| Attribute  | Type                                                                              | Description                                                                                  |
| ---------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `value`    | `number`                                                                          | The current value, kept between `min` and `max`.                                             |
| `min`      | `number`                                                                          | The lowest value. Defaults to 0.                                                             |
| `max`      | `number`                                                                          | The highest value. Defaults to 1.                                                            |
| `current`  | `string`                                                                          | Short text shown for the current value.                                                      |
| `minlabel` | `string`                                                                          | Short text that appears at the low end of the meter.                                         |
| `maxlabel` | `string`                                                                          | Short text that appears at the high end of the meter.                                        |
| `variant`  | `"automatic" \| "circular" \| "circularCapacity" \| "linear" \| "linearCapacity"` | The meter style: `automatic`, `circular`, `circularCapacity`, `linear`, or `linearCapacity`. |

```svelte
<div class="flex items-center gap-6 w-fit mx-auto p-4">
  <meter
    testid="battery-meter"
    value={0.7}
    variant="circularCapacity"
    current="70%"
  >
    <p>Battery</p>
  </meter>
  <meter
    value={21}
    min={0}
    max={40}
    variant="circular"
    current="21°"
    minlabel="0"
    maxlabel="40"
  >
    <p>Temperature</p>
  </meter>
  <meter value={0.4} variant="linearCapacity" width={120}>
    <p>Storage</p>
  </meter>
</div>
```

## Text input

### `textarea`

A `TextEditor`: an editable area for many lines of text that scrolls. Give it a `height`.

| Attribute                 | Type                                                                        | Description                                                                                                                                                                                                    |
| ------------------------- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `disabled`                | `boolean`                                                                   | Disables every control inside the element. Turns the control off, so the user can't change it.                                                                                                                 |
| `name`                    | `string`                                                                    | The name of the control, which its `form`'s `onsubmit` data uses as the `name` key.                                                                                                                            |
| `required`                | `boolean`                                                                   | Requires a value, so the `form` doesn't submit while the control is empty.                                                                                                                                     |
| `oninvalid`               | `EventHandler<Event, ControlElement>`                                       | Runs when the control fails its constraints at submit, which stops the `form` from submitting, with the message in the control's `validationMessage`.                                                          |
| `value`                   | `string`                                                                    | The text in the field. Leave it out to let the field keep whatever the user types.                                                                                                                             |
| `bind:value`              | `string`                                                                    | Keeps your state in sync with `value`, in both directions.                                                                                                                                                     |
| `debounce`                | `number`                                                                    | Milliseconds to wait after the user stops typing before `oninput` runs. Defaults to 0, which runs it on every keystroke.                                                                                       |
| `oninput`                 | `EventHandler<InputEvent, TextControlElement>`                              | Runs on each keystroke, or after the `debounce` delay, with the new text in `currentTarget.value`.                                                                                                             |
| `selection`               | `TextRange`                                                                 | The selected text, or the insertion point when `start` and `end` are equal. Set it to move the cursor or select part of the text, such as `{ start: 0, end: value.length }` to select everything.              |
| `bind:selection`          | `TextRange`                                                                 | Keeps your state in sync with `selection`, in both directions.                                                                                                                                                 |
| `onselectionchange`       | `EventHandler<Event, TextControlElement>`                                   | Runs when the user moves the insertion point or changes the selection, with the new range in `currentTarget.selectionStart` and `selectionEnd`.                                                                |
| `placeholder`             | `string`                                                                    | The text shown while the control is empty.                                                                                                                                                                     |
| `placeholdercolor`        | `ShapeStyle`                                                                | Sets the color of the placeholder text, such as a named color or a CSS color. If you leave it out, the placeholder uses the system's secondary color.                                                          |
| `readonly`                | `boolean`                                                                   | Lets the user read, select, and copy the text but not change it, and as on the web, a read-only control skips validation.                                                                                      |
| `autocomplete`            | `FullAutoFill`                                                              | What the text is, such as `email`, `username`, `current-password`, `new-password`, or `one-time-code`, so the system can offer autofill.                                                                       |
| `autocapitalize`          | `"off" \| "none" \| "on" \| "sentences" \| "words" \| "characters"`         | Sets how the text is capitalized: `off` or `none`, `on` or `sentences`, `words`, or `characters`.                                                                                                              |
| `autocorrect`             | `"on" \| "off"`                                                             | Whether autocorrection is on: `on` or `off`.                                                                                                                                                                   |
| `inputmode`               | `"text" \| "decimal" \| "numeric" \| "tel" \| "search" \| "email" \| "url"` | Sets the keyboard to show: `text`, `decimal`, `numeric`, `tel`, `search`, `email`, or `url`. The `type` of an `input` already picks a keyboard, so set this only when you want to override it. _iOS-specific._ |
| `enterkeyhint`            | `"enter" \| "done" \| "go" \| "next" \| "search" \| "send"`                 | The label on the Return key: `enter`, `done`, `go`, `next`, `search`, or `send`.                                                                                                                               |
| `minlength`               | `number`                                                                    | The fewest characters the text can have to pass validation.                                                                                                                                                    |
| `maxlength`               | `number`                                                                    | The most characters the user can type.                                                                                                                                                                         |
| `donelabel`               | `string`                                                                    | Shows a button with this label above the keyboard while the control has focus, such as `Done`, where tapping it hides the keyboard. _iOS-specific._                                                            |
| `scrollcontentbackground` | `BarVisibility`                                                             | `hidden` or `false` removes the editor's system background so the element's own background shows through, like SwiftUI's `scrollContentBackground(.hidden)`. Also takes `automatic` and `visible`.             |
| `onchange`                | `EventHandler<Event, TextControlElement>`                                   | Runs when the editor loses focus after the user changed the text.                                                                                                                                              |

```svelte
<script lang="ts">
  import type { TextRange } from "@sveltenative/core";

  let notes = $state("");
  let selection = $state<TextRange>({ start: 0, end: 0 });

  function sign() {
    const signature = "Ada";
    notes =
      notes.slice(0, selection.start) + signature + notes.slice(selection.end);
    const end = selection.start + signature.length;
    selection = { start: end, end };
  }
</script>

<form>
  <sn-section header="Notes" footer="{notes.length} characters">
    <textarea
      testid="notes"
      aria-label="Notes"
      bind:value={notes}
      bind:selection
      height={160}
    />
    <p testid="notes-selection" color="secondary">
      {selection.start === selection.end
        ? `Cursor at ${selection.start}`
        : `Selected ${selection.start} to ${selection.end}`}
    </p>
  </sn-section>
  <sn-section>
    <button onclick={() => (selection = { start: 0, end: 0 })}
      >Move to the start</button
    >
    <button onclick={() => (selection = { start: 0, end: notes.length })}
      >Select all</button
    >
    <button onclick={sign}>Insert a signature</button>
  </sn-section>
</form>
```

## Pickers

### `select`

A `Picker` that lets the user choose one `option`, or several when `multiple` is set, which you can wrap in a `label` to give the row a title.

| Attribute    | Type                                                                          | Description                                                                                                                                                                                                                                                  |
| ------------ | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `disabled`   | `boolean`                                                                     | Disables every control inside the element. Turns the control off, so the user can't change it.                                                                                                                                                               |
| `name`       | `string`                                                                      | The name of the control, which its `form`'s `onsubmit` data uses as the `name` key.                                                                                                                                                                          |
| `required`   | `boolean`                                                                     | Requires a value, so the `form` doesn't submit while the control is empty.                                                                                                                                                                                   |
| `oninvalid`  | `EventHandler<Event, ControlElement>`                                         | Runs when the control fails its constraints at submit, which stops the `form` from submitting, with the message in the control's `validationMessage`.                                                                                                        |
| `multiple`   | `false \| true`                                                               | Leave it out, or set it to `false`, to let the user choose one option. Set it to `true` to let the user choose several options.                                                                                                                              |
| `value`      | `string \| number \| Array<string \| number>`                                 | The `value` of the selected `option`. The `value`s of the selected `option`s, in the order of the options.                                                                                                                                                   |
| `bind:value` | `string \| number \| Array<string \| number>`                                 | Keeps your state in sync with `value`, in both directions.                                                                                                                                                                                                   |
| `variant`    | `"automatic" \| "menu" \| "segmented" \| "wheel" \| "inline" \| "navigation"` | The look of the picker: `automatic`, `menu`, `segmented`, `wheel`, `inline`, or `navigation`. `navigation` opens the options on their own screen, so the picker needs to be inside an `sn-stack`. The look of the picker: `inline`, `menu`, or `navigation`. |
| `oninput`    | `EventHandler<Event, SelectElement>`                                          | Runs on each change, with the new `value` in `currentTarget.value`. Runs on each change, with the selected options in `currentTarget.selectedOptions`.                                                                                                       |
| `onchange`   | `EventHandler<Event, SelectElement>`                                          | Runs when the user picks an option, with the new `value` in `currentTarget.value`. Runs when the selection changes, with the selected options in `currentTarget.selectedOptions`.                                                                            |

```svelte
<script lang="ts">
  let fruit = $state("apple");
  let sizes: Array<string> = $state(["m"]);
  let sort = $state<string | number>("name");
</script>

<form>
  <label>
    Fruit
    <select
      value={fruit}
      onchange={(event) => (fruit = String(event.currentTarget.value))}
    >
      <optgroup label="Pomes">
        <option value="apple">Apple</option>
        <option value="pear">Pear</option>
      </optgroup>
      <option value="plum" disabled>Plum (out of season)</option>
    </select>
  </label>
  <label>
    Sizes
    <select
      multiple
      value={sizes}
      onchange={(event) =>
        (sizes = event.currentTarget.selectedOptions.map((option) =>
          String(option.value),
        ))}
    >
      <option value="s">Small</option>
      <option value="m">Medium</option>
      <option value="l">Large</option>
    </select>
  </label>
  <label>
    Sort
    <select bind:value={sort} variant="segmented">
      <option value="name">Name</option>
      <option value="date">Date</option>
    </select>
  </label>
  <p>{fruit}, {sizes.join(", ")}, {sort}</p>
</form>
```

### `sn-date-picker`

Shows a calendar where the user picks one day, or several days when `multiple` is set.

| Attribute    | Type                                                                                      | Description                                                                                                                                               |
| ------------ | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `min`        | `Date \| string`                                                                          | The earliest day the user can pick, as a `Date` or an ISO 8601 string.                                                                                    |
| `max`        | `Date \| string`                                                                          | The latest day the user can pick, as a `Date` or an ISO 8601 string.                                                                                      |
| `multiple`   | `false \| true`                                                                           | Leave it out, or set it to `false`, to pick one day. Set it to `true` to let the user tap several days on and off, as a `MultiDatePicker`.                |
| `value`      | `string \| Array<string>`                                                                 | The picked day as a `YYYY-MM-DD` string that doesn't depend on the time zone. The picked days as `YYYY-MM-DD` strings that don't depend on the time zone. |
| `bind:value` | `string \| Array<string>`                                                                 | Keeps your state in sync with `value`, in both directions.                                                                                                |
| `onchange`   | `((event: CustomEvent<string>) => void) \| ((event: CustomEvent<Array<string>>) => void)` | Runs with the day when the user picks one. Runs when the user taps a day on or off, with the new array of days.                                           |

```svelte
<script lang="ts">
  let day = $state("");
  let days: Array<string> = $state([]);
</script>

<form>
  <sn-date-picker testid="pickup-calendar" bind:value={day}>
    <p>Pickup day</p>
  </sn-date-picker>
  <p testid="pickup-day" color="secondary">
    Pickup: {day === "" ? "none" : day}
  </p>
  <sn-date-picker
    testid="delivery-calendar"
    multiple
    value={days}
    onchange={({ detail: value }) => (days = value)}
  >
    <p>Delivery days</p>
  </sn-date-picker>
  <p testid="delivery-days" color="secondary">
    {days.length}
    {days.length === 1 ? "day" : "days"} picked
  </p>
</form>
```

## Drawing

## Liquid Glass

### `ios:glass-effect`

A `GlassEffectContainer`: renders the Liquid Glass of its children together on iOS 26 and later. _iOS-specific._

| Attribute | Type     | Description                                                         |
| --------- | -------- | ------------------------------------------------------------------- |
| `spacing` | `number` | The distance in points at which nearby glass shapes blend into one. |

```svelte
<div
  class="flex flex-col items-center gap-0.5 w-fit p-8"
  background={{
    linear: ["teal", "indigo"],
    start: "topLeading",
    end: "bottomTrailing",
  }}
  radius={24}
>
  <ios:glass-effect spacing={24}>
    <div class="flex items-center gap-6 w-fit">
      <sn-icon
        name="sf:scribble.variable"
        font="title"
        width={64}
        height={64}
        ios:glass-effect
      />
      <sn-icon
        name="sf:eraser.fill"
        font="title"
        width={64}
        height={64}
        ios:glass-effect
      />
      <sn-icon
        name="sf:paintbrush.fill"
        font="title"
        width={64}
        height={64}
        ios:glass-effect
      />
    </div>
  </ios:glass-effect>
</div>
```
