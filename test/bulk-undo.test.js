import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadAndPlan, planKey } from '../src/bulk-plan.js';
import { applyFresh, loadRecord } from '../src/bulk-apply.js';
import { undoLast, undoCount } from '../src/bulk-undo.js';
import { world, PASTE, TODAY, snapshot } from './world.js';
import { writesStayInside } from './fake-sp.js';

const get = (api, id) => api.tasks.find((t) => t.id === id);
async function applied(opts) {
  const api = world(opts);
  const { plan } = await loadAndPlan(api, PASTE, TODAY);
  await applyFresh(api, { text: PASTE, today: TODAY, shownKey: planKey(plan) });
  api.log.length = 0; // from here on only undo's calls are logged
  return api;
}
const PLANNED = ['a', 'a1', 'b', 'c', 'c1', 'e'];

test('full round trip restores every field, and the record is cleared', async () => {
  const api = world();
  const before = snapshot(api);
  const { plan } = await loadAndPlan(api, PASTE, TODAY);
  await applyFresh(api, { text: PASTE, today: TODAY, shownKey: planKey(plan) });
  assert.notEqual(snapshot(api), before);
  assert.equal(await undoCount(api), 6);
  const r = await undoLast(api);
  assert.equal(r.message, 'Undid 6 tasks and steps.');
  assert.equal(r.finished, true);
  assert.equal(snapshot(api), before);
  assert.equal(await loadRecord(api), null);
  assert.equal(await undoCount(api), 0);
  writesStayInside(api, PLANNED, assert);
});

test('a tag removed by hand after the update stays removed; tags added by hand stay', async () => {
  const api = await applied();
  get(api, 'a').tagIds = get(api, 'a').tagIds.filter((id) => id !== 'tB'); // Don removed B by hand
  get(api, 'a').tagIds.push('tD'); // and added D by hand
  get(api, 'b').tagIds = ['tB']; // Don removed C by hand; B was added by the update
  await undoLast(api);
  assert.deepEqual(get(api, 'a').tagIds.sort(), ['tA', 'tD']); // N gone, B stays gone, D kept
  assert.deepEqual(get(api, 'b').tagIds, []); // B (added by the update) removed; C was never touched by it, so it is not put back
});

test('a tag the update removed is not put back twice if it is back already', async () => {
  const api = await applied();
  get(api, 'c').tagIds.push('tN'); // Don put "next action" back by hand
  await undoLast(api);
  assert.deepEqual(get(api, 'c').tagIds.sort(), ['tC', 'tN']);
  assert.equal(get(api, 'c').tagIds.filter((x) => x === 'tN').length, 1);
});

test('a due day changed by hand after the update is left and listed', async () => {
  const api = await applied();
  get(api, 'a').dueDay = '2027-02-02';
  const r = await undoLast(api);
  assert.equal(get(api, 'a').dueDay, '2027-02-02');
  assert.deepEqual(r.leftAsIs, [{ line: 2, fields: ['due'] }]);
  assert.match(r.message, /Changed since, left as is: line 2 \(due\)\./);
  assert.deepEqual(get(api, 'a').tagIds.sort(), ['tA']); // its tags were still undone
  assert.equal(get(api, 'b').deadlineDay, '2027-01-20');
});

test('a task given a set time since is left alone', async () => {
  const api = await applied();
  get(api, 'a').dueDay = null;
  get(api, 'a').dueWithTime = 1.8e12;
  const r = await undoLast(api);
  assert.equal(get(api, 'a').dueWithTime, 1.8e12);
  assert.deepEqual(r.leftAsIs, [{ line: 2, fields: ['due'] }]);
});

test('a project changed by hand after the update is left and listed', async () => {
  const api = await applied();
  get(api, 'e').projectId = 'pS';
  const r = await undoLast(api);
  assert.equal(get(api, 'e').projectId, 'pS');
  assert.deepEqual(r.leftAsIs, [{ line: 8, fields: ['move'] }]);
});

test('a deleted task is skipped and listed; the rest is undone', async () => {
  const api = await applied();
  api.tasks.splice(api.tasks.findIndex((t) => t.id === 'b'), 1);
  const r = await undoLast(api);
  assert.deepEqual(r.missing, [4]);
  assert.match(r.message, /No longer in SP, skipped: line 4\./);
  assert.equal(get(api, 'a').dueDay, '2026-12-20');
  writesStayInside(api, PLANNED, assert);
});

test('a deleted tag is not put back (it would make updateTask throw); it is listed', async () => {
  const api = await applied();
  api.tags.splice(api.tags.findIndex((t) => t.id === 'tN'), 1);
  get(api, 'c').tagIds = get(api, 'c').tagIds.filter((id) => id !== 'tN');
  const r = await undoLast(api);
  assert.deepEqual(r.errors, []);
  assert.ok(r.leftAsIs.some((l) => l.line === 6 && l.fields.includes('tags')));
});

test('items that did not take are not undone; items that never applied are ignored', async () => {
  const api = world({ silentMoveFail: true });
  const { plan } = await loadAndPlan(api, PASTE, TODAY);
  await applyFresh(api, { text: PASTE, today: TODAY, shownKey: planKey(plan) });
  api.log.length = 0;
  assert.equal(await undoCount(api), 5);
  await undoLast(api);
  assert.ok(!api.log.some((c) => c.id === 'e'));
});

test('an error on one task does not stop the others, and the record stays for a second try', async () => {
  const api = await applied({ failCall: 2 });
  api.state.failCall = 2;
  const r = await undoLast(api);
  assert.equal(r.errors.length, 1);
  assert.equal(r.finished, false);
  assert.equal(await undoCount(api), 1);
  api.state.failCall = null;
  const r2 = await undoLast(api);
  assert.equal(r2.finished, true);
  assert.equal(await undoCount(api), 0);
});

test('nothing to undo', async () => {
  const api = world();
  assert.equal((await undoLast(api)).message, 'Nothing to undo.');
  assert.equal(api.log.length, 0);
});

test('the record survives closing the plugin: a new reader sees it in the store', async () => {
  const api = await applied();
  const raw = api.store.get('last-update');
  assert.equal(typeof raw, 'string');
  assert.equal(JSON.parse(raw).items.length, 6);
});
