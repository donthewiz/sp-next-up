// Undo the last update, without clobbering anything changed since.
import { loadRecord, saveRecord, clearRecord, assertAllowed } from './bulk-apply.js';

const TODAY_TAG_ID = 'TODAY';
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const sameDay = (a, b) => (a || null) === (b || null);

// How many tasks and steps the last update changed (0 when there is nothing to undo).
export async function undoCount(api) {
  const rec = await loadRecord(api);
  return rec ? rec.items.filter((i) => i.applied).length : 0;
}

// Works out what to send for one record item, given the task now. Returns { changes, left }.
function restoreOne(r, task, tagIds, projectIds) {
  const changes = {};
  const left = [];
  const { before, after } = r;
  if (after.tagIds) {
    const cur = (task.tagIds || []).filter((id) => id !== TODAY_TAG_ID);
    const added = after.tagIds.filter((id) => !before.tagIds.includes(id));
    const removed = before.tagIds.filter((id) => !after.tagIds.includes(id));
    const next = cur.filter((id) => !added.includes(id));
    let blocked = false;
    for (const id of removed) {
      if (next.includes(id)) continue;
      if (tagIds.has(id)) next.push(id); else blocked = true;
    }
    if (blocked) left.push('tags');
    const setEq = (x, y) => x.length === y.length && x.every((id) => y.includes(id));
    if (!setEq(next, cur)) changes.tagIds = setEq(next, before.tagIds) ? [...before.tagIds] : next; // keep the old order when it is back to as it was
  }
  for (const [group, day, time] of [['due', 'dueDay', 'dueWithTime'], ['deadline', 'deadlineDay', 'deadlineWithTime']]) {
    if (!(day in after)) continue;
    const nowOk = sameDay(task[day], after[day]) && !task[time];
    const back = sameDay(task[day], before[day]) && !task[time] && !before[time];
    if (back) continue; // already as it was
    if (!nowOk || before[time]) { left.push(group); continue; } // changed since (or a set time the plugin never writes)
    changes[day] = before[day] || null;
    changes[time] = null;
  }
  if ('projectId' in after) {
    if (task.projectId === before.projectId) { /* already as it was */ }
    else if (task.projectId !== after.projectId || !projectIds.has(before.projectId)) left.push('move');
    else changes.projectId = before.projectId;
  }
  return { changes, left };
}

// undoLast(api) -> { undone, leftAsIs: [{ line, fields }], missing: [line], errors: [{ line, message }], finished, message }
export async function undoLast(api) {
  const rec = await loadRecord(api);
  const items = rec ? rec.items.filter((i) => i.applied) : [];
  if (!items.length) return { undone: 0, leftAsIs: [], missing: [], errors: [], finished: true, message: 'Nothing to undo.' };
  const [tasks, tags, projects] = await Promise.all([api.getTasks(), api.getAllTags(), api.getAllProjects()]);
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const tagIds = new Set(tags.map((t) => t.id));
  const projectIds = new Set(projects.map((p) => p.id));
  const leftAsIs = [];
  const missing = [];
  const errors = [];
  const sent = [];
  let undone = 0;
  for (const r of items) {
    const task = byId.get(r.id);
    if (!task) { missing.push(r.line); r.applied = false; continue; }
    const { changes, left } = restoreOne(r, task, tagIds, projectIds);
    if (Object.keys(changes).length) {
      try {
        assertAllowed(changes);
        await api.updateTask(r.id, changes, { isIgnoreShortSyntax: true });
        undone++;
        sent.push({ r, changes });
      } catch (e) {
        errors.push({ line: r.line, message: e && e.message ? e.message : String(e) });
        continue; // stays applied, so a second undo can try again
      }
    }
    if (left.length) leftAsIs.push({ line: r.line, fields: left });
    r.applied = false;
  }
  // A move SP did not keep is reported, not trusted.
  if (sent.some((s) => 'projectId' in s.changes)) {
    const fresh = new Map((await api.getTasks()).map((t) => [t.id, t]));
    for (const { r, changes } of sent) {
      if ('projectId' in changes && (fresh.get(r.id) || {}).projectId !== changes.projectId) {
        undone--;
        leftAsIs.push({ line: r.line, fields: ['move (SP did not move it)'] });
      }
    }
  }
  const finished = errors.length === 0;
  try { if (finished) await clearRecord(api); else await saveRecord(api, rec); } catch (e) { /* the page still shows the result */ }

  const msg = [`Undid ${plural(undone, 'task or step', 'tasks and steps')}.`];
  if (leftAsIs.length) msg.push(`Changed since, left as is: ${leftAsIs.map((l) => `line ${l.line} (${l.fields.join(', ')})`).join(', ')}.`);
  if (missing.length) msg.push(`No longer in SP, skipped: ${missing.map((n) => `line ${n}`).join(', ')}.`);
  if (errors.length) msg.push(`Errors: ${errors.map((e) => `line ${e.line}: ${e.message}`).join('; ')}.`);
  return { undone, leftAsIs, missing, errors, finished, message: msg.join(' ') };
}
