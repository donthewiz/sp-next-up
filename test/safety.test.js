import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PERMISSIONS = ['getAllProjects', 'getAllTags', 'getTasks', 'updateTask', 'showSnack', 'persistDataSynced', 'loadSyncedData'];
let html;
let manifest;

before(() => {
  execFileSync(process.execPath, [join(root, 'scripts/build.mjs')], { stdio: 'pipe' });
  html = readFileSync(join(root, 'dist/next-up/index.html'), 'utf8');
  manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
});

// Reads a zip's central directory and returns { name: Buffer }.
function unzip(buf) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = {};
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const lho = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nlen);
    const dataStart = lho + 30 + buf.readUInt16LE(lho + 26) + buf.readUInt16LE(lho + 28);
    const raw = buf.subarray(dataStart, dataStart + csize);
    out[name] = method === 8 ? inflateRawSync(raw) : raw;
    p += 46 + nlen + xlen + clen;
  }
  return out;
}

const NEVER = [
  ['fetch', /\bfetch\s*\(/],
  ['XMLHttpRequest', /XMLHttpRequest/],
  ['WebSocket', /WebSocket/],
  ['EventSource', /EventSource/],
  ['sendBeacon', /sendBeacon/],
  ['eval', /\beval\s*\(/],
  ['new Function', /new\s+Function/],
  ['setTimeout with a string', /setTimeout\s*\(\s*['"`]/],
  ['importScripts', /importScripts/],
  ['document.write', /document\.write\s*\(/],
  ['innerHTML', /innerHTML/],
  ['outerHTML', /outerHTML/],
  ['insertAdjacentHTML', /insertAdjacentHTML/],
  ['external URL', /(?:https?:)?\/\/[a-z0-9-]+\.[a-z]{2,}/i],
  ['http(s) scheme', /https?:\/\//i],
  ['@font-face / @import', /@font-face|@import/],
  ['external script/link/img src', /<(?:script|link|img|iframe)\b[^>]*\b(?:src|href)\s*=/i],
  ['addTask', /addTask/],
  ['deleteTask', /deleteTask/],
  ['forbidden permission/API name', /nodeExecution|executeNodeScript|dispatchAction|deleteProject|PluginAPI\.request|\bhttp\b/],
];

for (const [name, re] of NEVER) {
  test(`built index.html never contains: ${name}`, () => {
    const m = re.exec(html);
    assert.equal(m, null, m ? `found "${m[0]}" near: ${html.slice(Math.max(0, m.index - 60), m.index + 80)}` : '');
  });
}

test('index.html is self-contained (one inline style, one inline script, no external refs)', () => {
  assert.equal((html.match(/<script\b/g) || []).length, 1);
  assert.equal((html.match(/<style\b/g) || []).length, 1);
  assert.ok(!/<script[^>]*\bsrc=/.test(html));
});

test('manifest permissions are exactly the allowed seven; the code calls only those', () => {
  assert.deepEqual([...manifest.permissions].sort(), [...PERMISSIONS].sort());
  const called = new Set([...html.matchAll(/\bapi\.([A-Za-z]+)\s*\(/g)].map((m) => m[1]));
  for (const c of called) assert.ok(PERMISSIONS.includes(c), `calls api.${c}, not a permission`);
  assert.deepEqual([...called].sort(), [...PERMISSIONS].sort(), 'every permission is used, none unused');
});

test('updateTask is called from two places only (apply and undo), each right after assertAllowed', () => {
  const calls = html.match(/api\.updateTask\(/g) || [];
  assert.equal(calls.length, 2);
  for (const m of html.matchAll(/api\.updateTask\(/g)) {
    assert.match(html.slice(Math.max(0, m.index - 60), m.index), /assertAllowed\(changes\);\s*await $/);
  }
  assert.equal((html.match(/isIgnoreShortSyntax: true/g) || []).length, 2);
});

test('manifest basics', () => {
  assert.equal(manifest.id, 'next-up');
  assert.equal(manifest.name, 'Next Up');
  assert.equal(manifest.version, '0.1.0');
  assert.equal(manifest.author, 'donthewiz');
  assert.equal(manifest.iFrame, true);
  assert.equal(manifest.uiKit, true);
  assert.equal(manifest.minSupVersion, '20.0.0');
  assert.deepEqual(manifest.hooks, []);
});

test('zip has manifest.json, index.html and LICENSE at the root, identical to the build', () => {
  const files = unzip(readFileSync(join(root, 'dist/next-up-v0.1.0.zip')));
  assert.deepEqual(Object.keys(files).sort(), ['LICENSE', 'index.html', 'manifest.json']);
  assert.equal(files['index.html'].toString('utf8'), html);
  assert.deepEqual(JSON.parse(files['manifest.json'].toString('utf8')), manifest);
});
