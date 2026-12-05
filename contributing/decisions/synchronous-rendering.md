# Synchronous rendering

Status: accepted, December 2026. The iOS host follows the time limit that is part of protocol 6. `__svelteRequest` is a planned change to protocol 6, listed in Section 11 of [the host protocol](../protocol.md).

## Decision

The UI thread waits for the bundle only when a native control needs the bundle's answer before it can return:

- A recycling list asks for the content of a row that is about to appear.
- A handler's answer to an event it can cancel (`click`, `keypress`, `submit`, `reset`, and `invalid`) decides whether the control's default action runs.
- A drag that is starting needs the data it carries.
- A keystroke in a text field shows the value after its handlers, which may rewrite it.

Everything else is batched: the UI thread queues the call and goes on, and the batch it produces applies on a later pass of the main run loop. That includes every frame of a gesture or a scroll, a resize, an intersection change, timers, network replies, and environment changes. A gesture that moves something on every frame uses native signals ([thread placement](thread-placement.md)), which cost no calls into JavaScript. A handler that runs on every frame stays asynchronous, since waiting for it costs the UI thread as much as it costs JavaScript and shows nothing the next pass wouldn't.

The wait goes one way only. The bundle never waits for the UI thread, because the UI thread may be waiting for the bundle. So reading a frame stays asynchronous: `getBoundingClientRect()` returns the frame from the host's last layout, and the first read of an element returns zeros and asks the host to start recording it.

## The channel

Section 2.1 of the host protocol specifies how a synchronous call works today, including its time limit. Section 11 lists the part that is still planned.

- **Request.** `__svelteRequest(type, id, payload)` will take a type string, a node ID, and a JSON payload, and return a JSON string or `null`. Its first type is `cell`, whose payload is `{ "index": n }` and whose reply names the node of row `n`. The synchronous calls that already exist, `__svelteDispatch` for a cancelable event and `__svelteDragStart`, follow the same rules with their own arguments.
- **Who waits.** The UI thread waits while the engine's thread runs the call. Before sending the request, the host sends every call it has queued, in order, so that the request can't overtake an earlier event.
- **The reply's batch.** Because the engine drains its microtask queue before the call returns, and the bundle commits from a microtask, every batch the request produces has been posted by the time the reply comes back. The host then applies everything that arrived before and during the request, in order, and only then hands the reply to the control. A cell is never shown without its nodes.
- **Time limit.** The UI thread will wait on a semaphore with a timeout. The iOS host will wait at most 8 ms for calls that happen while the user scrolls or types (cells and text input), about one frame at 120 Hz, and at most 100 ms for a discrete action (a cancelable event or the start of a drag), where a wrong default is worse than a late one. Past the limit, the host stops waiting and uses the fallback: a placeholder cell of the estimated height, the text the user typed, an event that isn't canceled, or a drag without data. The call still runs to the end, and its batches apply in order as ordinary batches when they arrive. For a cell, the host keeps the request's index and reloads that row once the late reply has been applied.
- **Where requests start.** A host starts a request from a point where it can change the tree: on iOS, from the collection view's data source and its prefetching, not from inside a SwiftUI `body`, since applying a batch changes observed state. It never starts one while it is applying a batch.
- **Prefetching.** Asking for one cell at a time costs about three to five times as much per row as sending rows in bulk (see below), so a list asks for several rows at once, asynchronously, for the rows it is about to show. The synchronous request is the fallback for a row that prefetching hasn't covered.

### On Compose

The Compose host already runs Hermes on one thread of its own (`svelte-native-js`), and it will do the same with the tools it has:

- The UI thread submits the request to the engine's executor and waits on the returned `Future` with the time limit.
- `onCommit` posts each batch to the main `Handler` today, which can't run while the UI thread is waiting. The host keeps one ordered inbox instead: the engine's thread appends each batch, and both the posted task and the end of a request apply everything in the inbox, so that earlier batches still apply first.
- `LazyColumn` composes items while it measures and also prefetches them between frames. Cell requests come from the item's composition and from Compose's prefetch callbacks. The reply's batch applies to snapshot state before the item reads it.

### No engine dependency

Because the thread that waits enforces the time limit instead of interrupting the engine, the channel needs only an engine that runs on one thread and drains its microtasks after each call from the host. JavaScriptCore and Hermes on iOS (through the `JavaScriptEngine` seam in `Sources/SvelteNative/HermesEngine.swift`) and Hermes through JNI on Android (`android/host/src/main/cpp`) all do. The prototype's numbers below come from the same Swift code on both engines.

## Candidates

- **Waiting with a limit, on calls that need an answer**, is the decision.
- **Running JavaScript on the UI thread**, as nitroUI does with React, removes the wait but not the work. A Hermes runtime belongs to one thread at a time, JavaScriptCore runs its garbage collector and `FinalizationRegistry` callbacks from the run loop of the thread that created the context, and any long JavaScript task, such as parsing a large response, would block scrolling.
- **Waiting on every call** costs the UI thread the full handler on every frame of a drag and has no limit: with a busy JavaScript thread, a call that waits blocked the UI thread for 300 ms below.
- **Never waiting**, as the Compose host does today, can't cancel an event or keep a controlled field in step, and it leaves a lazy list with two choices: send every row ahead, or show a placeholder for each row until its batch arrives.

