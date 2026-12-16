import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../src/bulk-parse.js';
import { buildPlan, summarize, planKey } from '../src/bulk-plan.js';

const TODAY = '2026-12-16';
const projects = [
  { id: 'pS', title: 'School' }, { id: 'pH', title: 'Household' }, { id: 'pO', title: 'Someday' },
  { id: 'pD1', title: 'Dup' }, { id: 'pD2', title: 'dup' },
];
const tags = [
  { id: 'TODAY', title: 'Today' }, { id: 'tN', title: 'next action' }, { id: 'tA', title: 'A' }, { id: 'tB', title: 'B' },
  { id: 'tC', title: 'C' }, { id: 'tD', title: 'D' }, { id: 'tP', title: 'In progress' },
];
const t = (o) => ({ isDone: false, parentId: null, subTaskIds: [], tagIds: [], dueDay: null, dueWithTime: null, deadlineDay: null, deadlineWithTime: null, ...o });
const base = () => [
  t({ id: 'a', title: 'Check my spring textbooks', projectId: 'pS', subTaskIds: ['a1', 'a2'], tagIds: ['tA'], dueDay: '2026-12-20' }),
  t({ id: 'a1', title: 'Open the bookstore site and sign in', projectId: 'pS', parentId: 'a' }),
  t({ id: 'a2', title: 'Same step', projectId: 'pS', parentId: 'a' }),
  t({ id: 'b', title: 'Decide: keep or drop the math class', projectId: 'pS', deadlineDay: '2027-01-20', tagIds: ['tC'] }),
  t({ id: 'c', title: 'Fix the door knob', projectId: 'pH', tagIds: ['tN', 'tC'], subTaskIds: ['c1'] }),
  t({ id: 'c1', title: 'Buy the new latch', projectId: 'pH', parentId: 'c' }),
  t({ id: 'd', title: 'Other parent', projectId: 'pS', subTaskIds: ['d1'] }),
  t({ id: 'd1', title: 'Same step', projectId: 'pS', parentId: 'd' }),
  t({ id: 'e', title: 'Old printer cleanup', projectId: 'pH' }),
  t({ id: 'x1', title: 'Twin', projectId: 'pH' }), t({ id: 'x2', title: 'Twin', projectId: 'pH' }),
  t({ id: 'f', title: 'Finished thing', projectId: 'pH', isDone: true }),
  t({ id: 'g', title: 'Timed', projectId: 'pH', dueWithTime: 1e12, deadlineWithTime: 1e12 }),
];
const plan = (text, tasks = base()) => buildPlan({ lines: parse(text, { today: TODAY }).lines, tasks, projects, tags });
const skippedOf = (p, n) => (p.skipped.find((s) => s.line === n) || {}).reason;

test('the brief example plans four items and skips nothing', () => {
  const p = plan(`Project: School
Check my spring textbooks | next action, B, due 12/18
  Open the bookstore site and sign in | next action
Decide: keep or drop the math class | B, deadline 1/22
Project: Household
# Fix the door knob | -next action, D, due none
1. Buy the new latch | next action
Old printer cleanup | move: Someday`);
  assert.deepEqual(p.skipped, []);
  assert.equal(p.items.length, 6);
  const [a, a1, b, c, c1, e] = p.items;
  assert.deepEqual(a.path, ['School', 'Check my spring textbooks']);
  assert.deepEqual(a.tagAdd.map((x) => x.id), ['tN', 'tB']);
  assert.deepEqual(a.due, { from: '2026-12-20', to: '2026-12-18' });
  assert.deepEqual(a1.path, ['School', 'Check my spring textbooks', 'Open the bookstore site and sign in']);
  assert.equal(a1.isStep, true);
  assert.deepEqual(b.deadline, { from: '2027-01-20', to: '2027-01-22' });
  assert.deepEqual(c.tagRemove.map((x) => x.id), ['tN']);
  assert.deepEqual(c.due, undefined); // door knob has no due day, `due none` is already true
  assert.deepEqual(c.already, ['due']);
  assert.equal(c1.line, 7);
  assert.deepEqual(e.move, { from: { id: 'pH', title: 'Household' }, to: { id: 'pO', title: 'Someday' } });
  assert.equal(summarize(p), 'Will change 4 tasks and 2 steps.');
});

test('titles match after trim, collapse and case', () => {
  const p = plan('Project: household\n  FIX   the DOOR knob  | D'.replace('\n  ', '\n'));
  assert.equal(p.items[0].id, 'c');
});

test('every skip reason', () => {
  const p = plan(`Project: Nowhere
A | B
Project: Dup
A | B
Project: Household
Fix the door knob | Bx
Absent | B
Twin | B
Finished thing | B
Fix the door knob | move: Nope
Old printer cleanup | move: dup
Fix the door knob | B
  Buy the new latch | move: Someday
Fix the door knob | B
Timed | due 12/20`);
  const r = (n) => skippedOf(p, n);
  assert.equal(r(2), "No project 'Nowhere'");
  assert.equal(r(4), "Two projects named 'Dup'");
  assert.equal(r(6), "No tag 'Bx'");
  assert.equal(r(7), "'Absent' isn't in Household");
  assert.equal(r(8), "2 tasks named 'Twin' in Household");
  assert.equal(r(9), "'Finished thing' is done");
  assert.equal(r(10), "No project 'Nope'");
  assert.equal(r(11), "Two projects named 'dup'");
  assert.equal(r(12), undefined);
  assert.equal(r(13), "Steps can't be moved; move the task");
  assert.equal(r(14), 'Listed twice: line 12 is used');
  assert.equal(r(15), "'Timed' has a set time; change it in SP");
  assert.equal(p.items.length, 1);
});

