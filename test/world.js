// A seeded fake SP shared by the apply, undo and built-page tests. Made-up data only.
import { fakeSp } from './fake-sp.js';

export const TODAY = '2026-12-16';
export const PASTE = `Project: School
Check my spring textbooks | next action, B, due 12/18
  Open the bookstore site and sign in | next action
Decide: keep or drop the math class | B, deadline 1/22
Project: Household
# Fix the door knob | -next action, D, due none
1. Buy the new latch | next action
Old printer cleanup | move: Someday`;

export function world(opts = {}) {
  return fakeSp({
    projects: [{ id: 'pS', title: 'School' }, { id: 'pH', title: 'Household' }, { id: 'pO', title: 'Someday' }],
    tags: [
      { id: 'TODAY', title: 'Today' }, { id: 'tN', title: 'next action' }, { id: 'tA', title: 'A' }, { id: 'tB', title: 'B' },
      { id: 'tC', title: 'C' }, { id: 'tD', title: 'D' },
    ],
    existing: [
      { id: 'a', title: 'Check my spring textbooks', projectId: 'pS', subTaskIds: ['a1', 'a2'], tagIds: ['tA'], dueDay: '2026-12-20' },
      { id: 'a1', title: 'Open the bookstore site and sign in', projectId: 'pS', parentId: 'a' },
      { id: 'a2', title: 'Order the books', projectId: 'pS', parentId: 'a' },
      { id: 'b', title: 'Decide: keep or drop the math class', projectId: 'pS', deadlineDay: '2027-01-20', tagIds: ['tC'] },
      { id: 'c', title: 'Fix the door knob', projectId: 'pH', tagIds: ['tN', 'tC'], dueDay: '2026-12-19', subTaskIds: ['c1', 'c2'] },
      { id: 'c1', title: 'Buy the new latch', projectId: 'pH', parentId: 'c' },
      { id: 'c2', title: 'Open the bookstore site and sign in', projectId: 'pH', parentId: 'c' },
      { id: 'e', title: 'Old printer cleanup', projectId: 'pH', tagIds: ['tA'], subTaskIds: ['e1'] },
      { id: 'e1', title: 'Unplug it', projectId: 'pH', parentId: 'e' },
      { id: 'x1', title: 'Twin task', projectId: 'pH' },
      { id: 'x2', title: 'Twin task', projectId: 'pH' },
      { id: 'u', title: 'Untouched', projectId: 'pS', tagIds: ['tB'], dueDay: '2026-12-30' },
    ],
    ...opts,
  });
}

export const snapshot = (api) => JSON.stringify(api.tasks);
