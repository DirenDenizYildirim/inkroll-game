// Direction C: "Woodcut".  A relief print from three blocks on cream paper: a pale slate
// block for the distance, a black key block that is carved (light is what the gouge takes
// away), and vermilion, used only for the player's ink.  Edges are hand-cut and slightly
// uneven; black areas show the wood's grain and a little paper where the ink starved.
// Hazards are black with carved stripes, jagged; the hero is cream, banded in black.

import { rng, surface } from './scene.js';

export const meta = {
  letter: 'C',
  title: 'Woodcut: carved and printed',
  pitch: 'Roly, a pill bug who would rather roll than walk, tumbles across a world printed from carved blocks. Your ink is the one red block on the press.',
  palette: [
    ['paper', '#EEE3CC'],
    ['key black', '#1C1814'],
    ['slate', '#8496A3'],
    ['vermilion', '#E0442A'],
  ],
};

const PAPER = '#EEE3CC';
const BLOCK = { slate: '#8496A3', black: '#1C1814', red: '#E0442A' };
const SERIF = '"Rockwell", "Roboto Slab", "Georgia", "Times New Roman", serif';

function mk(W, H, dpr) {
  const c = document.createElement('canvas');
  c.width = Math.round(W * dpr);
  c.height = Math.round(H * dpr);
  const ctx = c.getContext('2d');
  ctx.scale(dpr, dpr);
  return { c, ctx };
}

class Blocks {
  constructor(W, H, dpr, seed) {
    this.W = W;
    this.H = H;
    this.dpr = dpr;
    this.seed = seed;
    this.b = {};
    for (const k of Object.keys(BLOCK)) this.b[k] = mk(W, H, dpr);
  }

  ink(block, fn) {
    const c = this.b[block].ctx;
    c.save();
    c.fillStyle = c.strokeStyle = BLOCK[block];
    fn(c);
    c.restore();
  }

  carve(block, fn) {
    const c = this.b[block].ctx;
    c.save();
    c.globalCompositeOperation = 'destination-out';
    c.fillStyle = c.strokeStyle = '#000';
    fn(c);
    c.restore();
  }

  print(main, paper = true) {
    main.save();
    const r = rng(this.seed);
    if (paper) {
      main.fillStyle = PAPER;
      main.fillRect(0, 0, this.W, this.H);
      // paper fibre
      for (let i = 0; i < (this.W * this.H) / 90; i++) {
        main.fillStyle = r() < 0.5 ? 'rgba(120,95,60,0.06)' : 'rgba(255,255,255,0.25)';
        main.fillRect(r() * this.W, r() * this.H, 1 + r() * 2, 1);
      }
    }
    let k = 0;
    for (const name of ['slate', 'black', 'red']) {
      const { c, ctx } = this.b[name];
      const rr = rng(this.seed + 101 * ++k);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'destination-out';
      // wood grain: long faint streaks where the block printed lighter
      ctx.strokeStyle = 'rgba(0,0,0,0.13)';
      ctx.lineWidth = 1.2 * this.dpr;
      for (let y = 0; y < c.height; y += (3 + rr() * 7) * this.dpr) {
        ctx.beginPath();
        const ph = rr() * 6;
        const amp = (1 + rr() * 3) * this.dpr;
        for (let x = 0; x <= c.width; x += 24 * this.dpr) {
          const yy = y + Math.sin(x / (140 * this.dpr) + ph) * amp;
          if (x) ctx.lineTo(x, yy);
          else ctx.moveTo(x, yy);
        }
        ctx.stroke();
      }
      // starved speckle
      ctx.fillStyle = '#000';
      for (let i = 0; i < (c.width * c.height) / 160; i++) ctx.fillRect(rr() * c.width, rr() * c.height, this.dpr, this.dpr);
      ctx.restore();
      main.globalAlpha = name === 'slate' ? 0.9 : 0.97;
      main.drawImage(c, 0, 0, this.W, this.H);
      main.globalAlpha = 1;
    }
    main.restore();
  }
}

