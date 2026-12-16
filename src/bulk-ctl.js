// Page state and actions for the bulk update paste. No DOM here: bulk-ui.js draws `state`.
import { loadAndPlan, planKey, summarize } from './bulk-plan.js';
import { applyFresh } from './bulk-apply.js';
import { undoCount, undoLast } from './bulk-undo.js';
import { plural } from './util.js';

export const DEBOUNCE_MS = 250;

export function createBulkController({ api, today, schedule, confirm }) {
  const state = { text: '', plan: { items: [], skipped: [] }, shownKey: '', shownText: '', summary: '', notice: '', noticeWarn: false, busy: false, undoN: 0 };
  const listeners = new Set();
  const emit = () => listeners.forEach((fn) => fn());
  let cancelPending = null;
  let seq = 0;

  const setNotice = (msg, warn = false) => { state.notice = msg; state.noticeWarn = warn; };
  const snack = (msg, type) => { try { api.showSnack({ msg, type }); } catch (e) { /* the page shows the notice anyway */ } };

  async function refresh() {
    const mine = ++seq;
    const text = state.text;
    try {
      const { plan } = await loadAndPlan(api, text, today());
      if (mine !== seq) return;
      state.plan = plan;
      state.shownKey = planKey(plan);
      state.shownText = text;
      state.summary = text.trim() ? summarize(plan) : '';
    } catch (e) {
      if (mine !== seq) return;
      setNotice(`Could not read SP: ${e && e.message ? e.message : e}`, true);
    }
    emit();
  }

  async function refreshUndo() {
    try { state.undoN = await undoCount(api); } catch (e) { state.undoN = 0; }
  }

  return {
    state,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    async init() { await refreshUndo(); await refresh(); },
    setText(text) {
      state.text = text;
      setNotice('');
      if (cancelPending) cancelPending();
      cancelPending = schedule(() => { cancelPending = null; return refresh(); }, DEBOUNCE_MS);
      emit();
    },
    refresh,
    canApply: () => !state.busy && state.plan.items.length > 0,
    canUndo: () => !state.busy && state.undoN > 0,
    applyLabel: () => `Apply ${plural(state.plan.items.length, 'change', 'changes')}`,

    async apply() {
      if (!this.canApply()) return;
      if (cancelPending) { cancelPending(); cancelPending = null; }
      if (state.text !== state.shownText) { // clicked before the preview caught up with the typing
        await refresh();
        setNotice('The preview was still updating. Check it again.', true);
        emit();
        return;
      }
      seq++; // a preview still loading must not overwrite what happens next
      state.busy = true;
      setNotice('');
      emit();
      try {
        const r = await applyFresh(api, { text: state.text, today: today(), shownKey: state.shownKey });
        if (r.stale) {
          state.plan = r.plan;
          state.shownKey = planKey(r.plan);
          state.shownText = state.text;
          state.summary = summarize(r.plan);
          setNotice('SP changed since the preview. Check it again.', true);
        } else if (r.empty) {
          setNotice('Nothing to change.');
        } else {
          const warn = r.notTaken.length > 0 || r.errors.length > 0;
          setNotice(r.message, warn);
          snack(r.message, warn ? 'ERROR' : 'SUCCESS');
        }
      } catch (e) {
        setNotice(`Could not apply: ${e && e.message ? e.message : e}`, true);
      }
      state.busy = false;
      await refreshUndo();
      emit();
      if (!state.notice.startsWith('SP changed')) await refresh(); // show what is left to do
    },

    async undo() {
      if (!this.canUndo()) return;
      const n = state.undoN;
      const ok = await confirm(`Undo the changes to ${plural(n, 'task or step', 'tasks and steps')}?`);
      if (!ok) return;
      state.busy = true;
      emit();
      try {
        const r = await undoLast(api);
        const warn = r.leftAsIs.length > 0 || r.missing.length > 0 || r.errors.length > 0;
        setNotice(r.message, warn);
        snack(r.message, warn ? 'ERROR' : 'SUCCESS');
      } catch (e) {
        setNotice(`Could not undo: ${e && e.message ? e.message : e}`, true);
      }
      state.busy = false;
      await refreshUndo();
      emit();
      await refresh();
    },
  };
}
