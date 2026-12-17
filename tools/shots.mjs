// Screenshot sweep with Playwright: every menu and every level, from the offline build
// (or any page given), with a contact sheet to look through.  Fails if any page logs an
// error or never becomes ready, so it doubles as a smoke test of dist/game.html.
//
//   node tools/shots.mjs [page] [--out screenshots/sweep] [--size 1280x720] [--at 3] [--only w1-1,p-2]
//
// [page] defaults to dist/game.html (opened as file://; run `npm run build` first).
// Each level is shot with its guides playing, `--at` seconds in.  The contact sheet is
// <out>/index.html; it is also shot to <out>/sheet.png.

import { createRequire } from 'node:module';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL('../', import.meta.url);
const a = process.argv.slice(2);
const opt = (k, d) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
const page = a[0] && !a[0].startsWith('--') ? a[0] : 'dist/game.html';
const out = resolve(opt('--out', 'screenshots/sweep'));
const [W, H] = opt('--size', '1280x720').split('x').map(Number);
const at = Number(opt('--at', 3));
const only = opt('--only', null);
const base = /^https?:|^file:/.test(page) ? page : pathToFileURL(resolve(page)).href;
const url = (q) => (q ? `${base}${base.includes('?') ? '&' : '?'}${q}` : base);

const index = JSON.parse(readFileSync(new URL('levels/index.json', root), 'utf8'));
const levels = [...index.worlds.flatMap((w) => w.levels), ...(index.bonus || []).map((b) => b.id || b)];
let shots = [
  { name: 'title', q: '', wait: 2500 },
  { name: 'gallery', q: 'screen=gallery' },
  { name: 'settings', q: 'screen=settings' },
  { name: 'about', q: 'screen=about' },
  { name: 'complete', q: `level=${levels[0]}&pilot=1&screen=complete`, wait: 2500 },
  ...levels.map((id) => ({ name: id, q: `level=${id}&pilot=1&at=${at}&still=1` })),
];
if (only) shots = shots.filter((s) => only.split(',').includes(s.name));

mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const failures = [];
async function take(s) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  p.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  await p.goto(url(s.q));
  await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 15000 }).catch(() => errors.push('never ready'));
  await p.waitForTimeout(s.wait || 1200);
  await p.screenshot({ path: join(out, `${s.name}.png`) });
  await ctx.close();
  if (errors.length) failures.push(`${s.name}: ${errors.join('; ')}`);
  process.stdout.write(errors.length ? 'x' : '.');
}
const queue = [...shots];
await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await take(queue.shift()); }));
process.stdout.write('\n');

const cell = (s) => `<figure><img src="${s.name}.png" loading="lazy"><figcaption>${s.name}</figcaption></figure>`;
writeFileSync(join(out, 'index.html'), `<!doctype html><meta charset="utf-8"><title>Screenshot sweep</title>
<style>body{margin:12px;font:13px system-ui;background:#ddd}main{display:grid;grid-template-columns:repeat(6,1fr);gap:8px}
figure{margin:0;background:#fff;padding:4px}img{width:100%;display:block}figcaption{padding:2px 0 0}</style>
<main>${shots.map(cell).join('')}</main>`);
const ctx = await browser.newContext({ viewport: { width: 1800, height: 1000 } });
const sp = await ctx.newPage();
await sp.goto(pathToFileURL(join(out, 'index.html')).href);
await sp.waitForTimeout(800);
await sp.screenshot({ path: join(out, 'sheet.png'), fullPage: true });
await browser.close();

console.log(`${shots.length} shots in ${out}`);
if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
