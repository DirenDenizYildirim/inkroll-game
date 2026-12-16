// No level ships without a passing replay: every level file has a recorded input
// sequence in solutions/, and replaying it on the fixed-step simulation must finish the
// level, on the recorded frame, within par.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { compileLevel, validateLevel } from '../../src/level.js';
import { replay } from '../../src/run.js';

const root = new URL('../../', import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
const files = readdirSync(new URL('levels/', root)).filter((f) => f.endsWith('.json') && f !== 'index.json');
const index = read('levels/index.json');

test('every level file is valid and named after its id', () => {
  for (const f of files) {
    const L = read(`levels/${f}`);
    assert.deepEqual(validateLevel(L), [], f);
    assert.equal(`${L.id}.json`, f);
  }
});

test('the campaign index lists existing levels, each once', () => {
  const ids = [...index.worlds.flatMap((w) => w.levels), ...(index.bonus || []).map((b) => b.id || b)];
  assert.equal(new Set(ids).size, ids.length, 'duplicate level in index');
  for (const id of ids) assert.ok(files.includes(`${id}.json`), `index names missing level ${id}`);
});

for (const f of files) {
  const id = f.slice(0, -5);
  test(`solution replays: ${id}`, () => {
    const path = new URL(`solutions/${id}.json`, root);
    assert.ok(existsSync(path), `no solution recorded for ${id}`);
    const L = read(`levels/${f}`);
    const sol = read(`solutions/${id}.json`);
    const run = replay(compileLevel(L), sol.inputs);
    assert.ok(run.finished, `${id}: not finished (ball at x=${run.world.ball.x.toFixed(2)})`);
    assert.equal(run.frame, sol.frames, `${id}: finished on frame ${run.frame}, recorded ${sol.frames}`);
    assert.equal(run.falls, sol.falls, `${id}: falls`);
    assert.ok(run.time <= L.par, `${id}: ${run.time.toFixed(2)} s is over par ${L.par}`);
  });
}
