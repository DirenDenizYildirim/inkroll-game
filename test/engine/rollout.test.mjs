// The JS physics against inkroll's JAX environment.  The fixture records the oracle
// playing campaign levels in JAX: every decision's action and the ball state after it.
// Here the same actions are replayed on the JS port under agent rules.
//
// JAX runs in float32 and the port in float64, so trajectories agree to rounding and
// drift apart slowly through contact; what must match is where the ball goes and how
// each run ends.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { BENCHMARK_WORLDS } from '../../engine/bench/benchmark_levels.js';
import { buildLevel } from '../../engine/bench/levelgen.js';
import { World } from '../../engine/world.js';
import { P } from '../../engine/params.js';
import { oracleRun } from '../../engine/bench/oracle.js';

const FIX = new URL('../fixtures/reference_rollouts.json', import.meta.url);
const fixture = existsSync(FIX) ? JSON.parse(readFileSync(FIX, 'utf8')) : null;
const levels = Object.fromEntries(BENCHMARK_WORLDS.flatMap((w) => w.levels.map((l) => [l.id, l])));

function replay(ro) {
  const lv = buildLevel({ prims: levels[ro.id].prims }, { faces: false });
  const w = new World(lv, { agent: true });
  let maxErr = 0;
  let errAt = [];
  const errs = [];
  for (const rec of ro.steps) {
    if (rec.stroke) w.actionQueue.push({ type: 'stroke', world: rec.stroke });
    else if (rec.d === 1) w.actionQueue.push({ type: 'dash' });
    for (let f = 0; f < P.ACTION_REPEAT && w.status === 'play'; f++) w.step();
    const e = Math.hypot(w.ball.x - rec.pos[0], w.ball.y - rec.pos[1]);
    errs.push(e);
    if (e > maxErr) {
      maxErr = e;
      errAt = [w.t, rec.pos, [w.ball.x, w.ball.y]];
    }
    if (rec.outcome) break;
  }
  return { w, maxErr, errAt, errs };
}

test('JAX oracle rollouts replay on the JS physics', { skip: !fixture && 'no fixture' }, () => {
  const report = [];
  for (const ro of fixture.rollouts) {
    const last = ro.steps[ro.steps.length - 1];
    const { w, maxErr, errs } = replay(ro);
    const median = [...errs].sort((a, b) => a - b)[Math.floor(errs.length / 2)];
    report.push(`${ro.id}: ${ro.steps.length} decisions, JAX ${last.outcome}, JS ${w.status}, max err ${maxErr.toFixed(4)} m, median ${median.toFixed(5)} m`);
    const want = { success: 'won', death: 'dead', timeout: 'timeout' }[last.outcome];
    assert.equal(w.status, want, `${ro.id}: outcome`);
    assert.ok(Math.abs(w.t - ro.steps.length) <= 1, `${ro.id}: ended at decision ${w.t}, JAX ${ro.steps.length}`);
    assert.ok(maxErr < 0.05, `${ro.id}: position error ${maxErr} m`);
    assert.ok(median < 0.005, `${ro.id}: median position error ${median} m`);
  }
  console.log(report.join('\n'));
});

test('the JS oracle finishes every campaign level like the JAX oracle', () => {
  for (const w of BENCHMARK_WORLDS) {
    for (const l of w.levels) {
      const r = oracleRun(buildLevel({ prims: l.prims }, { faces: false }));
      assert.equal(r.status, 'won', `${l.id}`);
      assert.ok(Math.abs(r.decisions - l.oracle_decisions) <= 2, `${l.id}: ${r.decisions} vs JAX ${l.oracle_decisions}`);
    }
  }
});
