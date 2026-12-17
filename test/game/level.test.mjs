import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compileLevel, validateLevel } from '../../src/level.js';
import { Run, replay, DEAD_FRAMES, settlePen, PEN_SETTLE } from '../../src/run.js';
import { P } from '../../engine/params.js';

const read = (id) => JSON.parse(readFileSync(new URL(`../../levels/${id}.json`, import.meta.url), 'utf8'));

// A small test level: a ground body, a pit, another ground body, a pickup.
function sample(extra = {}) {
  return {
    format: 1, id: 'sample', name: 'Sample', par: 30, start: [1, 0], goal: [14, -0.5, 14.75, 0.5],
    terrain: [
      { surface: [[0, 0], [5, -0.2]] },
      { surface: [[6, -0.25], [15, -0.5]] },
      { pts: [[-0.6, -9], [-0.6, 3], [0, 3], [0, -9]] },
    ],
    hazards: [{ box: [5, -1.6, 6, -1.2] }],
    checkpoints: [{ x: 7, y: -0.3 }],
    pickups: [{ x: 3, y: 0.3 }],
    ...extra,
  };
}

test('the blank level validates, compiles and is won with no input', () => {
  const L = read('blank');
  assert.deepEqual(validateLevel(L), []);
  const run = new Run(compileLevel(L));
  while (!run.finished && run.frame < 60 * 30) run.step();
  assert.ok(run.finished, `ball at x=${run.world.ball.x}`);
  assert.equal(run.falls, 0);
});

test('validation lists every problem', () => {
  const bad = { format: 1, id: 'Bad Id', name: '', start: [0], goal: [1, 1, 0, 0], par: -1, terrain: [{ surface: [[2, 0], [1, 0]] }, {}], params: { gravity: 1 } };
  const p = validateLevel(bad);
  assert.ok(p.length >= 8, p.join('\n'));
  assert.throws(() => compileLevel(bad), /level Bad Id/);
});

test('surface bodies close down to below the kill height, as linked rings', () => {
  const lv = compileLevel(sample());
  assert.equal(lv.killY, -5.5);
  const ground = lv.bodies[0].pts;
  assert.deepEqual(ground, [[0, 0], [5, -0.2], [5, -8.5], [0, -8.5]]);
  // ring links: every segment's next has it as prev
  lv.segments.forEach((s, i) => {
    assert.equal(lv.segments[s[5]][4], i);
    assert.equal(lv.segments[s[5]][0], s[2]);
    assert.equal(lv.segments[s[5]][1], s[3]);
  });
});

test('pickups are collected once and counted', () => {
  const run = new Run(compileLevel(sample()));
  run.input(['dash']);
  const got = [];
  for (let f = 0; f < 120; f++) {
    run.step();
    for (const e of run.events) if (e.type === 'pickup') got.push(e.i);
    run.events.length = 0;
  }
  assert.deepEqual(got, [0]);
  assert.equal(run.pickupCount, 1);
});

test('a fall respawns at the last checkpoint after a fixed number of frames', () => {
  const L = sample({ terrain: [{ surface: [[0, 0], [3, 0]] }, { surface: [[9, 0], [15, -0.5]] }], hazards: [], checkpoints: [{ x: 1.5, y: 0 }] });
  const run = new Run(compileLevel(L));
  run.input(['dash']);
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
  assert.equal(respawnAt - deathAt, DEAD_FRAMES);
  assert.equal(run.world.cp, 1);
  assert.equal(run.world.ball.x, 1.5);
});

test('a recorded run with drawing, a dash and a fall replays bit for bit', () => {
  const lv = compileLevel(sample());
  const run = new Run(lv);
  const trace = [];
  for (let f = 0; f < 60 * 12 && !run.finished; f++) {
    if (f === 20) run.input(['dash']); // too early: falls into the pit
    if (f === 240) {
      // after the respawn: bridge the pit by hand, with a little jitter, then dash
      run.input(['d', 4.6123456, -0.2]);
      for (let k = 1; k <= 20; k++) run.input(['m', 4.6 + k * 0.08 + Math.sin(k) * 0.004, -0.2 - k * 0.003]);
      run.input(['u']);
    }
    if (f === 300) run.input(['dash']);
    run.step();
    trace.push([run.world.ball.x, run.world.ball.y]);
    run.events.length = 0;
  }
  const again = replay(lv, run.inputs, { maxFrames: run.frame });
  assert.equal(again.frame, run.frame);
  assert.equal(again.falls, run.falls);
  assert.equal(again.world.ball.x, run.world.ball.x);
  assert.equal(again.world.ball.y, run.world.ball.y);
  assert.ok(run.inputs.every((e) => e.length < 3 || (Math.round(e[2] * 1000) === e[2] * 1000)), 'inputs are rounded to mm');
});

