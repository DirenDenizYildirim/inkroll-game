// Static scenery, printed once into tiles: the ground and blocks (key black over paper,
// with a carved highlight under every rolling edge, strata, grass), the chasms between
// ground bodies, thorn beds, and the goal's hollow log.
//
// All marks are generated in world coordinates from the level (seeded by geometry), so
// a tile can be printed on its own and still join its neighbours seamlessly.  Tiles are
// TILE metres square, printed at the current zoom, and cached until the zoom changes.

import { PAPER, KEY, rng, gouge, polygon, makeCanvas } from './print.js';

export const TILE = 4; // m

const bboxOf = (pts) => {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
};

function signedArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % pts.length];
    a += x0 * y1 - x1 * y0;
  }
  return a / 2;
}

// Edges whose outside faces upward: what the ball rolls on.
function upperEdges(pts) {
  const ccw = signedArea(pts) > 0;
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) continue;
    // outward normal: right of the edge for a CCW ring, left for CW
    const ny = ccw ? -dx / len : dx / len;
    if (ny > 0.35) out.push([a, b, len]);
  }
  return out;
}

// Build the list of marks for a compiled level.
export function terrainMarks(level) {
  const shapes = []; // {pts, bbox}: key-black areas (with paper beneath)
  const carves = []; // {a, b, w}: gouges cut out of the key block
  const inks = []; // {a, b, w}: extra key strokes (grass, thorns' stripes are carves)
  const windows = []; // {box}: paper cut back into a chasm, for thorn beds
  const spikes = []; // {box, seed}: thorn beds
  const deep = []; // {pts, bbox}: chasm darkness, printed flat (no grain)
  const paperOnly = []; // {pts, bbox}: paper laid under the chasms

  level.bodies.forEach((body, bi) => {
    const r = rng(1000 + bi * 7919);
    shapes.push({ pts: body.pts, bbox: bboxOf(body.pts) });
    for (const [a, b, len] of upperEdges(body.pts)) {
      const dx = (b[0] - a[0]) / len;
      const dy = (b[1] - a[1]) / len;
      // carved highlight just under the rolling edge
      if (len > 0.2) {
        const inset = 0.07;
        carves.push({ a: [a[0] + dx * 0.08 + dy * inset, a[1] + dy * 0.08 - dx * inset], b: [b[0] - dx * 0.08 + dy * inset, b[1] - dy * 0.08 - dx * inset], w: 0.012 });
      }
      // strata: gouges parallel to the edge, sparser with depth
      for (let d = 0.26; d < 3.4; d += 0.15 + d * 0.12) {
        let s = r() * 0.4;
        while (s < len - 0.1) {
          const l = Math.min(len - s, 0.3 + r() * 0.9 * (1 + d * 0.3));
          if (r() > d * 0.12) {
            const ax = a[0] + dx * s + dy * d;
            const ay = a[1] + dy * s - dx * d;
            carves.push({ a: [ax, ay], b: [ax + dx * l, ay + dy * l], w: Math.max(0.006, 0.016 - d * 0.0035) });
          }
          s += l + 0.15 + r() * 0.5 * (1 + d);
        }
      }
      // grass tufts standing on flat-ish ground
      if (Math.abs(dy) < 0.5) {
        for (let s = 0.2 + r() * 0.3; s < len - 0.2; s += 0.4 + r() * 0.7) {
          const x = a[0] + dx * s;
          const y = a[1] + dy * s;
          for (let k = -1; k <= 1; k++) {
            inks.push({ a: [x + k * 0.03, y - 0.03], b: [x + k * 0.07 + 0.02, y + 0.1 + r() * 0.07], w: 0.012 });
          }
        }
      }
    }
  });

  // chasms: the gap between neighbouring ground bodies is a dark drop with carved walls
  const grounds = level.bodies.filter((b) => b.top).sort((p, q) => p.top[0][0] - q.top[0][0]);
  for (let i = 1; i < grounds.length; i++) {
    const L = grounds[i - 1].top;
    const R = grounds[i].top;
    const xa = L[L.length - 1][0];
    const xb = R[0][0];
    if (xb - xa < 0.05) continue;
    // As in the proof: a solid, grainless black hole flush with the lower lip, set in
    // from both walls so a sliver of paper outlines it; the textured ground reads as solid,
    // the flat black as depth.
    const top = Math.min(L[L.length - 1][1], R[0][1]) - 0.04;
    const inset = Math.min(0.05, (xb - xa) / 6);
    const paper = [[xa, top + 0.04], [xb, top + 0.04], [xb, level.bottom], [xa, level.bottom]];
    const pts = [[xa + inset, top], [xb - inset, top], [xb - inset, level.bottom], [xa + inset, level.bottom]];
    paperOnly.push({ pts: paper, bbox: bboxOf(paper) });
    deep.push({ pts, bbox: bboxOf(pts) });
  }

  // thorn beds: a paper window cut into the dark, black spikes standing in it.  The window
  // reaches past the points (where they face) and a little behind the base.
  level.hazards.forEach((h, i) => {
    const box = [h.lo[0], h.lo[1], h.hi[0], h.hi[1]];
    const face = h.face || 'up';
    const [b0, b1, b2, b3] = box;
    const win =
      face === 'up' ? [b0 + 0.02, b1 - 0.12, b2 - 0.02, b3 + 0.32]
      : face === 'down' ? [b0 + 0.02, b1 - 0.32, b2 - 0.02, b3 + 0.12]
      : face === 'left' ? [b0 - 0.32, b1 + 0.02, b2 + 0.12, b3 - 0.02]
      : [b0 - 0.12, b1 + 0.02, b2 + 0.32, b3 - 0.02];
    windows.push({ box: win });
    spikes.push({ box, face, seed: 300 + i });
  });

  return { shapes, carves, inks, windows, spikes, deep, paperOnly, goal: level.goal };
}

