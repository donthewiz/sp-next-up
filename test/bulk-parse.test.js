import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../src/bulk-parse.js';
import { parseDateWord, formatDay, localToday } from '../src/dates.js';

const TODAY = '2026-12-16';
const p = (text) => parse(text, { today: TODAY }).lines;
const one = (text) => p(text)[0];
const task = (rest) => one(`Project: P\n${rest}`);

test('the brief example: projects, tasks, steps, markers', () => {
  const lines = p(`Project: School
Check my spring textbooks | next action, B, due 12/18
  Open the bookstore site and sign in | next action
Decide: keep or drop the math class | B, deadline 1/22
Project: Household
# Fix the door knob | -next action, D, due none
1. Buy the new latch | next action
Old printer cleanup | move: Someday`);
  assert.equal(lines.length, 6);
  const [a, b, c, d, e, f] = lines;
  assert.deepEqual([a.kind, a.title, a.project, a.n], ['task', 'Check my spring textbooks', 'School', 2]);
  assert.deepEqual(a.changes, { tagsAdd: ['next action', 'B'], tagsRemove: [], due: { day: '2026-12-18' } });
  assert.deepEqual([b.kind, b.title, b.parentN], ['step', 'Open the bookstore site and sign in', 2]);
  assert.deepEqual(c.changes.deadline, { day: '2027-01-22' });
  assert.equal(c.title, 'Decide: keep or drop the math class');
  assert.deepEqual([d.kind, d.title, d.project], ['task', 'Fix the door knob', 'Household']);
  assert.deepEqual(d.changes, { tagsAdd: ['D'], tagsRemove: ['next action'], due: { day: null } });
  assert.deepEqual([e.kind, e.title, e.parentN], ['step', 'Buy the new latch', d.n]);
  assert.equal(f.changes.move, 'Someday');
  assert.ok(lines.every((l) => l.errors.length === 0));
});

test('date examples', () => {
  assert.deepEqual(task('Pay the water bill | due 12/20').changes.due, { day: '2026-12-20' });
  assert.deepEqual(task('X | deadline 1/5').changes.deadline, { day: '2027-01-05' });
  const past = task('X | due 12/10');
  assert.deepEqual(past.changes.due, { day: '2026-12-10' });
  assert.match(past.warnings[0], /in the past/);
  assert.match(task('X | due 2/30').errors[0], /not a date/);
  assert.equal(task('X | Today').errors[0], "Today isn't a tag here: write due today");
  assert.equal(task('X | -today').errors[0], "Today isn't a tag here: write due today");
  assert.equal(task('X | due').errors[0], 'due needs a date');
  assert.equal(task('X | deadline').errors[0], 'deadline needs a date');
});

test('date words and forms', () => {
  assert.deepEqual(parseDateWord('today', TODAY), { day: TODAY, past: false });
  assert.deepEqual(parseDateWord('Tomorrow', TODAY), { day: '2026-12-17', past: false });
  assert.deepEqual(parseDateWord('none', TODAY), { day: null });
  assert.equal(parseDateWord('3/4/27', TODAY).day, '2027-03-04');
  assert.equal(parseDateWord('3/4/2028', TODAY).day, '2028-03-04');
  assert.equal(parseDateWord('12/2', TODAY).day, '2026-12-02'); // 14 days back stays this year
  assert.equal(parseDateWord('12/1', TODAY).day, '2027-12-01'); // 15 days back rolls over
  assert.equal(parseDateWord('12/1/2026', TODAY).past, true);   // an explicit year never rolls
  assert.ok(parseDateWord('soon', TODAY).error);
  assert.ok(parseDateWord('13/1', TODAY).error);
});

test('year-less date uses the year of today (Step Paste rule), not the previous year', () => {
  assert.equal(parseDateWord('1/5', '2027-01-03').day, '2027-01-05');
  assert.equal(parseDateWord('12/30', '2027-01-03').day, '2027-12-30');
});

test('formatDay and localToday', () => {
  assert.equal(formatDay('2026-12-18', TODAY), 'Fri Dec 18');
  assert.equal(formatDay('2027-01-22', TODAY), 'Fri Jan 22');
  assert.equal(formatDay('2028-01-22', TODAY), 'Sat Jan 22 2028');
  // Found in review: a year-less date that rolled a whole year ahead must not look like this month.
  assert.equal(parseDateWord('12/1', TODAY).day, '2027-12-01');
  assert.equal(formatDay('2027-12-01', TODAY), 'Wed Dec 1 2027');
  assert.equal(formatDay('2026-12-10', TODAY), 'Thu Dec 10');
  assert.equal(formatDay('2026-06-17', TODAY), 'Wed Jun 17');
  assert.equal(formatDay('2026-06-16', TODAY), 'Tue Jun 16 2026');
  assert.equal(formatDay(null), 'none');
  assert.equal(localToday(new Date(2026, 11, 5, 23, 59)), '2026-12-05');
});

test('tag titles: spaces, case, minus, many', () => {
  const l = task('X | In progress, -next action ,  B');
  assert.deepEqual(l.changes.tagsAdd, ['In progress', 'B']);
  assert.deepEqual(l.changes.tagsRemove, ['next action']);
  assert.ok(task('X | B, -b').errors[0].includes('both added and removed'));
});

test('move, and errors for repeated or empty keywords', () => {
  assert.equal(task('X | move: Someday').changes.move, 'Someday');
  assert.equal(task('X | Move:  Some day ').changes.move, 'Some day');
  assert.equal(task('X | move:').errors[0], 'move: needs a project title');
  assert.match(task('X | due 12/20, due 12/21').errors[0], /twice/);
  assert.equal(task('X | -').errors[0], '- needs a tag name');
});

test('step lines: indent, tab, N. / - / * markers; # dropped', () => {
  const lines = p('Project: P\nTop | B\n  two spaces | B\n\ttab | B\n1. num | B\n- dash | B\n* star | B\n   - indented marker | B');
  assert.deepEqual(lines.map((l) => l.kind), ['task', 'step', 'step', 'step', 'step', 'step', 'step']);
  assert.deepEqual(lines.slice(1).map((l) => l.title), ['two spaces', 'tab', 'num', 'dash', 'star', 'indented marker']);
  assert.ok(lines.slice(1).every((l) => l.parentN === 2));
  assert.equal(task('# Hash title | B').title, 'Hash title');
  assert.equal(task(' one space | B').kind, 'task');
});

test('a line without | changes nothing but anchors steps', () => {
  const [a, b] = p('Project: P\nParent\n  Child | B');
  assert.equal(a.hasChanges, false);
  assert.equal(b.parentN, 2);
});

test('blank lines and code fences are ignored', () => {
  const lines = p('```\nProject: P\n\n```text\nA | B\n```');
  assert.equal(lines.length, 1);
  assert.equal(lines[0].n, 5);
});

test('structure errors', () => {
  assert.equal(one('A | B').errors[0], 'Add a Project: line above this');
  assert.equal(one('Project: P\n  step | B').errors[0], 'Add a task line above this');
  assert.equal(p('Project: P\nA | B\nProject: Q\n  step | B')[1].errors[0], 'Add a task line above this');
  assert.equal(one('Project:').errors[0], 'Project: needs a title');
  assert.equal(task(' | B').errors[0], 'No title before the |');
});

test('CRLF text parses', () => {
  assert.equal(p('Project: P\r\nA | B\r\n').length, 1);
});
