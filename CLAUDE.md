# Standing rules for this repo

- Work on a branch, never `main`. No merge unless Don asks (then "Rebase and merge"). No history rewrites, no force-push.
- One commit per planned step, each green (tests pass). Push after every commit.
- Test output: show failures only.
- Decide small things yourself and record them in `DECISIONS.md` (one heading each: decision, why, date). Stop only for the "Stop and ask" items: anything needing `addTask`, `deleteTask` or another permission; any `updateTask` field outside the list below; changing the paste format beyond what is written in README.md.
- Don't add work that isn't asked for. Run a real check before saying done.
- Keep the repo clean: no personal names, addresses, account numbers or private file paths in code, tests or docs. Use made-up examples.
- Never in the plugin: network calls, `fetch`/`XMLHttpRequest`/`WebSocket`/`eval`/`new Function`, external URLs or fonts, `innerHTML` with pasted text. Never `addTask` or `deleteTask`. `updateTask` only on task IDs shown in the preview the user applied (or recorded by that apply, for undo), and only with the fields `tagIds`, `dueDay`, `dueWithTime` (null only), `deadlineDay`, `deadlineWithTime` (null only), `projectId`.
- Permissions are exactly: `getAllProjects`, `getAllTags`, `getTasks`, `updateTask`, `showSnack`, `persistDataSynced`, `loadSyncedData`.
- Zero runtime dependencies; build and tests use only Node's standard library (`node --test`, no installs).
- Keep modules small and named by feature (`bulk-parse`, `bulk-plan`, ...); later features get their own modules in the same plugin.
