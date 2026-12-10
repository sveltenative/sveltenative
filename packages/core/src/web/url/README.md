# URL

`URL` and `URLSearchParams` for every runtime the app runs in. This is our own fork of [whatwg-url-minimum](https://www.npmjs.com/package/whatwg-url-minimum) 0.2.0 (MIT, see `LICENSE`). We changed it to parse URLs exactly as Chromium does, including where Chromium departs from the URL Standard. It no longer tracks upstream, so don't replace it with a package or sync it from one.

Any change here has to keep the test in `packages/core/test/url.test.ts` passing, which compares it with live Chromium. The reasons for the fork, the differences from the standard, and the alternatives we measured are in the "2026-12-10: the URL parser" entry in `NOTES.md`.
