// A scripted player that follows a level's guides: when the ball gets near a guide's
// `at`, it draws the guide's stroke with the pen (point by point, as a hand would) and/or
// dashes.  tools/solve.mjs uses it to record solutions; the editor uses it to preview
// guides.  It only produces inputs -- what gets checked is the replay of those inputs.

import { Run } from './run.js';

const LEAD = 0.1; // s of look-ahead on the trigger, as the oracle's prediction

export function pilot(level, { maxFrames = 60 * 300, onFrame = null, until = null } = {}) {
  const run = new Run(level);
  const guides = level.guides.map((g, i) => ({ ...g, i })); // in file order: the order the ball meets them
  const fired = new Map(); // guide index -> frame it fired
  const reached = [0]; // checkpoint index -> frame it was reached
  let dashWanted = -1;
  let dashTries = 0;
  while (!run.finished && run.frame < maxFrames) {
    const w = run.world;
    if (run.status === 'play') {
      const b = w.ball;
      const xPred = b.x + b.vx * LEAD;
      for (const g of guides) {
        if (fired.has(g.i) || (g.back ? g.at < xPred : g.at > xPred)) continue;
        if (g.below !== null && g.below !== undefined && b.y > g.below) continue;
        fired.set(g.i, run.frame);
        if (g.pts) {
          run.input(['d', ...g.pts[0]]);
          for (let k = 1; k < g.pts.length; k++) {
            const [ax, ay] = g.pts[k - 1];
            const [bx, by] = g.pts[k];
            const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.1));
            for (let j = 1; j <= n; j++) run.input(['m', ax + ((bx - ax) * j) / n, ay + ((by - ay) * j) / n]);
          }
          run.input(['u']);
        }
        if (g.dash) {
          dashWanted = run.frame;
          dashTries = 0;
        }
      }
      if (dashWanted >= 0 && (run.frame - dashWanted) % 12 === 0) {
        if (dashTries++ < 6) run.input(['dash']);
        else dashWanted = -1;
      }
    }
    run.step();
    for (const ev of run.events) {
      if (ev.type === 'dash') dashWanted = -1;
      if (ev.type === 'checkpoint') reached[ev.i] = run.frame;
      if (ev.type === 'respawn') {
        // try again from the checkpoint: re-arm the guides used since it, and (unless
        // it is a switchback checkpoint, held back by `below`) every guide ahead of it
        const cp = level.checkpoints[ev.cp];
        const since = reached[ev.cp] ?? 0;
        for (const g of guides) {
          if (fired.get(g.i) >= since || (cp.below == null && g.at >= cp.at)) fired.delete(g.i);
        }
        dashWanted = -1;
      }
    }
    if (onFrame) onFrame(run);
    run.events.length = 0;
    if (until && until(run)) break;
  }
  return run;
}
