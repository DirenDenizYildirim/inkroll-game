// The two hooks the game adds to the frame loop (DECISIONS 12-13): polyline links on
// static terrain, and per-level ink rules.  Neither touches the contact model.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { P } from '../../engine/params.js';
import { World } from '../../engine/world.js';

const R = P.BALL_RADIUS;

function level(segments, extra = {}) {
  return {
    segments, faces: [], hazards: [], fallers: [], goal: [900, 0, 901, 1], killY: -50,
    checkpoints: [{ x: 0, y: 0, at: 0 }], ...extra,
  };
}

// A gentle convex hill (radius 20 m) as a polyline of 0.25 m pieces, optionally linked.
function hill(linked) {
  const Rh = 20;
  const pts = [];
  for (let a = 0.35; a >= -0.35; a -= 0.0125) pts.push([Rh * Math.sin(-a), Rh * Math.cos(a) - Rh]);
  return pts.slice(1).map((q, i) => {
    const s = [pts[i][0], pts[i][1], q[0], q[1]];
    if (linked) s.push(i > 0 ? i - 1 : -1, i < pts.length - 2 ? i + 1 : -1);
    return s;
  });
}

function maxHop(linked) {
  const segs = hill(linked);
  const w = new World(level(segs, { checkpoints: [{ x: segs[2][0], y: segs[2][1], at: 0 }] }));
  w.ball.vx = 6;
  let hop = 0;
  for (let f = 0; f < 90; f++) {
    w.step();
    const d = Math.hypot(w.ball.x, w.ball.y + 20) - 20 - R;
    if (Math.abs(w.ball.x) < 5) hop = Math.max(hop, d);
  }
  return hop;
}

test('linked terrain: a ball rolls over many joints without hopping', () => {
  const linked = maxHop(true);
  const unlinked = maxHop(false);
  assert.ok(linked < 0.002, `linked hop ${linked}`);
  assert.ok(linked <= unlinked + 1e-9, `linked ${linked} vs unlinked ${unlinked}`);
});

test('unlinked static segments behave exactly as before (benchmark path)', () => {
  const a = new World(level([[-5, 0, 50, 0]]));
  const b = new World(level([[-5, 0, 50, 0, -1, -1]]));
  for (let f = 0; f < 120; f++) {
    a.step();
    b.step();
  }
  assert.equal(a.ball.x, b.ball.x);
  assert.equal(a.ball.y, b.ball.y);
});

test('per-level ink: supply, refill and lifetime come from level.params', () => {
  const w = new World(level([[-5, 0, 50, 0]], { params: { inkMax: 4, inkRefill: 1, inkLife: 1.5 } }));
  assert.equal(w.ink, 4);
  w.penDown(3, 1);
  for (let i = 1; i <= 10; i++) w.penMove(3 + i * 0.3, 1);
  w.penUp();
  w.step();
  const laid = w.segs.reduce((s, g) => s + g.len, 0);
  assert.ok(laid > 2.5 && laid <= 4 + 1e-9, `laid ${laid}`);
  assert.ok(Math.abs(w.ink - (4 - laid + 1 / 60)) < 1e-9);
  for (let f = 2; f < 90; f++) w.step();
  assert.ok(w.segs.length > 0, 'still there at 1.5 s - 1 frame');
  w.step();
  assert.equal(w.segs.length, 0, 'gone at 1.5 s');
  for (let f = 0; f < 600; f++) w.step();
  assert.equal(w.ink, 4, 'refills to the level cap, not INK_MAX');
});

test('levels without params keep the benchmark ink rules', () => {
  const w = new World(level([[-5, 0, 50, 0]]));
  assert.equal(w.inkMax, P.INK_MAX);
  assert.equal(w.inkRefill, P.INK_REFILL_RATE);
  assert.equal(w.lifeFrames, 180);
});
