// A rough stand-in for a person: plays each level many times with the guide strokes, but
// reacting late, drawing at hand speed instead of in one frame, and with the broad errors
// of a hand -- each end of a stroke a few centimetres off, the whole stroke a little high
// or low, an arch a little taller or flatter -- and dashing when the hero stalls.  (Errors
// point by point would draw jagged lines no one draws: the brush smooths a hand's tremor.)
// Reports how often it finishes without a fall and how many falls it takes on average:
// a check that a level is hard but fair rather than fiddly.  Fiddly levels collapse under
// small errors; fair ones degrade gently.  It also names the places it falls most: the
// level's hot spots.  It is not calibrated against people -- it redraws the same shape
// whatever the hero's speed, where a person adapts -- so read it as a finder of fiddly
// spots and a comparison between levels, not as a prediction of any one player.
//
//   node tools/sloppy.mjs <id> ... | --all   [--tries 24] [--wobble 0.06] [--late 0.25]

import { readFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileLevel } from '../src/level.js';
import { Run } from '../src/run.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? Number(args[args.indexOf(k) + 1]) : d);
const TRIES = opt('--tries', 24);
const WOBBLE = opt('--wobble', 0.06); // m, sd of an end's error (the rest scale with it)
const LATE = opt('--late', 0.25); // s, the most a reaction lags
let ids = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--') && args[i - 1] !== '--all'));
if (args.includes('--all')) {
  const index = JSON.parse(readFileSync(join(ROOT, 'levels', 'index.json'), 'utf8'));
  ids = [...index.worlds.flatMap((w) => w.levels), ...index.bonus.map((b) => b.id || b)];
}

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
const gauss = (r) => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());

// The stroke as a hand would draw it: ends moved, the whole raised or lowered, and its
// bulge away from the straight line between its ends scaled.
function smudge(pts, r) {
  const [x0, y0] = pts[0];
  const [x1, y1] = pts[pts.length - 1];
  const nx0 = x0 + gauss(r) * WOBBLE;
  const nx1 = x1 + gauss(r) * WOBBLE;
  const lift = gauss(r) * WOBBLE * 0.6;
  const ny0 = y0 + lift + gauss(r) * WOBBLE * 0.5;
  const ny1 = y1 + lift + gauss(r) * WOBBLE * 0.5;
  const bulge = 1 + gauss(r) * 0.2;
  return pts.map(([x, y]) => {
    const t = x1 === x0 ? 0 : (x - x0) / (x1 - x0);
    const chord = y0 + (y1 - y0) * t;
    return [nx0 + (nx1 - nx0) * t, ny0 + (ny1 - ny0) * t + (y - chord) * bulge];
  });
}

