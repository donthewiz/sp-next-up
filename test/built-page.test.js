// The built page itself (dist/next-up/index.html) must load, draw and work. Every module is joined into one script
// there, so a name declared in two modules breaks the whole page (a blank plugin screen) while each module's own
// tests still pass. This drives the built script through paste -> preview -> apply -> undo with a fake SP.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { world, PASTE, snapshot } from './world.js';
import { writesStayInside } from './fake-sp.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let script;
before(() => {
  execFileSync(process.execPath, [join(root, 'scripts/build.mjs')], { stdio: 'pipe' });
  const html = readFileSync(join(root, 'dist/next-up/index.html'), 'utf8');
  script = /<script[^>]*>([\s\S]*)<\/script>/.exec(html)[1];
});

// A stand-in DOM: elements keep children, text and listeners; every other property or method is accepted.
function fakeDom() {
  const make = (tag) => {
    const node = { tag, children: [], style: {}, dataset: {}, listeners: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false } };
    return new Proxy(node, {
      get(t, k) {
        if (k in t) return t[k];
        if (k === 'append' || k === 'appendChild') return (...kids) => { t.children.push(...kids); };
        if (k === 'replaceChildren') return (...kids) => { t.children = [...kids]; };
        if (k === 'addEventListener') return (type, fn) => { (t.listeners[type] ||= []).push(fn); };
        if (k === 'textContent' || k === 'value') return '';
        return () => {};
      },
      set(t, k, v) { t[k] = v; if (k === 'textContent') t.children = []; return true; },
    });
  };
  const body = make('body');
  return { body, document: { createElement: make, createTextNode: (s) => String(s), body, addEventListener() {} } };
}
const walk = (n, fn) => { if (n && typeof n === 'object') { fn(n); for (const c of n.children || []) walk(c, fn); } };
const find = (root, pred) => { const out = []; walk(root, (n) => { if (pred(n)) out.push(n); }); return out; };
const textOf = (n) => (typeof n === 'string' ? n : (n.textContent || '') + (n.children || []).map(textOf).join(''));
const fire = async (n, type) => { for (const fn of n.listeners[type] || []) await fn({ target: n }); };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

test('the built script compiles as one script (no name declared twice)', () => {
  assert.doesNotThrow(() => new vm.Script(script, { filename: 'index.html' }));
});

test('the built page goes through paste -> preview -> apply -> undo with no errors', async () => {
  const dom = fakeDom();
  const api = world();
  api.onReady = (fn) => fn();
  const errors = [];
  const ctx = vm.createContext({
    window: { PluginAPI: api, addEventListener() {} }, document: dom.document,
    setTimeout, clearTimeout, console: { ...console, error: (...a) => errors.push(a) },
    Date, Intl, Event: class {},
  });
  vm.runInContext(script, ctx, { filename: 'index.html' });
  await pause(50);
  assert.ok(dom.body.children.length > 0, 'something was drawn into the page');

  const button = (label) => find(dom.body, (n) => n.tag === 'button' && textOf(n).startsWith(label))[0];
  const ta = find(dom.body, (n) => n.tag === 'textarea')[0];
  assert.ok(ta && button('Apply') && button('Undo last update'));
  assert.equal(button('Apply').disabled, true);
  assert.equal(button('Undo last update').disabled, true);

  // paste -> preview
  const before = snapshot(api);
  ta.value = PASTE;
  await fire(ta, 'input');
  await pause(400);
  assert.equal(button('Apply 6 changes').disabled, false);
  const page = textOf(dom.body);
  assert.match(page, /Will change 4 tasks and 2 steps\./);
  assert.match(page, /School › Check my spring textbooks/);
  assert.match(page, /\+next action/);
  assert.match(page, /move: Household → Someday/);
  assert.equal(snapshot(api), before, 'the preview changes nothing');

  // apply
  await fire(button('Apply 6 changes'), 'click');
  await pause(100);
  assert.match(textOf(dom.body), /Changed 4 tasks and 2 steps\./);
  assert.notEqual(snapshot(api), before);
  assert.equal(button('Undo last update').disabled, false);
  writesStayInside(api, ['a', 'a1', 'b', 'c', 'c1', 'e'], assert);

  // undo, with the inline confirm bar
  fire(button('Undo last update'), 'click'); // waits for the confirm bar, so not awaited
  await pause(50);
  assert.match(textOf(dom.body), /Undo the changes to 6 tasks and steps\?/);
  await fire(button('Yes, undo'), 'click');
  await pause(100);
  assert.match(textOf(dom.body), /Undid 6 tasks and steps\./);
  assert.equal(snapshot(api), before);
  assert.equal(button('Undo last update').disabled, true);
  assert.deepEqual(errors, []);
});
