// Inlines src/*.js + src/style.css into one index.html, then zips manifest.json + index.html + LICENSE.
// Node standard library only (the zip is written by hand: stored/deflated entries via zlib).
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { deflateRawSync, crc32 } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const manifest = JSON.parse(read('manifest.json'));
const pkg = JSON.parse(read('package.json'));
if (manifest.version !== pkg.version) throw new Error('manifest.json and package.json versions differ');

// Modules are concatenated into one script scope: drop imports, drop `export`.
const ORDER = ['util', 'dates', 'bulk-parse', 'bulk-plan', 'bulk-apply', 'bulk-undo', 'bulk-ctl', 'bulk-ui'];
const strip = (src) =>
  src.replace(/^import [^;]*;\s*$/gm, '').replace(/^export (async function|function|const|let|class)/gm, '$1');
const script = ORDER.map((n) => `// --- ${n}.js ---\n${strip(read(`src/${n}.js`))}`).join('\n') +
  `\n// --- start ---\n(function () {\n  const go = () => startApp(document.body, window.PluginAPI);\n  if (window.PluginAPI && typeof window.PluginAPI.onReady === 'function') window.PluginAPI.onReady(go); else go();\n})();\n`;

if (/<\/script/i.test(script)) throw new Error('script contains </script');
const html = read('src/index.template.html')
  .replace('/*STYLE*/', () => read('src/style.css'))
  .replace('/*SCRIPT*/', () => script);

const out = join(root, 'dist');
rmSync(join(out, 'next-up'), { recursive: true, force: true });
mkdirSync(join(out, 'next-up'), { recursive: true });
const files = [
  ['manifest.json', Buffer.from(JSON.stringify(manifest, null, 2) + '\n')],
  ['index.html', Buffer.from(html)],
  ['LICENSE', Buffer.from(read('LICENSE'))],
];
for (const [name, data] of files) writeFileSync(join(out, 'next-up', name), data);

// --- minimal deterministic zip writer ---
function zip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  const DOS_TIME = 0, DOS_DATE = (46 << 9) | (1 << 5) | 1; // fixed 2026-01-01 so builds are reproducible
  for (const [name, data] of entries) {
    const nameBuf = Buffer.from(name);
    const comp = deflateRawSync(data, { level: 9 });
    const crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(8, 8);
    lh.writeUInt16LE(DOS_TIME, 10); lh.writeUInt16LE(DOS_DATE, 12); lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nameBuf.length, 26);
    locals.push(lh, nameBuf, comp);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8);
    ch.writeUInt16LE(8, 10); ch.writeUInt16LE(DOS_TIME, 12); ch.writeUInt16LE(DOS_DATE, 14); ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt32LE(offset, 42);
    centrals.push(ch, nameBuf);
    offset += lh.length + nameBuf.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

const zipPath = join(out, `next-up-v${manifest.version}.zip`);
writeFileSync(zipPath, zip(files));
console.log(`built ${zipPath} (${files.map(([n, d]) => `${n} ${d.length}B`).join(', ')})`);
