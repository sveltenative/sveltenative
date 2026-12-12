---
title: Other frameworks
---

Nativium gives your app a `document` and a `window`. A framework that renders to the DOM runs on them without an integration. To start from a working app that uses [Preact](https://preactjs.com) (the example on this page), run:

```sh
pnpm create nativium my-app --template preact
```

The Vite config needs only the `nativium` plugin. Pass `entry` when your entry is a `.tsx` file, since the native build starts from `src/main.ts` by default:

```ts
/// file: vite.config.ts
import { nativium } from "@nativium/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    nativium({
      entry: "/src/main.tsx",
      app: { name: "my-app", id: "com.example.myapp" },
    }),
  ],
});
```

The entry renders the app the way it does in a browser:

```tsx
/// file: src/main.tsx
import { render } from "preact";
import { App } from "./App.tsx";

render(<App />, document.body);
```

An app without a framework works the same way. Its entry creates elements with `document.createElement` or fills the page with `innerHTML` and listens to events with `addEventListener`.

## Updates and frames

On a device, the microtasks that an event handler queues run before the frame is drawn. Because Preact renders in a microtask, its changes reach the screen in the same frame as the tap that caused them. A framework that waits for a timer or an animation frame draws later, as it does in a browser.

## Testing

In a [headless test](headless-tests), `launch` from `@nativium/core/headless` starts the app. Because methods such as `tap` return before any microtask runs, register a function that applies the framework's pending updates with [`onSettle`](nativium-core-integration#onsettle). Preact has one in its test utilities:

```tsx
/// file: src/App.test.tsx
import { launch } from "@nativium/core/headless";
import { onSettle } from "@nativium/core/integration";
import { render } from "preact";
import { setupRerender } from "preact/test-utils";
import { expect, it } from "vitest";
import { App } from "./App.tsx";

onSettle(setupRerender());

it("counts taps", async () => {
  const app = launch((body) => render(<App />, body));
  const button = app.byTag("button");
  app.tap(button);
  expect(app.text(button)).toBe("Count: 1");
  await app.destroy();
});
```

## What the Svelte integration adds

[`@nativium/svelte`](nativium-svelte) does more than run Svelte on the DOM. It compiles [native views](custom-native-code#native-views) into Svelte components, makes the properties of native modules reactive, and swaps [Bits UI](bits-ui) for native controls. Without it, you mount a native view yourself with the `mount` function that `defineView` from [`@nativium/core/native`](nativium-core-native#defineview) returns.
