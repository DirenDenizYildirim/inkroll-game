// Closed-form and scenario checks for the ported contact model, after inkroll's
// tests/test_analytic.py and tests/test_scenarios.py.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { P, DT, FEEL } from '../../engine/params.js';
import { Colliders, bodySubstep } from '../../engine/physics.js';
import { World } from '../../engine/world.js';

const R = P.BALL_RADIUS;
const G = Math.abs(P.G);
const SUBSTEPS_PER_S = P.PHYSICS_HZ * P.SUBSTEPS;

function colliders(segs, polyline = false) {
  const c = new Colliders();
  segs.forEach((s, i) => {
    const k = c.add(...s);
    if (polyline && i > 0) {
      c.next[k - 1] = k;
      c.prev[k] = k - 1;
    }
  });
  return c;
}

function run(ball, col, n, r = R) {
  const trace = [];
  for (let i = 0; i < n; i++) {
    bodySubstep(ball, r, col);
    trace.push({ x: ball.x, y: ball.y, vx: ball.vx, vy: ball.vy });
  }
  return trace;
}

// A bare level for World: one long floor, nothing else.
function flatLevel(extra = {}) {
  return {
    segments: [[-20, 0, 200, 0]],
    faces: [],
    hazards: [],
    fallers: [],
    rules: [],
    prims: [],
    goal: [500, 0, 501, 1],
    length: 200,
    killY: -50,
    checkpoints: [{ x: 1, y: 0, at: 0 }],
    ...extra,
  };
}

test('free fall matches the semi-implicit Euler closed form', () => {
  const ball = { x: 0, y: 5, vx: 0, vy: 0 };
  const n = SUBSTEPS_PER_S;
  run(ball, colliders([]), n);
  const yDiscrete = 5 - 0.5 * G * DT * DT * n * (n + 1);
  assert.ok(Math.abs(ball.y - yDiscrete) < 1e-9, `${ball.y} vs ${yDiscrete}`);
  const bias = 0.5 * G * DT;
  assert.ok(Math.abs(ball.y - (5 - 0.5 * G)) <= bias + 1e-6);
});

test('coast-down pins the friction rate', () => {
  const ball = { x: 0, y: R, vx: 5, vy: 0 };
  run(ball, colliders([[-10, 0, 100, 0]]), 2 * SUBSTEPS_PER_S);
  const expected = 5 * Math.exp(-P.FRICTION_RATE * 2);
  assert.ok(Math.abs(ball.vx - expected) / expected < 1e-3, `${ball.vx} vs ${expected}`);
  assert.ok(Math.abs(ball.vy) < 1e-4);
  assert.ok(Math.abs(ball.y - R) < 1e-3);
});

test('frictionless-ish slope: speed after 4 m of a 30 degree incline', () => {
  const th = (30 * Math.PI) / 180;
  const d = [Math.cos(th), -Math.sin(th)];
  const L = 6;
  const a = [0, 0];
  const b = [L * d[0], L * d[1]];
  const n = [Math.sin(th), Math.cos(th)];
  const ball = { x: a[0] + n[0] * R + 0.05 * d[0], y: a[1] + n[1] * R + 0.05 * d[1], vx: 0, vy: 0 };
  const trace = run(ball, colliders([[a[0], a[1], b[0], b[1]]]), 400);
  const s = trace.map((q) => (q.x - a[0]) * d[0] + (q.y - a[1]) * d[1]);
  const v = trace.map((q) => q.vx * d[0] + q.vy * d[1]);
  const i = s.findIndex((x) => x >= 4);
  assert.ok(i > 0);
  // continuous solution of dv/dt = g sin(th) - lambda v, integrated to s = 4
  const acc = G * Math.sin(th);
  const lam = P.FRICTION_RATE;
  let vv = 0;
  let ss = 0.05;
  const h = 1e-4;
  while (ss < 4) {
    vv += (acc - lam * vv) * h;
    ss += vv * h;
  }
  assert.ok(Math.abs(v[i] - vv) / vv < 0.03, `${v[i]} vs ${vv}`);
});

test('a resting ball stays at rest (no micro-bounce)', () => {
  const ball = { x: 0, y: R, vx: 0, vy: 0 };
  const trace = run(ball, colliders([[-10, 0, 10, 0]]), 3 * SUBSTEPS_PER_S);
  for (const q of trace) {
    assert.ok(Math.abs(q.y - R) < 2e-3, `y=${q.y}`);
    assert.ok(Math.abs(q.vy) < 0.1);
  }
});

test('no tunnelling through a drawn line at max speed, any angle', () => {
  for (const deg of [90, 60, 45, 30, 10]) {
    const th = (deg * Math.PI) / 180;
    const d = [Math.cos(th), Math.sin(th)];
    const a = [-3 * d[0], -3 * d[1]];
    const b = [3 * d[0], 3 * d[1]];
    const pts = Array.from({ length: 8 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / 7, a[1] + ((b[1] - a[1]) * i) / 7]);
    const segs = pts.slice(1).map((q, i) => [pts[i][0], pts[i][1], q[0], q[1]]);
    const ball = { x: -2, y: 0, vx: P.MAX_SPEED, vy: 0 };
    const side = (q) => Math.sign((b[0] - a[0]) * (q.y - a[1]) - (b[1] - a[1]) * (q.x - a[0]));
    const s0 = side(ball);
    const trace = run(ball, colliders(segs, true), SUBSTEPS_PER_S / 2);
    for (const q of trace) {
      const along = q.x * d[0] + q.y * d[1];
      if (Math.abs(along) <= 3) assert.equal(side(q), s0, `crossed at ${deg} deg`);
    }
  }
});

