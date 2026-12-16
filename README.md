# Next Up

A [Super Productivity](https://super-productivity.com) plugin (SP v20.0.0 or later) that changes many **existing** tasks and steps at once. Paste lines, check the preview, apply, and undo if needed.

Version 0.1.0 has one feature: bulk update paste (tags, due dates, deadlines, project moves).

It makes no network calls and never creates or deletes tasks. It only changes tags, due day, deadline day and project, on the tasks you saw in the preview.

## Install

1. Build or download `dist/next-up-v0.1.0.zip` (`npm run build` makes it; Node only, no installs).
2. In SP: Settings → Plugins → upload the zip.
3. Open **Next Up** from SP's plugin menu.

## Paste format

```
Project: School
Check my spring textbooks | next action, B, due 12/18
  Open the bookstore site and sign in | next action
Decide: keep or drop the math class | B, deadline 1/22
Project: Household
# Fix the door knob | -next action, D, due none
1. Buy the new latch | next action
Old printer cleanup | move: Someday
```

- `Project: <title>` sets the project for the lines under it, until the next `Project:` line. A task line before any `Project:` line is skipped.
- **Task line**: an unindented line. A leading `# ` is dropped. It must match a not-done, top-level task in that project.
- **Step line**: an indented line (2+ spaces or a tab) or a line starting with `1. `, `- ` or `* `. It belongs to the task line above and must match a not-done step of that task.
- `Title | changes`. A line without `|` changes nothing; it only anchors the step lines under it. Blank lines and code-fence lines are ignored.
- Titles match ignoring case and extra spaces.
- Changes are separated by commas, in any order:
  - `due <date>` or `deadline <date>`: `M/D`, `M/D/YY`, `M/D/YYYY`, `today`, `tomorrow`, or `none` to clear. A date without a year that is up to 14 days past stays this year (with an "in the past" warning); an older one means next year.
  - `move: <project title>` moves a task (and its steps) to another project. Steps can't be moved.
  - anything else is a tag to add (`B`, `next action`); a leading `-` removes it (`-next action`). Today is not a tag: write `due today`.

Examples (today = 2026-12-16): `Pay the water bill | due 12/20` sets 2026-12-20. `X | deadline 1/5` sets 2027-01-05. `X | due 2/30` is an error ("not a date").

## Preview and apply

The preview updates as you type. Each row shows the task path, the line number and what changes (`+next action`, `−D`, `due Fri Dec 18 (was none)`, `move: Household → Someday`). Lines that can't be used are listed under **Skipped** with the reason: unknown project or tag, no match, two matches, done task, listed twice, and so on. A change that is already true is shown as "already" and isn't counted. A task with a set time (due or deadline) keeps its time; change it in SP.

**Apply** re-reads SP first. If anything changed since the preview you see the new preview and nothing is applied. After applying, the page checks what SP kept and lists anything that "didn't take".

## Undo

**Undo last update** (with a confirm bar) reverses the latest update; only the latest is kept, and it survives closing the plugin. Undo doesn't clobber later edits: tags it added are removed only if still there, tags it removed are put back only if still missing, and a due day, deadline or project goes back only if it is still what the update set. Anything changed since is left alone and listed. Tasks that no longer exist are skipped and listed.

## Develop

```bash
npm test        # node --test, failures only
npm run build   # dist/next-up/ and dist/next-up-v0.1.0.zip
```

See `CLAUDE.md` for the rules and `DECISIONS.md` for the choices made.

## License

MIT
