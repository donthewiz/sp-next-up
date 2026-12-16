// Apply a plan: save the undo record, one updateTask per item, then check what SP kept.
import { loadAndPlan, planKey } from './bulk-plan.js';

export const RECORD_KEY = 'last-update';
const TODAY_TAG_ID = 'TODAY';
const FIELDS = { tags: ['tagIds'], due: ['dueDay', 'dueWithTime'], deadline: ['deadlineDay', 'deadlineWithTime'], move: ['projectId'] };
const ALLOWED = ['tagIds', 'dueDay', 'dueWithTime', 'deadlineDay', 'deadlineWithTime', 'projectId'];
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// The last line of defence: nothing but the allowed fields goes to updateTask, and set-times only as null.
export function assertAllowed(changes) {
  for (const [k, v] of Object.entries(changes)) {
    if (!ALLOWED.includes(k)) throw new Error(`field not allowed: ${k}`);
    if ((k === 'dueWithTime' || k === 'deadlineWithTime') && v !== null) throw new Error(`${k} may only be set to null`);
    if (k === 'tagIds' && v.includes(TODAY_TAG_ID)) throw new Error('Today is not a tag');
  }
}

// For one plan item and the task as it is now: what to send, and what the undo record keeps.
export function buildChanges(item, task) {
  const changes = {};
  const before = {};
  const after = {};
  if (item.tagAdd.length || item.tagRemove.length) {
    const now = (task.tagIds || []).filter((id) => id !== TODAY_TAG_ID);
    const drop = new Set(item.tagRemove.map((t) => t.id));
    const next = now.filter((id) => !drop.has(id));
    for (const t of item.tagAdd) if (!next.includes(t.id)) next.push(t.id);
    changes.tagIds = next;
    before.tagIds = now;
    after.tagIds = next;
  }
  for (const [key, day, time] of [['due', 'dueDay', 'dueWithTime'], ['deadline', 'deadlineDay', 'deadlineWithTime']]) {
    if (!item[key]) continue;
    changes[day] = item[key].to;
    changes[time] = null;
    before[day] = task[day] || null;
    before[time] = task[time] || null;
    after[day] = item[key].to;
    after[time] = null;
  }
  if (item.move) {
    changes.projectId = item.move.to.id;
    before.projectId = task.projectId;
    after.projectId = item.move.to.id;
  }
  return { changes, before, after };
}

export const saveRecord = (api, record) => api.persistDataSynced(JSON.stringify(record), RECORD_KEY);
export const clearRecord = (api) => api.persistDataSynced('null', RECORD_KEY);

export async function loadRecord(api) {
  try {
    const raw = await api.loadSyncedData(RECORD_KEY);
    const rec = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return rec && Array.isArray(rec.items) ? rec : null;
  } catch (e) {
    return null;
  }
}

// Which field groups of `item` are not what we sent, in `task` (null = task gone).
function notTaken(item, task) {
  const out = [];
  const a = item.after;
  if (!task) return Object.keys(FIELDS).filter((g) => FIELDS[g].some((f) => f in a));
  if (a.tagIds) {
    const have = task.tagIds || [];
    const want = a.tagIds;
    const ok = have.length === want.length && want.every((id) => have.includes(id));
    if (!ok) out.push('tags');
  }
  if ('dueDay' in a && !((task.dueDay || null) === a.dueDay && !task.dueWithTime)) out.push('due');
  if ('deadlineDay' in a && !((task.deadlineDay || null) === a.deadlineDay && !task.deadlineWithTime)) out.push('deadline');
  if ('projectId' in a && task.projectId !== a.projectId) out.push('move');
  return out;
}

// applyPlan(api, plan, tasks) -> { changedTasks, changedSteps, notTaken, errors, message }
// `tasks` is the getTasks() read the plan was just checked against.
export async function applyPlan(api, plan, tasks) {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const built = plan.items.map((item) => ({ item, ...buildChanges(item, byId.get(item.id)) }));
  const record = {
    items: built.map(({ item, before, after }) => ({ id: item.id, line: item.line, path: item.path, isStep: item.isStep, before, after, applied: false })),
  };
  await saveRecord(api, record); // first: if this fails nothing has changed
  const errors = [];
  for (let i = 0; i < built.length; i++) {
    const { item, changes } = built[i];
    try {
      assertAllowed(changes);
      await api.updateTask(item.id, changes, { isIgnoreShortSyntax: true });
      record.items[i].applied = true;
    } catch (e) {
      errors.push({ line: item.line, message: e && e.message ? e.message : String(e) });
    }
    try { await saveRecord(api, record); } catch (e) { errors.push({ line: item.line, message: "couldn't save the undo record" }); }
  }

  // After-check: what did SP keep?
  const fresh = new Map((await api.getTasks()).map((t) => [t.id, t]));
  const missed = [];
  let changedTasks = 0;
  let changedSteps = 0;
  for (const r of record.items) {
    if (!r.applied) continue;
    const bad = notTaken(r, fresh.get(r.id));
    if (bad.length) {
      missed.push({ line: r.line, fields: bad });
      for (const g of bad) for (const f of FIELDS[g]) { delete r.before[f]; delete r.after[f]; }
      if (!Object.keys(r.after).length) r.applied = false;
    }
    if (r.applied) { if (r.isStep) changedSteps++; else changedTasks++; }
  }
  if (missed.length) { try { await saveRecord(api, record); } catch (e) { /* the record from the last step stays */ } }

  const parts = [];
  if (changedTasks) parts.push(plural(changedTasks, 'task', 'tasks'));
  if (changedSteps) parts.push(plural(changedSteps, 'step', 'steps'));
  const msg = [parts.length ? `Changed ${parts.join(' and ')}.` : 'Changed nothing.'];
  if (missed.length) msg.push(`Didn't take: ${missed.map((m) => `line ${m.line} (${m.fields.join(', ')})`).join(', ')}.`);
  if (errors.length) msg.push(`Errors: ${errors.map((e) => `line ${e.line}: ${e.message}`).join('; ')}.`);
  return { changedTasks, changedSteps, notTaken: missed, errors, message: msg.join(' ') };
}

// Re-plans from SP as it is now. If that is not the plan the user saw (`shownKey`), nothing is applied.
export async function applyFresh(api, { text, today, shownKey }) {
  const { plan, tasks } = await loadAndPlan(api, text, today);
  if (planKey(plan) !== shownKey) return { stale: true, plan };
  if (!plan.items.length) return { stale: false, empty: true, plan };
  return { stale: false, plan, ...(await applyPlan(api, plan, tasks)) };
}
