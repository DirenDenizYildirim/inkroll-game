// Bundle the game into one self-contained HTML file in dist/, which opens from disk by
// double-click (browsers refuse ES modules over file://, so the modules are flattened
// into one classic script).
//
// No dependencies, so it only understands the module forms this codebase uses:
//   import { a, b as c } from './rel.js';
//   export function|class|const|let name ...
//   export { a, b };
// Each module becomes a closure, emitted in dependency order, that returns its exports;
// importers destructure what they need from the closures already run.  Every
// levels/*.json is embedded as globalThis.__LEVELS__ (src/levels.js reads it first).
//
//   node tools/build.mjs [--out dist/game.html]

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const OUT = resolve(ROOT, args.includes('--out') ? args[args.indexOf('--out') + 1] : 'dist/game.html');

const IMPORT = /^import\s*\{([^}]*)\}\s*from\s*['"](\.{1,2}\/[^'"]+)['"];?[ \t]*$/gm;
const EXPORT_DECL = /^export\s+(async\s+function\*?|function\*?|class|const|let)\s+([A-Za-z_$][\w$]*)/gm;
const EXPORT_LIST = /^export\s*\{([^}]*)\};?[ \t]*$/gm;

const rel = (abs) => relative(ROOT, abs).split('\\').join('/');

function bundle(entry) {
  const mods = new Map();
  const order = [];
  const visit = (abs, chain) => {
    if (mods.has(abs)) return;
    if (chain.includes(abs)) throw new Error(`import cycle: ${[...chain, abs].map(rel).join(' -> ')}`);
    let src = readFileSync(abs, 'utf8').replace(/\r\n/g, '\n');
    const deps = [];
    src = src.replace(IMPORT, (_, names, spec) => {
      const dep = resolve(dirname(abs), spec);
      deps.push(dep);
      const binds = names
        .split(',')
        .map((n) => n.trim())
        .filter(Boolean)
        .map((n) => n.replace(/^([\w$]+)\s+as\s+([\w$]+)$/, '$1: $2'));
      return `const { ${binds.join(', ')} } = __mod[${JSON.stringify(rel(dep))}];`;
    });
    if (/^\s*import[\s{*'"]/m.test(src)) throw new Error(`${rel(abs)}: unsupported import form`);
    const names = [];
    src = src.replace(EXPORT_DECL, (_, kind, name) => {
      names.push(name);
      return `${kind} ${name}`;
    });
    src = src.replace(EXPORT_LIST, (_, list) => {
      names.push(...list.split(',').map((n) => n.trim()).filter(Boolean));
      return '';
    });
    if (/^export\s/m.test(src)) throw new Error(`${rel(abs)}: unsupported export form`);
    mods.set(abs, { src, names });
    for (const d of deps) visit(d, [...chain, abs]);
    order.push(abs);
  };
  visit(entry, []);
  return order
    .map((abs) => {
      const { src, names } = mods.get(abs);
      return `// ---- ${rel(abs)}\n__mod[${JSON.stringify(rel(abs))}] = (() => {\n${src}\nreturn { ${names.join(', ')} };\n})();`;
    })
    .join('\n\n');
}

// The campaign's levels (those levels/index.json names); dev and test levels stay out.
const INDEX = JSON.parse(readFileSync(join(ROOT, 'levels', 'index.json'), 'utf8'));
function levels() {
  const ids = [...INDEX.worlds.flatMap((w) => w.levels), ...(INDEX.bonus || []).map((b) => b.id || b)];
  const out = {};
  for (const id of ids) out[id] = JSON.parse(readFileSync(join(ROOT, 'levels', `${id}.json`), 'utf8'));
  return out;
}

const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
const TAG = /<script type="module" src="src\/main\.js"><\/script>/;
if (!TAG.test(html)) throw new Error('index.html: entry script tag not found');
const js = [
  '"use strict";',
  `globalThis.__LEVELS__ = ${JSON.stringify(levels())};`,
  `globalThis.__INDEX__ = ${JSON.stringify(INDEX)};`,
  'const __mod = {};',
  bundle(join(ROOT, 'src', 'main.js')),
].join('\n');
// A literal "</script" anywhere in the code would end the inline script early.
const safe = js.replace(/<\/(script)/gi, '<\\/$1');
const out = html.replace(TAG, () => `<script>\n${safe}\n</script>`);
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, out);
console.log(`${rel(OUT)}: ${(out.length / 1024).toFixed(0)} KiB, ${Object.keys(levels()).length} levels`);
