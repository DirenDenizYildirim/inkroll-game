// The campaign index: every room's levels load and compile, and levels unlock in order.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Campaign } from '../../src/game/campaign.js';
import { Save } from '../../src/game/save.js';
import { BACKDROPS } from '../../src/render/backdrops/index.js';

const root = new URL('../../', import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
const index = read('levels/index.json');
const files = {};
for (const id of [...index.worlds.flatMap((w) => w.levels), ...(index.bonus || []).map((b) => b.id || b)]) files[id] = read(`levels/${id}.json`);
const store = () => ({ m: new Map(), getItem(k) { return this.m.get(k) ?? null; }, setItem(k, v) { this.m.set(k, v); } });

test('every campaign level names a painting that exists, and compiles', () => {
  const c = new Campaign(index, files);
  for (const e of c.order) {
    assert.ok(BACKDROPS[files[e.id].backdrop], `${e.id}: unknown backdrop ${files[e.id].backdrop}`);
    assert.ok(e.art && e.art.title && e.art.year, `${e.id}: painting label`);
    assert.ok(c.level(e.id).segments.length > 0);
    assert.equal(e.seeds, 3, `${e.id}: three seeds per level`);
    assert.ok(files[e.id].checkpoints && files[e.id].checkpoints.length > 0, `${e.id}: checkpoints`);
  }
});

test('levels open one after another', () => {
  const c = new Campaign(index, files);
  const s = new Save(store());
  const [a, b, d] = c.order;
  assert.equal(c.unlocked(a.id, s), true);
  assert.equal(c.unlocked(b.id, s), false);
  s.record(a.id, { time: 99, got: [false, false, false], par: 1 });
  assert.equal(c.unlocked(b.id, s), true);
  assert.equal(c.unlocked(d.id, s), false);
  assert.equal(c.next(a.id).id, b.id);
  assert.equal(c.next(c.order.at(-1).id), null);
});

test('"Open every level" opens every room and every plate at once', () => {
  const c = new Campaign(index, files);
  const s = new Save(store());
  s.settings.openAll = true;
  for (const e of [...c.order, ...c.bonus]) assert.equal(c.unlocked(e.id, s), true, e.id);
  s.settings.openAll = false;
  assert.equal(c.unlocked(c.order[1].id, s), false);
});
