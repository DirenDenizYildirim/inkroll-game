// One attempt at a level: the World plus the bits of game flow that must be deterministic
// for replays -- the respawn delay and hold after a fall, counted in simulation frames
// rather than wall-clock seconds, and the clock the par time is measured against (which
// keeps running through falls).

import { FEEL, P } from '../engine/params.js';
import { World } from '../engine/world.js';

export const DEAD_FRAMES = Math.round(FEEL.RESPAWN_DELAY * P.PHYSICS_HZ);
export const HOLD_FRAMES = Math.round(FEEL.RESPAWN_HOLD * P.PHYSICS_HZ);

export class Run {
  constructor(level) {
    this.level = level;
    this.world = new World(level);
    this.frame = 0; // run clock, frames, including time spent dead or held
    this.dead = 0; // frames left before respawn
    this.hold = 0; // frames left before the ball moves again after a respawn
    this.falls = 0;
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

  penDown(x, y) {
    this.world.penDown(x, y);
  }

  penMove(x, y) {
    this.world.penMove(x, y);
  }

  penUp() {
    this.world.penUp();
  }

  dash() {
    this.world.requestDash();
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

  // Advance one 60 Hz frame.  Events from the world are collected in this.events for the
  // caller to drain (effects, sound).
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
      this.hold--;
      return;
    }
    w.step();
    for (const ev of w.events) {
      this.events.push(ev);
      if (ev.type === 'death') {
        this.falls++;
        this.dead = DEAD_FRAMES;
      }
    }
    w.events.length = 0;
  }
}