test('thorns face up by default and can face down or sideways; a ceiling bed kills', () => {
  assert.deepEqual(validateLevel(sample({ hazards: [{ box: [5, -1.6, 6, -1.2], face: 'down' }] })), []);
  assert.ok(validateLevel(sample({ hazards: [{ box: [5, -1.6, 6, -1.2], face: 'north' }] })).some((p) => /face/.test(p)));
  const L = compileLevel(sample({ hazards: [{ box: [5, -1.6, 6, -1.2] }, { box: [7, 0.4, 9, 0.6], face: 'down' }] }));
  assert.deepEqual(L.hazards.map((h) => h.face), ['up', 'down']);
  // a ceiling bed low enough to touch the rolling ball (its top at y = -0.3 + 0.5) is a fall
  const low = compileLevel(sample({ hazards: [{ box: [7, 0.15, 9, 0.4], face: 'down' }], pickups: [] }));
  const run = new Run(low);
  let cause = null;
  let drawn = false;
  for (let f = 0; f < 60 * 12 && !cause; f++) {
    if (!drawn && run.world.ball.x > 3.8) {
      // bridge the pit, so the only way to die is the ceiling bed
      run.input(['d', 4.8, -0.2]);
      run.input(['m', 6.2, -0.25]);
      run.input(['u']);
      drawn = true;
    }
    run.step();
    for (const ev of run.events) if (ev.type === 'death') cause = ev.cause;
    run.events.length = 0;
  }
  assert.equal(cause, 'hazard');
});

test('a checkpoint with `below` waits until the ball is also low enough; checkpoints keep file order', () => {
  // a ledge at y=2 over a floor at y=0: the ball rolls off the ledge's end and drops
  const L = sample({
    terrain: [{ pts: [[-1, 1.6], [4, 1.6], [4, 2], [-1, 2]] }, { surface: [[-1, 0], [20, -0.2]] }],
    hazards: [],
    start: [0.5, 2],
    checkpoints: [{ x: 3, y: 0, below: 1 }, { x: 1, y: 0, at: 6 }],
  });
  const lv = compileLevel(L);
  assert.deepEqual(lv.checkpoints.map((c) => c.at), [-Infinity, 3, 6]);
  const run = new Run(lv);
  run.input(['dash']);
  let firstAt = null;
  while (run.frame < 60 * 4 && run.world.cp < 1) {
    run.step();
    run.events.length = 0;
    if (run.world.cp === 1) firstAt = { x: run.world.ball.x, y: run.world.ball.y };
  }
  assert.ok(firstAt, 'checkpoint 1 was reached');
  assert.ok(firstAt.y <= 1 && firstAt.x > 4, `held back until below y=1 (got ${firstAt.x.toFixed(2)}, ${firstAt.y.toFixed(2)})`);
});

test('a "back" input gives up like a fall: respawn at the last checkpoint, and it replays', () => {
  // a valley the hero cannot leave without a dash: it rolls to the bottom and stays
  const L = sample({ terrain: [{ surface: [[0, 1], [2, 1], [5, 0], [8, 1], [9, 3]] }], hazards: [], checkpoints: [{ x: 2.5, y: 0.8 }], start: [0.5, 1] });
  const lv = compileLevel(L);
  const run = new Run(lv);
  while (run.frame < 60 * 6) {
    if (run.frame === 60 * 5) run.input(['back']);
    run.step();
    run.events.length = 0;
  }
  assert.equal(run.falls, 1);
  assert.equal(run.world.cp, 1);
  const again = replay(lv, run.inputs, { maxFrames: run.frame });
  assert.equal(again.falls, 1);
  assert.equal(again.world.ball.x, run.world.ball.x);
  assert.equal(again.world.ball.y, run.world.ball.y);
});

