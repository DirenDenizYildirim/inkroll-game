// Progress: best times, seeds kept across runs, seals, unlocking, and a broken store.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Save } from '../../src/game/save.js';

function memory(initial = {}) {
  const m = new Map(Object.entries(initial));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), map: m };
}

test('a finished run is recorded; seeds and par seals accumulate across runs', () => {
  const store = memory();
  const s = new Save(store);
  let news = s.record('w1-1', { time: 20, got: [true, false, false], par: 19 });
  assert.deepEqual(news, { first: true, bestTime: true, seeds: [0], par: false, allSeeds: false });
  news = s.record('w1-1', { time: 18, got: [false, true, true], par: 19 });
  assert.equal(news.first, false);
  assert.equal(news.bestTime, true);
  assert.deepEqual(news.seeds, [1, 2]);
  assert.equal(news.par, true);
  assert.equal(news.allSeeds, true);
  assert.deepEqual(s.seals('w1-1', 3), { done: true, seeds: true, par: true, seedCount: 3, best: 18 });
  // a slower run keeps the best time and the seals
  news = s.record('w1-1', { time: 25, got: [false, false, false], par: 19 });
  assert.equal(news.bestTime, false);
  assert.equal(new Save(store).level('w1-1').best, 18, 'written to storage');
  assert.equal(new Save(store).totalSeeds(), 3);
});

test('settings persist and gain new defaults; reset keeps them', () => {
  const store = memory({ 'roly-gallery:v1': JSON.stringify({ levels: {}, settings: { sfx: 0.2, keys: { dash: ['KeyX'] } } }) });
  const s = new Save(store);
  assert.equal(s.settings.sfx, 0.2);
  assert.equal(s.settings.music, 0.5, 'default for a setting the file did not have');
  assert.deepEqual(s.settings.keys.dash, ['KeyX']);
  assert.deepEqual(s.settings.keys.restart, ['KeyR']);
  s.record('a', { time: 1, got: [], par: 2 });
  s.reset();
  assert.equal(s.level('a'), null);
  assert.equal(s.settings.sfx, 0.2);
});

test('an unreadable or failing store does not break the game', () => {
  const bad = { getItem: () => '{not json', setItem: () => { throw new Error('quota'); } };
  const s = new Save(bad);
  assert.equal(s.level('w1-1'), null);
  s.record('w1-1', { time: 10, got: [true], par: 12 });
  assert.equal(s.seals('w1-1', 1).done, true);
});
