import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compileLevel, validateLevel } from '../../src/level.js';
import { Run } from '../../src/run.js';

const read = (id) => JSON.parse(readFileSync(new URL(`../../levels/${id}.json`, import.meta.url), 'utf8'));

test('the blank level validates and compiles', () => {
  const L = read('blank');
  assert.deepEqual(validateLevel(L), []);
  const lv = compileLevel(L);
  assert.equal(lv.segments.length, 8);
  assert.equal(lv.checkpoints.length, 1);
  assert.ok(lv.killY < 0);
});

test('the blank level is won with no input at all', () => {
  const run = new Run(compileLevel(read('blank')));
  while (!run.finished && run.frame < 60 * 30) run.step();
  assert.ok(run.finished, `ball at x=${run.world.ball.x}`);
  assert.equal(run.falls, 0);
});

test('validation lists every problem', () => {
  const bad = { format: 1, id: 'Bad Id', name: '', start: [0], goal: [1, 1, 0, 0], par: -1, terrain: [] };
  const p = validateLevel(bad);
  assert.ok(p.length >= 6, p.join('\n'));
  assert.throws(() => compileLevel(bad), /level Bad Id/);
});

test('a fall respawns at the last checkpoint after a fixed number of frames', () => {
  const L = read('blank');
  L.terrain = [{ pts: [[-0.6, -3], [-0.6, 3], [0, 3], [0, 0], [3, 0], [3, -3]] }];
  L.checkpoints = [{ x: 1.5, y: 0 }];
  const run = new Run(compileLevel(L));
  run.dash();
  let respawnAt = -1;
  let deathAt = -1;
  while (run.frame < 60 * 10 && respawnAt < 0) {
    run.step();
    for (const e of run.events) {
      if (e.type === 'death') deathAt = run.frame;
      if (e.type === 'respawn') respawnAt = run.frame;
    }
    run.events.length = 0;
  }
  assert.equal(run.falls, 1);
  assert.equal(respawnAt - deathAt, 51);
  assert.equal(run.world.cp, 1);
  assert.equal(run.world.ball.x, 1.5);
});
