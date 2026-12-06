# Host protocol

This document specifies what a host must implement to run a Svelte Native app. A host is the native side that loads a Svelte bundle into a JavaScript engine, provides the `__native*` globals, and renders the batches of changes that the bundle sends. The iOS host, which renders SwiftUI, is the reference implementation. A Jetpack Compose host is planned, and this document is written so that someone can build that host from the spec alone.

The words "must," "must not," "should," and "may" are normative. Where a statement describes SwiftUI behavior, a Compose host must emulate the observable effect or document why it cannot.

This is protocol version 6, and Section 10 explains what the version means and when it changes.

## 1. Overview

A host provides a JavaScript engine that has no DOM, no `window`, and no Node APIs. The engine runs one bundle. The bundle calls globals that the host installs, and the host calls globals that the bundle installs.

There are four kinds of traffic:

1. **Render batches.** The bundle sends a flat JSON array of opcodes that describe a tree of native nodes. The host applies them in order and then renders. Section 3 defines them.
2. **Events.** The host sends an event for a node to the bundle, which runs the handlers attached to that node. Section 3.6 defines this.
3. **Invocations.** The bundle asks the host to do something to a node or to the app, such as focus a field or announce a message. Section 4 defines these.
4. **Requests.** The bundle asks the host for a service through a global, such as `fetch`, storage, or a native module. Sections 6 and 8 define these.

Everything crosses the boundary as strings, numbers, booleans, `null`, arrays, and objects that have been encoded as JSON. Binary data crosses as `Uint8Array` values, and only in the globals of the fetch, WebSocket, random, digest, and native modules.

The engine calls the host synchronously unless a section says otherwise. The host must not call into the engine from inside a call that the engine made to the host, except through the queued mechanisms that this document names.

## 2. Threading and the engine queue

The host should run the engine on one serial queue, separate from the UI thread. Every `__svelte*` global must be called on that queue. Every native UI mutation must happen on the UI thread.

The engine's queue must also run the work that the engine schedules for itself. JavaScriptCore, for example, runs garbage collection and `FinalizationRegistry` callbacks from the run loop of the thread that created it, so a host that uses JavaScriptCore runs the engine on a thread with a running run loop. The bundle drops the entry for a released node in a `FinalizationRegistry` callback, so if those callbacks never run, its node map grows for as long as the app runs.

The engine's microtask queue drains after each host call returns. A host must not assume that JavaScript work is finished when a call returns, because promises continue to run.

A render batch is applied on the UI thread, in order, before the host renders the next frame. If the host applies batches on a different thread from the one that runs the engine, it must copy the batch before it returns control to the engine. Batches, actions, and invocations arrive in one stream, and the host must handle them in the order the bundle sent them. A host call into the engine can produce new messages while the host is still handling an earlier one, for example when an action calls back into JavaScript. The host must queue those messages behind the ones it has not handled yet, and it must not apply them first.

### 2.1 Synchronous calls

A few host calls need the bundle's answer before the UI thread can go on: `__svelteDispatch` for an event that can be canceled (Section 3.6), `__svelteDragStart`, and the `input` and `change` events of a text field, whose handlers may rewrite the value. For these calls, the UI thread waits while the engine's queue runs the call:

1. The host first sends every call it has queued for the engine, in order, so that the synchronous call can't overtake an earlier event.
2. The engine runs the call and drains its microtask queue before the call ends. Because the bundle commits from a microtask, every batch that the call's handlers produce has arrived by the time the call returns.
3. On the UI thread, the host applies every message that arrived before and during the call, in the order the bundle sent them, and only then gives the answer to the native control. A control never sees an answer without the batch that belongs to it.

A synchronous call has a time limit. The host stops waiting after a limit of its choosing and uses the call's fallback: an event that isn't canceled, a drag that carries no data, or a text field that keeps the text the user typed. The late call still runs to the end, but the host applies its batches in order when they arrive and drops its answer. The iOS host waits at most 8 ms for text input (about one frame at 120 Hz) and at most 100 ms for a cancelable event, the start of a drag, or any other call that waits, since a wrong default for a discrete action is worse than a late one.

The bundle must not wait for the UI thread while it handles a synchronous call, because the UI thread is waiting for it. The host globals that the bundle calls during one, such as `__nativeFrame`, must answer from state that the engine's thread can read on its own; anything else must be queued. A host must not start a synchronous call while it is applying a batch.

Every other call into the engine is asynchronous: the UI thread queues it and goes on, and its batches arrive when the engine sends them. This includes every frame of a gesture or a scroll, which a host either sends asynchronously or evaluates natively (Section 3.11).

## 3. Render protocol

### 3.1 Node model

The bundle builds a tree of nodes. There are three kinds:

- **Fragment.** A container with no native representation. The root of each mounted app is a fragment.
- **Element.** A named node with attributes and children. Its name is one of the element names in `src/elements.ts`, one of the lowered names in Sections 9.10 and 9.11, or the name of a registered native component (Section 6.3.3).
- **Text.** A string node. Comments are never sent to the host.

Every node has an integer ID. The bundle allocates IDs from a counter that starts at 1 and only increases, so within one engine instance an ID never names a different node. A node that the bundle removes and later inserts again keeps its ID (Section 3.4.2). The host must treat IDs as opaque keys. The host must not assume that IDs are dense or ordered.

An element or text node that the host has not received yet is "local" to the bundle. Once the host has received it, the node is "native." The bundle sends only changes to native nodes. A local node becomes native the first time it is inserted under a native parent.

### 3.2 Batches and commits

The bundle collects operations into one batch and sends it with `__nativeCommit(json)`, `__nativeCommit(json, animationJSON)`, or `__nativeCommit(json, animationJSON, completion)`:

- `json` is a JSON array of tokens. Each operation is an opcode number followed by its operands, in the order that Section 3.4 gives. Node records are written inline as tokens, so the whole batch is one flat array.
- `animationJSON`, when present, is the JSON encoding of an animation option: `true`, `false`, a curve name, or an object. The host applies the batch with that animation. `false` means no animation. When the argument is absent, the host applies the batch without an animation transaction.
- `completion`, when present, is an integer. Once the batch's animation has finished, the host must call `__svelteAnimationEnd(completion)`. It must call it exactly once, even when nothing in the batch animates, and it must not call it for a batch from a bundle that has since been reloaded.

A batch is one transaction. The host must apply every operation in a batch before it renders the result. If a batch fails to decode, the host must reject the whole batch and must not apply a partial prefix. Section 3.7 describes the recovery requirement.

The bundle commits at most once per microtask, and it commits synchronously when an animated update runs. `__nativeCommit` returns nothing. Invocations (Section 4) that depend on the state a commit just applied are sent after that commit, so the host must apply a commit before it handles an invocation that arrived after it.

### 3.3 Name table

Attribute names and element names are sent once, as opcode 7 (`name`). The host assigns each name the next index, starting at 0, in the order it receives them. Later records refer to a name by its index.

The name table lasts for the lifetime of one engine instance. The host must not clear it between commits or between mounts. The host must clear it when it creates a new engine instance (for example, after a reload), because the bundle restarts its name table then.

If the host receives a name index that it has not assigned, it must treat the batch as malformed (Section 3.7).

### 3.4 Opcodes

Opcodes are integers. Each operation below starts with its opcode.

| Opcode | Name     | Operands, in order                      | Meaning                                          |
| ------ | -------- | --------------------------------------- | ------------------------------------------------ |
| 0      | `root`   | fragment ID, protocol version, mount ID | Starts a mounted app.                            |
| 1      | `insert` | parent ID, before ID, node record       | Inserts a node under a parent.                   |
| 2      | `move`   | parent ID, before ID, node ID           | Moves an existing native node.                   |
| 3      | `remove` | node ID                                 | Removes a native node and its subtree.           |
| 4      | `attr`   | node ID, name index, value              | Sets an attribute.                               |
| 5      | `unattr` | node ID, name index                     | Removes an attribute.                            |
| 6      | `text`   | text node ID, string                    | Changes the string of a text node.               |
| 7      | `name`   | name string                             | Adds the next entry to the name table.           |
| 8      | `adopt`  | parent ID, before ID, node record       | Inserts a node and takes over prerendered nodes. |

Rules that apply to all opcodes:

- The fragment ID in `root` is the root container for that mount. Inserts into that fragment use its ID as the parent ID.
- A before ID of 0 means "append at the end of the parent's children." A nonzero before ID names the sibling that the inserted or moved node must precede. The before ID is always a native node under the same parent.
- The host must ignore an operation that names an unknown node ID for `remove`, `attr`, `unattr`, and `text`. This is required because the bundle may send removals for nodes that were removed earlier in the same batch.
- The host must treat an insert, adopt, or move whose parent ID is unknown as malformed.

#### 3.4.1 `root`

`root` carries the fragment ID of a mount, the protocol version that the bundle was built against, and the mount ID that the host passed to `__svelteMount`. The root record must come before any insert whose parent is that fragment, and it must be in the same batch or in an earlier one.

The host must check the protocol version before it applies any operation from the batch that carries the `root` record. If the version is not the one that the host implements, the host must apply nothing from that batch, including the `name` operations that come before the `root` record, and it must not render the mount. It must show the user an error that names both versions. A mismatch doesn't make the batch malformed, so the host doesn't remount (Section 3.7). The iOS host treats a mismatch as the state of the engine instance: every mount of that instance shows the error until a batch arrives whose `root` record names the host's protocol, or until the engine restarts. Section 10 covers this check.

#### 3.4.2 `insert`

The node record has one of two forms.

**Element record:**

```text
id, nameIndex, attributeCount, (nameIndex, value) × attributeCount, childCount, child record × childCount
```

`id` is a positive integer. Each child record has the same form as the node record, recursively.

**Text record:**

```text
-id, string
```

A text record starts with the negated node ID, followed by the string. The host must store the text node under the positive ID, which is the ID that `text` (opcode 6), `remove` (opcode 3), `move` (opcode 2), and before IDs use. The negative sign only tells the host that the record is a text node.

Each child record must be applied in order. An element record must register its own ID before the next sibling is read.

An insert of a node that the host already has must not create a second copy. The bundle sends `move` for nodes that already exist, so an insert of a node ID that is still in the tree is malformed. The bundle reuses the ID of a node that it removed and later inserts again, so an insert of an ID that an earlier `remove` freed, in the same batch or an earlier one, is valid.

#### 3.4.3 `move`

`move` reparents or reorders a native node. The node moves under `parent ID` and is placed before `before ID`, or at the end when `before ID` is 0. The move may cross parents. The host must update both the old and the new parent.

The bundle emits `move` for keyed reordering. Svelte's keyed `{#each}` blocks, and any other code that moves a native node, reach the host this way. The host must keep the node's subtree and its native state (for example, focus, scroll position, and text input) when it moves the node. A host that recreates a node on move violates this section.

#### 3.4.4 `remove`

`remove` deletes a native node and every descendant. The bundle sends one `remove` for the top node only. The host must release all descendants of that node, and it must not expect a separate `remove` for each descendant.

#### 3.4.5 `attr`, `unattr`, and value encoding

`attr` sets one attribute on a native node. `unattr` removes it. The bundle sends `unattr` when a value becomes undefined or is a function.

Attribute values are JSON values with these rules:

- **Strings, numbers, and booleans** are used as given.
- **Booleans follow HTML.** A bare attribute such as `<button disabled>` arrives as the empty string, the same as `disabled=""` and `disabled={""}`, so where a host expects a boolean it must read the empty string as true. `false`, `0`, `null`, and the string `"false"` read as false, and every other value reads as true. Attributes that take either a flag or a value, such as `backgroundinteraction`, follow the same rule: the empty string means `true` and `"false"` means `false`.
- **`null` is absence.** A host must treat a JSON `null` value the same as `unattr`. The bundle does not use `null` to mean "set to nothing." The host must not store `null` as a present value. In an `insert` record, a `null` value declares an attribute instead: the element's markup sets the attribute from an expression whose value is `undefined` for now. A host can use a declaration to prepare for the attribute, for example to set up the modifiers it will need, so that a value that arrives later doesn't rebuild the element's native view.
- **Arrays and objects** are passed whole. Nested objects, such as a color stop list or a ShapeStyle, are encoded as JSON objects with the keys that `src/elements.ts` defines for that type. The host must not flatten them.
- **Functions are never sent.** Event handlers and actions are handled through `listens` and `actions` (Sections 3.6 and 6.3.3).
- **Map, Set, and BigInt values** are converted to objects, arrays, and numbers before encoding.

The bundle resolves the `class` attribute in its own code, and it sends the attributes that the class names produce as ordinary attributes. The host never receives `class` itself. An explicit attribute wins over a derived one with the same name.

