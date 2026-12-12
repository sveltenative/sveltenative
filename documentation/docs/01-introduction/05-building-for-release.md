---
title: Building for release
---

`nativium build` builds your app as a release app for iOS or Android. Run it from your app's folder:

```sh
pnpm nativium build ios
pnpm nativium build android
```

An app made with `pnpm create nativium` has the same commands as its `build:ios` and `build:android` scripts. The [command line reference](cli) lists every option.

A build runs a Vite production build of the native bundle, compiles it to Hermes bytecode, generates a native project, and builds that project with Xcode or Gradle. At launch, the release app loads the bytecode without a dev server and without parsing any JavaScript.

## What you need

- Node.js 26 or later
- for iOS, a Mac with Xcode 26 or later and [XcodeGen](https://github.com/yonaskolb/XcodeGen)
- for Android, the Android SDK and JDK 21 (you can point `JAVA_HOME` to another version, since Gradle finds JDK 21 on its own)

The Hermes compiler comes with `nativium`. Because the iOS and Android hosts come prebuilt in `@nativium/ios` and `@nativium/android`, a build needs neither Rust nor the Android NDK. The Android host brings its own Gradle wrapper. The first Android build downloads Hermes and the AndroidX libraries from Maven Central.

## The `app` option

The `app` option of the Vite plugin describes the release app:

```ts
/// file: vite.config.ts
import { svelte } from "@nativium/svelte/vite";
import { nativium } from "@nativium/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    svelte(),
    nativium({ app: { name: "Todos", id: "com.example.todos" } }),
  ],
});
```

- `name` is the name under the app's icon. It defaults to the `name` in `package.json`, and with everything except letters and digits stripped out, it also names the files the build writes (`Todos.app`, for example)
- `id` is the bundle identifier on iOS and the application ID on Android. It defaults to `com.example.` followed by the name in lowercase
- `origin` is the app's page origin, which defaults to `https://localhost` (explained in the next section)
- `icon` is the path to a square PNG for the app icon (1024 by 1024 pixels), which defaults to the Nativium logo on white
- `splash` sets the launch screen, with `image` (a PNG, which defaults to the icon) centered on `background` (a `#rrggbb` color, which defaults to white)

The `version` in `package.json` becomes the app's version (`CFBundleShortVersionString` on iOS and `versionName` on Android). The build number is the major version times 1,000,000, plus the minor version times 1,000, plus the patch version. For example, `1.2.3` becomes build `1002003`. Because a prerelease tag doesn't change the build number, each build you upload to a store needs a new version.

## The page origin

A release app has a page origin, just as a browser page does. The app starts at the root of that origin, and relative URLs in `fetch`, `<img>`, and `@font-face` resolve against it.

The host answers `GET` and `HEAD` requests to the origin from the files bundled into the app. Every other request goes to the network, which keeps asset URLs the same as on the web. The bundled files are everything the build writes to `dist/native`, except `main.js` and the source maps:

- the bytecode, `main.hbc`
- your public folder (`static` in a SvelteKit app)
- the assets that Vite emits for your imports
- the `__data.json` files of prerendered SvelteKit routes

These files load offline. A request to the origin for a path with no bundled file goes to the network. With the default `https://localhost`, nothing answers it. If your app calls its own API with relative URLs (`fetch("/api/posts")`), set `origin` to the server that hosts that API.

Because the app has a page origin, a server on another origin sees the app as a cross-origin client, just as it would see a web page. An API that the app calls on another origin must send CORS headers that allow the app's origin (`https://localhost` by default).

## SvelteKit apps

A SvelteKit release app sets `origin` to its deployed server:

```ts
/// file: vite.config.ts
import { sveltekit } from "@nativium/sveltekit/vite";
import { nativium } from "@nativium/vite";
import adapter from "@sveltejs/adapter-node";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    sveltekit({ adapter: adapter() }),
    nativium({
      app: {
        name: "Todos",
        id: "com.example.todos",
        origin: "https://todos.example.com",
      },
    }),
  ],
});
```

SvelteKit's client router runs in the app the same way it does in a browser. A navigation fetches the route's `__data.json` from the origin. Form actions and API routes go to the origin too, while prerendered routes load from the bundle instead. Routes that opt in to [offline data](loading-data#offline-data) load from the data the app stored last time when the network is down. A full-page navigation reruns the bundled bytecode at the new URL.

An installed app keeps calling your server long after you deploy a new version of it. It sets `updated.current` once it sees the new version, but it keeps running its own code until people install the update. Keep the server compatible with the app versions people still have installed (see [SvelteKit on native](sveltekit-on-native#updates)).

## iOS

`nativium build ios` makes an `.app` that targets iOS 26 and later:

- by default, an unsigned `.app` for devices in `dist/ios/device`
- with `--simulator`, an `.app` for the iOS simulator in `dist/ios/simulator`
- with `--team <id>`, an archive signed for that Apple development team and exported as an `.ipa` for App Store Connect in `dist/ios/device`. The build lets Xcode create or update the provisioning profiles it needs

A simulator build installs with `simctl`:

```sh
xcrun simctl install booted dist/ios/simulator/Todos.app
```

The build compiles for `arm64` only, so a simulator build runs on a Mac with Apple silicon.

## Android

`nativium build android` makes an `.apk` and an `.aab` in `dist/android`, for Android 9 (API 28) and later. Both hold the `arm64-v8a` and `x86_64` libraries, with R8 shrinking the app's code. You upload the `.aab` to Google Play, and the `.apk` installs with `adb install`.

The build signs both with the debug key by default, which is fine for testing but not for Google Play. To sign with your own key, set these Gradle properties:

```properties
/// file: ~/.gradle/gradle.properties
nativiumKeystore=/Users/you/keys/upload.jks
nativiumKeystorePassword=*****
nativiumKeyAlias=upload
nativiumKeyPassword=*****
```

Put them in `~/.gradle/gradle.properties`, since every build rewrites the generated project's own `gradle.properties`. Give `nativiumKeystore` as an absolute path.

## Testing a release build

A release build doesn't load the driver, so `nativium drive` and `nativium verify` can't reach it. To test the release app itself, build it with `--driver`, start `nativium dev`, and launch the app with the dev server's address. On the iOS simulator, pass the address as a launch argument:

```sh
pnpm nativium build ios --simulator --driver
xcrun simctl install booted dist/ios/simulator/Todos.app
xcrun simctl launch booted com.example.todos -nativiumServer http://localhost:5173/
```

On an Android emulator, forward the port first, then pass the address as an intent extra:

```sh
pnpm nativium build android --driver
adb install dist/android/Todos.apk
adb reverse tcp:5173 tcp:5173
adb shell am start -n com.example.todos/dev.nativium.NativiumActivity --es nativiumServer http://localhost:5173/
```

The app then shows up in `nativium devices`. Don't ship a `--driver` build, since it also allows local networking on iOS and cleartext traffic on Android.

## Native settings

Put native settings in the options of `nativium()`. Every build writes them into the generated projects, so you never edit those by hand:

```ts
/// file: vite.config.ts
import { svelte } from "@nativium/svelte/vite";
import { nativium } from "@nativium/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    svelte(),
    nativium({
      permissions: { geolocation: "Show stores near you" },
      native: {
        ios: {
          info: { ITSAppUsesNonExemptEncryption: false },
          entitlements: {
            "com.apple.developer.associated-domains": ["applinks:example.com"],
          },
          extensions: [
            {
              kind: "notification-service",
              sources: "ios/NotificationService",
            },
          ],
        },
        android: {
          dependencies: ["com.example:sdk:4.2.0"],
          manifest: { metaData: { "com.example.sdk.key": "public-key" } },
          blockedPermissions: ["android.permission.READ_PHONE_STATE"],
        },
      },
    }),
  ],
});
```

`native.ios` takes these keys:

- `info`, keys to merge into `Info.plist`
- `purposes`, the `Info.plist` key for each permission that the package's specs declare, such as `{ "contacts": "NSContactsUsageDescription" }`
- `entitlements`, the app's entitlements
- `privacy`, which the build merges into the app's `PrivacyInfo.xcprivacy` (`tracking`, `trackingDomains`, `collectedDataTypes`, and `accessedApiTypes`, a list of `{ type, reasons }`)
- `packages`, Swift packages to add (`url`, `from` or `exact`, and `products`)
- `frameworks`, system frameworks to link
- `resources`, files and folders to copy into the app
- `settings`, Xcode build settings
- `backgroundModes`, entries for `UIBackgroundModes`
- `urlSchemes`, URL schemes that open the app
- `extensions`, app extensions, each with a `kind` (`notification-service`, `notification-content`, `widget`, `share`, or `intents`), a `sources` folder of Swift files, and an optional `name`, `info`, and `entitlements`

`native.android` takes these keys:

- `manifest`, with the `permissions`, `features`, `queries`, `metaData`, `intentFilters` (for the app's activity), `services`, `receivers`, and `providers` to add to `AndroidManifest.xml`
- `dependencies`, Gradle coordinates to add
- `plugins`, Gradle plugins to apply (`id` and `version`)
- `compose`, to turn on the Compose compiler
- `proguard`, R8 rule files
- `resources`, Android resource folders
- `blockedPermissions`, permissions to remove from the final manifest, even if a library asks for them

A library sets the same keys in the `nativium` field of its `package.json`. The build checks that field against the JSON schema in `@nativium/vite/schema.json`, and an unknown key or a value of the wrong type fails the build with an error that gives the path to it. When the build merges the app's settings with those of its dependencies, lists combine and objects merge key by key. If two of them set one value differently, the build fails with an error that names both of them and the key.

The build adds what a web API needs on each platform (a permission or a purpose string, for example) only when the app uses that API. It looks for the APIs that the app's code uses, such as `navigator.geolocation`, and writes what it finds to `.nativium/capabilities.json`. If an API needs a purpose string on iOS and `permissions` lacks one, the build fails with an error that lists where the app uses the API. Permission names are the web's (`geolocation`, `camera`, and `microphone`). To translate a purpose string, pass an object of locales instead, such as `{ en: "Show stores near you", fr: "Afficher les magasins proches" }`.

If the app reaches an API in a way that the build can't see (by building its name at runtime, for example), add the API to `capabilities.include`. To leave one out, add it to `capabilities.exclude`. A release build throws a `NotSupportedError` when the app uses an API that it didn't link. In development, everything is linked, and the dev server warns the first time the app uses an API that a release build would leave out.

For anything else, `hooks.ios` and `hooks.android` receive the project that the build is about to write (the XcodeGen spec on iOS, and the manifest and Gradle settings on Android) and can change it:

```ts
nativium({
  hooks: {
    ios: (project) => {
      project.options.createIntermediateGroups = true;
    },
  },
});
```

## The generated projects

Every build generates the native projects in `.nativium/ios` (an XcodeGen spec that uses the iOS host as a Swift package) and `.nativium/android` (a Gradle build that includes the Android host). They're build output, like `dist`. Every build overwrites them, which means a change you make there lasts only until the next build. Add `.nativium/` to your `.gitignore` (an app made with `pnpm create nativium` already has it).

## Limits

Release builds are new, with a few parts missing:

- the `.ipa` export with `--team` hasn't been tested
- because R8 may strip a class that the Android host needs (the crash only shows up at runtime), try the release `.apk` on an emulator or device before you ship it
- a full-page navigation in a SvelteKit release app hasn't been tested on Android
