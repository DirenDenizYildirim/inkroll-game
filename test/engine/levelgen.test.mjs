// The JS level builder against inkroll's own generator.  The fixture holds the geometry
// and oracle rules that inkroll's generate_level produced for every campaign level
// (tools/export_levels.py); src/benchmark_levels.js holds only the sampled parameters.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { BENCHMARK_WORLDS } from '../../engine/bench/benchmark_levels.js';
import { buildLevel } from '../../engine/bench/levelgen.js';

const FIX = new URL('../fixtures/benchmark_geometry.json', import.meta.url);
const TOL = 2e-4; // the fixture is float32 rounded to 5 decimals

const close = (a, b, what) => assert.ok(Math.abs(a - b) <= TOL, `${what}: ${a} vs ${b}`);

function sameSegments(js, ref, id) {
  const key = (s) => s.map((v) => Math.round(v * 1000)).join(',');
  const norm = (s) => (s[0] < s[2] || (s[0] === s[2] && s[1] <= s[3]) ? s : [s[2], s[3], s[0], s[1]]);
  const a = js.map(norm).sort((p, q) => key(p).localeCompare(key(q)));
  const b = ref.map(norm).sort((p, q) => key(p).localeCompare(key(q)));
  assert.equal(a.length, b.length, `${id}: segment count`);
  a.forEach((s, i) => s.forEach((v, k) => close(v, b[i][k], `${id} segment ${i}`)));
}

const fixture = existsSync(FIX) ? JSON.parse(readFileSync(FIX, 'utf8')) : null;

test('every campaign level rebuilds exactly as inkroll generated it', { skip: !fixture && 'no fixture' }, () => {
  let n = 0;
  for (const w of BENCHMARK_WORLDS) {
    for (const l of w.levels) {
      const ref = fixture.levels[l.id];
      assert.ok(ref, `fixture has ${l.id}`);
      const lv = buildLevel({ prims: l.prims }, { faces: false });
      sameSegments(lv.segments, ref.segments, l.id);
      assert.equal(lv.hazards.length, ref.hazards.length);
      lv.hazards.forEach((h, i) => [...h.lo, ...h.hi].forEach((v, k) => close(v, ref.hazards[i][k], `${l.id} hazard`)));
      assert.equal(lv.fallers.length, ref.fallers.length);
      lv.fallers.forEach((f, i) => {
        close(f.trigger_x, ref.fallers[i].trigger_x, `${l.id} faller trigger`);
        close(f.spawn[0], ref.fallers[i].spawn[0], `${l.id} faller x`);
        close(f.spawn[1], ref.fallers[i].spawn[1], `${l.id} faller y`);
      });
      lv.goal.forEach((v, k) => close(v, ref.goal[k], `${l.id} goal`));
      close(lv.length, ref.length, `${l.id} length`);
      close(lv.killY, ref.kill_y, `${l.id} kill_y`);
      assert.equal(lv.rules.length, ref.rules.length, `${l.id} rule count`);
      lv.rules.forEach((r, i) => {
        const q = ref.rules[i];
        close(r.trigger_x, q.trigger_x, `${l.id} rule trigger`);
        close(r.dash_below_v, q.dash_below_v, `${l.id} rule dash`);
        close(r.x_end, q.x_end, `${l.id} rule x_end`);
        assert.equal(r.has_stroke, q.has_stroke);
        if (r.has_stroke) r.pts.forEach((p, k) => p.forEach((v, j) => close(v, q.pts[k][j], `${l.id} rule pts`)));
      });
      n++;
    }
  }
  assert.ok(n >= 15);
});

test('scenery faces never share a corner with a real collider', () => {
  for (const w of BENCHMARK_WORLDS) {
    for (const l of w.levels) {
      const lv = buildLevel({ prims: l.prims });
      const ends = lv.segments.flatMap((s) => [[s[0], s[1]], [s[2], s[3]]]);
      for (const f of lv.faces) {
        for (const p of [[f[0], f[1]], [f[2], f[3]]]) {
          for (const e of ends) assert.ok(Math.hypot(p[0] - e[0], p[1] - e[1]) > 0.02, `${l.id}: face corner`);
        }
      }
    }
  }
});
