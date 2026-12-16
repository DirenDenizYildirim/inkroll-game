// World 1's room: woodcut homages to paintings by Vincent van Gogh (1853-1890), all in
// the public domain.  Nothing here is a reproduction: each backdrop re-composes the
// painting's big shapes in carved strokes, printed from two blocks (a blue and a chrome
// yellow) behind the key-black playfield.
//
// A backdrop draws into a Press with its inks, in plate pixels (W x H).  `horizon` is the
// fraction of H where the level's ground usually sits: anything below it is mostly hidden
// behind terrain, so the subject lives above.

import { gouge, taper, handCut, polygon, streamlines, rng } from '../print.js';

export const BLUE = '#2E4E94';
export const YELLOW = '#E5B53F';
const INKS = [
  ['blue', BLUE],
  ['yellow', YELLOW],
];

// ---- shared motifs --------------------------------------------------------------------

function hillLine(W, H, base, amp, seed) {
  const r = rng(seed);
  const ph = [r() * 6, r() * 6];
  return (x) => H * (base + amp * (0.6 * Math.sin((x / W) * 7 + ph[0]) + 0.4 * Math.sin((x / W) * 17 + ph[1])));
}

// A star or the moon's halo: a yellow body and rings carved into the blue around it.
function star(P, x, y, r, { rings = 3, body = true } = {}) {
  P.carve('blue', (c) => {
    for (let k = 1; k <= rings; k++) {
      c.lineWidth = Math.max(1.5, r * 0.16);
      c.beginPath();
      c.arc(x, y, r * (1.1 + k * 0.55), 0, Math.PI * 2);
      c.stroke();
    }
  });
  if (!body) return;
  P.ink('yellow', (c) => {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
    c.lineWidth = Math.max(1.2, r * 0.12);
    c.beginPath();
    c.arc(x, y, r * 1.65, 0, Math.PI * 2);
    c.stroke();
  });
  P.carve('yellow', (c) => {
    c.beginPath();
    c.arc(x - r * 0.25, y - r * 0.25, r * 0.28, 0, Math.PI * 2);
    c.fill();
  });
}

// The flame of a cypress: a tall, wavering, pointed shape, carved with rising strokes.
function cypress(P, x, base, top, w, seed) {
  const r = rng(seed);
  const left = [];
  const right = [];
  const n = 18;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const y = base + (top - base) * t;
    const half = w * (0.5 * Math.sin(Math.PI * (0.15 + 0.85 * (1 - t))) ** 0.8) * (0.85 + r() * 0.3);
    const sway = Math.sin(t * 5 + seed) * w * 0.12;
    left.push([x - half + sway, y]);
    right.push([x + half + sway, y]);
  }
  const shape = [...left, ...right.reverse()];
  P.ink('blue', (c) => {
    polygon(c, shape);
    c.fill();
  });
  P.carve('blue', (c) => {
    for (let i = 0; i < 40; i++) {
      const t = 0.08 + r() * 0.8;
      const y = base + (top - base) * t;
      const half = w * 0.42 * Math.sin(Math.PI * (0.15 + 0.85 * (1 - t)));
      const x0 = x + (r() - 0.5) * 1.6 * half;
      const len = (base - top) * (0.04 + r() * 0.06);
      gouge(c, x0, y, x0 + (r() - 0.5) * w * 0.25, y - len, Math.max(1, w * 0.02));
    }
  });
}

function houses(P, x0, x1, ground, H, seed, { steeple = null } = {}) {
  const r = rng(seed);
  let x = x0;
  while (x < x1) {
    const w = H * (0.035 + r() * 0.03);
    const h = H * (0.025 + r() * 0.03);
    const roof = h * (0.5 + r() * 0.4);
    const y = ground - r() * H * 0.02;
    const pts = [[x, y], [x, y - h], [x + w / 2, y - h - roof], [x + w, y - h], [x + w, y]];
    P.ink('blue', (c) => {
      polygon(c, pts);
      c.fill();
    });
    P.carve('blue', (c) => {
      c.lineWidth = Math.max(1, H * 0.002);
      c.beginPath();
      c.moveTo(x, y - h);
      c.lineTo(x + w / 2, y - h - roof);
      c.lineTo(x + w, y - h);
      c.stroke();
    });
    if (r() < 0.7) {
      P.ink('yellow', (c) => c.fillRect(x + w * (0.25 + r() * 0.3), y - h * 0.7, w * 0.16, h * 0.28));
    }
    x += w * (0.85 + r() * 0.4);
  }
  if (steeple) {
    const [sx, sy, sh] = steeple;
    P.ink('blue', (c) => {
      polygon(c, [[sx - H * 0.012, sy], [sx - H * 0.012, sy - sh * 0.45], [sx, sy - sh], [sx + H * 0.012, sy - sh * 0.45], [sx + H * 0.012, sy]]);
      c.fill();
    });
    P.carve('blue', (c) => gouge(c, sx, sy - sh * 0.95, sx, sy - sh * 0.5, Math.max(0.8, H * 0.0015)));
  }
}

// ---- The Starry Night (1889) --------------------------------------------------------------