test('a checkpoint with `vx` respawns the hero rolling at that speed; others at the start speed', () => {
  const L = sample({ terrain: [{ surface: [[0, 1], [30, 1]] }], hazards: [], checkpoints: [{ x: 4, y: 1, vx: 5.5 }, { x: 8, y: 1, vx: -1 }], start: [0.5, 1] });
  const lv = compileLevel(L);
  assert.deepEqual(lv.checkpoints.map((c) => c.vx ?? null), [null, 5.5, -1]);
  const run = new Run(lv);
  for (const cp of [0, 1, 2]) {
    run.world.reset(cp);
    assert.equal(run.world.ball.vx, [P.START_VX, 5.5, -1][cp]);
  }
  assert.ok(validateLevel(sample({ checkpoints: [{ x: 4, y: 1, vx: 99 }] })).some((p) => /vx/.test(p)), 'a speed past MAX_SPEED is refused');
});

test('a stroke started just above the ground starts on it; nothing else moves', () => {
  // floor at y=1 from x=0 to 10; a block hanging with its underside at y=3
  const L = sample({ terrain: [{ surface: [[0, 1], [10, 1]] }, { pts: [[4, 3], [6, 3], [6, 4], [4, 4]] }], hazards: [] });
  const lv = compileLevel(L);
  assert.deepEqual(settlePen(lv, 2, 1.05), [2, 1], 'a few centimetres above the floor: onto it');
  assert.deepEqual(settlePen(lv, 2, 1 + PEN_SETTLE + 0.02), [2, 1 + PEN_SETTLE + 0.02], 'higher: left alone');
  assert.deepEqual(settlePen(lv, 2, 0.95), [2, 0.95], 'inside the ground: left alone');
  assert.deepEqual(settlePen(lv, 5, 2.97), [5, 2.97], 'just under a ceiling: not pulled up into it');
  assert.deepEqual(settlePen(lv, 5, 4.05), [5, 4], 'on top of the block: onto it');
  // the recorded input stays raw, so a replay settles it the same way
  const run = new Run(lv);
  run.input(['d', 2, 1.05]);
  assert.deepEqual(run.inputs[0].slice(1), ['d', 2, 1.05]);
});

test('a burr drops when the hero passes its trigger, rests on ink, and falls when the ink fades', () => {
  const L = sample({
    terrain: [{ surface: [[0, 1], [40, 1]] }], hazards: [], checkpoints: [], start: [0.5, 1], goal: [38, 0.8, 39, 2.4],
    fallers: [{ trigger: 2, x: 6, y: 4.2 }],
  });
  const run = new Run(compileLevel(L));
  const burr = run.world.fallers[0];
  run.input(['d', 5, 2.2]);
  run.input(['m', 7, 2.2]);
  run.input(['u']);
  while (run.world.ball.x < 2 && run.frame < 600) run.step();
  run.step();
  assert.equal(burr.state, 1, 'dropped once the hero passed the trigger');
  for (let f = 0; f < 60; f++) run.step();
  assert.ok(Math.abs(burr.y - (2.2 + P.FALLER_RADIUS)) < 0.01 && Math.abs(burr.x - 6) < 1e-9, 'resting on the umbrella');
  for (let f = 0; f < 60 * 3; f++) run.step();
  assert.ok(Math.abs(burr.y - (1 + P.FALLER_RADIUS)) < 0.01, 'on the ground once the ink faded');
});

