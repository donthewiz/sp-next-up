// DOM glue. Builds nodes with createElement/textContent only: pasted text is never parsed as HTML.
import { localToday, formatDay } from './dates.js';
import { createBulkController } from './bulk-ctl.js';

const CHEAT = 'Project: School, then lines like  Task title | next action, -B, due 12/20, deadline 1/5, move: Someday.  Steps: indent them under their task.';
const PLACEHOLDER = 'Project: School\nCheck my spring textbooks | next action, B, due 12/18\n  Open the bookstore site | next action\nProject: Household\nOld printer cleanup | move: Someday';

function el(tag, props, ...kids) {
  const n = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (v === true) n.setAttribute(k, '');
      else if (v !== false && v != null) n.setAttribute(k, v);
    }
  }
  for (const k of kids) if (k) n.append(k);
  return n;
}

const clip = (s, max = 40) => (s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s);

// The chips for one plan item: [{ text, cls }].
export function itemChips(item, today) {
  const chips = [];
  for (const t of item.tagAdd) chips.push({ text: `+${t.title}` });
  for (const t of item.tagRemove) chips.push({ text: `−${t.title}` });
  if (item.due) chips.push({ text: `due ${formatDay(item.due.to, today)} (was ${formatDay(item.due.from, today)})` });
  if (item.deadline) chips.push({ text: `deadline ${formatDay(item.deadline.to, today)} (was ${formatDay(item.deadline.from, today)})` });
  if (item.move) chips.push({ text: `move: ${item.move.from.title} → ${item.move.to.title}` });
  for (const a of item.already) chips.push({ text: `already: ${a}`, cls: 'muted' });
  return chips;
}

export function startApp(root, api) {
  const today = () => localToday();
  const confirmBox = el('div', { class: 'callout callout--warning' });
  confirmBox.hidden = true;
  const askConfirm = (msg) => new Promise((resolve) => {
    const done = (v) => { confirmBox.hidden = true; confirmBox.replaceChildren(); resolve(v); };
    confirmBox.replaceChildren(
      el('p', { text: msg }),
      el('div', { class: 'row' },
        el('button', { class: 'btn-primary btn-danger', type: 'button', text: 'Yes, undo', onclick: () => done(true) }),
        el('button', { class: 'btn-text', type: 'button', text: 'Cancel', onclick: () => done(false) })));
    confirmBox.hidden = false;
  });

  const ctl = createBulkController({
    api,
    today,
    schedule: (fn, ms) => { const id = setTimeout(fn, ms); return () => clearTimeout(id); },
    confirm: askConfirm,
  });
  const st = ctl.state;

  const ta = el('textarea', {
    id: 'text', class: 'paste-box', rows: 12, spellcheck: 'false', autocomplete: 'off',
    placeholder: PLACEHOLDER, 'aria-label': 'Lines to apply',
  });
  ta.addEventListener('input', () => ctl.setText(ta.value));
  const applyBtn = el('button', { class: 'btn-primary', type: 'button', text: 'Apply', onclick: () => ctl.apply() });
  const undoBtn = el('button', { class: 'btn-outline', type: 'button', text: 'Undo last update', onclick: () => ctl.undo() });
  const notice = el('div', { class: 'callout' });
  notice.hidden = true;
  const summary = el('p', { class: 'summary', 'aria-live': 'polite' });
  const rows = el('div', { class: 'stack' });
  const skippedBox = el('div', { class: 'stack' });

  root.append(
    el('main', { class: 'page stack' },
      el('h1', { text: 'Next Up' }),
      ta,
      el('p', { class: 'cheat text-muted text-sm', text: CHEAT }),
      el('div', { class: 'row' }, applyBtn, undoBtn),
      confirmBox,
      notice,
      el('section', { class: 'stack', 'aria-label': 'Preview' }, summary, rows, skippedBox)));

  function render() {
    ta.readOnly = st.busy;
    if (ta.value !== st.text) ta.value = st.text;
    applyBtn.textContent = ctl.applyLabel();
    applyBtn.disabled = !ctl.canApply();
    undoBtn.disabled = !ctl.canUndo();
    notice.hidden = !st.notice;
    notice.className = 'callout ' + (st.noticeWarn ? 'callout--warning' : 'callout--success');
    notice.replaceChildren(el('p', { text: st.notice }));
    summary.textContent = st.summary;

    const now = today();
    rows.replaceChildren(...st.plan.items.map((item) => {
      const last = item.path.length - 1;
      const row = el('div', { class: 'item' + (item.isStep ? ' sub' : '') });
      const line = el('div', { class: 'row-line' },
        el('span', { class: 'mark', text: item.isStep ? '·' : '▸' }),
        el('span', { class: 'ttl', title: item.path.join(' › '), text: item.path.map((p, i) => (i === last ? clip(p, 60) : clip(p))).join(' › ') }),
        el('span', { class: 'muted-line', text: `line ${item.line}` }));
      for (const c of itemChips(item, now)) line.append(el('span', { class: 'chip' + (c.cls ? ' ' + c.cls : ''), text: c.text }));
      row.append(line);
      for (const w of item.warnings) row.append(el('div', { class: 'under-warn', text: w }));
      return row;
    }));

    skippedBox.replaceChildren(...(st.plan.skipped.length
      ? [el('h2', { class: 'proj-head', text: 'Skipped' }),
        ...st.plan.skipped.map((s) => el('div', { class: 'item skipped' }, el('span', { class: 'ttl', text: `line ${s.line}: ${s.reason}` })))]
      : []));
  }

  ctl.subscribe(render);
  render();
  ctl.init().then(() => ta.focus()).catch((e) => {
    notice.hidden = false;
    notice.className = 'callout callout--danger';
    notice.replaceChildren(el('p', { text: `Could not start: ${e && e.message ? e.message : e}` }));
  });
}
