// One attempt at a level: the World plus the game flow that must be deterministic for
// replays -- the respawn delay and hold after a fall, counted in simulation frames; the
// clock the par time is measured against (it keeps running through falls); pickups; and
// a record of every input, stamped with the frame it was applied before.
//
// Inputs are rounded to the millimetre *before* they reach the World, so a live run and
// the replay of its recording are the same run, bit for bit.

import { FEEL, P } from '../engine/params.js';
import { World } from '../engine/world.js';

export const DEAD_FRAMES = Math.round(FEEL.RESPAWN_DELAY * P.PHYSICS_HZ);
export const HOLD_FRAMES = Math.round(FEEL.RESPAWN_HOLD * P.PHYSICS_HZ);
export const PICKUP_RADIUS = 0.2;
// A stroke that starts just above the ground starts on it.  A hand puts the pen down a
// few pixels high as often as low, and a line beginning 4 cm above the floor is a lip the
// hero hits rather than a ramp it rolls onto: it pops into the air and loses a third of
// its speed.  Only the first point moves; the input is recorded raw, so replays agree.
export const PEN_SETTLE = 0.08;

const mm = (v) => Math.round(v * 1000) / 1000;

export class Run {
  constructor(level, { cp = 0 } = {}) {
    this.level = level;
    this.world = new World(level);
    if (cp) this.world.reset(cp);
    this.frame = 0; // run clock, frames, including time spent dead or held
    this.dead = 0; // frames left before respawn
    this.hold = 0; // frames left before the ball moves again after a respawn
    this.falls = 0;
    this.fallsAt = new Map(); // checkpoint index -> falls since it
    this.got = level.pickups.map(() => false);
    this.inputs = [];
    this.events = [];
  }

  get time() {
    return this.frame / P.PHYSICS_HZ;
  }

  get status() {
    const s = this.world.status;
    return s === 'dead' ? 'dead' : s === 'won' ? 'won' : this.hold > 0 ? 'hold' : 'play';
  }

  get finished() {
    return this.world.status === 'won';
  }

  get pickupCount() {
    return this.got.filter(Boolean).length;
  }

  // ev: ['d', x, y] pen down | ['m', x, y] pen move | ['u'] pen up | ['dash'] |
  //     ['back'] give up and go back to the last checkpoint (counted as a fall)
  input(ev) {
    if (this.finished) return;
    const e = ev.length === 3 ? [ev[0], mm(ev[1]), mm(ev[2])] : [ev[0]];
    this.inputs.push([this.frame, ...e]);
    const w = this.world;
    if (e[0] === 'd') w.penDown(...settlePen(this.level, e[1], e[2]));
    else if (e[0] === 'm') w.penMove(e[1], e[2]);
    else if (e[0] === 'u') w.penUp();
    else if (e[0] === 'dash') w.requestDash();
    else if (e[0] === 'back') this.giveUp = true;
  }

  // While the world is not stepping, the previous-frame positions the renderer
  // interpolates from must equal the current ones, or the last frame's motion replays.
  _freeze() {
    const w = this.world;
    w.prevBall.x = w.ball.x;
    w.prevBall.y = w.ball.y;
    for (const f of w.fallers) {
      f.px = f.x;
      f.py = f.y;
    }
  }

  // Advance one 60 Hz frame.  World events and the run's own (respawn, pickup) collect
  // in this.events for the caller to drain.
  step() {
    const w = this.world;
    if (w.status === 'won') return;
    this.frame++;
    if (w.status === 'dead' || this.hold > 0) this._freeze();
    if (w.status === 'dead') {
      if (--this.dead <= 0) {
        w.reset(w.cp);
        this.hold = HOLD_FRAMES;
        this.events.push({ type: 'respawn', cp: w.cp });
      }
      return;
    }
    if (this.hold > 0) {
      this.giveUp = false;
      this.hold--;
      return;
    }
    if (this.giveUp) {
      // the hero is stuck (or the player wants another go): the same as a fall
      this.giveUp = false;
      w.status = 'dead';
      w.cause = 'back';
      w.deaths++;
      w.events.push({ type: 'death', cause: 'back' });
    } else w.step();
    for (const ev of w.events) {
      this.events.push(ev);
      if (ev.type === 'death') {
        this.falls++;
        this.fallsAt.set(w.cp, (this.fallsAt.get(w.cp) || 0) + 1);
        this.dead = DEAD_FRAMES;
      }
    }
    w.events.length = 0;
    if (w.status === 'play' || w.status === 'won') {
      const b = w.ball;
      const r2 = (P.BALL_RADIUS + PICKUP_RADIUS) ** 2;
      this.level.pickups.forEach((p, i) => {
        if (!this.got[i] && (p.x - b.x) ** 2 + (p.y - b.y) ** 2 < r2) {
          this.got[i] = true;
          this.events.push({ type: 'pickup', i, x: p.x, y: p.y, n: this.pickupCount });
        }
      });
    }
  }
}

// Replay a recorded input sequence from the start.  Returns the finished Run.
export function replay(level, inputs, { maxFrames = 60 * 600 } = {}) {
  const run = new Run(level);
  let k = 0;
  while (!run.finished && run.frame < maxFrames) {
    while (k < inputs.length && inputs[k][0] === run.frame) {
      const [, ...ev] = inputs[k++];
      run.input(ev);
    }
    if (k < inputs.length && inputs[k][0] < run.frame) throw new Error(`input ${k} is out of order`);
    run.step();
    run.events.length = 0;
  }
  return run;
}

function insideSolid(level, x, y) {
  for (const b of level.bodies) {
    const p = b.pts;
    let inside = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [xi, yi] = p[i];
      const [xj, yj] = p[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    if (inside) return true;
  }
  return false;
}

// The pen point moved onto a ground top at most PEN_SETTLE below it, if there is one.
export function settlePen(level, x, y) {
  if (insideSolid(level, x, y)) return [x, y];
  let best = null;
  for (const [ax, ay, bx, by] of level.segments) {
    if (ax === bx || x < Math.min(ax, bx) || x > Math.max(ax, bx)) continue;
    const yy = ay + ((by - ay) * (x - ax)) / (bx - ax);
    if (yy <= y && yy >= y - PEN_SETTLE && (best === null || yy > best)) best = yy;
  }
  if (best === null || !insideSolid(level, x, best - 0.01)) return [x, y];
  return [x, Math.round(best * 1000) / 1000];
}
