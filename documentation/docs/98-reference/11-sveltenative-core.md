---
title: @sveltenative/core
---

<!-- generated: core -->

```ts
import { start } from "@sveltenative/core";
```

<!-- end generated -->

## start

Mounts the root component of your app. Call it once, in the module that the Vite plugin's `entry` option names (`src/main.ts` by default). On a device, it mounts the component into the native host, while in the web build it mounts it into `document.body`.

<!-- generated: core-start -->

```ts
export function start(component: Component): void;
```

<!-- end generated -->