// Hand-cut outline: subdivide and nudge each point a little off the true edge.
function cut(pts, step, amp, seed, closed = true) {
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

function poly(c, pts) {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
}

// A gouge mark: a long lens, pointed at both ends, along (x0,y0)->(x1,y1).
function gouge(c, x0, y0, x1, y1, w) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * w * 0.5;
  const ny = (dx / len) * w * 0.5;
  const mx = (x0 + x1) / 2;
  const my = (y0 + y1) / 2;
  c.beginPath();
  c.moveTo(x0, y0);
  c.quadraticCurveTo(mx + nx * 2, my + ny * 2, x1, y1);
  c.quadraticCurveTo(mx - nx * 2, my - ny * 2, x0, y0);
  c.fill();
}

function toPx(cam, pts) {
  return pts.map(([x, y]) => [cam.x(x), cam.y(y)]);
}

function _surfaceY(top, x) {
  for (let i = 1; i < top.length; i++) {
    const [ax, ay] = top[i - 1];
    const [bx, by] = top[i];
    if (x >= Math.min(ax, bx) && x <= Math.max(ax, bx) && Math.abs(bx - ax) > 1e-6) return ay + ((by - ay) * (x - ax)) / (bx - ax);
  }
  return null;
}

function spikesPx(c, x0, x1, yb, yt, n, seed) {
  const r = rng(seed);
  const w = (x1 - x0) / n;
  c.beginPath();
  c.moveTo(x0, yb);
  for (let i = 0; i < n; i++) {
    c.lineTo(x0 + (i + 0.5) * w + (r() - 0.5) * w * 0.35, yt + r() * (yb - yt) * 0.3);
    c.lineTo(x0 + (i + 1) * w, yb - (yb - yt) * 0.22);
  }
  c.lineTo(x1, yb);
  c.closePath();
  c.fill();
}

function stripesPx(c, x, y, w, h, gap, lw) {
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  for (let s = -h; s < w + h; s += gap) gouge(c, x + s, y + h, x + s + h, y, lw);
  c.restore();
}

function burr(c, x, y, R) {
  c.beginPath();
  for (let k = 0; k < 18; k++) {
    const th = (k / 18) * Math.PI * 2;
    const th2 = th + Math.PI / 18;
    c.lineTo(x + Math.cos(th) * R * 1.35, y + Math.sin(th) * R * 1.35);
    c.lineTo(x + Math.cos(th2) * R * 0.9, y + Math.sin(th2) * R * 0.9);
  }
  c.closePath();
  c.fill();
}

