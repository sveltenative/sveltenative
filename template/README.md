# **DISPLAY_NAME**

An iOS app built with [Svelte Native](https://github.com/sveltenative/sveltenative): the Svelte components in `src` render as native SwiftUI views, and `ios/__APP_NAME__.xcodeproj` is the Xcode project that runs them.

## Getting started

```sh
__INSTALL__
__RUN__ ios
```

`__RUN__ ios` builds the app, installs it on a simulator, and opens it. Keep `__RUN__ dev` running while you work; the simulator reloads when you save a file in `src`.

The Xcode project gets the SvelteNative Swift package from `node_modules/@sveltenative/core`, so install the dependencies before you open the project in Xcode.

## Scripts

| Script   | What it does                                                                                         |
| -------- | ---------------------------------------------------------------------------------------------------- |
| `dev`    | Rebuilds the JavaScript when you save, so the simulator reloads.                                     |
| `serve`  | Serves the JavaScript to an app on a device on the same network.                                     |
| `build`  | Builds the JavaScript into `ios/__APP_NAME__/JavaScript/app.js`. Xcode runs this for Release builds. |
| `check`  | Type-checks the app.                                                                                 |
| `lint`   | Lints the app.                                                                                       |
| `verify` | Type-checks and lints the app, and runs its tests if it has any. CI runs this.                       |
| `ios`    | Builds, installs, and opens the app on a simulator.                                                  |

## Opening the app from a link

The app registers the `__URL_SCHEME__` URL scheme, so a link such as `__URL_SCHEME__://items/2` opens it, and once the app renders `<Router />` from `@sveltenative/core/kit`, the path after the scheme picks the screen. On a booted simulator, you can try a link like this:

```sh
xcrun simctl openurl booted __URL_SCHEME__://items/2
```

## Releasing

Archive the app in Xcode; the Release build bundles and minifies the JavaScript into the app. Before you submit it to the App Store, replace the placeholder icon in `ios/__APP_NAME__/Assets.xcassets`.