test('structure errors and step skips follow their task line', () => {
  const p = plan('Orphan | B\nProject: Household\n  step | B\nAbsent | B\n  Buy the new latch | B\nFix the door knob | B\n  No such step | B');
  assert.equal(skippedOf(p, 1), 'Add a Project: line above this');
  assert.equal(skippedOf(p, 3), 'Add a task line above this');
  assert.equal(skippedOf(p, 5), 'Its task line (line 4) was skipped');
  assert.equal(skippedOf(p, 7), "'No such step' isn't a step of 'Fix the door knob'");
  assert.deepEqual(p.items.map((i) => i.line), [6]);
});

test('"already" is not counted; nothing left is skipped', () => {
  const p = plan('Project: School\nCheck my spring textbooks | A, due 12/20, move: School\nDecide: keep or drop the math class | -B, C, deadline 1/20');
  assert.equal(p.items.length, 0);
  assert.equal(skippedOf(p, 2), 'nothing to change');
  assert.equal(skippedOf(p, 3), 'nothing to change');
  assert.equal(summarize(p), 'Nothing to change. 2 lines skipped.');
  const q = plan('Project: School\nCheck my spring textbooks | A, B');
  assert.deepEqual(q.items[0].already, ['+A']);
  assert.deepEqual(q.items[0].tagAdd.map((x) => x.title), ['B']);
  assert.equal(summarize(q), 'Will change 1 task.');
});

test('a step matches only under its own parent; a same-titled step elsewhere is never hit', () => {
  const p = plan('Project: School\nCheck my spring textbooks\n  Same step | B\nOther parent\n  Same step | C');
  assert.deepEqual(p.items.map((i) => i.id), ['a2', 'd1']);
});

test('a no-pipe line anchors silently, but a missing anchor with changing steps is reported', () => {
  const p = plan('Project: School\nCheck my spring textbooks\n  Open the bookstore site and sign in | B\nNot there\nNo steps either');
  assert.deepEqual(p.skipped, []);
  const q = plan('Project: School\nNot there\n  Open the bookstore site and sign in | B');
  assert.equal(skippedOf(q, 2), "'Not there' isn't in School");
  assert.equal(skippedOf(q, 3), 'Its task line (line 2) was skipped');
});

test('done tasks and done steps are never matched', () => {
  const tasks = base();
  tasks.find((x) => x.id === 'a1').isDone = true;
  const p = plan('Project: School\nCheck my spring textbooks\n  Open the bookstore site and sign in | B', tasks);
  assert.equal(skippedOf(p, 3), "'Open the bookstore site and sign in' is done");
  const tasks2 = base();
  tasks2.find((x) => x.id === 'x1').isDone = true;
  assert.equal(plan('Project: Household\nTwin | B', tasks2).items[0].id, 'x2'); // one open twin is unambiguous
});

test('set time blocks due only; other changes still apply, with a warning', () => {
  const p = plan('Project: Household\nTimed | B, due 12/20, deadline 12/21');
  assert.equal(p.items.length, 1);
  assert.equal(p.items[0].due, undefined);
  assert.equal(p.items[0].deadline, undefined);
  assert.equal(p.items[0].warnings.length, 2);
  assert.equal(skippedOf(plan('Project: Household\nTimed | due 12/20'), 2), "'Timed' has a set time; change it in SP");
  const tasks = base();
  tasks.find((x) => x.id === 'g').deadlineWithTime = null;
  const q = plan('Project: Household\nTimed | B, due 12/20, deadline 12/21', tasks);
  assert.equal(q.items[0].due, undefined);
  assert.deepEqual(q.items[0].deadline, { from: null, to: '2026-12-21' });
  assert.match(q.items[0].warnings[0], /has a set time/);
});

test('parse warnings reach the item', () => {
  const p = plan('Project: Household\nFix the door knob | due 12/10');
  assert.match(p.items[0].warnings[0], /in the past/);
});

test('a move shows from/to; a step line keeps the project of its parent in the path', () => {
  const p = plan('Project: Household\nFix the door knob\n  Buy the new latch | B');
  assert.deepEqual(p.items[0].path, ['Household', 'Fix the door knob', 'Buy the new latch']);
});

test('planKey is stable and sees a change in SP', () => {
  const text = 'Project: School\nCheck my spring textbooks | B';
  assert.equal(planKey(plan(text)), planKey(plan(text)));
  const tasks = base();
  tasks.find((x) => x.id === 'a').tagIds.push('tB');
  assert.notEqual(planKey(plan(text)), planKey(plan(text, tasks)));
});
