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

## Parser details (2026-12-16)
Decision: (1) `due`/`deadline` written twice, `move:` written twice, a tag both added and removed, a missing title before `|`, `Project:` with no title are line errors. (2) A `Project:` line must be unindented; `project:` is case-insensitive. (3) A `-`, `*` or `N.` marker only counts at the start of a line (after indent), so `-next action` inside the changes is a tag removal. (4) A past date gets the warning "due 12/10 is in the past", for explicit years too; `today` and `none` never warn. (5) Year-less dates use the year of today with Step Paste's 14-day rule, so `12/30` typed on 2027-01-03 means 2027-12-30. Why: the brief names the format but not these edges; each choice is the safest reading. Date: 2026-12-16.

## Plan details (2026-12-16)
Decision: (1) A line with no `|` is only matched when it, or a step under it, has changes; a failed match is then reported. (2) A line that fails on an unknown tag, project or move target does not "use" its task, so a later correct line for the same task is not "listed twice". (3) The set-time rule skips only the field: the line keeps its other changes and gets a warning; if nothing else is left, the line is skipped with that reason and its steps are still handled. The same guard applies to `deadline` when the task has a deadline time ("has a deadline time; change it in SP"), because setting `deadlineDay` sends `deadlineWithTime: null` and would silently erase that time. (4) A step line is skipped when its task line was skipped for an error ("Its task line (line N) was skipped"), but not when the task line merely had nothing to change. (5) "Nothing to change" lines count as skipped lines in the summary. (6) Two tags or projects with the same title (case-insensitive) are an error, not a guess. (7) Tags titled Today are never matched (id `TODAY` is ignored). Date: 2026-12-16.

## Apply details (2026-12-16)
Decision: (1) The undo record is saved before the first `updateTask` and saved again after every call; if the first save fails, nothing is changed. It is stored as JSON text under key `last-update`; "cleared" means the text `null`. (2) Tags sent are the task's tags as read just before applying, minus removals, plus additions, with `TODAY` filtered out. (3) After applying, a field group (tags, due, deadline, move) that SP did not keep is removed from that item's record, so undo never touches it; an item with nothing left is marked not applied. (4) `assertAllowed` runs before every `updateTask` as a last guard (allowed fields; set times only null; no Today tag). (5) The page's own apply reads SP again and compares the whole plan with the one shown (`planKey`, which includes warnings and skipped lines); any difference means nothing is applied. Date: 2026-12-16.

## Undo details (2026-12-16)
Decision: (1) Tags: only tags the update added are removed and only tags it removed are put back; when the result is the old set, the old order is restored too. A removed tag that no longer exists in SP is not put back (that would make `updateTask` throw); the line is listed as "tags". (2) A day goes back only if the current day equals the one the update set and the task has no set time; if it already equals the old value it is left silently. Old set times are never written (only `null` is allowed by the repo rules); the plan never touches a task with a set time, so none are recorded. (3) A move is re-read afterwards; one SP did not keep is listed. (4) Items that undo handled are marked not applied; if any call threw, the record is kept (so Undo can be run again, it only retries what is still marked applied), otherwise it is cleared. Date: 2026-12-16.

## Page details (2026-12-16)
Decision: (1) Debounce is 250 ms. (2) Modules: `util` (shared helpers, declared once), `dates`, `bulk-parse`, `bulk-plan`, `bulk-apply`, `bulk-undo`, `bulk-ctl` (state and actions, no DOM), `bulk-ui` (DOM). Later features add their own `<feature>-*.js` files and a line in the build's `ORDER`. (3) Dates read `Fri Dec 18`; the year is added when the day is more than 182 days from today (changed in review, see below). (4) Chips: `+tag`, `−tag`, `due Fri Dec 18 (was none)`, `deadline … (was …)`, `move: Household → Someday`, muted `already: +B`. Path segments longer than 40 characters (the last one, 60) are cut with `…`; the full path is the hover title. (5) The apply button reads "Apply N change(s)" and is off when nothing would change or while busy. (6) After an apply the paste stays in the box and the preview is re-read, so lines now "already" true show as skipped "nothing to change"; typing clears the notice. (7) Stale preview: the new preview is shown and the next click on Apply applies it. (8) CSS is Step Paste's small uiKit stylesheet plus two classes. (9) Notices go to the page and to `showSnack` (SUCCESS, or ERROR when something didn't take). Date: 2026-12-16.

## v0.1.0 release (2026-12-16)
Decision: `dist/next-up-v0.1.0.zip` is committed (like Step Paste's zip) so it can be uploaded straight after the merge; `dist/next-up/` is not. The build is deterministic. Note: the `scripts/build.mjs` module-order change for `util` and `bulk-ctl` was left out of the "feat(ui)" commit by mistake and is in this commit; without it the build at that one commit would not include those modules. No history rewrite, per the rules. Date: 2026-12-16.

## Found in review (2026-12-16)
Decision: (1) Dates show their year when the day is more than 182 days from today, either way (`Wed Dec 1 2027`); closer days stay short (`Fri Jan 22`). Why: a year-less date more than 14 days past rolls to next year, so `due 12/1` typed on Dec 16 meant Dec 1 next year, but the chip read `due Wed Dec 1`, which looks like this month. (2) The after-apply check ignores `TODAY` in a task's `tagIds`, like the rest of the code. Why: if SP still held the virtual tag on an old task, every tag change on it was reported as "Didn't take" and dropped from the undo record. (3) The page remembers which text the shown preview was built from. If Apply is clicked before the preview caught up with typing, it re-previews, applies nothing and says "The preview was still updating. Check it again." Why: it used to say "SP changed since the preview", which was the wrong reason (it applied nothing either way). Tests for all three. Date: 2026-12-16.