## Measurements

`SyncChannelTests` in `Tests/SvelteNativeTests` drives a real runtime with the fixture `test/components/SyncCells.svelte` and the drag fixture of the thread placement record. Its `request` helper is the prototype channel: it sends the queued calls, runs `__svelteRequest` or `__svelteDispatch` on the engine's thread, waits on a semaphore with a timeout, and applies the inbox. The counted figure is the number of instructions the engine's thread retires for each event (`thread_selfcounts`), which is the work the UI thread waits for on a synchronous path. The tests also record how long the UI thread spent before the call returned and whether the event's batch had been applied by then.

On an Apple M5 Pro with macOS 27.2, the tests ran twice, in a debug build of the host, with JavaScriptCore without its JIT (`JSC_useJIT=0`, as on devices) and with Hermes. The tables show the first run's instruction counts, which agree with the second run's within 1%. Because UI thread times varied more between runs, the tables give both runs as a range.

A list cell, asking for one more row of a list that has 20, median of 60:

| Path                      | Instructions, JavaScriptCore | Instructions, Hermes | UI thread before returning, JavaScriptCore and Hermes | Applied before returning |
| ------------------------- | ---------------------------: | -------------------: | ----------------------------------------------------: | -----------------------: |
| `call(..., waits: false)` |                 1.91 million |         1.81 million |                                         7–11 µs, 3 µs |                  0 of 60 |
| `call(..., waits: true)`  |                 1.88 million |         1.79 million |                                208–215 µs, 165–170 µs |                 60 of 60 |
| Request                   |                 1.96 million |         1.88 million |                                173–178 µs, 177–184 µs |                 60 of 60 |

Sending rows ahead, which is the only way a lazy list gets its rows today:

| Rows sent at mount | Instructions, JavaScriptCore | Instructions, Hermes |
| -----------------: | ---------------------------: | -------------------: |
|                 20 |                 31.2 million |          6.9 million |
|              1,000 |                607.2 million |        372.5 million |

One frame of a drag that moves a card, median of 121:

| Path                          | Instructions, JavaScriptCore | Instructions, Hermes | UI thread before returning, JavaScriptCore and Hermes | Applied before returning |
| ----------------------------- | ---------------------------: | -------------------: | ----------------------------------------------------: | -----------------------: |
| Native signals                |                            0 |                    0 |                                       11–12 µs, 12 µs |                  No call |
| `dispatch(..., waits: false)` |                 0.81 million |         0.72 million |                                         7–10 µs, 4 µs |                 0 of 121 |
| `dispatch(..., waits: true)`  |                 0.80 million |         0.71 million |                                  112–187 µs, 89–98 µs |               120 of 121 |
| Request                       |                 0.78 million |         0.69 million |                                   89–159 µs, 77–84 µs |               120 of 121 |

Because the first frame of the drag is the pointer going down, which changes nothing, it commits no batch.

With the engine's thread busy for 300 ms, a call that waits blocked the UI thread for 300 to 301 ms on both engines, and a request with an 8 ms limit returned after 12 ms on both, without the row, which appeared when the late batch applied.

For a frame read, the bundle's first `getBoundingClientRect()` in a handler returned a width of 0 and started tracking, and the bundle read the real width of 80 only in an event that ran after the host's next layout.

## What the numbers say

- A request costs what a call that waits costs today: within 5% in instructions on both engines. The channel adds a reply and a limit, not overhead.
- A synchronous path applies the batch before the control returns, every time; an asynchronous one never does. For a list, that is the difference between a row and a placeholder.
- Asking for rows one at a time costs more per row than sending them in bulk. With JavaScriptCore, that is 1.96 million instructions a row against 0.59 million in bulk, and with Hermes it is 1.88 million against 0.37 million. Showing the first 20 rows still costs a twentieth or less of sending 1,000, which is why lists prefetch in groups and wait only for rows that prefetching missed.
- Drags don't wait, since waiting on every frame of a drag costs the UI thread the handler's full 0.7 to 0.8 million instructions per frame, while native signals cost none.
- Without a limit, the UI thread waits as long as whatever else the engine is running. The limit caps that, but the prototype overshot it by 4 ms. Because of that, the implementation needs a tighter wait.
- The same prototype ran unchanged on both engines.

## Follow-ups

- Add the time limit and fallbacks to the iOS host's synchronous calls, with the deadline test moved onto the real calls.
- Add `__svelteRequest` and the `cell` type with the recycling list (#252), including grouped prefetching.
- Give the Compose host synchronous calls with one ordered inbox, starting with cancelable events and controlled text fields.

## Reproducing

- `pnpm run fixtures && JSC_useJIT=0 xcrun swift test --filter SyncChannelTests` prints a `SYNC` line for each path with JavaScriptCore.
- `scripts/build-hermes.sh && pnpm run fixtures && pnpm run fixtures:hermes && SVELTE_NATIVE_HERMES=1 SVELTE_NATIVE_ENGINE=hermes JSC_useJIT=0 xcrun swift test --filter SyncChannelTests` does the same with Hermes.
