// Short-lived effects in world space, driven by simulation events: wood chips on hard
// landings and falls, carved rays on pickups and checkpoints, red flakes as ink melts,
// speed gouges behind a dash.  Purely visual; the simulation never reads them.

import { KEY, RED, gouge } from './print.js';

export class Effects {
  constructor() {
    this.parts = [];
    this.rays = [];
    this.trail = [];
    this.reduced = false; // the "fewer effects" setting: no chips or bursts
  }

  clear() {
    this.parts.length = 0;
    this.rays.length = 0;
    this.trail.length = 0;
  }

  chips(x, y, n, speed, colour = KEY, up = 1) {
    if (this.reduced) return;
    for (let i = 0; i < n; i++) {
      const th = Math.PI * (0.15 + Math.random() * 0.7);
      const v = speed * (0.4 + Math.random() * 0.8);
      this.parts.push({
        x, y, vx: Math.cos(th) * v * (Math.random() < 0.5 ? -1 : 1), vy: Math.sin(th) * v * up,
        life: 0.5 + Math.random() * 0.4, t: 0, size: 0.025 + Math.random() * 0.04, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 20, colour,
      });
    }
  }

  burst(x, y, r0, r1, n = 10, life = 0.45) {
    if (this.reduced) return;
    this.rays.push({ x, y, r0, r1, n, t: 0, life, rot: Math.random() * 6 });
  }

  onEvent(ev, world) {
    const b = world.ball;
    switch (ev.type) {
      case 'impact':
        if (ev.speed > 2.2) this.chips(b.x - ev.nx * 0.25, b.y - ev.ny * 0.25, Math.min(10, Math.round(ev.speed * 1.5)), Math.min(3, ev.speed * 0.4));
        break;
      case 'dash':
        this.chips(b.x - 0.25, b.y - 0.2, 6, 1.6);
        break;
      case 'death':
        this.chips(b.x, b.y, 16, 3.2);
        this.burst(b.x, b.y, 0.3, 0.7, 12, 0.5);
        break;
      case 'pickup':
        this.burst(ev.x, ev.y, 0.15, 0.55, 10, 0.5);
        this.chips(ev.x, ev.y, 6, 1.4, KEY);
        break;
      case 'checkpoint': {
        const c = world.level.checkpoints[ev.i];
        this.burst(c.x, c.y + 1.0, 0.3, 0.75, 12, 0.6);
        break;
      }
      case 'goal':
        this.burst(b.x, b.y, 0.4, 1.4, 16, 0.9);
        break;
      case 'melt': {
        const s = ev.seg;
        if (Math.random() < 0.6) this.chips((s.ax + s.bx) / 2, (s.ay + s.by) / 2, 2, 0.6, RED, -0.3);
        break;
      }
      case 'dry':
      case 'blocked':
        this.burst(ev.x, ev.y, 0.05, 0.2, 6, 0.3);
        break;
      default:
    }
  }

  update(dt, world) {
    for (const p of this.parts) {
      p.t += dt;
      p.vy -= 9.8 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
    }
    this.parts = this.parts.filter((p) => p.t < p.life);
    for (const r of this.rays) r.t += dt;
    this.rays = this.rays.filter((r) => r.t < r.life);
    // dash trail: remember where the ball was while a dash is active
    if (world && world.dashActive > 0) this.trail.push({ x: world.ball.x, y: world.ball.y, t: 0 });
    for (const q of this.trail) q.t += dt;
    this.trail = this.trail.filter((q) => q.t < 0.25);
  }

  draw(c) {
    c.fillStyle = KEY;
    for (let i = 1; i < this.trail.length; i++) {
      const q = this.trail[i];
      const k = 1 - q.t / 0.25;
      for (const dy of [-0.12, 0, 0.12]) {
        gouge(c, q.x - 0.25 - 0.5 * k, q.y + dy * k, q.x - 0.28, q.y + dy * k, 0.012 * k + 0.004);
      }
    }
    for (const p of this.parts) {
      const k = 1 - p.t / p.life;
      c.save();
      c.translate(p.x, p.y);
      c.rotate(p.rot);
      c.fillStyle = p.colour;
      c.globalAlpha = Math.min(1, k * 2);
      c.beginPath();
      c.moveTo(-p.size, 0);
      c.lineTo(0, p.size * 0.45);
      c.lineTo(p.size, 0);
      c.lineTo(0, -p.size * 0.45);
      c.closePath();
      c.fill();
      c.restore();
    }
    c.globalAlpha = 1;
    for (const r of this.rays) {
      const k = r.t / r.life;
      const ease = 1 - (1 - k) ** 3;
      c.fillStyle = KEY;
      c.globalAlpha = 1 - k;
      for (let i = 0; i < r.n; i++) {
        const th = r.rot + (i / r.n) * Math.PI * 2;
        const a = r.r0 + (r.r1 - r.r0) * ease * 0.6;
        const b = r.r0 + (r.r1 - r.r0) * ease;
        gouge(c, r.x + Math.cos(th) * a, r.y + Math.sin(th) * a, r.x + Math.cos(th) * b, r.y + Math.sin(th) * b, 0.02);
      }
    }
    c.globalAlpha = 1;
  }
}