function starryNight(P, W, H, { horizon = 0.62 } = {}) {
  const r = rng(1889);
  const hills = hillLine(W, H, horizon - 0.1, 0.025, 7);
  const sw = Math.max(2, H * 0.0055); // carving width

  // sky, then the swirls carved out of it
  P.ink('blue', (c) => c.fillRect(0, 0, W, H));
  const stars = [
    [0.07, 0.13, 1.0], [0.21, 0.33, 1.25], [0.31, 0.1, 0.85], [0.47, 0.07, 0.75],
    [0.6, 0.15, 0.9], [0.69, 0.3, 1.0], [0.77, 0.1, 0.7], [0.97, 0.3, 0.9], [0.12, 0.42, 0.7],
  ].map(([u, v, k]) => [u * W, v * H, k * H * 0.022]);
  const moon = [0.88 * W, 0.12 * H, H * 0.04];
  const vortices = [
    [0.4 * W, 0.26 * H, 0.12 * W, 0.11 * H, 2.4],
    [0.55 * W, 0.31 * H, 0.07 * W, 0.08 * H, -2.0],
    [0.16 * W, 0.2 * H, 0.06 * W, 0.08 * H, 1.2],
  ];
  const field = (x, y) => {
    let vx = 1;
    let vy = 0.3 * Math.sin((x / W) * Math.PI * 3 + (y / H) * 4);
    for (const [cx, cy, rx, ry, s] of vortices) {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      const f = s * Math.exp(-(dx * dx + dy * dy));
      vx += -dy * f;
      vy += dx * f * (ry / rx);
    }
    return [vx, vy];
  };
  const halos = [...stars.map(([x, y, rr]) => [x, y, rr * 3.2]), [moon[0], moon[1], moon[2] * 3.4]];
  const inSky = (x, y) =>
    x > -20 && x < W + 20 && y > 0 && y < hills(x) - H * 0.02 && halos.every(([hx, hy, hr]) => (x - hx) ** 2 + (y - hy) ** 2 > hr * hr);
  const seeds = [];
  const gap = H * 0.022;
  for (let y = gap / 2; y < H * horizon; y += gap) {
    for (let x = 0; x < W; x += gap * 1.6) seeds.push([x + r() * gap * 1.2, y + r() * gap * 0.6]);
  }
  const lines = streamlines(field, inSky, seeds, { step: H * 0.009, maxSteps: 14, minLen: 4 });
  P.carve('blue', (c) => {
    for (const pts of lines) taper(c, pts, sw * (0.8 + r() * 0.7));
  });
  for (const [x, y, rr] of stars) star(P, x, y, rr);
  // the moon: crescent inside a yellow halo
  {
    const [mx, my, mr] = moon;
    star(P, mx, my, mr, { rings: 4, body: false });
    P.ink('yellow', (c) => {
      c.beginPath();
      c.arc(mx, my, mr * 1.5, 0, Math.PI * 2);
      c.fill();
    });
    P.carve('yellow', (c) => {
      c.beginPath();
      c.arc(mx + mr * 0.45, my - mr * 0.25, mr * 1.15, 0, Math.PI * 2);
      c.fill();
    });
    P.ink('yellow', (c) => {
      c.lineWidth = Math.max(1.5, mr * 0.12);
      for (const k of [2.0, 2.5]) {
        c.beginPath();
        c.arc(mx, my, mr * k, 0, Math.PI * 2);
        c.stroke();
      }
    });
  }

  // hills: carve a clean line between sky and hills, then contour strokes along them
  P.carve('blue', (c) => {
    const pts = [];
    for (let x = -10; x <= W + 10; x += 12) pts.push([x, hills(x) - H * 0.012]);
    c.lineWidth = sw * 1.2;
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.stroke();
    for (let k = 1; k < 7; k++) {
      let x = r() * 60 - 60;
      while (x < W) {
        const len = W * (0.03 + r() * 0.05);
        const a = [x, hills(x) + k * H * 0.018];
        const b = [x + len, hills(x + len) + k * H * 0.018];
        gouge(c, a[0], a[1], b[0], b[1], sw * 0.5);
        x += len + W * (0.01 + r() * 0.04);
      }
    }
  });

  // the village under the hills, its church spire, and the cypress in front
  houses(P, 0.44 * W, 0.86 * W, hills(0.6 * W) + H * 0.07, H, 31, { steeple: [0.6 * W, hills(0.6 * W) + H * 0.05, H * 0.17] });
  houses(P, 0.9 * W, 1.0 * W, hills(0.95 * W) + H * 0.07, H, 37);
  cypress(P, 0.15 * W, H * 0.95, H * 0.03, H * 0.15, 3);
  cypress(P, 0.215 * W, H * 0.9, H * 0.3, H * 0.07, 5);
}

export const VAN_GOGH = {
  'starry-night': {
    title: 'The Starry Night',
    artist: 'Vincent van Gogh',
    year: 1889,
    inks: INKS,
    draw: starryNight,
  },
};

export { star, cypress, houses, hillLine, INKS };
void handCut;