// ---- printing a tile --------------------------------------------------------------------

let scratch = null;

// Print the tile at (ix, iy) at `ppm` pixels per metre (device pixels).  Returns a canvas,
// or null if the tile is empty.
export function printTile(marks, ix, iy, ppm) {
  const x0 = ix * TILE;
  const y0 = iy * TILE;
  const x1 = x0 + TILE;
  const y1 = y0 + TILE;
  const hit = (bb, m = 0.3) => bb[0] < x1 + m && bb[2] > x0 - m && bb[1] < y1 + m && bb[3] > y0 - m;
  const shapes = marks.shapes.filter((s) => hit(s.bbox));
  const g = marks.goal;
  const logBox = [g[0] - 0.4, g[1] - 0.2, g[2] + 2.4, g[1] + 1.5];
  const hasLog = hit(logBox);
  const spikes = marks.spikes.filter((s) => hit(s.box));
  const deep = marks.deep.filter((s) => hit(s.bbox));
  const paperOnly = marks.paperOnly.filter((s) => hit(s.bbox));
  if (!shapes.length && !hasLog && !spikes.length && !deep.length) return null;

  const px = Math.round(TILE * ppm);
  const tile = makeCanvas(px, px);
  if (!scratch || scratch.width !== px) scratch = makeCanvas(px, px);
  const T = tile.getContext('2d');
  const K = scratch.getContext('2d');
  K.setTransform(1, 0, 0, 1, 0, 0);
  K.clearRect(0, 0, px, px);
  // world -> tile pixels
  const tf = (c) => c.setTransform(ppm, 0, 0, -ppm, -x0 * ppm, y1 * ppm);
  tf(T);
  tf(K);
  const near = (m) => {
    const bb = [Math.min(m.a[0], m.b[0]), Math.min(m.a[1], m.b[1]), Math.max(m.a[0], m.b[0]), Math.max(m.a[1], m.b[1])];
    return hit(bb, 0.05);
  };

  // paper under everything the key block covers, so carving shows paper, not the painting
  T.fillStyle = PAPER;
  for (const s of [...shapes, ...paperOnly]) {
    polygon(T, s.pts);
    T.fill();
  }
  K.fillStyle = KEY;
  for (const s of shapes) {
    polygon(K, s.pts);
    K.fill();
  }
  K.save();
  K.globalCompositeOperation = 'destination-out';
  K.fillStyle = '#000';
  for (const m of marks.carves) if (near(m)) gouge(K, m.a[0], m.a[1], m.b[0], m.b[1], m.w);
  K.restore();
  K.fillStyle = KEY;
  for (const m of marks.inks) if (near(m)) gouge(K, m.a[0], m.a[1], m.b[0], m.b[1], m.w);

  if (hasLog) hollowLog(T, K, g);

  // print texture: world-aligned grain streaks (continuous across tiles), then speckle
  K.save();
  K.globalCompositeOperation = 'destination-out';
  K.strokeStyle = 'rgba(0,0,0,0.13)';
  K.lineWidth = 1.2 / ppm;
  const row = 0.032;
  for (let k = Math.floor(y0 / row) - 1; k <= Math.ceil(y1 / row) + 1; k++) {
    const h = rng(k * 2654435761);
    if (h() < 0.35) continue;
    const yy = k * row + h() * row * 0.8;
    const ph = h() * 6;
    const amp = 0.004 + h() * 0.01;
    K.beginPath();
    for (let x = x0 - 0.2; x <= x1 + 0.2; x += 0.2) {
      const y = yy + Math.sin(x * 1.1 + ph) * amp;
      if (x === x0 - 0.2) K.moveTo(x, y);
      else K.lineTo(x, y);
    }
    K.stroke();
  }
  K.setTransform(1, 0, 0, 1, 0, 0);
  K.fillStyle = '#000';
  const r = rng(ix * 73856093 ^ iy * 19349663);
  for (let i = 0; i < (px * px) / 190; i++) K.fillRect(r() * px, r() * px, 1, 1);
  K.restore();

  // chasms after the texture, so their black stays flat; thorn beds sit in paper windows
  tf(K);
  K.fillStyle = KEY;
  for (const d of deep) {
    polygon(K, d.pts);
    K.fill();
  }
  K.save();
  K.globalCompositeOperation = 'destination-out';
  K.fillStyle = '#000';
  for (const wdw of marks.windows) {
    const [a, b, c, d] = wdw.box;
    if (hit(wdw.box)) K.fillRect(a, b, c - a, d - b);
  }
  K.restore();
  for (const sp of spikes) thornBed(K, sp.box, sp.seed, sp.face);

  T.setTransform(1, 0, 0, 1, 0, 0);
  T.drawImage(scratch, 0, 0);
  return tile;
}

