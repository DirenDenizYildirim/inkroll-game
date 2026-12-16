// World <-> screen mapping and a camera that follows the hero.  World units are metres,
// y up; screen units are CSS pixels, y down.

export const VIEW_H = 9; // metres of world visible vertically on a wide screen
export const VIEW_W_MIN = 14; // at least this much horizontally on a narrow one

export class Camera {
  constructor() {
    this.x = 0; // world point at the screen centre
    this.y = 0;
    this.scale = 60; // px per metre
    this.w = 1;
    this.h = 1;
  }

  resize(w, h) {
    this.w = w;
    this.h = h;
    this.scale = Math.min(h / VIEW_H, w / VIEW_W_MIN);
  }

  toScreen(x, y) {
    return [(x - this.x) * this.scale + this.w / 2, (this.y - y) * this.scale + this.h / 2];
  }

  toWorld(sx, sy) {
    return [(sx - this.w / 2) / this.scale + this.x, this.y - (sy - this.h / 2) / this.scale];
  }

  // Follow a point with a little look-ahead in x, clamped to the level's bounds.
  // `snap` jumps straight there (level start, respawn).
  follow(px, py, vx, bounds, dt, snap = false) {
    const halfW = this.w / 2 / this.scale;
    let tx = px + Math.max(-1, Math.min(2.5, vx * 0.4)) + 1.5;
    let ty = py + 0.8;
    if (bounds) {
      tx = Math.max(bounds.x0 + halfW - 0.6, Math.min(bounds.x1 - halfW + 0.6, tx));
      if (bounds.x1 - bounds.x0 + 1.2 < 2 * halfW) tx = (bounds.x0 + bounds.x1) / 2;
    }
    if (snap) {
      this.x = tx;
      this.y = ty;
      return;
    }
    const kx = 1 - Math.exp(-dt * 4);
    const ky = 1 - Math.exp(-dt * 2.5);
    this.x += (tx - this.x) * kx;
    this.y += (ty - this.y) * ky;
  }
}
