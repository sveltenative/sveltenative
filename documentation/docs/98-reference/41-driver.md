---
title: Driver operations
---

`sveltenative drive` sends one operation to a connected device and prints what comes back as JSON. Because every device answers the same operations, a script that drives the web build also drives the iOS and Android apps:

```sh
pnpm sveltenative drive tap "text=Add" --on ios
```

A selector is a CSS selector (matched by the same engine as your styles) or `text=` followed by an element's exact text.

@include .generated/driver.md
