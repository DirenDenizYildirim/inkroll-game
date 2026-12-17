// The game's renderer: the painting (a parallax plate), the printed scenery tiles, then
// everything that moves, interpolated between simulation frames.

import { P } from '../../engine/params.js';
import { FALLER_ACTIVE, FALLER_PENDING, windState } from '../../engine/world.js';
import { PAPER } from './print.js';
import { renderPlate } from './backdrops/index.js';
import { terrainMarks, TileCache, TILE } from './terrain.js';
import { drawHero, drawInk, drawSeed, drawBurr, drawThread, drawDropLine, drawCheckpoint, drawGuide, drawPen, drawDashMark, drawWind, drawDoor, drawSwitch } from './actors.js';
import { Effects } from './fx.js';

const R = P.BALL_RADIUS;
const PLATE_X = 1.45; // plate width / screen width: room to slide
const PLATE_Y = 1.15;

export class SceneRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.fx = new Effects();
    this.level = null;
    this.plate = null;
    this.tiles = null;
    this.w = 1;
    this.h = 1;
    this.dpr = 1;
    this.heroAngle = 0;
    this.lastHeroX = null;
    this.raised = [];
    this.time = 0;
  }

  setLevel(level) {
    this.level = level;
    this.marks = terrainMarks(level);
    this.tiles = null;
    this.plate = null;
    this.fx.clear();
    this.raised = level.checkpoints.map((_, i) => (i === 0 ? 1 : 0));
    this.heroAngle = 0;
    this.lastHeroX = null;
    // where each hanging burr would land, for its dotted drop line
    this.dropTo = level.fallers.map((f) => groundBelow(level, f.spawn[0], f.spawn[1]));
    // doors as drawn (1 shut, 0 open), easing toward the world's state; each switch's signs
    this.doorShut = (level.doors || []).map((d) => (d.closes ? 0 : 1));
    this.switchSigns = (level.switches || []).map((_, i) =>
      (level.doors || []).flatMap((d, k) => (d.switches.includes(i) ? [[k, d.closes]] : [])));
  }

  resize(w, h, dpr) {
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.plate = null;
    this.tiles = null;
  }

  // Reset per-run visual state (new attempt or restart).
  resetRun() {
    this.fx.clear();
    this.raised = this.level.checkpoints.map((_, i) => (i === 0 ? 1 : 0));
    this.doorShut = (this.level.doors || []).map((d) => (d.closes ? 0 : 1));
    this.lastHeroX = null;
  }

  onEvent(ev, world) {
    this.fx.onEvent(ev, world);
    if (ev.type === 'respawn') this.lastHeroX = null;
  }

  ensureCaches(cam) {
    const ppm = cam.scale * this.dpr;
    if (!this.tiles || Math.abs(this.tiles.ppm - ppm) > 1e-6) this.tiles = new TileCache(this.marks, ppm);
    if (!this.plate) {
      const pw = Math.round(this.w * PLATE_X);
      const ph = Math.round(this.h * PLATE_Y);
      const scale = Math.min(this.dpr, 1.5);
      // the ground usually sits ~1 m below the screen centre
      const horizon = (ph - this.h) / 2 / ph + (this.h / 2 + cam.scale * 0.9) / ph;
      this.plate = { canvas: renderPlate(this.level.backdrop, pw, ph, scale, { horizon }), w: pw, h: ph };
    }
  }

  // run: the Run being shown (or null); alpha: interpolation; cam: Camera;
  // ui: {dt, pen: {x, y, down, dry}, guides: [indices to show], fading}
  draw(run, alpha, cam, ui = {}) {
    const c = this.ctx;
    const { w, h, dpr } = this;
    const lv = this.level;
    const dt = ui.dt || 0;
    this.time += dt;
    this.ensureCaches(cam);

    // painting
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = PAPER;
    c.fillRect(0, 0, w, h);
    const b = lv.bounds;
    const span = Math.max(1, b.x1 - b.x0);
    const u = Math.max(0, Math.min(1, (cam.x - b.x0) / span));
    const v = Math.max(-1, Math.min(1, (cam.y - lv.checkpoints[0].y) / 12));
    const px = -u * (this.plate.w - w);
    const py = -(this.plate.h - h) / 2 + v * (this.plate.h - h) / 2;
    c.drawImage(this.plate.canvas, px, py, this.plate.w, this.plate.h);

    // printed scenery, in device pixels so tile edges land on whole pixels
    c.setTransform(1, 0, 0, 1, 0, 0);
    const s = cam.scale;
    const [wx0, wy1] = cam.toWorld(0, 0);
    const [wx1, wy0] = cam.toWorld(w, h);
    for (let iy = Math.floor(wy0 / TILE); iy <= Math.floor(wy1 / TILE); iy++) {
      for (let ix = Math.floor(wx0 / TILE); ix <= Math.floor(wx1 / TILE); ix++) {
        const tile = this.tiles.get(ix, iy);
        if (!tile) continue;
        const [sx0, sy0] = cam.toScreen(ix * TILE, (iy + 1) * TILE);
        const [sx1, sy1] = cam.toScreen((ix + 1) * TILE, iy * TILE);
        const X0 = Math.round(sx0 * dpr);
        const Y0 = Math.round(sy0 * dpr);
        c.drawImage(tile, X0, Y0, Math.round(sx1 * dpr) - X0, Math.round(sy1 * dpr) - Y0);
      }
    }

    // world space, y up
    c.setTransform(s * dpr, 0, 0, -s * dpr, (w / 2 - cam.x * s) * dpr, (h / 2 + cam.y * s) * dpr);
    if (!run) return;
    const world = run.world;

    // wind, behind everything that moves
    (lv.winds || []).forEach((w, i) => drawWind(c, w, i, this.time, windState(w, world.frame)));

    // doors and switches
    (lv.doors || []).forEach((d, i) => {
      const target = world.doorOpen[i] ? 0 : 1;
      this.doorShut[i] += (target - this.doorShut[i]) * Math.min(1, dt * 14);
      if (Math.abs(target - this.doorShut[i]) < 0.01 || !dt) this.doorShut[i] = target;
      drawDoor(c, d, this.doorShut[i], i);
    });
    (lv.switches || []).forEach((w, i) => {
      const on = world.switchOn[i];
      const left = on && w.hold > 0 ? world.switchLeft[i] / w.hold : 0;
      drawSwitch(c, w, on, left, this.switchSigns[i]);
    });

    // guides the player is being shown
    for (const gi of ui.guides || []) {
      const g = lv.guides[gi];
      if (g && g.pts) drawGuide(c, g.pts, 0.8, this.time);
      if (g && g.dash) {
        const gy = groundBelow(lv, g.at, g.below ?? 50);
        if (gy !== null) drawDashMark(c, g.at, gy + 0.42, 0.75, this.time);
      }
    }

    // checkpoints
    lv.checkpoints.forEach((cp, i) => {
      if (i === 0) return;
      const target = world.cp >= i ? 1 : 0;
      this.raised[i] += (target - this.raised[i]) * Math.min(1, dt * 6);
      drawCheckpoint(c, cp.x, cp.y, this.raised[i]);
    });

    // seeds
    lv.pickups.forEach((p, i) => {
      if (!run.got[i]) drawSeed(c, p.x, p.y, 0.13, this.time, i);
    });

    // burrs
    world.fallers.forEach((f, i) => {
      if (f.state === FALLER_PENDING) {
        drawThread(c, f.sx, f.sy + 0.4, f.sy + 8);
        if (this.dropTo[i] !== null) drawDropLine(c, f.sx, f.sy - 0.5, this.dropTo[i] + 0.05);
        drawBurr(c, f.sx, f.sy, P.FALLER_RADIUS, Math.sin(this.time * 1.3 + i) * 0.15);
      } else if (f.state === FALLER_ACTIVE) {
        const x = f.px + (f.x - f.px) * alpha;
        const y = f.py + (f.y - f.py) * alpha;
        drawBurr(c, x, y, P.FALLER_RADIUS, -x / P.FALLER_RADIUS);
      }
    });

    // the player's ink
    drawInk(c, world.segs, world.frame + alpha, world.lifeFrames);

    // hero
    const hx = world.prevBall.x + (world.ball.x - world.prevBall.x) * alpha;
    const hy = world.prevBall.y + (world.ball.y - world.prevBall.y) * alpha;
    if (this.lastHeroX !== null) this.heroAngle += (hx - this.lastHeroX) / R;
    this.lastHeroX = hx;
    let pose = 'roll';
    if (run.status === 'dead') pose = 'bonk';
    else if (run.status === 'hold') pose = 'hold';
    else if (world.dashActive > 0) pose = 'dash';
    else if (world.sinceContact > 8) pose = 'air';
    this.fx.update(dt, world);
    this.fx.draw(c);
    drawHero(c, hx, pose === 'bonk' ? hy - R * 0.45 : hy, R, this.heroAngle, pose);

    if (ui.pen && ui.pen.down) drawPen(c, ui.pen.x, ui.pen.y, ui.pen.dry);
  }
}

// Height of the first surface below (x, y), or null.
function groundBelow(level, x, y) {
  let best = null;
  for (const s of level.segments) {
    const [ax, ay, bx, by] = s;
    if (Math.abs(bx - ax) < 1e-9 || x < Math.min(ax, bx) || x > Math.max(ax, bx)) continue;
    const yy = ay + ((by - ay) * (x - ax)) / (bx - ax);
    if (yy < y && (best === null || yy > best)) best = yy;
  }
  return best;
}
