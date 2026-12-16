// Fixed-step driver: the simulation advances in whole 60 Hz frames, the screen draws at
// whatever rate the display runs and interpolates between the last two frames.
//
// `speed` < 1 (the relaxed setting) slows the clock the simulation is fed from; the
// simulation itself still steps in exact 1/60 s frames, so a replay is the same at any
// speed.

import { FRAME_DT } from '../engine/params.js';

const MAX_CATCH_UP = 8; // frames per display refresh before we drop time (tab was hidden)

export class Loop {
  constructor({ step, draw, speed = 1 }) {
    this.step = step;
    this.draw = draw;
    this.speed = speed;
    this.acc = 0;
    this.last = null;
    this.running = false;
    this.paused = false;
    this._tick = (t) => this.tick(t);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = null;
    requestAnimationFrame(this._tick);
  }

  stop() {
    this.running = false;
  }

  tick(now) {
    if (!this.running) return;
    const dt = this.last === null ? 0 : Math.min(0.25, (now - this.last) / 1000);
    this.last = now;
    if (!this.paused) {
      this.acc += dt * this.speed;
      let n = 0;
      while (this.acc >= FRAME_DT && n < MAX_CATCH_UP) {
        this.step();
        this.acc -= FRAME_DT;
        n++;
      }
      if (n === MAX_CATCH_UP) this.acc = 0;
    }
    this.draw(this.paused ? 1 : this.acc / FRAME_DT, this.paused ? 0 : dt * this.speed);
    requestAnimationFrame(this._tick);
  }
}