test('a respawn re-hangs burrs dropped after the checkpoint and clears those dropped before; a burr may not drop before a checkpoint it hangs past', () => {
  const L = sample({
    terrain: [{ surface: [[0, 1], [40, 1]] }], hazards: [], start: [0.5, 1], goal: [38, 0.8, 39, 2.4],
    checkpoints: [{ x: 5, y: 1 }],
    fallers: [{ trigger: 1, x: 0.2, y: 4 }, { trigger: 6, x: 9, y: 4 }], // the first drops behind the hero
  });
  const run = new Run(compileLevel(L));
  const [early, late] = run.world.fallers;
  while (run.world.ball.x < 7 && run.frame < 900) run.step();
  for (let f = 0; f < 60; f++) run.step();
  assert.ok(early.state === 1 && late.state === 1, 'both dropped');
  run.world.reset(1);
  assert.equal(late.state, 0, 'the burr past the checkpoint hangs again');
  assert.deepEqual([late.x, late.y], [9, 4]);
  assert.equal(early.state, 2, 'the one behind it is cleared, so it cannot roll onto the checkpoint');
  const bad = validateLevel(sample({ checkpoints: [{ x: 5, y: 1 }], fallers: [{ trigger: 4, x: 8, y: 4 }] }));
  assert.ok(bad.some((p) => /fallers\[0\] drops before checkpoints\[0\]/.test(p)), 'refused');
  assert.deepEqual(validateLevel(sample({ checkpoints: [{ x: 5, y: 1, at: 3 }], fallers: [{ trigger: 4, x: 8, y: 4 }] })), [], 'fine once the line is before the trigger');
});

test('wind pushes the hero and burrs inside its box only; a gust blows on its own clock', () => {
  const flat = (extra) => sample({
    terrain: [{ surface: [[0, 1], [60, 1]] }], hazards: [], checkpoints: [], start: [0.5, 1], goal: [58, 0.8, 59, 2.4], ...extra,
  });
  const xAfter = (L, frames) => {
    const run = new Run(compileLevel(L));
    for (let f = 0; f < frames; f++) run.step();
    return run.world;
  };
  const calm = xAfter(flat({}), 120);
  const tail = xAfter(flat({ winds: [{ box: [0, 0, 60, 5], force: [3, 0] }] }), 120);
  const head = xAfter(flat({ winds: [{ box: [0, 0, 60, 5], force: [-3, 0] }] }), 120);
  assert.ok(tail.ball.x > calm.ball.x + 2, `a tailwind carries the hero further (${tail.ball.x} vs ${calm.ball.x})`);
  assert.ok(head.ball.vx < 0, 'a headwind stops the hero and blows it back');
  const away = xAfter(flat({ winds: [{ box: [20, 0, 30, 5], force: [-3, 0] }] }), 120);
  assert.equal(away.ball.x, calm.ball.x, 'a wind box the hero has not reached does nothing');
  // an updraft lifts the hero off the ground
  const up = xAfter(flat({ winds: [{ box: [0, 0, 60, 6], force: [0, 12] }] }), 60);
  assert.ok(up.ball.y > 2, `lifted to y=${up.ball.y}`);
  // a gust: on for the first 0.5 s of every 2 s
  const gust = { box: [0, 0, 60, 5], force: [3, 0], gust: { period: 2, on: 0.5 } };
  const run = new Run(compileLevel(flat({ winds: [gust] })));
  const gusts = [];
  for (let f = 0; f < 60 * 4.2; f++) {
    run.step();
    for (const e of run.events) if (e.type === 'gust') gusts.push(run.frame);
    run.events.length = 0;
  }
  assert.deepEqual(gusts.map((f) => Math.round(f / 60)), [2, 4], 'a gust event each time it starts again');
  const once = xAfter(flat({ winds: [{ ...gust, gust: { period: 100, on: 0.5 } }] }), 120);
  assert.ok(once.ball.x > calm.ball.x + 0.2 && once.ball.x < tail.ball.x - 1, 'half a second of wind is less than two');
  // burrs are blown too
  const burr = (winds) => {
    const w = xAfter(flat({ fallers: [{ trigger: 0, x: 10, y: 4 }], winds }), 90);
    return w.fallers[0].x;
  };
  assert.equal(burr([]), 10);
  assert.ok(burr([{ box: [5, 0, 15, 5], force: [4, 0] }]) > 11, 'a burr drifts downwind');
  // validation
  const bad = validateLevel(flat({ winds: [{ box: [3, 0, 1, 2], force: [40, 0], gust: { period: 1, on: 2 } }] }));
  assert.equal(bad.length, 3, bad.join('\n'));
});

