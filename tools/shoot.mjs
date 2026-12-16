// Screenshot checks with Playwright (not a dependency of the game or of npm test; it must
// be installed globally, as it is in the dev container).
//
//   node tools/shoot.mjs <page> <out.png> [--size 1280x720] [--wait 1500] [--scale 1]
//                        [--eval "js run in the page before the shot"]
//
// <page> is a path (opened as file://) or an http(s) URL.  Fails on any page error or
// console error, so it doubles as a smoke test.

import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

export async function shoot(page, out, { size = '1280x720', wait = 1500, scale = 1, evaluate = null } = {}) {
  const [w, h] = size.split('x').map(Number);
  const url = /^https?:|^file:/.test(page) ? page : pathToFileURL(resolve(page)).href;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  p.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  await p.goto(url);
  await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 10000 }).catch(() => {
    errors.push('page never set data-ready');
  });
  if (evaluate) await p.evaluate(evaluate);
  await p.waitForTimeout(wait);
  mkdirSync(dirname(resolve(out)), { recursive: true });
  await p.screenshot({ path: out });
  await browser.close();
  return errors;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const a = process.argv.slice(2);
  const opt = (k, d) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
  const errors = await shoot(a[0], a[1], {
    size: opt('--size', '1280x720'),
    wait: Number(opt('--wait', 1500)),
    scale: Number(opt('--scale', 1)),
    evaluate: opt('--eval', null),
  });
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
  }
  console.log(`wrote ${a[1]}`);
}