The bundle sends `listens` as an array of event type names, as Section 3.6.1 describes. It is an attribute, so the host reads it like any other attribute.

#### 3.4.6 `text`

`text` changes the string of a native text node. The ID is the positive node ID. The host must update the displayed string in place and must not recreate the node.

#### 3.4.7 `name`

`name` adds one string to the name table (Section 3.3). It has no node ID.

#### 3.4.8 `adopt`

`adopt` takes the same operands as `insert`, and the bundle sends it only when it hydrates a snapshot (Section 3.12). The host reads the node record the same way and handles each record in it, in order, by its ID. When the host finds a prerendered node with that ID, and that node has the same kind and, for an element, the same name as the record, the host claims it: it keeps the native node and its native state, sets the node's attributes and text to the values in the record (except the values the user changed after the snapshot appeared, Section 3.12.4), and gives it the record's children. Otherwise the host builds the node from the record, the same way `insert` does, and drops the prerendered node with that ID if there is one.

An adopt of a node ID that is in the tree and isn't prerendered is malformed, and so is a record that holds the same ID twice. Prerendered nodes don't count as nodes in the tree for Section 3.4.2, so an `insert` of a prerendered node's ID is valid and builds a new node.

### 3.5 Order of operations

Operations appear in a batch in the order the bundle produced them. A `name` entry always comes before the first operation that uses its index. Attribute and text updates for a node always follow the node's insert, if the insert is in the same batch. A node must be inserted before any `attr`, `unattr`, `text`, or `move` names it.

Invocations (Section 4) are sent as separate host calls, after the batch they depend on.

### 3.6 Events

The host sends events to the bundle with:

```text
__svelteDispatch(id, type, payload, request?)
```

- `id` is the native node ID.
- `type` is an event type string. The bundle runs the handlers it registered for that node and that type.
- `payload` is the event's JSON-compatible payload. It is `null` for events without a payload. Section 6.3.3 defines native-component payloads. Each built-in event's payload is defined by the element's JSDoc in `src/elements.ts`.
- `request` is an integer, and it appears only for events that expect a reply, such as `task` and `refresh`.
- The call returns `true` when a handler canceled the event with `preventDefault()`, and `false` otherwise; only `click`, `keypress`, `invalid`, `submit`, and `reset` can be canceled. A host that waits for the answer calls `__svelteDispatch` synchronously and skips the event's default action when it returns `true`: the iOS host keeps a canceled key press out of the text field, doesn't submit the form for a canceled click on a submit button (including the click of an implicit submission), and doesn't focus the control for a canceled `invalid`.

The payloads for the built-in event types that the iOS host sends are in this table. For any event that is not listed, the payload is `null`.

| Type               | Payload                                                                                                                               | Notes                                                                                                                                                                                                                                                                                      |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `tap`              | `{ "x", "y" }` in the element's points                                                                                                |                                                                                                                                                                                                                                                                                            |
| `primaryaction`    | `null`                                                                                                                                |                                                                                                                                                                                                                                                                                            |
| `pointer`          | `{ "phase": "down" \| "move" \| "up" \| "cancel", "location": { "x", "y" } }` in the element's points                                 | The host sends `down` as soon as a finger touches the element, without waiting for the finger to move, and it sends `cancel` instead of `up` when a scroll view around the element takes over the touch. Tracking the touch must not block scrolling or the element's other gestures.      |
| `focus`, `blur`    | `null`                                                                                                                                |                                                                                                                                                                                                                                                                                            |
| `scroll`           | `{ "x", "y", "width", "height", "contentWidth", "contentHeight" }` in points                                                          | Rounded to two decimals.                                                                                                                                                                                                                                                                   |
| `scrollphase`      | `{ "phase": "idle" \| "tracking" \| "interacting" \| "decelerating" \| "animating", "velocity"?: { "x", "y" } }`                      |                                                                                                                                                                                                                                                                                            |
| `intersection`     | `{ "rect", "configs": [{ "ratio", "intersecting", "intersection", "root" }] }`, each rectangle as `{ x, y, width, height }` in points | Each config in the element's `intersection` attribute gets one entry, in the same order. The host sends the entries when an element starts being tracked, when it disappears, and when any config's intersecting state or crossed threshold changes; rectangles are in window coordinates. |
| `resize`           | `{ "width", "height" }` in points                                                                                                     |                                                                                                                                                                                                                                                                                            |
| `pop`              | integer count of popped path entries                                                                                                  |                                                                                                                                                                                                                                                                                            |
| `refresh`          | `null`                                                                                                                                | Carries a request.                                                                                                                                                                                                                                                                         |
| `task`             | `null`                                                                                                                                | Carries a request. The bundle passes an `AbortSignal`.                                                                                                                                                                                                                                     |
| `taskcancel`       | the request number, in the payload position                                                                                           | Aborts the task or refresh with that request.                                                                                                                                                                                                                                              |
| `click`            | `null`                                                                                                                                |                                                                                                                                                                                                                                                                                            |
| `submit`           | `null`                                                                                                                                |                                                                                                                                                                                                                                                                                            |
| `change`, `input`  | the new value                                                                                                                         | Text and control value changes.                                                                                                                                                                                                                                                            |
| `badinput`         | `true` or `false`                                                                                                                     | A number field sends it when its text stops or starts parsing as a number. The bundle reports it as `validity.badInput` and an empty `value` and runs no handlers.                                                                                                                         |
| `load`, `error`    | element-specific                                                                                                                      | Image load results.                                                                                                                                                                                                                                                                        |
| `drop`             | `{ "items": [{ format: data }], "location": { "x", "y" } }`                                                                           | Each item maps formats to strings, as `__svelteDragStart` returned them, and text or a link from another app arrives as `text/plain` (a link also as `text/uri-list`).                                                                                                                     |
| `droptargetchange` | `true` or `false`                                                                                                                     | Sent when a drag moves onto or off an element that listens for `drop` or `droptargetchange`.                                                                                                                                                                                               |

A host must not send `input` while an input method is composing text in the field (marked text). It sends `input` once the composition ends, with the field's full text, so that a handler that transforms the value never sees or replaces text that the user hasn't confirmed.

`introend` and `outroend` report that an element's transition has finished (Section 3.10). Their payload is `null`. The host sends `outroend` after it has removed the node, so it is the one event that names an ID the bundle has already removed.

When the user starts dragging an element whose `draggable` is `true` or `"true"`, the host calls `__svelteDragStart(id)` synchronously. It returns a JSON string of an object that maps formats, such as `text/plain`, to strings, and the host carries that object as the drag's data. If a handler canceled `dragstart`, it returns `null` and the host carries no data.

A `tap`, `pointer`, `hover`, or `drop` payload may also carry an optional `"client": { "x", "y" }`, which is the same point in the window's coordinates. The bundle reads `client` as the event's `clientX` and `clientY` and the element's point as its `offsetX` and `offsetY`, and it uses the element's point for both whenever a payload has no `client`.

The bundle also has a `hover` event with the payload that its element documents, and three application events that are not element events (`memorywarning`, `openurl`, and `launch`, Section 5).

#### 3.6.1 `listens`

The bundle sends the `listens` attribute on each element. Its value is an array of the event types that the element has listeners for, limited to the types the bundle observes. The host should send an event only if its type is in that list, because the bundle drops events it has no handlers for.

The following types may be sent even when they are not in `listens`: `click`, `focus`, `blur`, `pop`, `change`, `input`, `submit`, `load`, and `error`, as well as `intersection` for an element that has an `intersection` attribute. Apart from these, a host must not send any other event type that is not in `listens`.