test('switches and doors: the hero, ink or a burr holds a switch on; a door opens while it is on and never shuts on the hero', () => {
  const flat = (extra) => sample({
    terrain: [{ surface: [[0, 1], [40, 1]] }], hazards: [], checkpoints: [], start: [7, 1], goal: [38, 0.8, 39, 2.4], ...extra,
  });
  const play = (L, frames, inputs = []) => {
    const run = new Run(compileLevel(L));
    const log = [];
    for (let f = 0; f < frames; f++) {
      for (const [at, ev] of inputs) if (at === f) run.input(ev);
      run.step();
      for (const e of run.events) if (e.type === 'door' || e.type === 'switch') log.push([run.frame, e.type, e.i, e.type === 'door' ? e.open : e.on]);
      run.events.length = 0;
    }
    return { run, log };
  };
  const gate = { box: [12, 1, 12.4, 3], switches: [0] };
  // no switch pressed: the closed gate stops the hero
  const shut = play(flat({ switches: [{ box: [30, 1, 31, 1.1] }], doors: [gate] }), 60 * 8).run;
  assert.ok(shut.world.ball.x < 12 - P.BALL_RADIUS + 0.01, `stopped at the gate (x=${shut.world.ball.x})`);
  // a plate on the road with a 6 s hold opens it, and it shuts again once the hold runs out
  const held = play(flat({ switches: [{ box: [8, 1, 9, 1.1], hold: 6 }], doors: [gate] }), 60 * 14);
  assert.ok(held.run.world.ball.x > 13, `through the gate (x=${held.run.world.ball.x})`);
  assert.deepEqual(held.log.map((e) => e.slice(1)), [['switch', 0, true], ['door', 0, true], ['switch', 0, false], ['door', 0, false]]);
  const [on, , off] = held.log;
  assert.ok(off[0] - on[0] > 6 * 60 && off[0] - on[0] < 8 * 60, `off 6 s after the hero left the plate (${off[0] - on[0]} frames after it got on)`);
  // no hold: the gate would shut as soon as the hero leaves the plate, but waits until the hero is clear of it
  const quick = play(flat({ switches: [{ box: [11.5, 1, 11.9, 1.1] }], doors: [gate] }), 60 * 10);
  assert.ok(quick.run.world.ball.x > 13, 'not shut on the hero');
  const closed = quick.log.find((e) => e[1] === 'door' && e[3] === false);
  assert.ok(closed, 'shut behind the hero');
  // ink drawn across a switch out of reach holds it until the ink fades
  const inked = play(flat({ switches: [{ box: [9, 4, 9.4, 4.4] }], doors: [gate] }), 60 * 8,
    [[0, ['d', 8.5, 4.2]], [1, ['m', 9.2, 4.2]], [2, ['m', 9.9, 4.2]], [3, ['u']]]);
  const opened = inked.log.find((e) => e[1] === 'door' && e[3]);
  const inkShut = inked.log.find((e) => e[1] === 'door' && !e[3]);
  assert.ok(opened && opened[0] < 5, 'opened by the ink');
  assert.ok(inkShut && Math.abs(inkShut[0] - 3 * 60) < 5, `shut when the ink faded (frame ${inkShut && inkShut[0]})`);
  // a burr resting on a plate holds it on for good
  const burr = play(flat({ switches: [{ box: [20, 1, 21, 1.1] }], doors: [{ ...gate, box: [25, 1, 25.4, 3] }], fallers: [{ trigger: 0, x: 20.5, y: 3 }] }), 60 * 4);
  assert.ok(burr.run.world.doorOpen[0] && burr.run.world.switchOn[0], 'the burr keeps the door open');
  // `closes`: open until a switch is on
  const trap = play(flat({ switches: [{ box: [8, 1, 9, 1.1] }], doors: [{ ...gate, closes: true }] }), 60 * 2);
  assert.equal(trap.log[0][1], 'switch');
  assert.deepEqual(trap.log.slice(0, 2).map((e) => e.slice(1)), [['switch', 0, true], ['door', 0, false]]);
  // a respawn starts the switches and doors again
  const w = held.run.world;
  w.switchOn[0] = true;
  w.doorOpen[0] = true;
  w.reset(0);
  assert.deepEqual([w.switchOn[0], w.doorOpen[0]], [false, false]);
  // validation
  const bad = validateLevel(flat({ switches: [{ box: [1, 1, 0, 2], hold: -1 }], doors: [{ box: [3, 0, 4, 2], switches: [1], closes: 'yes' }] }));
  assert.equal(bad.length, 4, bad.join('\n'));
});
