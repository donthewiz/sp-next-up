import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadAndPlan, planKey } from '../src/bulk-plan.js';
import { applyFresh, applyPlan, loadRecord, RECORD_KEY, buildChanges, assertAllowed } from '../src/bulk-apply.js';
import { world, PASTE, TODAY, snapshot } from './world.js';
import { writesStayInside } from './fake-sp.js';

const PLANNED = ['a', 'a1', 'b', 'c', 'c1', 'e'];
async function shown(api, text = PASTE) {
  const { plan } = await loadAndPlan(api, text, TODAY);
  return planKey(plan);
}
const get = (api, id) => api.tasks.find((t) => t.id === id);

test('applies the brief example: merges tags, pairs the day with a null set time, moves', async () => {
  const api = world();
  const r = await applyFresh(api, { text: PASTE, today: TODAY, shownKey: await shown(api) });
  assert.equal(r.message, 'Changed 4 tasks and 2 steps.');
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.notTaken, []);
  const by = Object.fromEntries(api.log.map((c) => [c.id, c.changes]));
  assert.deepEqual(by.a, { tagIds: ['tA', 'tN', 'tB'], dueDay: '2026-12-18', dueWithTime: null }); // tA kept
  assert.deepEqual(by.a1, { tagIds: ['tN'] });
  assert.deepEqual(by.b, { tagIds: ['tC', 'tB'], deadlineDay: '2027-01-22', deadlineWithTime: null });
  assert.deepEqual(by.c, { tagIds: ['tC', 'tD'], dueDay: null, dueWithTime: null });
  assert.deepEqual(by.c1, { tagIds: ['tN'] });
  assert.deepEqual(by.e, { projectId: 'pO' });
  assert.equal(get(api, 'e1').projectId, 'pO'); // subtask followed
  writesStayInside(api, PLANNED, assert);
  assert.equal(api.log.length, 6);
});

test('the undo record is saved before the first updateTask, and each item is marked after its call', async () => {
  const api = world();
  await applyFresh(api, { text: PASTE, today: TODAY, shownKey: await shown(api) });
  assert.equal(api.events[0].fn, 'persist');
  assert.equal(api.events[0].key, RECORD_KEY);
  const firstUpdate = api.events.findIndex((e) => e.fn === 'updateTask');
  assert.equal(firstUpdate, 1);
  const rec = await loadRecord(api);
  assert.equal(rec.items.length, 6);
  assert.ok(rec.items.every((i) => i.applied));
  assert.deepEqual(rec.items[0].before, { tagIds: ['tA'], dueDay: '2026-12-20', dueWithTime: null });
  assert.deepEqual(rec.items[0].after, { tagIds: ['tA', 'tN', 'tB'], dueDay: '2026-12-18', dueWithTime: null });
  assert.deepEqual(rec.items[5].before, { projectId: 'pH' });
});

test('if saving the record fails, nothing is changed', async () => {
  const api = world();
  const key = await shown(api);
  api.state.failPersist = true;
  await assert.rejects(applyFresh(api, { text: PASTE, today: TODAY, shownKey: key }));
  assert.equal(api.log.length, 0);
});

test('a stale preview applies nothing', async () => {
  const api = world();
  const key = await shown(api);
  get(api, 'a').tagIds.push('tB'); // someone edited in SP after the preview
  const before = snapshot(api);
  const r = await applyFresh(api, { text: PASTE, today: TODAY, shownKey: key });
  assert.equal(r.stale, true);
  assert.equal(api.log.length, 0);
  assert.equal(snapshot(api), before);
  assert.equal(api.store.size, 0);
});

test('a silently failed move is reported as "Didn\'t take" and left out of the undo record', async () => {
  const api = world({ silentMoveFail: true });
  const r = await applyFresh(api, { text: PASTE, today: TODAY, shownKey: await shown(api) });
  assert.deepEqual(r.notTaken, [{ line: 8, fields: ['move'] }]);
  assert.match(r.message, /^Changed 3 tasks and 2 steps\. Didn't take: line 8 \(move\)\.$/);
  const rec = await loadRecord(api);
  assert.equal(rec.items.find((i) => i.id === 'e').applied, false);
  assert.equal(get(api, 'e').projectId, 'pH');
});

test('the Nth call failing does not stop the rest, and is reported by line', async () => {
  const api = world({ failCall: 3 });
  const r = await applyFresh(api, { text: PASTE, today: TODAY, shownKey: await shown(api) });
  assert.equal(api.log.length, 6);
  assert.deepEqual(r.errors, [{ line: 4, message: 'boom' }]);
  assert.match(r.message, /^Changed 3 tasks and 2 steps\. Errors: line 4: boom\.$/);
  assert.equal(get(api, 'e').projectId, 'pO'); // later items still ran
  const rec = await loadRecord(api);
  assert.equal(rec.items.filter((i) => i.applied).length, 5);
  writesStayInside(api, PLANNED, assert);
});

test('a task with a set time is never written for due; tags still apply', async () => {
  const api = world();
  get(api, 'a').dueDay = null;
  get(api, 'a').dueWithTime = 1.8e12;
  const text = 'Project: School\nCheck my spring textbooks | B, due 12/18';
  const r = await applyFresh(api, { text, today: TODAY, shownKey: await shown(api, text) });
  assert.deepEqual(api.log[0].changes, { tagIds: ['tA', 'tB'] });
  assert.equal(r.message, 'Changed 1 task.');
  assert.equal(get(api, 'a').dueWithTime, 1.8e12);
});

test('never TODAY in tagIds, even if the task somehow has it', async () => {
  const api = world();
  get(api, 'u').tagIds = ['TODAY', 'tB'];
  const text = 'Project: School\nUntouched | A';
  await applyFresh(api, { text, today: TODAY, shownKey: await shown(api, text) });
  assert.deepEqual(api.log[0].changes.tagIds, ['tB', 'tA']);
});

test('nothing to apply when the plan is empty', async () => {
  const api = world();
  const text = 'Project: School\nUntouched | B';
  const r = await applyFresh(api, { text, today: TODAY, shownKey: await shown(api, text) });
  assert.equal(r.empty, true);
  assert.equal(api.log.length, 0);
});

test('assertAllowed refuses other fields and a set time', () => {
  assert.throws(() => assertAllowed({ title: 'x' }));
  assert.throws(() => assertAllowed({ parentId: null }));
  assert.throws(() => assertAllowed({ dueWithTime: 5 }));
  assert.throws(() => assertAllowed({ tagIds: ['TODAY'] }));
  assert.doesNotThrow(() => assertAllowed({ tagIds: ['x'], dueDay: '2026-01-01', dueWithTime: null, deadlineWithTime: null, projectId: 'p' }));
  assert.ok(buildChanges);
});

test('found in review: a Today id SP still keeps in tagIds is not reported as tags that did not take', async () => {
  const api = world();
  get(api, 'a').tagIds.push('TODAY'); // old data can still carry the virtual tag
  const update = api.updateTask;
  api.updateTask = async (id, changes, options) => {
    await update(id, changes, options);
    const t = get(api, id);
    if (id === 'a' && !t.tagIds.includes('TODAY')) t.tagIds.push('TODAY');
  };
  const r = await applyFresh(api, { text: PASTE, today: TODAY, shownKey: await shown(api) });
  assert.deepEqual(r.notTaken, []);
  assert.equal(r.message, 'Changed 4 tasks and 2 steps.');
  assert.deepEqual(api.log.find((c) => c.id === 'a').changes.tagIds, ['tA', 'tN', 'tB']);
  writesStayInside(api, PLANNED, assert);
});
