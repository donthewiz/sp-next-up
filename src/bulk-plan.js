// Match parsed lines to existing tasks and steps and plan the changes. Pure (plus `loadAndPlan`, which reads SP).
import { parse } from './bulk-parse.js';

const norm = (s) => String(s).trim().replace(/\s+/g, ' ').toLowerCase();
const TODAY_TAG_ID = 'TODAY';
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const same = (a, b) => (a || null) === (b || null);

// buildPlan({ lines, tasks, projects, tags }) ->
//   { items: [{ id, line, path, isStep, tagAdd, tagRemove, due, deadline, move, already, warnings }],
//     skipped: [{ line, reason }] }
// item.due / item.deadline are { from, to } (YYYY-MM-DD or null); item.move is { from: {id,title}, to: {id,title} }.
export function buildPlan({ lines, tasks, projects, tags }) {
  const items = [];
  const skipped = [];
  const failed = new Set(); // line numbers whose steps must be skipped too
  const matched = new Map(); // line number -> task
  const used = new Map(); // task id -> line number
  const byProject = new Map();
  for (const p of projects) byProject.set(norm(p.title), [...(byProject.get(norm(p.title)) || []), p]);
  const byTag = new Map();
  for (const t of tags) if (t.id !== TODAY_TAG_ID) byTag.set(norm(t.title), [...(byTag.get(norm(t.title)) || []), t]);
  const projectTitle = (id) => (projects.find((p) => p.id === id) || {}).title || 'no project';
  const skip = (line, reason) => { skipped.push({ line: line.n, reason }); failed.add(line.n); };

  const findProject = (title) => {
    const found = byProject.get(norm(title)) || [];
    if (found.length === 1) return { project: found[0] };
    return { error: found.length ? `Two projects named '${title}'` : `No project '${title}'` };
  };

  for (const line of lines) {
    if (line.kind === 'project') { skipped.push({ line: line.n, reason: line.errors.join('; ') }); continue; }
    if (line.errors.length) { skip(line, line.errors.join('; ')); continue; }
    const kids = lines.filter((l) => l.parentN === line.n);
    if (!line.hasChanges && !kids.some((k) => k.hasChanges)) continue; // nothing to anchor, nothing to change
    if (line.kind === 'step' && !line.hasChanges) continue;

    // 1. find the task
    let task;
    let parent = null;
    let where;
    if (line.kind === 'task') {
      const r = findProject(line.project);
      if (r.error) { skip(line, r.error); continue; }
      where = r.project.title;
      const cands = tasks.filter((t) => !t.parentId && t.projectId === r.project.id && norm(t.title) === norm(line.title));
      const open = cands.filter((t) => !t.isDone);
      if (open.length > 1) { skip(line, `${open.length} tasks named '${line.title}' in ${where}`); continue; }
      if (!open.length) { skip(line, cands.length ? `'${line.title}' is done` : `'${line.title}' isn't in ${where}`); continue; }
      task = open[0];
    } else {
      if (failed.has(line.parentN)) { skip(line, `Its task line (line ${line.parentN}) was skipped`); continue; }
      parent = matched.get(line.parentN);
      if (!parent) { skip(line, `Its task line (line ${line.parentN}) was not matched`); continue; }
      where = parent.title;
      const cands = tasks.filter((t) => t.parentId === parent.id && norm(t.title) === norm(line.title));
      const open = cands.filter((t) => !t.isDone);
      if (open.length > 1) { skip(line, `${open.length} steps named '${line.title}' under '${where}'`); continue; }
      if (!open.length) { skip(line, cands.length ? `'${line.title}' is done` : `'${line.title}' isn't a step of '${where}'`); continue; }
      task = open[0];
    }
    matched.set(line.n, task);
    if (!line.hasChanges) continue; // anchor only

    // 2. the same task listed twice
    if (used.has(task.id)) { skip(line, `Listed twice: line ${used.get(task.id)} is used`); continue; }

    // 3. look up what the changes name
    const ch = line.changes;
    const errors = [];
    const lookupTag = (name) => {
      const found = byTag.get(norm(name)) || [];
      if (found.length === 1) return found[0];
      errors.push(found.length ? `Two tags named '${name}'` : `No tag '${name}'`);
      return null;
    };
    const addTags = ch.tagsAdd.map(lookupTag).filter(Boolean);
    const removeTags = ch.tagsRemove.map(lookupTag).filter(Boolean);
    let target = null;
    if (ch.move !== undefined) {
      if (line.kind === 'step') errors.push("Steps can't be moved; move the task");
      else {
        const r = findProject(ch.move);
        if (r.error) errors.push(r.error); else target = r.project;
      }
    }
    if (errors.length) { skip(line, errors.join('; ')); continue; }
    used.set(task.id, line.n); // a line that failed above does not use the task

    // 4. work out what is left to change
    const have = task.tagIds || [];
    const item = {
      id: task.id, line: line.n, isStep: line.kind === 'step',
      path: line.kind === 'step' ? [projectTitle(parent.projectId), parent.title, task.title] : [where, task.title],
      tagAdd: [], tagRemove: [], already: [], warnings: [...line.warnings],
    };
    const blocked = [];
    for (const t of addTags) (have.includes(t.id) ? item.already.push(`+${t.title}`) : item.tagAdd.push({ id: t.id, title: t.title }));
    for (const t of removeTags) (have.includes(t.id) ? item.tagRemove.push({ id: t.id, title: t.title }) : item.already.push(`−${t.title}`));
    if (ch.due) {
      if (task.dueWithTime) blocked.push(`'${task.title}' has a set time; change it in SP`);
      else if (same(task.dueDay, ch.due.day)) item.already.push('due');
      else item.due = { from: task.dueDay || null, to: ch.due.day };
    }
    if (ch.deadline) {
      if (task.deadlineWithTime) blocked.push(`'${task.title}' has a deadline time; change it in SP`);
      else if (same(task.deadlineDay, ch.deadline.day)) item.already.push('deadline');
      else item.deadline = { from: task.deadlineDay || null, to: ch.deadline.day };
    }
    if (target) {
      if (task.projectId === target.id) item.already.push(`move: ${target.title}`);
      else item.move = { from: { id: task.projectId, title: projectTitle(task.projectId) }, to: { id: target.id, title: target.title } };
    }
    const changes = item.tagAdd.length + item.tagRemove.length + ['due', 'deadline', 'move'].filter((k) => item[k]).length;
    if (!changes) {
      skipped.push({ line: line.n, reason: blocked.length ? blocked.join('; ') : 'nothing to change' });
      continue;
    }
    item.warnings.push(...blocked);
    items.push(item);
  }
  skipped.sort((a, b) => a.line - b.line);
  return { items, skipped };
}

export function countItems(plan) {
  const steps = plan.items.filter((i) => i.isStep).length;
  return { tasks: plan.items.length - steps, steps };
}

// "Will change 2 tasks and 2 steps. 1 line skipped."
export function summarize(plan) {
  const { tasks, steps } = countItems(plan);
  const parts = [];
  if (tasks) parts.push(plural(tasks, 'task', 'tasks'));
  if (steps) parts.push(plural(steps, 'step', 'steps'));
  const head = parts.length ? `Will change ${parts.join(' and ')}.` : 'Nothing to change.';
  return plan.skipped.length ? `${head} ${plural(plan.skipped.length, 'line', 'lines')} skipped.` : head;
}

export const planKey = (plan) => JSON.stringify({ items: plan.items, skipped: plan.skipped });

// Reads SP and plans `text`. Used for the preview and again, fresh, right before applying.
export async function loadAndPlan(api, text, today) {
  const [tasks, projects, tags] = await Promise.all([api.getTasks(), api.getAllProjects(), api.getAllTags()]);
  const plan = buildPlan({ lines: parse(text, { today }).lines, tasks, projects, tags });
  return { plan, tasks };
}