// A thorn bed in its box.  It is drawn facing up in a frame turned to `face`: for 'down'
// the box is mirrored top to bottom; for 'left' and 'right' its axes are swapped, so the
// base runs along the wall.
function thornBed(c, box, seed, face = 'up') {
  if (face !== 'up') {
    const [a0, b0, a1, b1] = box;
    c.save();
    if (face === 'down') {
      c.transform(1, 0, 0, -1, 0, b0 + b1);
      thornBed(c, box, seed);
    } else {
      // (u, v) in the drawing -> (x, y): base along the wall, points into the room
      const right = face === 'right';
      // map the canonical box [b0, a0, b1, a1] (u along y, v along x) onto the real one
      c.transform(0, 1, right ? 1 : -1, 0, right ? 0 : a0 + a1, 0);
      thornBed(c, [b0, a0, b1, a1], seed);
    }
    c.restore();
    return;
  }
  const [x0, y0, x1, y1] = box;
  const r = rng(seed);
  const n = Math.max(3, Math.round((x1 - x0) / 0.14));
  const w = (x1 - x0) / n;
  c.fillStyle = KEY;
  c.beginPath();
  c.moveTo(x0, y0);
  for (let i = 0; i < n; i++) {
    c.lineTo(x0 + (i + 0.5) * w + (r() - 0.5) * w * 0.35, y1 - r() * (y1 - y0) * 0.25);
    c.lineTo(x0 + (i + 1) * w, y0 + (y1 - y0) * 0.22);
  }
  c.lineTo(x1, y0);
  c.closePath();
  c.fill();
  c.fillRect(x0 - 0.02, y0 - 0.14, x1 - x0 + 0.04, 0.16);
  // carved warning stripes along the base: the hazard pattern, everywhere
  c.save();
  c.globalCompositeOperation = 'destination-out';
  c.beginPath();
  c.rect(x0, y0 - 0.12, x1 - x0, 0.12);
  c.clip();
  for (let s = x0 - 0.2; s < x1 + 0.2; s += 0.1) gouge(c, s, y0 - 0.12, s + 0.12, y0, 0.016);
  c.restore();
}

// The goal: a hollow log lying on the ground, its open end facing the way the hero comes.
function hollowLog(T, K, g) {
  const cx = (g[0] + g[2]) / 2;
  const base = g[1];
  const rx = 0.62;
  const ry = 0.66;
  const cy = base + ry * 0.95;
  T.fillStyle = PAPER;
  T.beginPath();
  T.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  T.fill();
  T.fillRect(cx, cy - ry, 2.2, 2 * ry);
  K.fillStyle = KEY;
  K.beginPath();
  K.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  K.fill();
  K.fillRect(cx, cy - ry, 2.2, 2 * ry);
  K.save();
  K.globalCompositeOperation = 'destination-out';
  K.lineWidth = 0.035;
  for (let k = 1; k <= 3; k++) {
    K.beginPath();
    K.ellipse(cx, cy, rx - k * 0.06, ry - k * 0.06, 0, 0.1, Math.PI * 1.9);
    K.stroke();
  }
  const r = rng(61);
  for (let y = cy - ry + 0.12; y < cy + ry - 0.1; y += 0.12) gouge(K, cx + 0.2 + r() * 0.2, y, cx + 2.15, y + (r() - 0.5) * 0.05, 0.018);
  // welcome rays carved round the opening
  for (let k = 0; k < 9; k++) {
    const th = Math.PI * 0.55 + (k / 8) * Math.PI * 0.9;
    gouge(K, cx + Math.cos(th) * (rx - 0.1), cy + Math.sin(th) * (ry - 0.1), cx + Math.cos(th) * (rx - 0.02), cy + Math.sin(th) * (ry - 0.02), 0.012);
  }
  K.restore();
  K.fillStyle = KEY;
  K.beginPath();
  K.ellipse(cx, cy - 0.04, rx * 0.6, ry * 0.6, 0, 0, Math.PI * 2);
  K.fill();
}

// Tile cache for one level at one zoom.
export class TileCache {
  constructor(marks, ppm) {
    this.marks = marks;
    this.ppm = ppm;
    this.tiles = new Map();
  }

  get(ix, iy) {
    const k = `${ix},${iy}`;
    if (!this.tiles.has(k)) {
      this.tiles.set(k, printTile(this.marks, ix, iy, this.ppm));
      if (this.tiles.size > 64) this.tiles.delete(this.tiles.keys().next().value);
    }
    return this.tiles.get(k);
  }
}
