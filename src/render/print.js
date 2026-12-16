// The woodcut press: everything the game draws is printed from "blocks" (one canvas per
// ink) onto paper.  Ink is added with ink(), and carve() cuts it away again, which is how
// a relief print makes light.  print() adds the wood grain and the paper showing through
// where the ink starved, then lays the blocks on the paper in order.
//
// This is for cached artwork (backdrops, terrain tiles, menu cards).  Per-frame drawing
// uses plain canvas calls in the same colours.

export const PAPER = '#EEE3CC';
export const KEY = '#1C1814'; // key black: terrain, hazards, the hero's markings
export const RED = '#E0442A'; // the player's ink, and nothing else in play

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeCanvas(w, h) {
  const c = typeof OffscreenCanvas !== 'undefined' && !globalThis.document
    ? new OffscreenCanvas(w, h)
    : document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export class Press {
  // inks: [[name, colour], ...] in printing order (first is printed first, i.e. lowest).
  constructor(W, H, { scale = 1, seed = 1, inks, paper = PAPER, grain = 1 } = {}) {
    this.W = W;
    this.H = H;
    this.scale = scale;
    this.seed = seed;
    this.paper = paper;
    this.grain = grain;
    this.inks = inks;
    this.blocks = {};
    for (const [name, colour] of inks) {
      const c = makeCanvas(Math.max(1, Math.round(W * scale)), Math.max(1, Math.round(H * scale)));
      const ctx = c.getContext('2d');
      ctx.scale(scale, scale);
      this.blocks[name] = { c, ctx, colour };
    }
  }

  ink(name, fn) {
    const b = this.blocks[name];
    const c = b.ctx;
    c.save();
    c.fillStyle = c.strokeStyle = b.colour;
    fn(c);
    c.restore();
  }

  carve(name, fn) {
    const c = this.blocks[name].ctx;
    c.save();
    c.globalCompositeOperation = 'destination-out';
    c.fillStyle = c.strokeStyle = '#000';
    fn(c);
    c.restore();
  }

  // Lay the blocks on `main` (whose transform maps this press's W x H units), optionally
  // over paper.  The texture pass is destructive, so print once.
  print(main, { paper = true, x = 0, y = 0 } = {}) {
    main.save();
    if (paper) paperTexture(main, x, y, this.W, this.H, this.seed, this.paper);
    let k = 0;
    for (const [name] of this.inks) {
      const { c, ctx } = this.blocks[name];
      if (this.grain > 0) woodTexture(ctx, c.width, c.height, rng(this.seed + 101 * ++k), this.scale, this.grain);
      main.drawImage(c, x, y, this.W, this.H);
    }
    main.restore();
  }
}

export function paperTexture(ctx, x, y, w, h, seed, colour = PAPER) {
  ctx.fillStyle = colour;
  ctx.fillRect(x, y, w, h);
  const r = rng(seed);
  for (let i = 0; i < (w * h) / 110; i++) {
    ctx.fillStyle = r() < 0.5 ? 'rgba(120,95,60,0.06)' : 'rgba(255,255,255,0.22)';
    ctx.fillRect(x + r() * w, y + r() * h, 1 + r() * 2, 1);
  }
}

// Wood grain (long faint streaks where the block printed lighter) and starved speckle.
function woodTexture(ctx, w, h, r, scale, amount) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'destination-out';
  ctx.strokeStyle = `rgba(0,0,0,${0.12 * amount})`;
  ctx.lineWidth = 1.2 * scale;
  for (let y = 0; y < h; y += (3 + r() * 7) * scale) {
    ctx.beginPath();
    const ph = r() * 6;
    const amp = (1 + r() * 3) * scale;
    for (let x = 0; x <= w; x += 24 * scale) {
      const yy = y + Math.sin(x / (140 * scale) + ph) * amp;
      if (x) ctx.lineTo(x, yy);
      else ctx.moveTo(x, yy);
    }
    ctx.stroke();
  }
  ctx.fillStyle = '#000';
  const n = ((w * h) / 170) * amount;
  for (let i = 0; i < n; i++) ctx.fillRect(r() * w, r() * h, scale, scale);
  ctx.restore();
}

// ---- carving tools -------------------------------------------------------------------

// A gouge mark: a long lens, pointed at both ends.
export function gouge(c, x0, y0, x1, y1, w) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * w;
  const ny = (dx / len) * w;
  const mx = (x0 + x1) / 2;
  const my = (y0 + y1) / 2;
  c.beginPath();
  c.moveTo(x0, y0);
  c.quadraticCurveTo(mx + nx, my + ny, x1, y1);
  c.quadraticCurveTo(mx - nx, my - ny, x0, y0);
  c.fill();
}

// A tapered stroke along a polyline: widest in the middle, pointed at both ends.
export function taper(c, pts, w) {
  const n = pts.length;
  if (n < 2) return;
  const left = [];
  const right = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    const t = i / (n - 1);
    const hw = (w / 2) * Math.sin(Math.PI * t) ** 0.7;
    left.push([pts[i][0] - (dy / len) * hw, pts[i][1] + (dx / len) * hw]);
    right.push([pts[i][0] + (dy / len) * hw, pts[i][1] - (dx / len) * hw]);
  }
  c.beginPath();
  c.moveTo(left[0][0], left[0][1]);
  for (const p of left) c.lineTo(p[0], p[1]);
  for (let i = n - 1; i >= 0; i--) c.lineTo(right[i][0], right[i][1]);
  c.closePath();
  c.fill();
}

// Hand-cut outline: subdivide and nudge each point a little off the true edge.
export function handCut(pts, step, amp, seed, closed = true) {
  const r = rng(seed);
  const out = [];
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[(i + 1) % pts.length];
    const len = Math.hypot(bx - ax, by - ay);
    const k = Math.max(1, Math.round(len / step));
    const nx = -(by - ay) / (len || 1);
    const ny = (bx - ax) / (len || 1);
    for (let j = 0; j < k; j++) {
      const t = j / k;
      const o = j === 0 ? 0 : (r() - 0.5) * 2 * amp;
      out.push([ax + (bx - ax) * t + nx * o, ay + (by - ay) * t + ny * o]);
    }
  }
  if (!closed) out.push(pts[pts.length - 1]);
  return out;
}

export function polygon(c, pts) {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
}

export function stripes(c, x, y, w, h, gap, lw) {
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  for (let s = -h; s < w + h; s += gap) gouge(c, x + s, y + h, x + s + h, y, lw / 2);
  c.restore();
}

// Streamlines of a 2-D flow field, for carving swirling skies.  field(x, y) -> [vx, vy];
// keep(x, y) says whether a point is inside the region being carved.
export function streamlines(field, keep, seeds, { step = 4, maxSteps = 60, minLen = 6 } = {}) {
  const lines = [];
  for (const [sx, sy] of seeds) {
    const pts = [[sx, sy]];
    for (const dir of [1, -1]) {
      let x = sx;
      let y = sy;
      const half = [];
      for (let k = 0; k < maxSteps / 2; k++) {
        let [vx, vy] = field(x, y);
        let m = Math.hypot(vx, vy) || 1;
        const mx = x + (dir * step * vx) / m / 2;
        const my = y + (dir * step * vy) / m / 2;
        [vx, vy] = field(mx, my);
        m = Math.hypot(vx, vy) || 1;
        x += (dir * step * vx) / m;
        y += (dir * step * vy) / m;
        if (!keep(x, y)) break;
        half.push([x, y]);
      }
      if (dir === 1) pts.push(...half);
      else pts.unshift(...half.reverse());
    }
    if (pts.length >= minLen) lines.push(pts);
  }
  return lines;
}
