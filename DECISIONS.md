# Decisions

## Working branch name
Decision: `build/next-up-v0.1.0`. Why: given in the build brief. Date: 2026-12-16.

## Test runner output
Decision: `node --test` with `scripts/quiet-reporter.mjs` (failures plus a one-line summary). Why: same as Step Paste; keeps output short. Date: 2026-12-16.

## Modules inlined by the build
Decision: `src/*.js` are plain ES modules; `scripts/build.mjs` strips single-line `import` lines and `export` keywords and joins them, in the order of its `ORDER` list, into one script in `index.html`. Why: SP loads one self-contained page. A name declared in two modules breaks the built page, so `test/built-page.test.js` runs the built script. Date: 2026-12-16.

## How the iframe gets the API
Decision: the page uses the injected global `window.PluginAPI` and starts inside `PluginAPI.onReady()` when it exists. Why: the documented interface for iframe plugins. Date: 2026-12-16.

## "Today" is the browser's local date
Decision: `localToday()` builds `YYYY-MM-DD` from local `getFullYear/getMonth/getDate`. Why: `toISOString()` is a day off in the evening for western time zones. Date: 2026-12-16.

## Inline confirm bar instead of window.confirm
Decision: confirmations are an in-page bar with Yes/Cancel. Why: SP iframes are sandboxed; `confirm()` may be blocked. Date: 2026-12-16.

## minSupVersion = 20.0.0
Decision: `minSupVersion` is "20.0.0". Why: the `updateTask` facts this plugin relies on were checked in SP v20.0.0. Date: 2026-12-16.