export function sloppy(level, seed, { maxFrames = 60 * 120, onDeath = null } = {}) {
  const r = rng(seed);
  const run = new Run(level);
  const guides = level.guides.map((g, i) => ({ ...g, i })).sort((a, b) => a.at - b.at);
  const fired = new Map(); // guide index -> frame it fired
  const reached = [0]; // checkpoint index -> frame it was reached
  const queue = []; // [frame, input]
  let dashAt = -1;
  let stalled = 0;
  let here = null;
  let best = -Infinity; // furthest x this life, and when it was reached
  let bestAt = 0;
  const headwind = (level.winds || []).some((w) => w.ax < 0);
  while (!run.finished && run.frame < maxFrames) {
    const b = run.world.ball;
    if (run.status === 'play') {
      for (const g of guides) {
        const xPred = b.x + b.vx * 0.1;
        if (fired.has(g.i) || (g.back ? g.at < xPred : g.at > xPred)) continue;
        if (g.below != null && b.y > g.below) continue;
        fired.set(g.i, run.frame);
        let f = run.frame + Math.round(r() * LATE * 60);
        if (g.pts) {
          const pts = smudge(g.pts, r);
          const speed = 6 + r() * 4; // m/s of the pen
          queue.push([f, ['d', ...pts[0]]]);
          let carry = 0;
          for (let k = 1; k < pts.length; k++) {
            const [ax, ay] = pts[k - 1];
            const [bx, by] = pts[k];
            const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.05));
            for (let j = 1; j <= n; j++) {
              carry += Math.hypot(bx - ax, by - ay) / n;
              queue.push([f + Math.floor((carry / speed) * 60), ['m', ax + ((bx - ax) * j) / n, ay + ((by - ay) * j) / n]]);
            }
          }
          f += Math.floor((carry / speed) * 60) + 1;
          queue.push([f, ['u']]);
        }
        if (g.dash) dashAt = f + Math.round(r() * 0.15 * 60);
      }
    }
    // blown back past a dash mark by a headwind: a person dashes there again
    if (headwind && run.status === 'play' && b.vx < 0) {
      for (const g of guides) if (g.dash && !g.back && fired.has(g.i) && b.x < g.at - 1) fired.delete(g.i);
    }
    while (queue.length && queue[0][0] <= run.frame) run.input(queue.shift()[1]);
    if (dashAt >= 0 && run.frame >= dashAt && run.status === 'play') {
      run.input(['dash']);
      if (run.world.dashCooldown <= 0) dashAt += 12;
      else dashAt = -1;
    }
    // stalled on a bump or a bad line: a person dashes
    if (run.status === 'play' && Math.hypot(b.vx, b.vy) < 0.4) stalled++;
    else stalled = 0;
    if (stalled > 24 && run.world.dashCooldown <= 0) {
      run.input(['dash']);
      stalled = 0;
    }
    // stuck for two seconds (a line too short or too low, now faded, left the hero against
    // a step it cannot climb): go back to the checkpoint, as the game offers (counts as a fall)
    if (run.frame % 120 === 0) {
      if (here && run.status === 'play' && Math.hypot(b.x - here.x, b.y - here.y) < 0.5) {
        run.stuck = (run.stuck || 0) + 1;
        run.input(['back']);
      }
      here = { x: b.x, y: b.y };
    }
    // rocking back and forth for 8 s without getting further (a wind it cannot beat): the same
    if (run.status === 'play' && b.x > best + 0.5) {
      best = b.x;
      bestAt = run.frame;
    } else if (run.status === 'play' && run.frame - bestAt > 8 * 60) {
      run.stuck = (run.stuck || 0) + 1;
      run.input(['back']);
      bestAt = run.frame;
    }
    run.step();
    for (const ev of run.events) {
      if (ev.type === 'checkpoint') reached[ev.i] = run.frame;
      if (ev.type === 'death' && onDeath) onDeath(run.world.ball.x, run);
      if (ev.type === 'respawn') {
        best = -Infinity;
        bestAt = run.frame;
        // as the pilot does, the strokes used since this checkpoint come back; and a person
        // redraws whatever still lies ahead of the hero (not on a switchback, where "ahead"
        // is not to the right)
        const cp = level.checkpoints[ev.cp];
        const since = reached[ev.cp] ?? 0;
        for (const g of guides) {
          const ahead = g.pts ? Math.max(...g.pts.map((p) => p[0])) > cp.x : g.at >= cp.x - 0.3;
          if (fired.get(g.i) >= since || (cp.below == null && (g.at >= cp.at || ahead))) fired.delete(g.i);
        }
        queue.length = 0;
        dashAt = -1;
        run.input(['u']);
      }
    }
    run.events.length = 0;
  }
  return run;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const id of ids) {
    const level = compileLevel(JSON.parse(readFileSync(join(ROOT, 'levels', `${id}.json`), 'utf8')));
    let clean = 0;
    let won = 0;
    let falls = 0;
    let seeds = 0;
    let stuck = 0;
    const where = new Map();
    for (let t = 0; t < TRIES; t++) {
      const run = sloppy(level, 1000 + t * 7919, { onDeath: (x) => where.set(Math.round(x), (where.get(Math.round(x)) || 0) + 1) });
      if (run.finished) won++;
      if (run.finished && run.falls === 0) clean++;
      falls += run.falls;
      seeds += run.pickupCount;
      stuck += run.stuck || 0;
    }
    console.log(
      `${id.padEnd(6)} clean ${String(Math.round((100 * clean) / TRIES)).padStart(3)}%  won ${String(Math.round((100 * won) / TRIES)).padStart(3)}%  ` +
        `falls/try ${(falls / TRIES).toFixed(1).padStart(4)}  of which stuck ${(stuck / TRIES).toFixed(1)}  seeds/try ${(seeds / TRIES).toFixed(1)}/${level.pickups.length}` +
        (where.size ? `  falls at ${[...where].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([x, n]) => `x=${x} (${n})`).join(', ')}` : ''),
    );
  }
}
