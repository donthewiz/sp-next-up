// A fake Super Productivity plugin API for tests. updateTask follows what was checked in SP v20.0.0:
//  - throws on parentId / subTaskIds / wontDoOn, on a tagIds entry that is not a real tag (TODAY is virtual and is
//    refused too), on a projectId that does not exist, and on projectId for a subtask;
//  - a move moves the task and its subtasks; `silentMoveFail` makes a move not happen without throwing;
//  - dueDay and dueWithTime (deadlineDay / deadlineWithTime) cannot both end up set;
//  - `failCall: N` makes the Nth updateTask call throw.
// Every updateTask call is logged with its changes. `events` also holds each persistDataSynced, in call order.
export const ALLOWED_FIELDS = ['tagIds', 'dueDay', 'dueWithTime', 'deadlineDay', 'deadlineWithTime', 'projectId'];

export function fakeSp({ projects = [], tags = [], existing = [], silentMoveFail = false, failCall = null, failPersist = false } = {}) {
  const tasks = existing.map((t) => ({
    subTaskIds: [], isDone: false, parentId: null, tagIds: [], dueDay: null, dueWithTime: null,
    deadlineDay: null, deadlineWithTime: null, projectId: null, ...t, tagIds: [...(t.tagIds || [])],
  }));
  const store = new Map();
  const log = []; // [{ id, changes, options }] updateTask calls in order
  const events = []; // [{ fn: 'persist' | 'updateTask', ... }] in order
  const calls = { snack: [], getTasks: 0 };
  const byId = (id) => tasks.find((t) => t.id === id);
  const state = { silentMoveFail, failCall, failPersist };

  const api = {
    tasks, projects, tags, store, log, events, calls, state,
    async getAllProjects() { return projects.map((p) => ({ ...p })); },
    async getAllTags() { return tags.map((x) => ({ ...x })); },
    async getTasks() { calls.getTasks++; return tasks.map((t) => ({ ...t, subTaskIds: [...t.subTaskIds], tagIds: [...t.tagIds] })); },
    async updateTask(id, changes, options) {
      log.push({ id, changes: JSON.parse(JSON.stringify(changes)), options: JSON.parse(JSON.stringify(options || null)) });
      events.push({ fn: 'updateTask', id });
      if (state.failCall === log.length) throw new Error('boom');
      const t = byId(id);
      if (!t) throw new Error('Task not found');
      for (const k of ['parentId', 'subTaskIds', 'wontDoOn']) if (k in changes) throw new Error(`${k} cannot be updated`);
      if (changes.tagIds) {
        for (const tid of changes.tagIds) if (tid === 'TODAY' || !tags.some((x) => x.id === tid)) throw new Error(`Tag ${tid} does not exist`);
      }
      if ('projectId' in changes) {
        if (!projects.some((p) => p.id === changes.projectId)) throw new Error('Project does not exist');
        if (t.parentId) throw new Error('Subtasks cannot be moved directly');
      }
      const next = { ...t, ...changes };
      if (next.dueDay && next.dueWithTime) throw new Error('dueDay and dueWithTime are exclusive');
      if (next.deadlineDay && next.deadlineWithTime) throw new Error('deadlineDay and deadlineWithTime are exclusive');
      const { projectId, ...rest } = changes;
      Object.assign(t, rest);
      if (t.tagIds) t.tagIds = [...t.tagIds];
      if ('projectId' in changes && !state.silentMoveFail) {
        t.projectId = projectId;
        for (const sid of t.subTaskIds) { const s = byId(sid); if (s) s.projectId = projectId; }
      }
    },
    showSnack(s) { calls.snack.push(s); },
    async persistDataSynced(s, k) {
      if (state.failPersist) throw new Error('persist failed');
      events.push({ fn: 'persist', key: k });
      store.set(k, s);
    },
    async loadSyncedData(k) { return store.has(k) ? store.get(k) : null; },
  };
  return api;
}

// Fails the test if any updateTask call hit an id outside `ids` or sent a field outside the allowed list
// (dueWithTime / deadlineWithTime only as null). Safety net used by every test that writes.
export function writesStayInside(api, ids, assert) {
  for (const c of api.log) {
    assert.ok(ids.includes(c.id), `updateTask on ${c.id}, which was not planned`);
    for (const [k, v] of Object.entries(c.changes)) {
      assert.ok(ALLOWED_FIELDS.includes(k), `field ${k} is not allowed`);
      if (k === 'dueWithTime' || k === 'deadlineWithTime') assert.equal(v, null, `${k} may only be null`);
      if (k === 'tagIds') assert.ok(!v.includes('TODAY'), 'TODAY in tagIds');
    }
    assert.deepEqual(c.options, { isIgnoreShortSyntax: true });
  }
}
