// How forgiving is each level?  Plays the guide pilot (src/pilot.js) with each guide
// moved, and reports the window in which it still works:
//
//   when   how much earlier or later the stroke can be drawn, in seconds of the ball's run
//          (from the base run's clock), with the shape and place unchanged;
//
// (A person draws from lip to lip rather than a rigid copy of the stroke, so a window for
// shifting the stroke up or down measured the pilot, not the level, and is left out.)
// plus the least ink left at any moment of the base run, and the longest stretch between
// checkpoints, in seconds.  Smaller windows, less spare ink and longer stretches = harder.
// A guide counts as working if the ball gets 3 m past the stroke's end with no fall.
//
//   node tools/difficulty.mjs <id> [<id> ...] | --all  [--json]

import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileLevel } from '../src/level.js';
import { pilot } from '../src/pilot.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
let ids = args.filter((a) => !a.startsWith('--'));
if (args.includes('--all')) {
  const index = JSON.parse(readFileSync(join(ROOT, 'levels', 'index.json'), 'utf8'));
  ids = [...index.worlds.flatMap((w) => w.levels), ...index.bonus.map((b) => b.id || b)];
}

const clone = (o) => JSON.parse(JSON.stringify(o));

// Does the pilot get past guide g (3 m beyond its last point) without a fall?
function works(file, gi) {
  const level = compileLevel(file);
  const g = file.guides[gi];
  const endX = g.pts ? Math.max(...g.pts.map((p) => p[0])) + 3 : g.at + 6;
  let ok = false;
  pilot(level, {
    maxFrames: 60 * 120,
    until: (run) => {
      if (run.falls > 0) return true;
      if (run.world.ball.x > endX || run.finished) return (ok = true);
      return false;
    },
  });
  return ok;
}

// Widest run of passing offsets around 0 from a list of candidate offsets.
function window(offsets, test) {
  const pass = new Map(offsets.map((d) => [d, test(d)]));
  if (!pass.get(0)) return null;
  const sorted = [...offsets].sort((a, b) => a - b);
  const i0 = sorted.indexOf(0);
  let lo = i0;
  let hi = i0;
  while (lo > 0 && pass.get(sorted[lo - 1])) lo--;
  while (hi < sorted.length - 1 && pass.get(sorted[hi + 1])) hi++;
  return [sorted[lo], sorted[hi]];
}

function report(id) {
  const file = JSON.parse(readFileSync(join(ROOT, 'levels', `${id}.json`), 'utf8'));
  const level = compileLevel(file);
  // base run: clock at each x, least ink, checkpoint times
  const tAtX = [];
  let minInk = Infinity;
  const cpTimes = [0];
  let cp = 0;
  const base = pilot(level, {
    onFrame: (run) => {
      const w = run.world;
      const xi = Math.floor(w.ball.x * 4);
      if (xi >= 0 && tAtX[xi] === undefined) tAtX[xi] = run.time;
      if (run.status === 'play') minInk = Math.min(minInk, w.ink);
      if (w.cp > cp) {
        cp = w.cp;
        cpTimes.push(run.time);
      }
    },
  });
  cpTimes.push(base.time);
  const tAt = (x) => {
    let i = Math.max(0, Math.floor(x * 4));
    while (i > 0 && tAtX[i] === undefined) i--;
    return tAtX[i] ?? 0;
  };
  const longest = Math.max(...cpTimes.slice(1).map((t, i) => t - cpTimes[i]));
  const inkMax = file.params?.inkMax ?? 10;
  const guides = file.guides.map((g, gi) => {
    const when = window(
      Array.from({ length: 33 }, (_, k) => (k - 24) * 0.25),
      (d) => {
        const f = clone(file);
        f.guides[gi].at = g.at + d;
        return works(f, gi);
      },
    );
    const whenS = when ? tAt(g.at + when[1]) - tAt(g.at + when[0]) : 0;
    const len = g.pts ? g.pts.slice(1).reduce((s, p, k) => s + Math.hypot(p[0] - g.pts[k][0], p[1] - g.pts[k][1]), 0) : 0;
    return { at: g.at, dash: !!g.dash, show: g.show || 'falls', len, whenS, when };
  });
  return { id, name: file.name, won: base.finished, time: base.time, par: file.par, inkMax, minInk, longest, cps: (file.checkpoints || []).length, guides };
}

const out = ids.map(report);
if (args.includes('--json')) console.log(JSON.stringify(out, null, 1));
else
  for (const r of out) {
    console.log(`${r.id} ${r.name}: ${r.won ? '' : 'NOT WON '}${r.time.toFixed(1)} s / par ${r.par} · ink ${r.inkMax}, least left ${r.minInk.toFixed(1)} · ${r.cps} checkpoints, longest stretch ${r.longest.toFixed(1)} s`);
    for (const g of r.guides)
      console.log(
        `   at ${String(g.at).padEnd(5)} ${g.dash ? 'dash ' : '     '}${g.show.padEnd(6)} len ${g.len.toFixed(1).padStart(4)}  when ${g.whenS.toFixed(2)} s [${g.when ?? '-'}]`,
      );
  }
