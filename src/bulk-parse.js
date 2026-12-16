// Bulk update paste format. Pure: no DOM, no SP API. See README.md for the format.
import { parseDateWord } from './dates.js';

const FENCE_RE = /^\s*```/;
const PROJECT_RE = /^project\s*:(.*)$/i;
const STEP_MARK_RE = /^(?:\d+\.|[-*])\s+/;
const norm = (s) => s.trim().replace(/\s+/g, ' ').toLowerCase();

// "due 12/20" -> { day }, "deadline none" -> { day: null }; errors and warnings go on `line`.
function dateChange(line, keyword, rest, today) {
  if (!rest.trim()) { line.errors.push(`${keyword} needs a date`); return undefined; }
  const r = parseDateWord(rest, today);
  if (r.error) { line.errors.push(r.error); return undefined; }
  if (r.past) line.warnings.push(`${keyword} ${rest.trim()} is in the past`);
  return { day: r.day };
}

// Reads the part after `|` into line.changes ({ tagsAdd, tagsRemove, due, deadline, move }).
function readChanges(line, text, today) {
  const ch = line.changes;
  for (const raw of text.split(',')) {
    const tok = raw.trim();
    if (!tok) continue;
    const kw = /^(due|deadline)(?:\s+(.*))?$/i.exec(tok);
    const mv = /^move\s*:(.*)$/i.exec(tok);
    if (kw) {
      const key = kw[1].toLowerCase();
      if (ch[key] !== undefined) { line.errors.push(`${key} is written twice`); continue; }
      const v = dateChange(line, key, kw[2] || '', today);
      if (v) ch[key] = v;
    } else if (mv) {
      const title = mv[1].trim();
      if (!title) line.errors.push('move: needs a project title');
      else if (ch.move !== undefined) line.errors.push('move: is written twice');
      else ch.move = title;
    } else {
      const remove = tok.startsWith('-');
      const name = (remove ? tok.slice(1) : tok).trim();
      if (!name) { line.errors.push('- needs a tag name'); continue; }
      if (norm(name) === 'today') { line.errors.push("Today isn't a tag here: write due today"); continue; }
      (remove ? ch.tagsRemove : ch.tagsAdd).push(name);
    }
  }
  for (const a of ch.tagsAdd) {
    if (ch.tagsRemove.some((r) => norm(r) === norm(a))) line.errors.push(`'${a}' is both added and removed`);
  }
}

// parse(text, { today }) -> { lines }. Each line: { n, kind: 'task' | 'step', title, project, parentN,
// hasChanges, changes, errors, warnings }. Lines with errors are skipped by the plan, with those reasons.
// A `Project:` line, a blank line or a fence line gives no entry.
export function parse(text, { today } = {}) {
  const lines = [];
  let project = null;
  let lastTask = null;
  text.split(/\r?\n/).forEach((raw, i) => {
    const n = i + 1;
    if (!raw.trim() || FENCE_RE.test(raw)) return;
    const indented = /^(?: {2,}|\t)/.test(raw);
    const body = raw.trim();
    const pm = !indented && PROJECT_RE.exec(body);
    if (pm) {
      project = pm[1].trim();
      lastTask = null;
      if (!project) lines.push({ n, kind: 'project', title: '', errors: ['Project: needs a title'], warnings: [] });
      return;
    }
    const mark = STEP_MARK_RE.exec(body);
    const isStep = indented || !!mark;
    let rest = isStep ? body.replace(STEP_MARK_RE, '') : body.replace(/^#\s+/, '');
    const bar = rest.indexOf('|');
    const hasChanges = bar >= 0;
    const title = (hasChanges ? rest.slice(0, bar) : rest).trim();
    const line = {
      n, kind: isStep ? 'step' : 'task', title, project: project || null, parentN: null,
      hasChanges, changes: { tagsAdd: [], tagsRemove: [] }, errors: [], warnings: [],
    };
    if (!title) line.errors.push('No title before the |');
    if (isStep) {
      if (!lastTask) line.errors.push('Add a task line above this');
      else line.parentN = lastTask.n;
    } else {
      if (!project) line.errors.push('Add a Project: line above this');
      lastTask = line;
    }
    if (hasChanges) readChanges(line, rest.slice(bar + 1), today);
    lines.push(line);
  });
  return { lines };
}
