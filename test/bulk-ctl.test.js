import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBulkController } from '../src/bulk-ctl.js';
import { itemChips } from '../src/bulk-ui.js';
import { world, PASTE, TODAY } from './world.js';
import { writesStayInside } from './fake-sp.js';

function setup(opts) {
  const api = world(opts);
  const timers = [];
  const asked = [];
  let answer = true;
  const ctl = createBulkController({
    api, today: () => TODAY,
    schedule: (fn) => { const t = { fn, live: true }; timers.push(t); return () => { t.live = false; }; },
    confirm: async (m) => { asked.push(m); return answer; },
  });
  const flush = async () => { for (const t of timers.splice(0)) if (t.live) await t.fn(); };
  return { api, ctl, flush, asked, setAnswer: (v) => { answer = v; } };
}

test('typing debounces: only the last text is previewed', async () => {
  const { ctl, flush, api } = setup();
  await ctl.init();
  const before = api.calls.getTasks;
  ctl.setText('Project: School');
  ctl.setText(PASTE);
  await flush();
  assert.equal(api.calls.getTasks - before, 1);
  assert.equal(ctl.state.summary, 'Will change 4 tasks and 2 steps.');
  assert.equal(ctl.applyLabel(), 'Apply 6 changes');
  assert.equal(ctl.canApply(), true);
});

test('Apply is off with no change; empty text has no summary', async () => {
  const { ctl, flush } = setup();
  await ctl.init();
  assert.equal(ctl.canApply(), false);
  assert.equal(ctl.state.summary, '');
  ctl.setText('Project: School\nUntouched | B');
  await flush();
  assert.equal(ctl.canApply(), false);
  assert.equal(ctl.state.summary, 'Nothing to change. 1 line skipped.');
});

test('apply, then undo with the inline confirm', async () => {
  const { ctl, flush, api, asked, setAnswer } = setup();
  await ctl.init();
  ctl.setText(PASTE);
  await flush();
  await ctl.apply();
  assert.equal(ctl.state.notice, 'Changed 4 tasks and 2 steps.');
  assert.equal(ctl.state.noticeWarn, false);
  assert.equal(ctl.state.undoN, 6);
  assert.equal(api.calls.snack.length, 1);
  assert.equal(ctl.state.plan.items.length, 0); // preview now shows everything as already done
  setAnswer(false);
  await ctl.undo();
  assert.deepEqual(asked, ['Undo the changes to 6 tasks and steps?']);
  assert.equal(ctl.state.undoN, 6); // declined: nothing happened
  setAnswer(true);
  await ctl.undo();
  assert.equal(ctl.state.notice, 'Undid 6 tasks and steps.');
  assert.equal(ctl.state.undoN, 0);
  assert.equal(ctl.canUndo(), false);
  assert.equal(ctl.state.plan.items.length, 6); // the paste would apply again
  writesStayInside(api, ['a', 'a1', 'b', 'c', 'c1', 'e'], assert);
});

test('stale preview: shows the new preview with the notice and applies nothing', async () => {
  const { ctl, flush, api } = setup();
  await ctl.init();
  ctl.setText(PASTE);
  await flush();
  api.tasks.find((t) => t.id === 'e').projectId = 'pO'; // changed in SP behind the page
  await ctl.apply();
  assert.equal(ctl.state.notice, 'SP changed since the preview. Check it again.');
  assert.equal(api.log.length, 0);
  assert.equal(ctl.state.plan.items.length, 5);
  assert.equal(ctl.applyLabel(), 'Apply 5 changes');
  await ctl.apply(); // second click applies the checked preview
  assert.equal(ctl.state.notice, 'Changed 3 tasks and 2 steps.');
});

test('a failed move shows as a warning notice', async () => {
  const { ctl, flush } = setup({ silentMoveFail: true });
  await ctl.init();
  ctl.setText(PASTE);
  await flush();
  await ctl.apply();
  assert.match(ctl.state.notice, /Didn't take: line 8 \(move\)/);
  assert.equal(ctl.state.noticeWarn, true);
});

test('chips read plainly', () => {
  const item = {
    tagAdd: [{ title: 'next action' }], tagRemove: [{ title: 'D' }],
    due: { from: null, to: '2026-12-18' }, deadline: { from: '2027-01-20', to: '2027-01-22' },
    move: { from: { title: 'Household' }, to: { title: 'Someday' } }, already: ['+B'],
  };
  assert.deepEqual(itemChips(item, TODAY).map((c) => c.text), [
    '+next action', '−D', 'due Fri Dec 18 (was none)', 'deadline Fri Jan 22 (was Wed Jan 20)',
    'move: Household → Someday', 'already: +B',
  ]);
});

test('found in review: Apply clicked before the preview caught up re-previews and applies nothing', async () => {
  const { ctl, flush, api } = setup();
  await ctl.init();
  ctl.setText('Project: School\nUntouched | A');
  await flush();
  assert.equal(ctl.canApply(), true);
  ctl.setText(PASTE); // typed more; the debounce has not run yet
  await ctl.apply();
  assert.equal(api.log.length, 0);
  assert.equal(ctl.state.notice, 'The preview was still updating. Check it again.');
  assert.equal(ctl.state.noticeWarn, true);
  assert.equal(ctl.state.summary, 'Will change 4 tasks and 2 steps.');
  await ctl.apply(); // now the preview matches the text
  assert.equal(ctl.state.notice, 'Changed 4 tasks and 2 steps.');
});
