// Human rules must not make any level unsolvable: draw each reference stroke with the pen
// (segment by segment, as a player would), dash as the oracle would, and every campaign
// level has to be won.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BENCHMARK_WORLDS } from '../../engine/bench/benchmark_levels.js';
import { buildLevel } from '../../engine/bench/levelgen.js';
import { World } from '../../engine/world.js';

// inkroll-canvas ran these over its campaign module, a thin wrapper over the benchmark
// levels.  This game does not carry that campaign, so the same levels are built here the
// same way (campaign.build == buildLevel({id, seed, prims}) with scenery faces on).
const WORLDS = BENCHMARK_WORLDS.map((w, wi) => ({
  levels: w.levels.map((l, li) => ({
    ...l,
    label: `${wi + 1}-${li + 1}`,
    referenceTime: l.oracle_decisions / 10,
  })),
}));
const build = (ref, opts) => buildLevel({ id: ref.id, seed: ref.seed, prims: ref.prims }, opts);

export function penPilot(level, { maxFrames = 60 * 90 } = {}) {
  const w = new World(level);
  const fired = new Set();
  let pending = null;
  while (w.status === 'play' && w.frame < maxFrames) {
    const b = w.ball;
    if (pending !== null) {
      const r = level.rules[pending];
      if (b.x < r.x_end && b.vx < r.dash_below_v) {
        if (w.canDash()) {
          w.requestDash();
          pending = null;
        }
      } else pending = null;
    } else {
      const xPred = b.x + b.vx * 0.1;
      const i = level.rules.findIndex((r, k) => !fired.has(k) && r.trigger_x <= xPred);
      if (i >= 0) {
        fired.add(i);
        const r = level.rules[i];
        if (r.has_stroke) {
          w.penDown(...r.pts[0]);
          for (let k = 1; k < r.pts.length; k++) {
            for (let j = 1; j <= 3; j++) {
              const [ax, ay] = r.pts[k - 1];
              const [bx, by] = r.pts[k];
              w.penMove(ax + ((bx - ax) * j) / 3, ay + ((by - ay) * j) / 3);
            }
          }
          w.penUp();
        }
        pending = r.dash_below_v > 0 ? i : null;
      }
    }
    w.step();
  }
  return w;
}

test('every campaign level is won under human rules with the reference strokes', () => {
  const lines = [];
  for (const world of WORLDS) {
    for (const l of world.levels) {
      const w = penPilot(build(l));
      lines.push(`${l.label} ${l.id}: ${w.status} in ${w.time.toFixed(1)} s (reference ${l.referenceTime.toFixed(1)} s)`);
      assert.equal(w.status, 'won', `${l.id}: ${w.status} (${w.cause}) at x=${w.ball.x.toFixed(2)}`);
    }
  }
  console.log(lines.join('\n'));
});

test('checkpoint respawn puts the ball back on the ground, rolling', () => {
  for (const world of WORLDS) {
    for (const l of world.levels) {
      const lv = build(l);
      for (let cp = 0; cp < lv.checkpoints.length; cp++) {
        const w = new World(lv);
        w.reset(cp);
        for (let f = 0; f < 30; f++) w.step();
        assert.equal(w.status, 'play', `${l.id} cp ${cp}`);
        assert.ok(w.inContact, `${l.id} cp ${cp}: airborne after respawn`);
        assert.ok(w.ball.vx > 0.5, `${l.id} cp ${cp}: vx ${w.ball.vx}`);
      }
    }
  }
});