function seed(blocks, x, y, s, got) {
  if (got) {
    blocks.ink('slate', (c) => {
      c.lineWidth = 1.5;
      c.setLineDash([2, 3]);
      c.beginPath();
      c.ellipse(x, y, s * 0.55, s * 0.75, 0.3, 0, Math.PI * 2);
      c.stroke();
    });
    return;
  }
  blocks.ink('black', (c) => {
    c.beginPath();
    c.ellipse(x, y, s * 0.55, s * 0.75, 0.3, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.moveTo(x - s * 0.15, y - s * 0.72);
    c.quadraticCurveTo(x + s * 0.1, y - s * 1.2, x + s * 0.4, y - s * 1.0);
    c.lineWidth = 2;
    c.stroke();
  });
  blocks.carve('black', (c) => {
    gouge(c, x - s * 0.18, y - s * 0.4, x - s * 0.32, y + s * 0.35, s * 0.14);
    gouge(c, x + s * 0.02, y - s * 0.5, x - s * 0.05, y + s * 0.5, s * 0.1);
  });
  // a little burst of carved rays around it
  blocks.ink('black', (c) => {
    for (let k = 0; k < 6; k++) {
      const th = (k / 6) * Math.PI * 2 + 0.3;
      gouge(c, x + Math.cos(th) * s * 1.1, y + Math.sin(th) * s * 1.1, x + Math.cos(th) * s * 1.5, y + Math.sin(th) * s * 1.5, 2.4);
    }
  });
}

// Roly.  Rolled up, it is a cream ball banded with black plates; the seam where head and
// tail meet turns with the spin, and an eye peeks out of it.  Uncurled poses show the bug.
function roly(blocks, cx, cy, r, { angle = 0, pose = 'roll' } = {}) {
  if (pose === 'bonk') {
    // knocked flat on its back, legs up
    blocks.ink('black', (c) => {
      c.beginPath();
      c.ellipse(cx, cy + r * 0.45, r * 1.25, r * 0.55, 0, Math.PI, 0);
      c.closePath();
      c.fill();
      c.lineWidth = Math.max(1.5, r * 0.07);
      c.lineCap = 'round';
      for (let k = 0; k < 7; k++) {
        const lx = cx - r * 0.75 + k * r * 0.25;
        c.beginPath();
        c.moveTo(lx, cy + r * 0.1);
        c.lineTo(lx + (k % 2 ? 0.08 : -0.08) * r, cy - r * 0.35 - (k % 3) * r * 0.06);
        c.stroke();
      }
    });
    blocks.carve('black', (c) => {
      for (let k = 0; k < 7; k++) {
        const lx = cx - r * 0.95 + k * r * 0.32;
        gouge(c, lx, cy + r * 0.38, lx + r * 0.05, cy - r * 0.0 + (Math.abs(k - 3) * r * 0.07), r * 0.08);
      }
      // dizzy eye
      c.lineWidth = Math.max(1.2, r * 0.05);
      c.beginPath();
      c.arc(cx + r * 1.0, cy + r * 0.2, r * 0.13, 0, Math.PI * 1.6);
      c.stroke();
    });
    return;
  }
  // body disc
  blocks.ink('black', (c) => {
    c.beginPath();
    c.arc(cx, cy, r, 0, Math.PI * 2);
    c.fill();
  });
  // plates: carve cream bands out of the black disc, leaving black seams between them
  blocks.carve('black', (c) => {
    c.save();
    c.translate(cx, cy);
    c.rotate(angle);
    c.beginPath();
    c.arc(0, 0, r * 0.9, 0, Math.PI * 2);
    c.clip();
    const n = 6;
    for (let k = 0; k < n; k++) {
      // bands run between the seam (left) and its opposite, bowing like a sphere's plates
      const a0 = -Math.PI / 2 + (k / n) * Math.PI;
      const a1 = -Math.PI / 2 + ((k + 1) / n) * Math.PI;
      c.beginPath();
      c.moveTo(-r * 0.15, 0);
      c.arc(-r * 0.15, 0, r * 1.2, a0 + 0.07, a1 - 0.07);
      c.closePath();
      c.fill();
    }
    c.restore();
  });
  // seam, with antennae, a peeking eye and leg tips
  const sx = cx + Math.cos(angle + Math.PI) * r * 0.82;
  const sy = cy + Math.sin(angle + Math.PI) * r * 0.82;
  const tx = Math.cos(angle + Math.PI);
  const ty = Math.sin(angle + Math.PI);
  const nx = -ty;
  const ny = tx;
  blocks.ink('black', (c) => {
    c.beginPath();
    c.ellipse(sx, sy, r * 0.32, r * 0.2, angle + Math.PI / 2, 0, Math.PI * 2);
    c.fill();
    c.lineWidth = Math.max(1.4, r * 0.06);
    c.lineCap = 'round';
    const sweep = pose === 'dash' ? -0.9 : pose === 'air' ? 0.6 : 0;
    for (const side of [-1, 1]) {
      c.beginPath();
      c.moveTo(sx + nx * side * r * 0.1, sy + ny * side * r * 0.1);
      const ex = sx + tx * r * 0.65 + nx * side * r * (0.35 + sweep * 0.2);
      const ey = sy + ty * r * 0.65 + ny * side * r * (0.35 + sweep * 0.2);
      c.quadraticCurveTo(sx + tx * r * 0.45, sy + ty * r * 0.45, ex, ey);
      c.stroke();
    }
    if (pose === 'air' || pose === 'hold') {
      for (let k = -2; k <= 2; k++) {
        const bx = sx + nx * k * r * 0.12;
        const by = sy + ny * k * r * 0.12;
        c.beginPath();
        c.moveTo(bx, by);
        c.lineTo(bx + tx * r * 0.3 + (k % 2) * r * 0.05, by + ty * r * 0.3 + r * 0.05);
        c.stroke();
      }
    }
  });
  blocks.carve('black', (c) => {
    c.beginPath();
    c.arc(sx + nx * r * 0.06, sy + ny * r * 0.06, r * 0.13, 0, Math.PI * 2);
    c.fill();
  });
  blocks.ink('black', (c) => {
    const ex = sx + nx * r * 0.06 + (pose === 'dash' ? 0 : 0.04 * r);
    const ey = sy + ny * r * 0.06;
    if (pose === 'dash') {
      c.lineWidth = Math.max(1.2, r * 0.06);
      c.beginPath();
      c.moveTo(ex - r * 0.1, ey);
      c.lineTo(ex + r * 0.1, ey);
      c.stroke();
    } else {
      c.beginPath();
      c.arc(ex, ey, r * 0.065, 0, Math.PI * 2);
      c.fill();
    }
  });
  // rim highlight carved along the top
  blocks.carve('black', (c) => {
    c.lineWidth = Math.max(1, r * 0.05);
    c.lineCap = 'round';
    c.beginPath();
    c.arc(cx, cy, r * 0.96, -Math.PI * 0.85, -Math.PI * 0.45);
    c.stroke();
  });
}

function inkRed(blocks, segs, w, seedN) {
  const r = rng(seedN);
  blocks.ink('red', (c) => {
    c.lineCap = 'round';
    for (const { a, b, age } of segs) {
      const life = 1 - age;
      // the block wears: thinner, and chipped into pieces as it melts
      const pieces = age < 0.5 ? 1 : 1 + Math.floor((age - 0.5) * 9);
      for (let p = 0; p < pieces; p++) {
        const t0 = p / pieces + (pieces > 1 ? r() * 0.12 : 0);
        const t1 = (p + 1) / pieces - (pieces > 1 ? 0.1 + r() * 0.25 * age : 0);
        if (t1 <= t0) continue;
        c.globalAlpha = age < 0.5 ? 1 : 0.55 + 0.45 * life;
        c.lineWidth = w * (0.55 + 0.45 * Math.min(1, life * 1.6)) * (0.9 + r() * 0.2);
        c.beginPath();
        c.moveTo(a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0);
        c.lineTo(a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1);
        c.stroke();
      }
    }
  });
  // print texture inside the stroke: a few paper flecks
  blocks.carve('red', (c) => {
    for (const { a, b, age } of segs) {
      for (let k = 0; k < 4 + age * 10; k++) {
        const t = r();
        c.fillRect(a[0] + (b[0] - a[0]) * t + (r() - 0.5) * w * 0.6, a[1] + (b[1] - a[1]) * t + (r() - 0.5) * w * 0.6, 1.5, 1.5);
      }
    }
  });
}

export async function renderScene(ctx, cam, S, dpr) {
  const { W, H, s } = cam;
  const X = cam.x;
  const Y = cam.y;
  const B = new Blocks(W, H, dpr, 41);
  const bg = new URLSearchParams(location.search).get('bg');
  if (bg) {
    // a painting homage behind the playfield (src/render/backdrops)
    const { VAN_GOGH } = await import('../src/render/backdrops/vangogh.js');
    const { Press } = await import('../src/render/print.js');
    const bd = VAN_GOGH[bg];
    const P = new Press(W, H, { scale: dpr, seed: 5, inks: bd.inks });
    bd.draw(P, W, H, { horizon: Y(0.2) / H });
    P.print(ctx);
    // push the painting back behind the playfield with a wash of paper
    ctx.fillStyle = 'rgba(238,227,204,0.42)';
    ctx.fillRect(0, 0, W, H);
    // the playfield's pit is a hole in the ground: dark, whatever hangs behind it
    ctx.fillStyle = '#1C1814';
    ctx.fillRect(X(S.pit.x0), Y(-0.2), (S.pit.x1 - S.pit.x0) * s, (-0.2 - (S.hazards[0].box[3] + 0.25)) * s);
  }
  if (!bg) {
  // sky: carved horizontal lines thickening toward the top, and a ringed sun
  B.ink('black', (c) => {
    const r = rng(2);
    for (let y = 8; y < Y(3.2); y += 9 + (y / H) * 14) {
      const w = Math.max(0.6, 3.2 * (1 - y / Y(3.2)));
      let x = -20 + r() * 40;
      while (x < W) {
        const len = 60 + r() * 180;
        gouge(c, x, y + (r() - 0.5) * 2, x + len, y + (r() - 0.5) * 2, w);
        x += len + 10 + r() * 50;
      }
    }
  });
  B.carve('black', (c) => {
    c.beginPath();
    c.arc(X(3.3), Y(4.5), 1.15 * s, 0, Math.PI * 2);
    c.fill();
  });
  B.ink('black', (c) => {
    for (let k = 1; k <= 4; k++) {
      c.lineWidth = 2.6 - k * 0.3;
      c.beginPath();
      c.arc(X(3.3), Y(4.5), (0.22 + k * 0.2) * s, 0, Math.PI * 2);
      c.stroke();
    }
  });
  // distance: slate hills with carved hatching
  B.ink('slate', (c) => {
    const r = rng(8);
    const pts = [[-1, -6]];
    for (let x = -1; x <= 17; x += 0.5) pts.push([x, 1.9 + Math.sin(x * 0.5 + 1) * 0.55 + Math.sin(x * 1.3) * 0.18 + r() * 0.05]);
    pts.push([17, -6]);
    poly(c, toPx(cam, cut(pts, 0.25, 0.03, 3)));
    c.fill();
  });
  B.carve('slate', (c) => {
    const r = rng(12);
    for (let x = -1; x < 17; x += 0.18) {
      const top = 1.9 + Math.sin(x * 0.5 + 1) * 0.55 + Math.sin(x * 1.3) * 0.18 - 0.12;
      gouge(c, X(x), Y(top), X(x + 0.25), Y(top - 0.45 - r() * 0.5), 2.2);
    }
  });
  // mid: slate trees, solid, with carved texture; hills behind them are hatched lighter
  B.carve('slate', (c) => {
    const r = rng(14);
    for (let x = -1; x < 17; x += 0.09) {
      const top = 1.9 + Math.sin(x * 0.5 + 1) * 0.55 + Math.sin(x * 1.3) * 0.18 - 0.05;
      gouge(c, X(x), Y(top - 0.1 - r() * 0.2), X(x + 0.2), Y(top - 1.2), 1.6);
    }
  });
  B.ink('slate', (c) => {
    const r = rng(19);
    for (let x = 0.2; x < 16.5; x += 0.9 + r() * 1.2) {
      const h = 1.1 + r() * 1.1;
      const w = 0.35 + r() * 0.25;
      const pts = cut([[x - w, 0.6], [x - w * 0.6, 0.9 + h * 0.7], [x, 0.9 + h], [x + w * 0.6, 0.9 + h * 0.7], [x + w, 0.6]], 0.12, 0.04, 30 + x * 10);
      poly(c, toPx(cam, pts));
      c.fill();
    }
  });
  B.carve('slate', (c) => {
    const r = rng(23);
    for (let x = 0.0; x < 16.6; x += 0.16) {
      for (let y = 1.0; y < 3.0; y += 0.24) {
        if (r() < 0.5) gouge(c, X(x), Y(y), X(x + 0.07), Y(y + 0.09), 1.6);
      }
    }
    // the key block covers the ground: no slate under it, so its carving shows paper
    for (const p of S.terrain) {
      poly(c, toPx(cam, p.pts));
      c.fill();
    }
    c.fillRect(X(S.pit.x0), Y(-0.15), (S.pit.x1 - S.pit.x0) * s, H);
  });

  }
  // pit: the block is carved away, leaving cream; thorns stand in it
  // ground: black key block with a carved highlight under the rolling edge, and strata
  for (const p of S.terrain) {
    const top = surface(p);
    B.ink('black', (c) => {
      poly(c, toPx(cam, cut(p.pts, 0.15, 0.015, p.pts.length)));
      c.fill();
    });
    B.carve('black', (c) => {
      // highlight line just under the surface
      c.save();
      poly(c, toPx(cam, p.pts));
      c.clip();
      for (let i = 1; i < top.length; i++) {
        const [ax, ay] = top[i - 1];
        const [bx, by] = top[i];
        if (Math.abs(bx - ax) < 0.05) continue;
        gouge(c, X(ax + 0.08), Y(ay - 0.09), X(bx - 0.08), Y(by - 0.09), 3.2);
      }
      // strata: gouges parallel to each stretch of surface, sparser with depth
      const r = rng(p.pts.length * 3);
      for (let i = 1; i < top.length; i++) {
        const [ax, ay] = top[i - 1];
        const [bx, by] = top[i];
        if (Math.abs(bx - ax) < 0.3) continue;
        const sl = (by - ay) / (bx - ax);
        for (let d = 0.3; d < 3.5; d += 0.16 + d * 0.12) {
          let x = ax + r() * 0.4;
          while (x < bx - 0.1) {
            const len = Math.min(bx - x, 0.3 + r() * 0.9 * (1 + d * 0.3));
            if (r() > d * 0.12) {
              gouge(c, X(x), Y(ay + sl * (x - ax) - d), X(x + len), Y(ay + sl * (x + len - ax) - d), Math.max(1, 3 - d * 0.7));
            }
            x += len + 0.15 + r() * 0.5 * (1 + d);
          }
        }
      }
      c.restore();
    });
    // grass: black tufts standing on the edge
    B.ink('black', (c) => {
      const r = rng(p.pts.length + 5);
      for (let i = 1; i < top.length; i++) {
        const [ax, ay] = top[i - 1];
        const [bx, by] = top[i];
        if (Math.abs(bx - ax) < 0.2) continue;
        for (let x = ax + 0.2; x < bx - 0.2; x += 0.45 + r() * 0.6) {
          const y = ay + ((by - ay) * (x - ax)) / (bx - ax);
          for (let k = -1; k <= 1; k++) gouge(c, X(x + k * 0.03), Y(y - 0.02), X(x + k * 0.07 + 0.02), Y(y + 0.12 + r() * 0.06), 2.4);
        }
      }
    });
  }
  // pit: carve vertical gouges into the darkness so the thorns read
  B.ink('black', (c) => {
    c.fillRect(X(S.pit.x0), Y(-0.15), (S.pit.x1 - S.pit.x0) * s, H);
  });
  B.carve('black', (c) => {
    const r = rng(55);
    for (let x = S.pit.x0 + 0.08; x < S.pit.x1 - 0.05; x += 0.11) {
      gouge(c, X(x), Y(-0.5 - r() * 0.3), X(x + (r() - 0.5) * 0.05), Y(-1.3 - r() * 0.2), 2 + r() * 2);
    }
  });
  for (const h of S.hazards) {
    const [x0, y0, x1, y1] = h.box;
    B.carve('black', (c) => {
      c.fillRect(X(x0) + 2, Y(y1 + 0.25), (x1 - x0) * s - 4, (y1 + 0.25 - y0) * s);
    });
    B.ink('black', (c) => {
      spikesPx(c, X(x0) + 2, X(x1) - 2, Y(y0 + 0.12), Y(y1), 8, 7);
      c.fillRect(X(x0), Y(y0 + 0.14), (x1 - x0) * s, 0.2 * s);
    });
    B.carve('black', (c) => stripesPx(c, X(x0), Y(y0 + 0.12), (x1 - x0) * s, 0.14 * s, 11, 3.5));
  }

  // checkpoint: a carved post with a banner
  {
    const { x, y } = S.checkpoint;
    B.ink('black', (c) => {
      c.fillRect(X(x) - 2.5, Y(y + 1.2), 5, 1.2 * s);
      poly(c, [[X(x) + 2, Y(y + 1.18)], [X(x + 0.62), Y(y + 1.12)], [X(x + 0.5), Y(y + 0.98)], [X(x + 0.62), Y(y + 0.84)], [X(x) + 2, Y(y + 0.86)]]);
      c.fill();
    });
    B.carve('black', (c) => {
      poly(c, [[X(x) + 5, Y(y + 1.13)], [X(x + 0.5), Y(y + 1.09)], [X(x + 0.42), Y(y + 0.98)], [X(x + 0.5), Y(y + 0.88)], [X(x) + 5, Y(y + 0.91)]]);
      c.fill();
    });
    B.ink('black', (c) => {
      c.beginPath();
      c.arc(X(x + 0.2), Y(y + 1.0), 4, 0, Math.PI * 2);
      c.fill();
    });
  }

  // goal: a hollow log, the way home
  {
    const [gx0, gy0, gx1, gy1] = S.goal;
    const cx = (gx0 + gx1) / 2 - 0.55;
    B.ink('black', (c) => {
      c.beginPath();
      c.ellipse(X(cx + 0.55), Y(gy0 + 0.62), 0.75 * s, 0.62 * s, 0, 0, Math.PI * 2);
      c.fill();
      c.fillRect(X(cx + 0.55), Y(gy0 + 1.24), 1.6 * s, 1.24 * s);
    });
    B.carve('black', (c) => {
      // end grain rings
      c.lineWidth = 2.2;
      for (let k = 1; k <= 3; k++) {
        c.beginPath();
        c.ellipse(X(cx + 0.55), Y(gy0 + 0.62), (0.75 - k * 0.07) * s, (0.62 - k * 0.06) * s, 0, Math.PI * 0.05, Math.PI * 1.95);
        c.stroke();
      }
      // bark grooves
      const r = rng(61);
      for (let y = gy0 + 0.15; y < gy0 + 1.2; y += 0.13) gouge(c, X(cx + 0.7 + r() * 0.2), Y(y), X(cx + 2.2), Y(y + (r() - 0.5) * 0.05), 2.2);
    });
    B.ink('black', (c) => {
      c.beginPath();
      c.ellipse(X(cx + 0.55), Y(gy0 + 0.55), 0.42 * s, 0.4 * s, 0, 0, Math.PI * 2);
      c.fill();
    });
    B.carve('black', (c) => {
      // a little welcome glow: rays carved around the opening
      for (let k = 0; k < 9; k++) {
        const th = Math.PI * 1.05 + (k / 8) * Math.PI * 0.9;
        gouge(c, X(cx + 0.55) + Math.cos(th) * 0.5 * s, Y(gy0 + 0.55) + Math.sin(th) * 0.48 * s, X(cx + 0.55) + Math.cos(th) * 0.6 * s, Y(gy0 + 0.55) + Math.sin(th) * 0.57 * s, 2);
      }
    });
  }

  // hanging burr with its drop line
  {
    const { x, y } = S.faller;
    const R = 0.3 * s;
    B.ink('black', (c) => {
      c.lineWidth = 0.12 * s;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(X(15.5), Y(5.9));
      c.quadraticCurveTo(X(13.5), Y(5.2), X(11.8), Y(5.5));
      c.stroke();
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(X(x), Y(5.3));
      c.lineTo(X(x), Y(y) - R);
      c.stroke();
      c.setLineDash([3, 7]);
      c.beginPath();
      c.moveTo(X(x), Y(y) + R * 1.6);
      c.lineTo(X(x), Y(0.95));
      c.stroke();
      c.setLineDash([]);
      burr(c, X(x), Y(y), R);
    });
    B.carve('black', (c) => {
      c.save();
      c.beginPath();
      c.arc(X(x), Y(y), R * 0.72, 0, Math.PI * 2);
      c.clip();
      stripesPx(c, X(x) - R, Y(y) - R, 2 * R, 2 * R, 9, 3);
      c.restore();
    });
  }

  for (const p of S.pickups) seed(B, X(p.x), Y(p.y), 0.13 * s, p.got);

  // player ink: knock the key block out beneath so the red prints clean
  const segs = [];
  for (const st of S.strokes) {
    for (let i = 1; i < st.pts.length; i++) {
      segs.push({ a: [X(st.pts[i - 1][0]), Y(st.pts[i - 1][1])], b: [X(st.pts[i][0]), Y(st.pts[i][1])], age: (st.age[i - 1] + st.age[i]) / 2 });
    }
  }
  B.carve('black', (c) => {
    c.lineCap = 'round';
    c.lineWidth = 0.09 * s;
    for (const g of segs) {
      c.beginPath();
      c.moveTo(...g.a);
      c.lineTo(...g.b);
      c.stroke();
    }
  });
  inkRed(B, segs, 0.12 * s, 8);
  B.ink('black', (c) => {
    const [px, py] = S.pen;
    c.lineWidth = 2;
    c.beginPath();
    c.arc(X(px), Y(py), 0.16 * s, 0, Math.PI * 2);
    c.stroke();
    c.beginPath();
    c.moveTo(X(px) - 0.25 * s, Y(py));
    c.lineTo(X(px) - 0.19 * s, Y(py));
    c.moveTo(X(px) + 0.19 * s, Y(py));
    c.lineTo(X(px) + 0.25 * s, Y(py));
    c.moveTo(X(px), Y(py) - 0.25 * s);
    c.lineTo(X(px), Y(py) - 0.19 * s);
    c.stroke();
  });

  // hero, dashing: carved speed lines behind
  {
    const h = S.hero;
    const R = 0.25 * s;
    B.ink('black', (c) => {
      for (const [dy, len, w] of [[-0.14, 1.2, 3], [0.0, 1.6, 4], [0.14, 1.0, 3]]) gouge(c, X(h.x - 0.32 - len), Y(h.y + dy), X(h.x - 0.32), Y(h.y + dy), w);
    });
    B.carve('black', (c) => {
      c.beginPath();
      c.arc(X(h.x), Y(h.y), R + 2.5, 0, Math.PI * 2);
      c.fill();
    });
    roly(B, X(h.x), Y(h.y), R, { angle: h.angle, pose: 'dash' });
  }

  // HUD: printed labels and a carved meter
  B.ink('black', (c) => {
    c.font = `700 14px ${SERIF}`;
    c.fillText('INK', 24, 34);
    c.lineWidth = 2.5;
    c.strokeRect(62, 22, 190, 15);
    c.font = `700 28px ${SERIF}`;
    c.textAlign = 'right';
    c.fillText(S.hud.time, W - 24, 44);
    c.font = `700 13px ${SERIF}`;
    c.fillText(`PAR ${S.hud.par}`, W - 24, 64);
    c.fillText(`${S.hud.pickups[0]} / ${S.hud.pickups[1]}`, W - 24, 88);
    c.textAlign = 'center';
    c.font = `700 10px ${SERIF}`;
    c.fillText('DASH', 284, 58);
    c.beginPath();
    c.arc(284, 30, 14, 0, Math.PI * 2);
    c.fill();
  });
  B.carve('black', (c) => {
    c.beginPath();
    c.moveTo(284, 30);
    c.arc(284, 30, 11, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * S.hud.dash);
    c.fill();
  });
  B.ink('red', (c) => c.fillRect(64, 24, 186 * S.hud.ink, 11));
  B.ink('black', (c) => {
    for (let k = 1; k < 10; k++) c.fillRect(62 + k * 19, 32, 1.5, 5);
  });
  seed(B, W - 80, 82, 9, false);
  B.print(ctx, !bg);
}

export async function renderSheet(ctx, W, H, dpr) {
  const B = new Blocks(W, H, dpr, 77);
  const ground = 262;
  const r = 50;
  const poses = [
    ['roll', 'rolls on its own', 0.3],
    ['dash', 'dash', -0.5],
    ['air', 'airborne', -1.9],
    ['bonk', 'bonk!', 0],
    ['hold', 'back at the post', 1.2],
  ];
  poses.forEach(([pose, label, angle], i) => {
    const cx = 96 + i * 148;
    const cy = pose === 'air' ? ground - r - 36 : pose === 'bonk' ? ground - r * 0.45 : ground - r;
    B.ink('black', (c) => c.fillRect(cx - 68, ground, 136, 3));
    if (pose === 'dash') {
      B.ink('black', (c) => {
        for (const [dy, len, w] of [[-18, 50, 3], [0, 70, 4], [18, 40, 3]]) gouge(c, cx - r - 8 - len, cy + dy, cx - r - 8, cy + dy, w);
      });
    }
    roly(B, cx, cy, r, { angle, pose });
    B.ink('black', (c) => {
      c.font = `700 12px ${SERIF}`;
      c.textAlign = 'center';
      c.fillText(label.toUpperCase(), cx, ground + 30);
    });
  });
  B.ink('black', (c) => {
    c.font = `700 24px ${SERIF}`;
    c.fillText('Roly', 24, 40);
    c.font = `400 14px ${SERIF}`;
    c.fillText('a pill bug who would rather roll than walk. Its plates and the seam where it tucks in turn', 24, 62);
    c.fillText('with the spin; one eye peeks out of the seam. Knocked flat, it shows its legs.', 24, 80);
    c.font = `700 12px ${SERIF}`;
    c.fillText('YOUR INK, FRESH TO WORN AWAY', 800, 112);
    c.fillText('HAZARD', 800, 202);
    c.fillText('SEED', 990, 202);
    c.fillText('CHECKPOINT', 1110, 202);
  });
  const segs = [];
  for (let i = 0; i < 10; i++) segs.push({ a: [800 + i * 42, 145], b: [800 + (i + 1) * 42, 145], age: i / 9 });
  inkRed(B, segs, 11, 4);
  B.ink('black', (c) => {
    spikesPx(c, 800, 940, 296, 236, 7, 3);
    c.fillRect(800, 282, 140, 18);
  });
  B.carve('black', (c) => stripesPx(c, 800, 282, 140, 16, 11, 3.5));
  seed(B, 1015, 262, 20, false);
  B.ink('black', (c) => {
    c.fillRect(1128, 220, 5, 80);
    poly(c, [[1132, 222], [1172, 226], [1164, 240], [1172, 254], [1132, 250]]);
    c.fill();
  });
  B.carve('black', (c) => {
    poly(c, [[1136, 226], [1162, 229], [1156, 240], [1162, 250], [1136, 246]]);
    c.fill();
  });
  B.print(ctx);
}