test('ball dropped onto the apex of a bent stroke rests on it (DECISIONS 109)', () => {
  const pts = [[-1, 0], [-0.5, 0.2], [0, 0.4], [0.5, 0.2], [1, 0]];
  const segs = pts.slice(1).map((q, i) => [pts[i][0], pts[i][1], q[0], q[1]]);
  const ball = { x: 0, y: 1.2, vx: 0, vy: 0 };
  const trace = run(ball, colliders(segs, true), SUBSTEPS_PER_S / 2);
  const minY = Math.min(...trace.map((q) => q.y));
  assert.ok(minY > 0.4 + R - 0.02, `fell through: min y ${minY}`);
});

test('world: dash adds DASH_DV and respects the cooldown', () => {
  const w = new World(flatLevel());
  w.step();
  const vx0 = w.ball.vx;
  w.requestDash();
  w.step();
  assert.ok(w.ball.vx > vx0 + P.DASH_DV - 0.1);
  const vx1 = w.ball.vx;
  w.requestDash(); // buffered, but on cooldown for 1 s
  w.step();
  assert.ok(w.ball.vx <= vx1 + 1e-9);
});

test('world: ink is laid while drawing, costs its length and refills', () => {
  const w = new World(flatLevel());
  w.penDown(3, 0.5);
  for (let i = 1; i <= 20; i++) w.penMove(3 + i * 0.1, 0.5);
  w.penUp();
  w.step();
  // the pen tip trails the pointer by the stabiliser's string
  const want = 2 - FEEL.PEN_STRING;
  const len = w.segs.reduce((a, s) => a + s.len, 0);
  assert.ok(Math.abs(len - want) < 1e-9, `laid ${len}`);
  assert.ok(Math.abs(w.ink - (P.INK_MAX - want + P.INK_REFILL_RATE / P.PHYSICS_HZ)) < 1e-9);
  // consecutive pieces are linked into one polyline
  assert.ok(w.segs.slice(1).every((s, i) => s.prev === w.segs[i]));
});

test('world: segments that would touch the ball are skipped, the rest are kept', () => {
  const w = new World(flatLevel());
  const { x, y } = w.ball;
  w.penDown(x - 1, y);
  for (let i = 1; i <= 20; i++) w.penMove(x - 1 + i * 0.1, y);
  w.step();
  for (const s of w.segs) {
    const cx = Math.max(Math.min(x, Math.max(s.ax, s.bx)), Math.min(s.ax, s.bx));
    assert.ok(Math.hypot(cx - x, s.ay - y) > R);
  }
  assert.ok(w.segs.length >= 10);
});

test('world: ink expires after LINE_LIFETIME', () => {
  const w = new World(flatLevel());
  w.penDown(5, 1);
  w.penMove(6, 1);
  w.step();
  assert.equal(w.segs.length > 0, true);
  for (let i = 0; i < P.LINE_LIFETIME * P.PHYSICS_HZ - 2; i++) w.step();
  assert.equal(w.segs.length > 0, true);
  w.step();
  assert.equal(w.segs.length, 0);
});

test('world: agent rules refuse a stroke through the ball and one it cannot afford', () => {
  const w = new World(flatLevel(), { agent: true });
  const { x, y } = w.ball;
  w.submitAgentStroke([[x - 1, y], [x + 1, y]]);
  w.step();
  assert.equal(w.segs.length, 0);
  assert.ok(w.events.some((e) => e.type === 'reject' && e.reason === 'overlap'));
  w.events.length = 0;
  for (let i = 0; i < 5; i++) w.step();
  w.ink = 0.5;
  w.submitAgentStroke([[x + 1, y + 1], [x + 1.9, y + 1.9]]);
  w.step();
  assert.ok(w.events.some((e) => e.type === 'reject' && e.reason === 'ink'));
});

test('world: a jittery hand-drawn line is smooth enough to roll on at speed', () => {
  const level = flatLevel({ segments: [[-20, 0, 2, 0]], checkpoints: [{ x: 1.95, y: 0, at: 0 }] });
  const w = new World(level);
  w.ball.vx = 7;
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  w.penDown(1.9, 0);
  for (let x = 1.93; x < 12; x += 0.03) w.penMove(x + rnd() * 0.02, rnd() * 0.02); // +-1 cm
  w.penUp();
  let maxUp = 0;
  for (let n = 0; n < 80; n++) {
    w.step();
    if (w.ball.x > 2.5) maxUp = Math.max(maxUp, w.ball.y - R);
  }
  assert.ok(w.ball.x > 9, `ball stalled at ${w.ball.x}`);
  assert.ok(maxUp < 0.025, `ball hopped ${maxUp} m`);
});