The bundle sets the `intersection` attribute on each element that an `IntersectionObserver` observes, and its value is an array of configs (one for each distinct combination of thresholds and margin, each written as `{ "thresholds": [number], "margin": [[value, isPercent] × 4] }`), with the margin sides in the order top, right, bottom, and left. The host measures the element against the nearest scroll view around it, grows that view's bounds by each config's margin (a percent margin is a share of the view's height for top and bottom, and of its width for left and right), and sends `intersection` as Section 3.6 describes.

#### 3.6.2 Requests and replies

Some events carry a `request` integer. The bundle runs its handlers and waits for them to finish. When they settle, the bundle sends `settled` as an invocation with `{ "request": n }` (Section 4). If no handler is registered, or if the bundle has already removed the node, the bundle sends `settled` right away.

The bundle drops an event for a node that it has removed, even when the host hasn't applied the `remove` yet. The node's handlers don't run, so a host can send events until the batch with the `remove` arrives.

The host must keep the request ID until it receives `settled` for it. For `refresh`, the host must wait for `settled` before it finishes the native operation (for example, before it ends a pull-to-refresh spinner).

`taskcancel` aborts the `AbortSignal` that a `refresh` handler received. The host sends it when it ends the operation early, such as when SwiftUI cancels a refresh because the list went away. The payload is the request number the operation was started with, and the host doesn't wait for `settled` after it sends `taskcancel`.

#### 3.6.3 Errors in handlers

If a handler throws, the bundle still runs the event's other handlers, and it rethrows the error from a timer with a delay of 0. If a handler returns a promise that rejects, the bundle fires `unhandledrejection` on the global object, as a browser does. For an event that carries a request, the bundle waits for the promise that each handler returns before it sends `settled` (Section 3.6.2), and it doesn't report a rejection from a `task` or `refresh` handler whose signal the host aborted with `taskcancel`. After an `input` or `change` event on a control that has a binding or its own listener for that event, the bundle resends the controlled value even when a handler failed, so that the control shows the value from the app's state.

The host receives a rethrown error as an uncaught exception in the engine, the same as any other error that escapes a timer callback, and handles it as Section 8.8 describes. The host must not treat a handler error as a failed event or a malformed batch, must not remount because of it, and must keep delivering events.

### 3.7 Malformed batches and recovery

A host must check every batch before it applies any operation, or it must apply operations in a transaction that can be rolled back. A host that applies a partial batch leaves the name table and the node tree out of step with the bundle. Each of the following makes a batch malformed: an unknown opcode, a JSON syntax error, an operand of the wrong type, an integer operand outside the range from −(2^53 − 1) to 2^53 − 1, which JavaScript can represent exactly, an unknown name index, an element record with ID 0, an insert, adopt, or move into an unknown parent, an insert of a node ID that is still in the tree, an adopt of a node ID that is in the tree and isn't prerendered, a move of a node into its own subtree, an attribute value with arrays or objects nested more than 512 levels deep, and a node record nested more than 1,024 levels deep, counting the inserted node as the first level. Anything that RFC 8259 doesn't allow counts as a JSON syntax error, such as a missing or trailing comma, a number with a leading zero or a plus sign, or a raw control character in a string. On a malformed batch, the host must apply none of its operations, including its `name` operations, and it must log the error. The host must then remount the app once, as a new engine instance, which resets the name table (Section 3.3). If the remounted app sends another malformed batch before it has applied a clean batch that it sent after mounting, the host must stop the engine, keep showing the error, and not apply further batches until the app restarts or the bundle changes. Once the remounted app applies such a clean batch, it has recovered, and a later malformed batch starts a new remount. The host should show the error in its development UI, and it should log it in release builds.

### 3.8 Mounts

The host starts a mount with:

```text
__svelteMount(mountId, name, json)
```

- `mountId` is an integer that the host chooses and keeps. Each mount has its own ID.
- `name` is the name of a component that the bundle registered through `mountApp`. An unknown name throws an `Error` in the engine. The host must treat that as a failed mount: it must log the message and show an error in place of the view, in release builds too.
- `json` is `{ "props": {...}, "actions": [...] }`, with its props set to the initial prop values. Each entry in `actions` is a prop name whose value is a function that the bundle calls back into the host with `__nativeAction` (Section 6.3.3). When the host shows a snapshot for the mount, `json` also has `hydrate`, the fragment ID of the snapshot's root (Section 3.12.3).

The bundle sends `root` (opcode 0) before it mounts the component when `hydrate` is absent, so the host receives the root record first. With `hydrate`, the bundle sends `root` in its hydration batch instead, after the component has mounted (Section 3.12.3).

A host must not show a loading state forever. If the bundle has loaded and no `root` record for a mount arrives within two seconds, the host must show an error in place of the view that names the bundle's release and protocol (Section 10.3) and the host's own release and protocol.

The host updates props with:

```text
__svelteProps(mountId, json, actions?)
```

`json` is an object of the complete prop set, minus actions. Props missing from the object are removed. `actions` is optional. When the host passes it, it's a JSON array of the action names the mount has now: the bundle adds a function prop for each new name and removes the props of names that are gone. When the host leaves it out, the actions stay as they are. A host sends `actions` only when the set of names changes, and it may send it with the same props.

The host unmounts with:

```text
__svelteUnmount(mountId)
```

After this call the bundle sends `remove` for the mount's fragment. The host must release everything under that mount. Calls for an unknown mount ID are no-ops.

### 3.9 Node ID lifetime

The host must free its native state for a node when it receives `remove` for the node or for an ancestor of it. A freed ID never names a different node later, but the bundle can insert the same node again under its old ID (Section 3.4.2). The host must accept that insert and build the node from its record, without any state left from before the `remove`.

The bundle keeps its own map from ID to node for routing events, and that map is internal to the bundle. The host never needs to tell the bundle that a node is gone, because the bundle sends `remove` itself.

### 3.10 Animation transactions

When a batch carries an animation (Section 3.2), the host must apply the batch's changes inside an animation transaction with the given curve. A batch with `false` must apply without animation, which includes the transitions of the elements that it inserts and removes. A batch without an animation argument must apply without an animation transaction, but the host must still play the transition of an element that the batch inserts or removes when that element has a `transition`, `in`, or `out` attribute, using the element's `animation` curve, or the default curve when the element has no `animation` attribute (Section 9.8). The bundle sends animated batches only when the app asks for an animated state change.

The host must send `introend` for an inserted element, and `outroend` for a removed one, once the element's transition has finished playing. It sends them only when the element has a `transition`, `in`, or `out` attribute and lists the event in `listens`. When the batch doesn't animate the transition, the host sends the event right after it applies the batch. When a removed element's parent is removed in the same batch, nothing plays, and the host sends `outroend` right away. Only the node named by `remove` gets `outroend`, not its descendants.

SwiftUI uses `withAnimation` and transactions for this. The `logicallyComplete` completion criterion runs its callback when a transition or animation has finished. A Compose host should use its own animation specs with equivalent duration and easing.

### 3.11 Signals

A signal is a value that the host produces on every frame of a gesture or a scroll, such as a drag's translation. The bundle declares its signals on elements, and it can send attribute values that are expressions over signals instead of plain values; the host evaluates them itself on every frame, so a gesture moves an element without a call into JavaScript.

#### 3.11.1 Declaring signals

The reserved attribute `signals` is an array of signal descriptors on the element that produces them, and each descriptor is an object with these fields:

- `id`: a positive integer that names the signal for the life of the engine instance.
- `kind`: `"drag"` or `"scroll"`; a host must ignore a descriptor with a kind it doesn't know.
- `live`: `true` when the bundle reads the signal's values in JavaScript, as Section 3.11.4 describes.
- `end`: `true` when the bundle has code to run when a drag ends.
- `distance`: for a drag, the distance in points the touch must move before the drag starts (the default is 10).
- `release`: for a drag, the animation curve (Section 3.10) that the host uses to return the drag's values to rest when it ends.

A `drag` signal makes the element draggable, as if it listened for `drag`. A `scroll` signal reads the element's scroll position, and the host must ignore it on an element that doesn't scroll.

Each kind has these values, with points as `{ "x", "y" }` objects and every length in points:

| Kind     | Values                                                                       | Resting values                                               |
| -------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `drag`   | `active`, `translation`, `location`, `start`, `velocity`, and `predictedEnd` | `active` is `false`, and every point is `{ "x": 0, "y": 0 }` |
| `scroll` | `active`, `x`, `y`, `width`, `height`, `contentWidth`, and `contentHeight`   | `active` is `false`, and every number is `0`                 |

`active` is `true` while a touch drags the element or while the content scrolls, including the deceleration that follows. `x` and `y` are the content offset, measured from the top of the content including the top inset.

#### 3.11.2 Bound values

An `attr` value, or a value in an `insert` record, can be a binding: an object whose `$derive` key holds an expression.

```json
{
  "$derive": [
    "interpolate",
    ["s", 0, "y"],
    ["arr", 0, 160],
    ["arr", 180, 88],
    "clamp"
  ],
  "sources": [2],
  "params": []
}
```

`sources` is an array of signal IDs, and `params` is an array of values; a param can itself be a binding, in which case the host evaluates it first. The host must evaluate the binding, apply the result as the attribute's value, and evaluate it again whenever a value it reads changes: a value of one of its signals, an environment field (Section 7), or the time. A later `attr` or `unattr` for the same attribute replaces the binding. A host that can't parse a binding must treat the attribute as absent and report it through its log.

Expressions are JSON: a string, number, boolean, or `null` is a literal, and an array is an operation whose first element names it:

| Operation                                     | Meaning                                                                                                        |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `["s", index, path]`                          | The value at `path`, a dot-separated field path such as `"translation.x"`, of the signal `sources[index]`.     |
| `["e", field]`                                | An environment field.                                                                                          |
| `["t"]`                                       | The time in seconds, from the same clock as `__nativeNow`.                                                     |
| `["p", index]`                                | `params[index]`.                                                                                               |
| `[operator, a, b]`                            | `+`, `-`, `*`, `/`, `%`, `**`, `<`, `<=`, `>`, `>=`, `===`, `!==`, `&&`, `\|\|`, or `??`.                      |
| `["neg", a]`, `["pos", a]`, `["!", a]`        | Unary minus, unary plus, and logical not.                                                                      |
| `["?", test, a, b]`                           | `a` when `test` is truthy, and `b` otherwise.                                                                  |
| `[name, ...arguments]`                        | A `Math` function by name, such as `"abs"`, `"atan2"`, or `"hypot"`.                                           |
| `["clamp", value, min, max]`                  | `min(max(value, min), max)`.                                                                                   |
| `["interpolate", value, input, output, mode]` | Linear interpolation between the points of the `input` and `output` arrays. `mode` is `"clamp"` or `"extend"`. |
| `["obj", key, value, ...]`, `["arr", ...]`    | An object or an array of the evaluated values.                                                                 |

Operators follow JavaScript's semantics, with two exceptions: `&&`, `||`, `??`, and `?` evaluate only the operands they need, and a host never converts between strings and numbers, so `+` with a string operand, and any other operation on a string, must fail. A failed evaluation makes the attribute absent until the next evaluation succeeds. Before it applies a result, the host must replace a number that isn't finite with `null`, and replace `-0` with `0`. A host must refuse an expression nested more than 512 levels deep and a binding whose params nest more than 64 levels deep.

#### 3.11.3 Ending a drag

When the touch lifts, the host must apply the drag's final values and then return its values to rest inside an animation transaction with the descriptor's `release` curve. It applies them without animation when `release` is absent or the user has turned on Reduce Motion. When the system cancels the drag, the host must end it the same way, with `active` set to `false`.

#### 3.11.4 Sending values to the bundle

The host sends a signal's values to the bundle with:

```text
__svelteSignal(id, values, phase)
```

`values` is the whole object of the signal's values, and `phase` is one of the following:

- `"change"`: the values changed, which the host sends only for a `live` signal, at most once per turn of the main run loop, with the latest values.
- `"end"`: a drag ended, with its final values; the host sends it when the descriptor has `end` or `live`, and, when the descriptor has `end`, the host must wait for the bundle to settle (Section 3.6.2) before it finishes the gesture.
- `"settle"`: a scroll stopped, with its final values, which the host sends for every scroll signal.

The bundle sets `live` to `false` only when no JavaScript code reads the signal on every frame, so the host never sends a `"change"` for a signal that only bound values read.

#### 3.11.5 Conformance fixtures

`conformance/signals.json` checks expressions against the results that JavaScript computes, and the inputs that every case reads come from three parts of it: `sources`, `environment`, and `time`. Each case has a `label`, the `javascript` that the binding was compiled from, the `binding`, and the `result`. Each entry in `errors` has a `label` and a `binding` whose evaluation must fail, and a host passes when it computes every result exactly and fails every error.

### 3.12 Snapshots and hydration

A build can prerender the first screen of a mount into a snapshot, so that the host can draw that screen before it loads the bundle, and the first frame runs no JavaScript. The bundle then mounts the component and hydrates the snapshot, taking over the native nodes that the host already shows, the way SvelteKit hydrates server-rendered HTML.

#### 3.12.1 The snapshot file

The `svelteNative()` plugin writes the snapshot next to the bundle, with the bundle's name and the extension `.snapshot` (for example `app.snapshot` next to `app.js`). The file is UTF-8 text with one JSON value on each line.

The first line is a header object with these fields:

- `format`: the version of the file format, which is `1`.
- `protocol`: the protocol version of the bundle that rendered the snapshot.
- `component` and `props`: the mount that the snapshot shows, as the host passes them to `__svelteMount`.
- `bundle`: an object whose `bytes` field is the size in bytes of the bundle that rendered the snapshot.
- `storage`: an object with one entry for each storage key (Section 8.6) that the first screen read. Each entry is an array of the values that give the snapshot's screen, where `null` stands for a missing key.
- `keys`: the names of the environment fields that change the first screen. A name is a field of the environment snapshot (Section 7.1), or `localization`, the app's localization.
- `variants`: an array with one object for each line after the header, in the same order. Each object gives the value of every name in `keys` that its line was rendered for.

Each line after the header is a commit in the format of Section 3.2, which holds `name` operations, one `root` record, and `adopt` operations whose parent is that root; each line's name table starts empty and doesn't carry over to the engine.

#### 3.12.2 Showing a snapshot

A host may show a snapshot only for the first mount of a new engine instance, with a bundle that it loads from a file, and only before it loads the bundle. The host uses the snapshot only when all of the following hold:

- The header's `format` and `protocol` are the ones that the host implements, and `bundle.bytes` is the size of the bundle that it is about to load.
- Every key in `storage` has one of its listed values in the app's storage now.
- The mount's component and props are equal to `component` and `props`.
- One variant matches: each name in `keys` has the value that the host would send for it now. The host should look first for a variant whose `localization` is the app's localization exactly; failing that, it should look for one with the same language code.

When any of these fails, the host ignores the snapshot and loads the bundle as usual. Otherwise it applies the variant's line as one batch into a separate name table, marks every node in it as prerendered, and shows the result in place of the mount. It must not load the bundle until the first frame that shows the snapshot has been drawn.

#### 3.12.3 Hydrating

Once the host has loaded the bundle, it calls `__svelteMount` with `hydrate` set to the fragment ID of the snapshot's root. The bundle gives its nodes IDs from that ID on, so a node that renders the same as in the snapshot has the same ID. After the component has mounted, the bundle sends one batch, the hydration batch, which starts with the `name` operations the batch needs, followed by the `root` record with the snapshot's fragment ID and one `adopt` for each child of the fragment.

When the host applies the `root` record of a prerendered fragment, it keeps the fragment. At the end of the batch that carries that record, the host removes every prerendered node that no `adopt` claimed, and the snapshot ends. A host must not redraw a claimed node from scratch, so a screen that renders the same as its snapshot doesn't change on screen when it hydrates.

#### 3.12.4 Events and input before hydration

Because the user can touch the snapshot before the bundle has mounted, the host must hold each event on a prerendered node, in order, instead of sending it; when the snapshot ends, the host sends the held events of claimed nodes and drops the rest. The host must also keep each value that the user changes on a prerendered node, such as the text of a field, and keep it when an `adopt` claims the node. Once the node is claimed, the host sends those values as Section 3.6 describes, and it drops the values on nodes that no `adopt` claims.

#### 3.12.5 Dropping a snapshot

The host must drop the snapshot, with its prerendered nodes and held events, when the bundle fails to load or throws before the hydration batch, when it receives `remove` for the snapshot's fragment, and when the host unmounts the mount that shows it. A host that drops a snapshot shows the mount as it would without one; a batch for another mount doesn't end the snapshot.

## 4. Invocations

The bundle calls the host with:

```text
__nativeInvoke(id, method, json)
```

- `id` is the native node ID, or `0` when the method applies to the app as a whole.
- `method` is the method name.
- `json` is a JSON object of options. An empty object is `{}`.

The bundle never sends an invocation to a node that is not yet native, and an invocation for a node that the host has removed must be ignored. A method that the host does not implement must also be ignored, and the host must log it once at the warning level.

### 4.1 Methods

| Method              | ID   | Options                                                           | Reply                                                                                                                                                                                                                                             |
| ------------------- | ---- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `focus`             | node | `{}`                                                              | None.                                                                                                                                                                                                                                             |
| `blur`              | node | `{}`                                                              | None.                                                                                                                                                                                                                                             |
| `scrollIntoView`    | node | `{ "anchor"?: anchor, "animated"?: boolean }`                     | None.                                                                                                                                                                                                                                             |
| `scrollTo`          | node | `{ "x"?: number, "y"?: number, "animated"?: boolean }`            | None.                                                                                                                                                                                                                                             |
| `track`             | node | `{}`                                                              | None. The host starts recording the node's frame (Section 4.4).                                                                                                                                                                                   |
| `setPointerCapture` | node | `{}`                                                              | None. The host gives the rest of the node's current touch to the node, so that the scroll views around it can no longer take the touch over and the touch no longer counts as a tap; the host ignores the call when no touch is down on the node. |
| `settled`           | node | `{ "request": n }`                                                | None. The bundle sends this to report that the handlers for a request have finished.                                                                                                                                                              |
| `announce`          | `0`  | `{ "message": string, "priority": "low" \| "default" \| "high" }` | None.                                                                                                                                                                                                                                             |
| `colorScheme`       | `0`  | `{ "value": "light" \| "dark" \| other }`                         | None.                                                                                                                                                                                                                                             |

### 4.2 Focus

`focus` makes the node the first responder for keyboard input and focus rings. `blur` removes focus from it. If the node cannot take focus, the call does nothing. Focus changes that the user causes must be reported to the bundle as `focus` and `blur` events (Section 3.6).

### 4.3 Scrolling

`scrollIntoView` scrolls the nearest scroll container so that the node is visible. `anchor` chooses which part of the node aligns with the container. The anchor values are: `top`, `center`, `bottom`, `leading`, `trailing`, `topLeading`, `topTrailing`, `bottomLeading`, and `bottomTrailing`. `animated` defaults to `true`.

`scrollTo` scrolls the container to a content offset in points; when an offset is missing, it keeps its current value. A Compose host must implement the same anchor values, and an anchor that a host cannot express precisely should map to the nearest supported alignment.

### 4.4 Frames

After `track`, the host records the node's frame in points and in window coordinates after each layout, until it removes the node, and it provides the latest frame synchronously through a global function:

```text
__nativeFrame(id) → [x, y, width, height] | []
```

It returns an empty array when the node has no recorded frame yet, and a host that does not provide `__nativeFrame` makes the bundle report every frame as zeros.

### 4.5 Announce

`announce` posts a message for assistive technology to read aloud. `priority` is `low`, `default`, or `high`. `high` should interrupt the current speech. A host that has no assistive technology may ignore the call. The bundle never sends an empty or whitespace-only message.

### 4.6 Color scheme

`colorScheme` sets the app's appearance override. `value` is `"light"` or `"dark"`. Any other value means "follow the system." The bundle sends this when the user changes the app's own color-scheme preference. The host must report the resulting effective scheme through the environment (Section 7.1).

## 5. App lifecycle and URL events

The host delivers app-level events with:

```text
__svelteAppEvent(type, payload)
```

| Type            | Payload      | Meaning                                                                                |
| --------------- | ------------ | -------------------------------------------------------------------------------------- |
| `memorywarning` | `null`       | The system reports low memory. The bundle runs its memory-warning listeners. iOS only. |
| `openurl`       | a string URL | The app was asked to open a URL.                                                       |
| `launch`        | `null`       | The bundle has loaded, and the host has sent every URL that arrived before it did.     |

The bundle does not receive scene phase changes through this call. Scene phase arrives in the environment snapshot (Section 7), and the bundle derives `active`, `inactive`, and `background` transitions from it.

### 5.1 URL opening

The host sends `openurl` for every URL that the app receives, including launch URLs and URLs that arrive while the app runs. The host must send the absolute string of each URL. The bundle parses it with `URL.canParse`, and it drops a string that does not parse.

If the bundle has no `onOpenURL` listener when the URL arrives, the bundle queues the URL and delivers it when the first listener subscribes. The host must not assume the URL was handled. The host must also deliver URLs that arrive before the bundle has loaded, once the bundle has loaded. A remote bundle that is still downloading must not drop pending URLs.

Once the bundle has loaded and the host has sent the URLs that arrived before it, the host sends `launch`, once for each load of the bundle. The router waits for `launch` to learn whether a link opened the app. If a URL came first, the router shows the root screen with the link on top, instead of restoring the screens it saved.

### 5.2 Hardware keys

The host sends presses on a hardware keyboard with:

```text
__svelteKey(json)
```

`json` is `{ "type", "key", "code", "shiftKey", "ctrlKey", "altKey", "metaKey" }`. `type` is `"keydown"` or `"keyup"`. `key` and `code` take the values of the web's `KeyboardEvent`: `code` names the physical key, such as `"KeyA"` or `"ArrowLeft"`, and `key` is the character or the name of the key, such as `"A"` while Shift is held. The bundle dispatches a `KeyboardEvent` on the global object, which is where `<svelte:window onkeydown>` listens. The host sends every press while the app is in the foreground, whichever element has focus.

## 6. Native modules and components

### 6.1 Calling a module method

Before it calls a module, the bundle reads the host's modules with:

```text
__nativeModules() → manifestJSON
```

`manifestJSON` is a JSON object that maps each module name to an object that maps each method name to `"value"` or `"stream"`. The bundle calls a `"value"` method as a promise and a `"stream"` method as an async iterable (Section 6.4). A host that has no modules returns `{}`.

The bundle calls a native module method with:

```text
__nativeCall(id, module, method, argsJSON, buffers)
```

- `id` is an integer that the bundle chooses and that is unique among pending calls.
- `module` and `method` are strings. Names are case-sensitive.
- `argsJSON` is a JSON array of positional arguments. A trailing `AbortSignal` is not sent; Section 6.5 describes what it does.
- `buffers` is an array of `Uint8Array` values. Section 6.6 describes how `argsJSON` refers to them.

The call is asynchronous. The host replies with:

```text
__svelteNativeReply(id, errorJSON | null, resultJSON | null, buffers)
```

- On success, `errorJSON` is `null` and `resultJSON` is the JSON-encoded result. A method with no result replies with `resultJSON` set to `null`.
- On failure, `errorJSON` is a JSON object `{ "code": string, "message": string, "details"?: any }`, and `resultJSON` is `null`.
- `buffers` holds the bytes that `resultJSON` refers to, and is empty when there are none.

The bundle maps a missing `code` to `"native"`. A reply for an ID that the bundle no longer has pending is ignored.

The host must reply to every call, including calls to unknown modules and unknown methods, unless the bundle canceled the call. The host must not hold a reply longer than the native work takes to finish.

### 6.2 Error codes

| Code               | Meaning                                                                                                            |
| ------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `invalidArguments` | The argument list did not match the method, or a URL used a scheme that `links` does not allow.                    |
| `invalidPath`      | A file path was empty or outside the app's file root.                                                              |
| `keychain`         | A secure storage operation failed.                                                                                 |
| `unknownModule`    | The module is not registered.                                                                                      |
| `unknownFunction`  | The module is registered, but the method is not.                                                                   |
| `invalidHandle`    | A call passed a handle that the host has released, or one from an earlier load (Section 6.6).                      |
| `native`           | Any other failure. This is the default.                                                                            |
| `unavailable`      | The bundle has no host (`__nativeCall` is missing). The bundle produces this itself. The host must not produce it. |

### 6.3 Module events and native components

Native modules can send events to the bundle with:

```text
__svelteNativeEvent(module, event, json | null, buffers)
```

The bundle delivers the decoded payload to listeners that subscribed to `module` and `event`, and `buffers` carries the bytes that `json` refers to (Section 6.6). No built-in module emits events today.

#### 6.3.1 Built-in modules

The host must provide these modules and methods. Argument order matches the bundle.

| Module          | Method         | Arguments                                                                                 | Result                |
| --------------- | -------------- | ----------------------------------------------------------------------------------------- | --------------------- |
| `haptics`       | `impact`       | `{ "style"?: "light" \| "medium" \| "heavy" \| "soft" \| "rigid", "intensity"?: number }` | `null`                |
| `haptics`       | `notification` | `"success" \| "warning" \| "error"`                                                       | `null`                |
| `haptics`       | `selection`    | none                                                                                      | `null`                |
| `clipboard`     | `readText`     | none                                                                                      | string or `null`      |
| `clipboard`     | `writeText`    | string                                                                                    | `null`                |
| `clipboard`     | `hasText`      | none                                                                                      | boolean               |
| `share`         | `share`        | `{ "text"?, "url"?, "subject"? }`                                                         | boolean (`completed`) |
| `links`         | `open`         | URL string                                                                                | boolean               |
| `links`         | `canOpen`      | URL string                                                                                | boolean               |
| `secureStorage` | `get`          | key, prompt or `null`                                                                     | string or `null`      |
| `secureStorage` | `set`          | key, value, `"standard"` or `"biometry"`                                                  | `null`                |
| `secureStorage` | `delete`       | key                                                                                       | `null`                |
| `files`         | `readText`     | path                                                                                      | string or `null`      |
| `files`         | `writeText`    | path, text                                                                                | `null`                |
| `files`         | `read`         | path                                                                                      | bytes or `null`       |
| `files`         | `write`        | path, bytes                                                                               | `null`                |
| `files`         | `delete`       | path                                                                                      | `null`                |
| `files`         | `exists`       | path                                                                                      | boolean               |
| `files`         | `sn-list`      | path (optional; empty or absent lists the file root)                                      | array of strings      |
| `bundle`        | `isUpdated`    | none                                                                                      | boolean               |

The `haptics` styles and notification types are named after UIKit feedback generators. A host that cannot produce a given style should use the nearest feedback it has. File paths are relative to the app's own file root. A host must reject any path that leaves that root, and an empty path given to a method that needs a file, with `invalidPath`. Listing with an empty or absent path lists the file root. `links.open` and `links.canOpen` must allow only `http`, `https`, `mailto`, and `tel` URLs, compared case-insensitively on the scheme. Any other URL, including `file:` URLs, must be refused with `invalidArguments`. `share` must report `completed` as `true` only when the user finished the share. A host that cannot tell whether the user finished must say so in its documentation. `bundle.isUpdated` must resolve `true` only when the source that the host loaded the running bundle from now serves a different bundle, and `false` otherwise, including when the host can't reach the source.

#### 6.3.2 Custom native modules

A host may register more modules by name. A custom module must not reuse the name of a built-in module, because the built-in would be shadowed. A host should refuse such a registration and log an error instead.

#### 6.3.3 Native components

A native component is a host view that the bundle can use as an element. The host registers it by element name, with its attributes and events:

- **Name.** The element name is used in the bundle's markup. It must not be a name that the element vocabulary defines, because those names take precedence. A host that registers a conflicting name must refuse the registration and log an error.
- **Attributes.** The host receives every attribute the bundle sends for the element, as `attr` and `unattr` operations (Section 3.4.5), including `listens`. The component declares which attribute names are its own properties. The rest of the host does not interpret them.
- **Events.** The host sends events to the bundle with `__svelteDispatch`, using the event name that the component declares. Payloads are JSON values that the component encodes. The `on<name>` handler of the bundle receives a `CustomEvent` whose `detail` holds the payload.
- **Actions.** Props listed in the mount's `actions` array become functions on the bundle side. Calling one sends `__nativeAction(mountId, name, json)` to the host, with the payload as JSON. The host dispatches it to the component that owns the mount.

The bundle's type for a native component is `NativeElement<Attributes, Events>` in `src/elements.ts`. The bundle has no runtime registration for native components, so the host alone decides which names are native.

Reserved names: `listens` is owned by the bundle, so a component must not define its own `listens` attribute. `class` is never sent to the host, and `ref` is never sent as an attribute.

### 6.4 Streams

For a `"stream"` method, the bundle sends `__nativeCall` when JavaScript starts iterating, and then asks for each element with:

```text
__nativePull(id)
```

The host sends one element for each pull with:

```text
__svelteNativeChunk(id, elementJSON, buffers)
```

The host must not send an element that the bundle has not pulled. When the sequence ends, the host sends `__svelteNativeReply` with `errorJSON` set to `null`, or with an error if the sequence threw. When JavaScript stops iterating early, the bundle cancels the call as Section 6.5 describes.

### 6.5 Cancellation

The bundle cancels a pending call with:

```text
__nativeCancel(id)
```

It cancels when an `AbortSignal` passed as the last argument aborts, and when a stream's iteration stops early. The bundle rejects the call itself, so the host must not reply to a canceled call. The host should stop the native work. The host must also cancel every pending call when it reloads the bundle or stops the engine.

### 6.6 Bytes and handles

Bytes cross outside the JSON. Where a value is bytes, the JSON holds `{ "$bytes": index }`, and `index` is a position in the `buffers` array that travels with that JSON. The bundle sends each `ArrayBuffer`, typed array, and `DataView` this way, and it turns each placeholder it receives back into a `Uint8Array`. A host may also accept a base64 string where it expects bytes.

A host can give JavaScript a reference to a native object as `{ "$handle": id, "$type": name }`. The bundle replaces it with an opaque, frozen object. When JavaScript passes that object back, the bundle sends `{ "$handle": id }`. When the engine garbage-collects the object, the bundle calls:

```text
__nativeRelease(id)
```

The host must keep the native object alive until it receives `__nativeRelease` for its ID, and it must release every handle when it reloads the bundle or stops the engine. A call that passes an unknown or released handle fails with `invalidHandle`.

## 7. Environment

### 7.1 Snapshot fields

The host sends environment values as a JSON object with some or all of these fields. Each field has the type and units below. A field that is missing keeps its previous value, or the bundle's default if the host has never sent it. Values are in points when the field refers to a length.

| Field                       | Type                                                                  | Units or values                                                                              | Notes                                                                                                                                                                               |
| --------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `colorScheme`               | `"light" \| "dark"`                                                   |                                                                                              | Effective app appearance.                                                                                                                                                           |
| `systemColorScheme`         | `"light" \| "dark"`                                                   |                                                                                              | System appearance.                                                                                                                                                                  |
| `liquidGlass`               | boolean                                                               |                                                                                              | Whether the host renders the glass material. iOS 26 and later.                                                                                                                      |
| `reduceMotion`              | boolean                                                               |                                                                                              |                                                                                                                                                                                     |
| `reduceTransparency`        | boolean                                                               |                                                                                              |                                                                                                                                                                                     |
| `increaseContrast`          | boolean                                                               |                                                                                              |                                                                                                                                                                                     |
| `voiceOver`                 | boolean                                                               |                                                                                              |                                                                                                                                                                                     |
| `switchControl`             | boolean                                                               |                                                                                              |                                                                                                                                                                                     |
| `differentiateWithoutColor` | boolean                                                               |                                                                                              |                                                                                                                                                                                     |
| `invertColors`              | boolean                                                               |                                                                                              |                                                                                                                                                                                     |
| `boldText`                  | boolean                                                               |                                                                                              |                                                                                                                                                                                     |
| `buttonShapes`              | boolean                                                               |                                                                                              | iOS accessibility setting.                                                                                                                                                          |
| `dynamicTypeSize`           | string                                                                | `xSmall` through `accessibility5`                                                            | Unknown values map to `large`.                                                                                                                                                      |
| `locale`                    | string                                                                | BCP 47 tag                                                                                   |                                                                                                                                                                                     |
| `languages`                 | array of strings                                                      | BCP 47 tags, most preferred first                                                            |                                                                                                                                                                                     |
| `timeZone`                  | string                                                                | IANA identifier                                                                              |                                                                                                                                                                                     |
| `layoutDirection`           | `"leftToRight" \| "rightToLeft"`                                      |                                                                                              |                                                                                                                                                                                     |
| `horizontalSizeClass`       | `"compact" \| "regular" \| null`                                      |                                                                                              | `null` on platforms that have no size classes.                                                                                                                                      |
| `verticalSizeClass`         | `"compact" \| "regular" \| null`                                      |                                                                                              | Same as above.                                                                                                                                                                      |
| `scenePhase`                | `"active" \| "inactive" \| "background"`                              |                                                                                              |                                                                                                                                                                                     |
| `safeAreaInsets`            | `{ "top", "leading", "bottom", "trailing" }`                          | points                                                                                       |                                                                                                                                                                                     |
| `keyboardHeight`            | number                                                                | points                                                                                       | `0` when the keyboard is hidden.                                                                                                                                                    |
| `reservedRegions`           | `Array<{ "kind", "active", "x", "y", "width", "height", "margins" }>` | points                                                                                       | Regions that overlap the window, in the root container's coordinates. A region in the safe area lies outside the viewport and can have a negative `x` or `y`. `[]` before iOS 27.1. |
| `hinge`                     | `{ "status", "angle" } \| null`                                       | `status` is `"closed"`, `"partiallyOpen"`, `"fullyOpen"`, or `"unknown"`; `angle` in degrees | How far a foldable iPhone is open. The system decides how often `angle` updates. `null` on a device without a hinge or before iOS 27.1.                                             |
| `viewportWidth`             | number                                                                | points                                                                                       | Usable width of the app's root container.                                                                                                                                           |
| `viewportHeight`            | number                                                                | points                                                                                       | Usable height of the app's root container.                                                                                                                                          |
| `pixelRatio`                | number                                                                | device pixels per point                                                                      |                                                                                                                                                                                     |
| `fontScale`                 | number                                                                | multiplier, `1` at the default text size                                                     |                                                                                                                                                                                     |
| `platform`                  | string                                                                | `"ios"`, `"macos"`, `"android"`, or another stable host name                                 | Used by class conditions.                                                                                                                                                           |
| `idiom`                     | string                                                                | `"phone"`, `"pad"`, `"tv"`, or another stable host name                                      |                                                                                                                                                                                     |
| `onLine`                    | boolean                                                               |                                                                                              | Network reachability.                                                                                                                                                               |
| `userAgent`                 | string                                                                | free text                                                                                    |                                                                                                                                                                                     |
| `custom`                    | object                                                                |                                                                                              | The app's own values by name, as JSON. Empty when the app sends none.                                                                                                               |

The bundle's defaults are `colorScheme` `"light"`, `scenePhase` `"active"`, `dynamicTypeSize` `"large"`, `pixelRatio` `1`, `fontScale` `1`, and `onLine` `true`. Viewport sizes default to `0` until the host reports them.

### 7.2 Delivery

The host sends the whole snapshot once, before it mounts the first component. It provides the JSON through `__nativeEnvironment()`, a call that the bundle makes when it installs. If the JSON is invalid, the bundle must keep its defaults. A host must always send valid JSON.

After that, the host sends changes with:

```text
__svelteEnvironment(json)
```

`json` contains only the fields that changed, as a partial object. The bundle merges the partial object into its environment, so a host can send one field at a time.

The host must resend a field whenever the value it reports changes, for any reason. The causes include: the user changes a system setting; the device rotates or the window resizes; the keyboard shows or hides; the scene phase changes; the network reachability changes; the locale or time zone changes; or the host's own color-scheme override changes. The host must send viewport sizes and safe-area insets after each layout change. It may send them together with other changes in one call.

The bundle reads a field through the `env` object (`src/env.ts`). Each read subscribes to the field, and the bundle re-renders the reader when its value changes.

### 7.3 Classes and media queries

The bundle resolves Tailwind-style class conditions against this environment. It reads `colorScheme`, `viewportWidth`, `viewportHeight`, `reduceMotion`, `layoutDirection`, `increaseContrast`, `safeAreaInsets`, `pixelRatio`, `fontScale`, `platform`, and `idiom`. A change to any of those fields re-resolves the affected classes, so a host should send them as they change, not once at startup.

## 8. Web API shims

The bundle provides web-compatible globals and implements them with the host calls below. The host is responsible for backing each call.

### 8.1 Fetch

Fetch uses one call, a cancel call, and a pause call:

```text
__nativeFetch(id, requestJSON, body | pull | null, onResponse, onData, onEnd)
__nativeFetchCancel(id)
__nativeFetchPause(id, isPaused)
```

`requestJSON` is `{ "url", "method", "headers", "redirect", "credentials", "cache", "timeout"? }`.

- `url` is an absolute `http`, `https`, or `file` URL.
- `method` is the request method, as the bundle normalizes it.
- `headers` is an array of `[lowercased name, value]` pairs. Repeated names are joined with `", "`, except `set-cookie`, which stays separate.
- `redirect` is `"follow"`, `"error"`, or `"manual"`. Under `"manual"`, the host does not follow the redirect, and it answers with an opaque redirect response, as described below.
- `credentials` is `"omit"`, `"same-origin"`, or `"include"`. It controls whether the host sends cookies with the request and stores the cookies that the response sets. Under `"include"`, the host always does. Under `"omit"`, it never does. Under `"same-origin"`, it does only when the request's origin is the app's origin. The host must check each redirect again against the same rule.
- `cache` is one of the fetch cache modes that the host understands.
- `timeout` is a number of milliseconds, and it's absent when the request has no timeout. When it's a positive number, the host must fail the request with the `timedOut` failure once no data has arrived for that long. Otherwise, the host must not time the request out.

The app's origin is the origin of the bundle's source URL when the host loads the bundle over `http` or `https`, such as from a dev server or a remote bundle. A bundle that the host loads from a file has no origin, and then `"same-origin"` never matches, so only `"include"` sends cookies. Two origins match when their schemes, hosts, and ports are equal, with the default port for the scheme when the URL has none.

`body` is the request body as bytes, `null`, or a function `pull(deliver)` for a streamed body. The host calls `pull` each time it can take more of the body, and it doesn't call `pull` again until the bundle has called `deliver`. The bundle calls `deliver(bytes)` with the next chunk as a `Uint8Array`, or `deliver(null)` at the end of the body. If the stream fails, the bundle cancels the request with `__nativeFetchCancel`. A host that follows a redirect must fail the request instead when the redirect would resend a streamed body.

The host calls the callbacks in this order:

1. `onResponse(metaJSON)` once, with `{ "status", "url", "redirected", "headers", "type"? }`. `headers` is an array of `[name, value]` pairs, with each `set-cookie` value in its own pair. Under `redirect: "manual"`, the status is `0` and the type is `opaqueredirect`, as it is on the web.
2. `onData(bytes)` zero or more times, with raw `Uint8Array` chunks. A host must not send empty chunks, and it may send chunks of any size.
3. `onEnd(null)` once on success, or `onEnd({ "message", "code"?, "name"? })` once on failure.

After `onEnd`, the host must not call any callback for that ID. On success, the host must call `onResponse` before `onEnd`. If the request fails before the host has a response, the host calls `onEnd` with the failure and no response.

`__nativeFetchCancel(id)` stops the request. The bundle calls it when the caller aborts the `AbortSignal` or cancels the response body. After a cancel, the host must not call `onData` for that ID. It may call `onEnd` with a failure, and the bundle ignores any call that arrives after the request has settled.

Failures reach the caller as a `TypeError` with the message `fetch failed`. The bundle rejects schemes other than `http`, `https`, `file`, and `data` before any host call, and it decodes `data:` URLs itself.

`__nativeFetchPause(id, isPaused)` applies backpressure to the response body. The bundle calls it with `true` when more than 1 MiB of the body is waiting to be read, and with `false` once the app has read enough of it. While a request is paused, the host should stop reading from the network, and it may still call `onData` with bytes that it has already received. A paused request must not time out. With `URLSession`, `suspend()` does neither reliably: a suspended task can keep reading the body into memory, and its request timeout keeps running.

### 8.2 Streams and blobs

Response bodies are byte streams fed by `onData`, and streamed request bodies are pulled by the host through `pull`. Blobs and files live only in the bundle, and the host never receives a blob handle. Bytes cross the boundary only in `__nativeFetch` and the WebSocket send call.

### 8.3 WebSocket

```text
__nativeWebSocketOpen(id, url, protocolsJSON, handlers)
__nativeWebSocketSend(id, data)
__nativeWebSocketClose(id, code, reason)
```

- `url` is an absolute `ws` or `wss` URL. The bundle maps `http` and `https` to `ws` and `wss`.
- `protocolsJSON` is a JSON array of subprotocol names.
- `handlers` is an object of functions that the host calls back: `open(protocol)`, `message(data)`, `sent(byteCount)`, `close(code, reason, wasClean)`, and `error(message)`.
- `data` in the send call is a UTF-8 string for a text frame, or a `Uint8Array` for a binary frame.
  `__nativeWebSocketClose(id, code, reason)` takes `code` as a close code or `null`. The bundle accepts `1000` or a number from `3000` to `4999`. When the caller gives no code, the bundle sends `null`, and the host must send close status `1000` on the wire. When the peer sends no status code, the host must report `1005` in the `close` callback. A host that cannot send a code from `3000` to `4999` must send `1000` instead. If the bundle closes a socket that is still connecting, the host must abandon the connection. The bundle then reports the failure itself with `error` and `close` with code `1006`.

The host must call `open` once the socket is connected, with the negotiated subprotocol or an empty string. It must call `message` for each received frame, `sent` after each send completes, and `close` once when the socket closes, with `wasClean` set as the WebSocket specification defines. A failed connection is reported through `error` and then `close` with code `1006`.

The host must accept incoming messages of up to 16 MiB. When a message is larger than the host's limit, the host must close the socket with status `1009` on the wire, and then call `error` and `close` with code `1009` and `wasClean` set to `false`.

The host must not deliver `message` events after `close`. Send calls on a socket that is not open must be ignored.

### 8.4 EventSource

EventSource runs on the fetch call, with `Accept: text/event-stream` and `Cache-Control: no-cache`. The host has no separate EventSource call. A response whose status is not `200`, or whose content type is not `text/event-stream`, fails the connection without retrying. A stream that ends or errors reconnects after the `retry` delay (3000 milliseconds by default), with `Last-Event-ID` set.

### 8.5 Crypto

- `__nativeRandomFill(bytes)` fills a `Uint8Array` in place with cryptographically secure random bytes. It must fill at most 65,536 bytes per call. If the platform's random source fails, the host must report the failure as an error, not fill zeros. The bundle's `crypto.getRandomValues` then throws.
- `__nativeSubtle(request, buffers, materials, done)` runs one `crypto.subtle` call. `request` is a JSON string `{ method, args, keys }`: `method` is the `SubtleCrypto` method name, and `args` are its arguments, where each `BufferSource` is replaced with `{ "$buffer": i }`, an index into `buffers`, and each `CryptoKey` with `{ "$key": i }`, an index into `keys`. `keys[i]` is the key's `{ type, extractable, algorithm, usages }`, and `materials[i]` holds its bytes as a `Uint8Array`. The host must run the operation without blocking the JavaScript thread, and then call `done` once. On success it calls `done(null, result, outputs)`, where `result` is JSON in which `{ "$buffer": i }` stands for `outputs[i]` and `{ "$key": descriptor, "$material": i }` stands for a new key whose bytes are `outputs[i]`. On failure it calls `done(error, null, [])`, where `error` is JSON `{ name, message }` and `name` is `TypeError` or a `DOMException` name. Key bytes are opaque to the bundle; only the host reads them. A host must never resolve a `{ "$buffer": i }` against `materials`.

The bundle installs `crypto` and `CryptoKey` only when both `__nativeRandomFill` and `__nativeSubtle` are present.

### 8.6 Storage

`localStorage` is a string-valued map, held in memory and persisted by the host:

- `__nativeStorageLoad()` returns a JSON object of all saved string pairs. The bundle reads it once when it installs. An empty or missing value means no saved entries.
- `__nativeStorageSave(json)` receives the complete map as a JSON object after each change. The bundle batches changes into one save per microtask.

The host must store the map durably, in a location the app can read on its next launch. The bundle sends the complete map on every save, but several engines can share one store, for example two windows of the same app. So the host must write only the entries that changed since this engine's last load or save, and it must keep entries that other engines wrote. The host must not share storage between apps.

The bundle limits each storage to 5 MB, counted as the length of every key and value in UTF-16 code units. A `setItem` that would go over the limit throws a `DOMException` named `QuotaExceededError` and leaves the storage unchanged.

`sessionStorage` is in memory only, and it starts empty at each engine start.

When the host deletes a storage, for example after the user signs out, it must first call `__svelteStorageCleared()` in every running engine that uses that storage. The bundle then empties `localStorage` in memory without saving and closes every open IndexedDB connection, each of which fires `close` and aborts its transactions with an `AbortError`. After the call returns, the host closes its own handle to the IndexedDB file and deletes the stored entries, with the engine still running and later writes going to a new, empty storage.

A value that is not valid JSON, or that is not a JSON object of strings, is treated as empty.

App state restoration uses `localStorage`. Each restorable value is stored under the key prefix `sveltenative.restorable.`, as JSON. A host gets no separate restoration call.

### 8.7 Timers and clocks

The host provides `setTimeout`, `setInterval`, `clearTimeout`, and `clearInterval`. Each timer ID is an integer. Delays are milliseconds, converted the way WebIDL converts a `long`: the value wraps to a signed 32-bit integer, and a negative result counts as 0, so `Infinity` and `2 ** 32` run right away, as they do in browsers. After its first run, an interval runs no more often than once every 4 milliseconds. A timer set from inside another timer's callback waits at least 4 milliseconds when it is more than five levels deep, as in the HTML spec. A callback that isn't a function throws a `TypeError`. Clearing an unknown ID is a no-op.

The host provides `__nativeNow()`, a monotonic clock in milliseconds. The bundle calls it on the engine queue, and it must be monotonic. `performance.now()` is that clock minus its origin.

The host also provides `__nativeTimeOrigin`, the wall-clock time in milliseconds, with its fractional part, when `__nativeNow()` was 0; `performance.timeOrigin` is that value.

`requestAnimationFrame` is built on the host's display link. The host calls `__nativeRequestFrame()` when the bundle needs a frame, and the host must call `__svelteFrame(time)` at most once for each display refresh that follows that request. `time` is `__nativeNow()` at the frame, in milliseconds.

### 8.8 Logging

The bundle redirects `console.log`, `console.info`, `console.warn`, `console.error`, and `console.debug` to `__nativeLog(level, message)`. `level` is one of those five names. `message` is the arguments joined with spaces, with objects encoded as JSON and errors as their stacks. A host must show these messages in its development log.

When an exception escapes a call from the host into the engine, the host must pass it to the global `reportError` when the bundle has defined one. The host reports the exception itself when there's no `reportError`, or when `reportError` throws while it handles an exception. `reportError` fires `error` on the global object with an `ErrorEvent`, and `unhandledrejection` events from handlers (Section 3.6.3) work the same way. Unless a listener calls `preventDefault()`, the bundle then calls `__nativeReportError(error)`. The host must log each error that it receives this way or reports itself, and it should show the error in its development UI. A debug host may also report promise rejections that nothing handles, when its engine can detect them.

In development builds, the bundle also sends its own warnings, such as an attribute name it doesn't recognize, to `__nativeDiagnostic(json)` when the host defines that function, and to `console.warn` when it doesn't. `json` is a JSON object with a `message` string and the optional strings `element`, `attribute`, `value`, and `location`. The first three name the element, the attribute, and the value that the warning is about. `location` is where the element is in the app's source, as `file:line:column`. The bundle sends each warning once per load. A host should show these warnings to the developer, and it may drop repeats.

In development builds, every element also has a `data-loc` attribute that holds its source location in the same form, so a host can name the location in its own warnings. A host must not treat `data-loc` as an attribute that changes how the element looks or behaves.

### 8.9 Text encoding

`TextEncoder`, `TextDecoder`, `TextDecoderStream`, `atob`, and `btoa` call the host. The host must define all four calls below; without them, these APIs throw. Only `TextEncoder.encodeInto` runs in the bundle.

- `__nativeTextDecoder(label, isFatal)` opens a decoder for any encoding in the [WHATWG Encoding Standard](https://encoding.spec.whatwg.org/), UTF-8 included.
  - `label` is trimmed of ASCII whitespace and lowercased.
  - The host returns `null` for a label it doesn't support or a label of the replacement encoding, and the constructor throws a `RangeError`.
  - Otherwise it returns `{ encoding, decode(bytes, isStream) }`. `encoding` is the standard's name for the encoding, in lowercase. `decode` takes a `Uint8Array` and returns a string, or `null` for invalid bytes when `isFatal` is `true`. The bundle throws a `TypeError` for `null`.
  - When `isStream` is `true`, the decoder keeps a trailing incomplete sequence for the next call. When it is `false`, an incomplete sequence is an error and the decoder resets. The decoder also resets after it returns `null`.
  - Decoding must follow the standard's algorithms and indexes. The decoder returns a byte order mark, and the bundle strips it.
- `__nativeUTF8Encode(text)` returns the UTF-8 bytes of `text` as a `Uint8Array`, with each lone surrogate encoded as U+FFFD.
- `__nativeAtob(data)` and `__nativeBtoa(data)` implement `atob` and `btoa`, following the HTML standard's forgiving-base64 rules. Each returns `null` where the standard throws, and the bundle throws an `InvalidCharacterError`.

## 9. Element vocabulary

### 9.1 Where the vocabulary is defined

The element names, attribute names, and value types are defined in `src/elements.ts`. The reference pages in `documentation/docs/98-reference` are generated from that file, so this section does not list them. This section defines the contract that every host must meet, whichever element or attribute it renders.

### 9.2 Required and optional support

Every host must support these attribute groups, with the value types and units that Section 9.3 gives:

- **Layout.** Padding, frame sizes (`width`, `height`, and their minimum, ideal, and maximum forms), `framealignment`, and `fixedsize`.
- **Appearance.** Foreground `color`, `background`, `opacity`, `hidden`, `disabled`, `radius`, and `border`.
- **Text.** `font`, `size`, `weight`, `design`, and `italic`, on elements that show text.
- **Accessibility.** A host must support each one it can express, which covers the ARIA attributes that `src/elements.ts` defines (`aria-label`, `aria-valuetext`, `aria-description`, `aria-hidden`, `role`, `aria-level`, and the `aria-selected`, `aria-pressed`, `aria-checked`, and `aria-modal` states) and the iOS accessibility attributes, which arrive under their wire names (Section 9.8) as `inputlabels`, `traits`, `accessibilityfocused`, `rotor`, and `linkedgroup`, and `a11ysortpriority`, which the style lowering sets from CSS `reading-order` by flipping its sign.
- **Gestures and visibility.** `onclick` and `onpointerdown`, where the host can detect them, along with the targets of an `IntersectionObserver`.

A host may omit the following, but it must not crash on them, and it must report them as unsupported (Section 9.5): the iOS-only effects and styles in Section 9.7, symbol effects, and any attribute that depends on a platform concept the host does not have.

### 9.3 Value types and units

- **Lengths** are numbers in points. A Compose host treats one point as one density-independent pixel at font scale 1. A negative length is treated as zero.
- **Flexible size** is the string `"infinity"`. A host must treat it as "fill the available space" for the axis that the attribute names.
- **Opacity, visibility threshold, sensory intensity, gradient location, and symbol value** are unitless numbers. Opacity and locations are between 0 and 1.
- **Angles** are numbers in degrees.
- **Durations** for animation, delays, debounce, and long press are numbers in milliseconds. Hosts must use these units exactly.
- **Percentages** are not sent as a unit. A number is a fraction. For example, `0.5` means fifty percent.
- **Detent heights** are `"medium"`, `"large"`, `{ "fraction": number }` for a fraction of the screen height greater than 0 and at most 1, or `{ "points": number }` for a height in points. A host ignores any other value.

### 9.4 Colors and ShapeStyle

A color is a string in one of these forms:

- A named color from the cross-platform list in `src/elements.ts` (the `NamedColor` type), including `transparent`, which is the same as `clear`.
- A CSS named color (the `CSSColorName` type), in any case. When a name is in both lists, such as `red` or `gray`, the host must use the `NamedColor` meaning.
- A hex color with 3, 4, 6, or 8 hex digits, after `#`, in either case. Any other character, including a sign, makes the color invalid.
- A CSS Color Level 4 function: `rgb()`, `rgba()`, `hsl()`, `hsla()`, `hwb()`, `lab()`, `lch()`, `oklab()`, `oklch()`, or `color()` with `srgb`, `srgb-linear`, or `display-p3`. Components may be separated by commas or spaces, alpha may follow a `/` or come as a fourth component, and any component may be a percentage or `none`. Hues take `deg`, `grad`, `rad`, or `turn`.

System color names (the `SystemColor` type, such as `systemBlue`) are iOS names. A host that does not have them must map each name to the nearest equivalent in its own theme, and it must document the mapping. A host must not reject a name silently.

A ShapeStyle is one of:

- A color string.
- A hierarchical style: `tertiary`, `quaternary`, or `quinary`.
- A material: `ultraThinMaterial`, `thinMaterial`, `regularMaterial`, `thickMaterial`, `ultraThickMaterial`, or `bar`.
- A gradient object of one of these kinds: `{ linear, start, end }`, `{ radial, center, startRadius, endRadius }`, or `{ angular, center, startAngle, endAngle }`. Each gradient also carries its color stops, in the form that `src/elements.ts` defines. A stop is a color, or a color with a location.
- Any color with a `.gradient` suffix, such as `blue.gradient` or `#3366ff.gradient`.

Defaults that the TypeScript types do not show: a radial gradient's start radius is `0`, and the host uses an end radius of `100` when a message leaves it out, though the types require one; an angular gradient runs from `0` to `360` degrees; a single stop sits at location `0`; a linear gradient runs from top to bottom when start and end are left out.

If a ShapeStyle is not recognized, the host must render the element without that style, and it must report the value as unsupported (Section 9.5). It must not substitute a default color without a report.

### 9.5 Reporting what cannot be rendered

A host must report each unsupported element name, attribute name, enum value, or ShapeStyle kind in its log, at the warning level, at most once per name. It must not stop rendering because of one. An unknown element that is not a native component renders as nothing. In development builds, the host may show a visible placeholder in its place.

The bundle warns in development about unknown elements and attributes. A host's log therefore matters most for values the bundle cannot check, such as enum values.

### 9.6 Enum values

Each enum value in `src/elements.ts` is part of the contract. A host must accept every value that the TypeScript type allows. For a value it cannot render, it must use the nearest equivalent and report it (Section 9.5). An unknown value must fall back to the attribute's documented default, not to an arbitrary branch.

These enum values are iOS-only in this version: sensory feedback names (`sensoryfeedback`), navigation title display modes, tab bar minimization, the glass attributes (`glasseffect`, `glassid`, `glassunion`, `ios:glass-effect`, and glass button styles), search placement `navigationBarDrawer`, popover adaptation, list styles `grouped` and `insetGrouped`, picker styles `wheel` and `navigation`, the date picker `wheel` style, keyboard types `twitter`, `webSearch`, `namePhone`, and `asciiNumber`, text content types, submit labels `join`, `route`, `continue`, and `return`, PostScript font names (`fontname` and `fontfallbacks`), and the symbol attributes (Section 9.7).

The SwiftUI host builds for iOS, Mac Catalyst, macOS, and visionOS, and on visionOS it uses these fallbacks. visionOS has no Liquid Glass, so the glass attributes have no effect there, the `glass` and `glassProminent` button styles look like `bordered` and `borderedProminent`, and a sheet's glass background uses the regular material. Toolbar spacers, navigation subtitles, and `scrolldismisseskeyboard` have no effect, a toolbar item placed on the `keyboard` uses the `automatic` placement, and an inspector is presented as a sheet. Sensory feedback needs visionOS 26 or later.

### 9.7 iOS-only concepts

Every host that does not have these concepts must document them as iOS-only, or give them a documented fallback:

- SF Symbols: an `sn-icon` from the `sf` set and every attribute that takes a symbol name (tab icons, labels, search tokens, empty states, and menus). The symbol names are Apple's, so a Compose host must map them to its own icon set and report the names it cannot map. An `sn-icon` from any other set arrives as `vector` (Section 9.9), which every host can draw.
- Liquid Glass: glass material, glass effect elements, and glass button styles.
- **VoiceOver-only traits and gestures.** Traits such as `allowsDirectInteraction` and `causesPageTurn`, the escape and magic-tap gestures, and Voice Control labels.
- **Haptics.** Sensory feedback is modeled on the UIKit feedback generators.
- **Keyboard dismissal** modes and the keyboard safe-area region.
- **Dynamic type names** `accessibility1` through `accessibility5` are the iOS scale. A Compose host maps them to its own font scale.
- **Materials.** The system materials are Apple's blur styles, and a Compose host should approximate them.

Each of these must be a documented no-op or fallback, not a failure.

### 9.8 Special attributes

- `class` is resolved in the bundle and never sent (Section 3.4.5).
- `listens` is owned by the bundle (Section 3.6.1).
- An `ios:` attribute arrives under its name without the namespace and the hyphens, so `ios:glass-effect` arrives as `glasseffect` and `ios:rotor` arrives as `rotor`. The bundle renames the `ios:` keys of a `pressed` or `hovered` object the same way.
- `disabled` is sent to the host as an attribute. The bundle also reads it to evaluate `disabled:` class conditions.
- Event handler attributes (`on...`) are never sent. The bundle maps each one to its event type and sends the `listens` array.
- Two-way bound attributes are written back by the host through events, as when a toggle sends its `change` event and the bundle writes the new `checked` value back as an attribute. Tab views, lists, search fields, and split views follow the same pattern, with each one using its own event names.
- `ref` is not an attribute. It is a bundle-side handle that uses invocations (Section 4).
- `format` on a text field selects a field that parses its text into a number, a web address, or a person's name, and `multiple` on a picker selects the multiple-selection style. The host must honor both.
- `animation` accepts a curve name, an object, `true`, or `false`. `true` uses the default curve, and `false` turns the animation off. When the attribute is absent, `animated` and `transition` use the default curve, and images apply no animation.

### 9.9 Vector icons

The bundle resolves every `sn-icon` before it sends the element, so the host never sees the set prefix, the platform overrides (`ios`, `android`, and `web`), or an alias. An SF Symbol arrives as `name`, and an icon from any other set arrives as the `vector` attribute, whose value is a JSON string with this shape:

```text
{ "viewBox": [x, y, width, height], "shapes": [shape, ...] }
```

Each shape has `d` (SVG path data), `fill` and `stroke`, `strokeWidth`, `lineCap` (`butt`, `round`, or `square`), `lineJoin` (`miter`, `round`, or `bevel`), `fillRule` (`nonzero` or `evenodd`), `opacity`, and `transform` (an SVG matrix `[a, b, c, d, e, f]`). A paint that starts with `#` is that color, `none` draws nothing, and any other paint, such as `currentColor`, uses the element's foreground color.

The host draws the shapes in order and scales the view box to fit a square of `size` points, or to 17 points scaled with Dynamic Type when `size` is missing. `strokewidth` on the element replaces the `strokeWidth` of every shape, in view box units, and an icon without a `label` must be hidden from assistive technologies.

### 9.10 Lowered stacks

The Vite plugin compiles some `div` elements into `sn:column` and `sn:row` nodes (`src/tailwind/lower.ts`). These two names belong to the protocol but not to the element vocabulary: `src/elements.ts` doesn't define them, apps don't write them, and the type checker rejects them in markup, and every host must render both without reporting them as unsupported (Section 9.5).

The plugin lowers a `div` only when its styles describe a flex column or row that a platform stack can reproduce. Those styles are its static classes, a fixed `style` attribute, and the rules of its component's own `<style>` block, which the plugin resolves through the same mapper the runtime uses. A host may lay these nodes out with its flexbox engine or with a native stack (`VStack` and `HStack` in SwiftUI, `Column` and `Row` in Compose), as long as the frames match the flexbox layout of the `div` they came from:

- `sn:column` lays out its children from top to bottom, like `display: flex; flex-direction: column`. `sn:row` lays them out from the leading edge, like `display: flex` in a row.
- `spacing` is the gap between children, in points.
- `alignment` places each child on the cross axis: `leading`, `center`, or `trailing` in a column, and `top`, `center`, or `bottom` in a row, as `align-items` does with `start`, `center`, and `end`.
- `boxitems` is `stretch` when the children stretch across the cross axis (as with `align-items: stretch`). `alignment` then names the start edge. It is `fit` when the children keep their own size and `alignment` places them. `native` is a special case of `fit`. Its children keep their own size, as they do there, on a node that has no `boxjustify` and either fits its content or is a row that fills its width. Its children are then only text, icons, and other `native` stacks that fit their content. A row may also hold labels that wrap a lone checkbox and buttons that hold only an icon. A row that fills its width may also hold empty `div` elements whose classes only make them grow, with a zero basis and the same grow factor. A host can lay out these children without wrapping them as flexbox items. A native stack gives the same frames on its own when at most one child of a row can shrink.
- `boxjustify`, when present, distributes the children along the main axis as `justify-content` does: `center`, `end`, `between`, `around`, or `evenly` in a row, and `center` or `end` in a column. Without it, the children start at the top or leading edge.
- `loweredfrom` is the tag the app author wrote on the element before lowering (such as `div` or `section`). Only development builds carry it. In every message the host shows the author, it uses this tag in place of the node name, so no message names `sn:column`, `sn:row`, or `sn:shape`.
- The node's other attributes mean the same as on a `div`: the padding, border, and width that its remaining classes resolve to, plus its events and accessibility attributes. The plugin drops `w-full` from a node that is a row of `sn-list` or `sn-section` when the node fills the row without it. That happens when the node isn't `native` or holds a growing `div` directly. Absolutely positioned children that cover the node are layered over or behind the stacked children, as in a `div`.

### 9.11 Lowered shapes

The Vite plugin also compiles an empty `div` that only paints a fixed-size box into an `sn:shape` node (`src/tailwind/lower.ts`). Like the lowered stacks, `sn:shape` is part of the protocol but not of the element vocabulary; every host must render it.

The plugin lowers a `div` only when it has no children, no event handlers, and no sizing attributes other than `ios:container-relative-frame`. Its width must come from a fixed width class or from that attribute, and its height from a fixed height class or an aspect ratio. The only other layout property its classes may set is `flex-shrink: 0`. It must paint something: a background (set by its classes or by its `background` attribute) or a border (set by its classes). Because the node keeps its classes, its attributes mean what they mean on a `div` (such as `width`, `height`, `aspectratio`, `background`, `radius`, `clipshape`, and `border`). A host draws it as a leaf without a layout box. The node fills the background in the shape that `radius` or `clipshape` describes. It draws the border inside the edge, in the same frame that the `div` would get.

## 10. Versioning

### 10.1 What `protocol` means

`protocol` is an integer that names the wire format of the render protocol (Section 3) and the `__native*` and `__svelte*` globals that carry it. It is sent in each `root` record. The `protocol` value in `src/protocol.ts` is `6`.

`protocol` does not describe the npm package version or the Swift package version. Those are separate, and a release may change one without changing the other.

### 10.2 When to bump it

Increase `protocol` when a change would make an older host misread or mishandle a message from a newer bundle, or the reverse. This includes:

- Changing the meaning, order, or count of operands for any opcode.
- Changing an opcode number, or adding a new opcode that an older host would reject.
- Changing how a value is encoded, for example how text IDs are signed, or how `null` is treated.
- Changing the signature or argument order of any `__native*` or `__svelte*` global.
- Changing the meaning of a required payload field.

Do not bump `protocol` for changes that an older host can safely ignore:

- New element names or attributes, provided that hosts ignore unknown attributes and elements (Section 9.5).
- New invocation methods, provided that hosts ignore unknown methods.
- New enum values, provided that hosts fall back as Section 9.6 requires.
- New fields in the environment snapshot, provided that hosts ignore fields they do not know.
- New native modules or methods that the bundle only calls when it detects them.

When a change is additive and an older host would otherwise fail, the change is a bump. When in doubt, bump.

### 10.3 Detection

The host checks `protocol` in the `root` record before it applies anything from that batch, as Section 3.4.1 describes. A host must refuse to render a mount whose protocol it does not implement, show the user an error that names both versions, and log the error. The iOS host detects this mismatch and shows that error.

Before it mounts a component, the bundle reads `__nativeProtocol`, the protocol version that the host implements. The host must install it before it loads the bundle. If it differs from the bundle's `protocol`, the bundle sends the `root` record so the host can show its error, logs a warning that names both versions, and doesn't mount the component. When a host doesn't install `__nativeProtocol`, the bundle mounts and leaves the check to the host's reading of the `root` record.

When the bundle is evaluated, it sets the global `__svelteBundle` to `{ "version": string, "protocol": number }`, the npm release that built it and the protocol it uses. A host reads it after evaluation, so it can name both releases in its errors, including when no `root` record arrives. A bundle without `__svelteBundle` comes from Svelte Native 0.2.0 or earlier.

### 10.4 Compatibility

A host implements exactly one protocol version, and so does a bundle, which runs only on a host with the same `protocol`. There are no version ranges and no support for the previous version, because the bundle always ships inside the app it was built with. Svelte Native 1.0 uses protocol 6, and a release that changes it is a major release of both the npm package and the Swift package.

## 11. Planned changes

These are known gaps in protocol 6 that can be added later without a bump, as Section 10.2 describes; until then, a host must not depend on them.

- A standard way for a host to report unsupported values to the bundle, in addition to logs.
- Writing each storage key separately for `localStorage`, instead of saving the whole map at once.
- `__svelteRequest(type, id, payload)`, a synchronous call (Section 2.1) through which the host asks the bundle for something. `type` is a string, `id` is a node ID, and `payload` is a JSON string. The call returns a JSON string or `null`. The first type is `cell`, with the payload `{ "index": n }`: the bundle renders row `n` of the recycling list `id` and replies with the ID of the row's node. The host calls it only when the bundle defines it. If the time limit passes first, the host shows a placeholder cell.

## 12. Conformance

A host conforms to protocol 6 when it does all of these:

1. It checks the `root` protocol version before it applies any operation from that batch, and it refuses mismatches without applying any of the batch.
2. It keeps the name table for the life of the engine instance, and it resets it when the engine restarts.
3. It stores text nodes under their positive IDs, whatever sign the insert record uses.
4. It treats `null` attribute values as absence, the same as `unattr`.
5. It applies each batch as one transaction, and it rejects a malformed batch as a whole. It remounts after a malformed batch, and it stops if the remounted app sends another malformed batch before it applies a clean one.
6. It frees a subtree on `remove`, and it ignores removes of unknown IDs.
7. It keeps native state across `move`, including across parents.
8. It sends events only for types in `listens`, except the exceptions in Section 3.6.1.
9. It waits for `settled` before finishing any operation that an event carrying a request started.
10. It implements every built-in module method with its documented argument order and result.
11. It sends the complete environment snapshot once, and it resends each field when its value changes.
12. It delivers `openurl` for every URL, including ones that arrive before the bundle loads, and then sends `launch` once the bundle has loaded.
13. It implements the `__native*` globals in Sections 6 to 8, and it fails the random and digest calls as Section 8.5 requires.
14. It reports unsupported values through its log, once per name, and it never stops rendering because of one.
15. It installs `__nativeProtocol` with the protocol version it implements before it loads the bundle.
16. It ignores invocation methods that it doesn't implement, and it logs each unknown method once (Section 4).
17. It passes uncaught exceptions from the engine to `reportError`, it logs the errors that reach `__nativeReportError`, and it keeps running (Sections 3.6.3 and 8.8).
18. It evaluates bound values with the semantics in Section 3.11 on every frame that changes what they read, and it sends signal values to the bundle only as Section 3.11.4 allows.
19. When it shows a snapshot, it claims prerendered nodes on `adopt`, removes the unclaimed ones at the end of the hydration batch, and holds events and input on prerendered nodes until then (Section 3.12).

### 12.1 Status of the iOS host

The iOS host in `Sources/SvelteNative` meets every item. The table lists the tests that check each one. Test names are Swift Testing functions in `Tests/SvelteNativeTests`, except the ones that start with `test`, which are XCUITests in `example/ios/SvelteHostUITests`.

| Item | Checked by                                                                                                                                                            |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | `conformance/batches.json`, `NodeStoreTests.refusesAnIncompatibleBundle`, `RecoveryTests.showsAProtocolMismatch`                                                      |
| 2    | `conformance/batches.json`, `conformance/renderer.json`, `BundleTests.mountsAgainAfterAReload`                                                                        |
| 3    | `conformance/batches.json`                                                                                                                                            |
| 4    | `conformance/batches.json`                                                                                                                                            |
| 5    | `conformance/batches.json`, and the remount tests in `RecoveryTests`                                                                                                  |
| 6    | `conformance/batches.json`, `NodeStoreTests.forgetsEveryNodeOfALargeRemovedSubtree`                                                                                   |
| 7    | `conformance/batches.json`, `NodeStoreTests.movesANodeToAnotherParent`, `testReordersAndDeletesTodosInEditMode`                                                       |
| 8    | `ScrollingTests.readsWhichEventsAnElementListensFor`                                                                                                                  |
| 9    | `RuntimeTests.answersPendingMeasurementsWithNullWhenTheElementIsRemoved`, `RuntimeTests.waitsForAnAwaitedDispatchToSettle`, `testPullsToRefreshAndWaitsForTheHandler` |
| 10   | `NativeTests.registersTheBuiltInModules`, `NativeTests.callsModuleFunctionsWithTypedArgumentsAndResults`, `testRendersNativeComponentsAndCallsNativeModules`          |
| 11   | `EnvironmentTests.describesTheSwiftUIEnvironmentForJavaScript`, `WebAPITests.forwardsHostEnvironmentChangesToJavaScript`                                              |
| 12   | `RuntimeTests.holdsURLsThatArriveBeforeTheRuntimeStarts`, `OpenURLTests`                                                                                              |
| 13   | `WebAPITests.passesTheSharedWebSuiteInJavaScriptCore`, `WebAPITests.exposesTheNativeCryptoAndProtocolGlobalsWithTheirErrors`                                          |
| 14   | `DiagnosticsTests.reportsEachDiagnosticOnceWhereverItComesFrom`                                                                                                       |
| 15   | `WebAPITests.exposesTheNativeCryptoAndProtocolGlobalsWithTheirErrors`                                                                                                 |
| 16   | `RuntimeTests.remembersEachUnknownInvocationMethodOnceAndIgnoresIt`                                                                                                   |
| 17   | `RecoveryTests.reportsExceptions`                                                                                                                                     |
| 18   | `conformance/signals.json`, `SignalTests`, `testMovesTheCardAndTheHeaderWithNativeSignals`                                                                            |
| 19   | `conformance/batches.json`, `HydrationTests`                                                                                                                          |

No test makes the platform's random source fail, so the failure path of item 13 is checked by reading the code, not by a test.

### 12.2 Conformance fixtures

The `conformance` directory holds three JSON fixtures that any host can replay without a JavaScript engine.

`batches.json` checks single batches against the rules in Section 3. It has a `protocol` field and a `cases` array. Each case has:

- `label`: what the case checks.
- `rule`: the sections of this document that the case checks.
- `batches`: an array of objects, applied in order to a new host. Each object's `commit` is the batch as the string that `__nativeCommit` receives, and its `result` is `"applied"`, `"malformed"`, or `"incompatible"`.
- `tree`: the tree dump after the last batch.
- `snapshot` (optional) is an object that holds the `commit` the host shows as a snapshot before the first batch, along with the `mount` of the mount that the host shows it for.
- `held` (optional) holds events, each an array of a node ID and an event type, that the user sends after the snapshot appears and before the first batch.
- `kept` (optional) holds node IDs whose native nodes must be the same objects after the last batch as in the snapshot.
- `delivered` (optional) lists the held events that the host must send after the last batch, in order.

`renderer.json` is an op log that the JavaScript test suite records from the renderer as it mounts and updates the components in `test/components`. It has a `steps` array. Each step has a `label`, the `commits` that the bundle sent for it, and the `tree` dump after the host applies them. A host passes when it reproduces every dump.

A tree dump starts at the root fragment of the mount, or of the mount with the highest mount ID when there are several. It has one line per node. Each node's children follow it in order, indented two spaces more than their parent:

- A fragment is `#fragment`.
- An element is `<name key=value …>`, with its attributes sorted by key. Each value is canonical JSON.
- A text node is `#text` followed by its string as a JSON string.
- With no mount, the dump is the empty string.

Canonical JSON writes integers without a decimal point, sorts object keys, and doesn't escape `/`.

The iOS host replays both files in `ConformanceTests`, and the JavaScript test suite rewrites `renderer.json` whenever it runs, and it also replays `batches.json` through the mirror host in `src/test-host.ts`, which the JavaScript tests render into. When you build a new host, you should replay both files in its own test suite.

`signals.json` checks the expressions of Section 3.11.2, as Section 3.11.5 describes. The JavaScript test suite checks every result against the bundle's own evaluator, and the iOS host replays the file in `SignalTests`.

## 13. Agent operations

Agent operations are a development-only feature that lets a coding agent inspect and drive a running app. A host answers a fixed set of operations, and the dev server and the app's JavaScript run the rest. The contract a host implements is below.

### 13.1 Transport

On start, the dev server writes `{ "url", "token" }` with mode `0600` to `~/.sveltenative/devtools/<key>.json`, and on stop it deletes the file. The `<key>` is the first 32 hexadecimal digits of the SHA-256 hash of the real path of the project's root. The file holds `token`, a random value for the session, and sits outside the project so that no dev server serves it. Each MCP tool in `sveltenative mcp` posts `{ "op": Op }` to `/@sveltenative/devtools` with the header `Authorization: Bearer <token>`. If a call lacks that token, the dev server answers with `401` and `unauthorized`. Both devtools routes accept only `application/json` bodies and answer anything else with `415`, which keeps a web page from reaching them with a request that skips the browser's CORS check. Both routes also answer `403` when a request comes from another machine (one from an address other than a loopback address or one of the dev server's own network addresses), and when a request comes from a web page (one with a `Sec-Fetch-Site` header, or with an `Origin` header that doesn't start with `sveltenative://`).

For each call, the dev server creates a new random `token` and sends a custom event named `sveltenative:devtools` with data `{ "id": number, "token": string, "op": Op }` over its event channel to one app. That app is the one that connected last among the event channels that the same rules accept. The app answers by posting `{ "id", "token", "ok": true, "result" }` or `{ "id", "token", "ok": false, "error": { "code", "message" } }` to `/@sveltenative/devtools/reply`. The dev server accepts a reply only when its token matches the pending call. Any other reply gets `403`. If no app on the dev server's machine is connected, the dev server returns `no_app`. If the app doesn't answer within 15 seconds, it returns `timeout`, except for screenshots, which allow 20 seconds.

The app's JavaScript answers `clock`, `logs`, and `perf`, and it forwards every other operation to the host through `__nativeInspect(id, opJSON)`. The host answers, either at once or later, by calling `__svelteInspectReply(id, replyJSON)` on the JavaScript thread, where `replyJSON` is `{ "ok": true, "result": ... }` or `{ "ok": false, "error": ... }` without an `id`. A host without `__nativeInspect` gets `unsupported`. When `clock` pauses or resumes the clock, the app sends the host `{ "op": "animations", "enabled": boolean }`. While `enabled` is false, the host turns its native animations off.

### 13.2 Operations a host answers

- `tree`: by default, the text nodes and the nodes a user can see and act on, from the roots down to an optional depth where the root has depth 1, with tabs that aren't selected reduced to their label. With `full`, it returns every node with its attributes.
- `find`: nodes that match a selector, as summaries in `{ "matches": [...] }`, which is empty when nothing matches. The app polls when `timeoutMs` is set.
- `screenshot`: a PNG of the window, or of one node, returned as `{ "format": "png", "width", "height", "scale", "data" }`, where `width` and `height` are in pixels and `data` is base64.
- `tap`, `type`, `key`, and `swipe`: input on a node, as described in 13.4. `scroll` scrolls a scroll view or list `to` its `top` or `bottom`.
- `layout`: a node, the chain of its ancestors with frames, and `notes` that list what the host can't measure. `proposal` is always `null` because SwiftUI doesn't expose the proposals a parent sends.
- `environment`: the platform, OS version, device, app and bundle versions, color scheme, dynamic type size, locale, and screen.
- `prefer`: an `appearance` of `light` or `dark`, a `textSize` from `xSmall` to `accessibility5`, or a `locale`, applied as if the user changed it in Settings. The value `system` removes the override. The host answers with the environment once the app sees the change.
- `animations`: turns native animations on or off, as 13.1 describes.

### 13.3 Selectors

A selector has the keys `id`, `testid`, `label`, `text`, `name`, and `index`. Every key given must match. `testid` matches the `testid` attribute, `label` matches the explicit accessibility label when the node has one and otherwise the text its children produce, `text` matches the text that a text node produces, and `name` matches the element name. For `label` and `text`, the deepest matching node wins, so a button matches rather than the row that contains it. With `all` false and several matches, the host returns `ambiguous` unless `index` picks one.

### 13.4 Input

Because input acts the way a user would, the host checks that a user could before it acts. When the node, an ancestor, or the platform control is disabled, the host returns `disabled`. When the node or an ancestor is inert, hidden, or doesn't take touches, it returns `inert`. If the node's center is outside the window, it returns `offscreen`. The host returns `covered` when a touch at the node's center would land on another view, or when a modal presentation (an alert, a confirmation dialog, a full-screen cover, or a sheet without background interaction) is open and the node isn't in it. The host waits for the screen to settle before it checks and again before it answers, so that the result and the next operation see the screen after the input.

Each input result has a `path` that says how the host handled the input. `accessibility` means the host activated the platform control under the node through the accessibility API. `keyboard` means text went through the platform's text input in the native field. `handler` means the host dispatched the node's gesture event with the payload a touch sends because no control was there. `native` means the host used the platform's scroll request. When no node matches a `tap` selector, the host activates the platform control whose accessibility label matches `label` or `text`, or whose identifier matches `testid`, which reaches controls that have no node, such as a back button or an alert's buttons. Hosts report `unsupported` for input that a node can't receive.

### 13.5 Source locations

The dev server stamps each element with `data-loc="file:line:column"`, where the file is relative to the app's root, and the `source` field of a node reports the same location with a 1-based column. Stack frames in `logs` use the same convention and are mapped to the original sources with the bundle's source map.

### 13.6 Errors

Errors use the codes `no_app`, `unauthorized`, `timeout`, `not_found`, `ambiguous`, `disabled`, `inert`, `covered`, `offscreen`, `unsupported`, `invalid`, and `failed`, and each comes with a message that tells the agent what to change.

### 13.7 Recordings

`record_start` writes an NDJSON file whose first line is a header with the format `sveltenative.devtools.recording`, the version `1`, the time it started, and the environment. Each later line holds one operation with its result or error. `replay` rejects a file with another format or version and runs the operations again, reporting every result that differs. It ignores volatile fields such as `data`, `time`, `now`, `next`, and `elapsedMs`, and also `frame`, because the scroll position and the keyboard move frames between runs that otherwise behave the same.

### 13.8 Porting to another host

A host needs the `__nativeInspect` and `__svelteInspectReply` pair, the operations in 13.2, the selector rules in 13.3, and the input checks and paths in 13.4. Because the JavaScript side and the MCP tools are shared, a new host only has to answer the native operations.
