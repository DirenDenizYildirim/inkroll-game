// Room II: woodcut homages to prints by Katsushika Hokusai (1760-1849), all in the public
// domain.  See vangogh.js for the conventions.
//
// Three views from Thirty-six Views of Mount Fuji.  Hokusai's own prints were cut in
// cherry and printed in Prussian blue, so each backdrop prints a Prussian block first
// (mid-dark, never black: the key-black playfield must stay in front after the wash) and
// one lighter block over it: a pale indigo for the fisherman at Kajikazawa, a sage for the
// great cedar at Mishima, a sand for the boats under the wave.  The light block is opaque,
// so a Prussian shape that must sit in front of it is knocked out of it (knock()).
//
// Shapes are laid out in units of U (the plate height on a wide plate, less on a narrow
// one) so the compositions keep their proportions; positions across are fractions of W.

import { gouge, polygon, handCut, rng } from '../print.js';

// ---- shared tools ---------------------------------------------------------------------

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2;

// Ink a shape on `front` and cut the same shape out of `back`, so `front` shows over it.
// fn is called twice, so it must not draw random numbers itself.
function knock(P, front, back, fn) {
  P.ink(front, fn);
  P.carve(back, fn);
}

function fillPts(c, pts) {
  polygon(c, pts);
  c.fill();
}

function trace(c, pts) {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
}

// Many gouge marks [x0, y0, x1, y1, w] in one path: one fill for thousands of cuts.
function gouges(c, list) {
  c.beginPath();
  for (const [x0, y0, x1, y1, w] of list) {
    const len = Math.hypot(x1 - x0, y1 - y0) || 1;
    const nx = (-(y1 - y0) / len) * w;
    const ny = ((x1 - x0) / len) * w;
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    c.moveTo(x0, y0);
    c.quadraticCurveTo(mx + nx, my + ny, x1, y1);
    c.quadraticCurveTo(mx - nx, my - ny, x0, y0);
  }
  c.fill();
}

// Many dots [x, y, rad] in one path.
function dots(c, list) {
  c.beginPath();
  for (const [x, y, rad] of list) {
    c.moveTo(x + rad, y);
    c.arc(x, y, rad, 0, TAU);
  }
  c.fill();
}

// Catmull-Rom spline through `pts`, `n` samples per span.
function spline(pts, n = 8) {
  const out = [];
  const m = pts.length;
  for (let i = 0; i < m - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(m - 1, i + 2)];
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (j) =>
        0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3);
      out.push([f(0), f(1)]);
    }
  }
  out.push(pts[m - 1]);
  return out;
}

// `m` points evenly spaced along a polyline.
function resample(pts, m) {
  const acc = [0];
  for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = acc[acc.length - 1] || 1;
  const out = [];
  let j = 0;
  for (let i = 0; i < m; i++) {
    const s = (L * i) / (m - 1);
    while (j < pts.length - 2 && acc[j + 1] < s) j++;
    const t = clamp((s - acc[j]) / (acc[j + 1] - acc[j] || 1));
    out.push([lerp(pts[j][0], pts[j + 1][0], t), lerp(pts[j][1], pts[j + 1][1], t)]);
  }
  return out;
}

// Unit tangent of a polyline at i.
function tangent(pts, i) {
  const a = pts[Math.max(0, i - 1)];
  const b = pts[Math.min(pts.length - 1, i + 1)];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
}

// A tapered stroke added to the current path: `w` wide at its first point, pointed at its
// last (or `end` times as wide) (a claw of foam, a needle of snow).  Same winding as print.js's taper, so many of
// them can share one fill.
function hornPath(c, pts, w, { blunt = 0.9, end = 0 } = {}) {
  const n = pts.length;
  const left = [];
  const right = [];
  for (let i = 0; i < n; i++) {
    const [tx, ty] = tangent(pts, i);
    const t = i / (n - 1);
    const hw = (w / 2) * (end + (1 - end) * (1 - t) ** blunt);
    left.push([pts[i][0] - ty * hw, pts[i][1] + tx * hw]);
    right.push([pts[i][0] + ty * hw, pts[i][1] - tx * hw]);
  }
  c.moveTo(left[0][0], left[0][1]);
  for (const p of left) c.lineTo(p[0], p[1]);
  for (let i = n - 1; i >= 0; i--) c.lineTo(right[i][0], right[i][1]);
  c.closePath();
}

// A ribbon between two polylines of equal length, added to the current path.
function ribbonPath(c, a, b) {
  c.moveTo(a[0][0], a[0][1]);
  for (const p of a) c.lineTo(p[0], p[1]);
  for (let i = b.length - 1; i >= 0; i--) c.lineTo(b[i][0], b[i][1]);
  c.closePath();
}

const handCutPts = (pts, step, amp, seed) => handCut(pts, step, amp, seed);

// Horizontal gouges across [x0, x1] at height y, pushed onto `list` for gouges().
function rowCuts(list, r, x0, x1, y, w, len, gap, wob = 2) {
  let x = x0 - r() * len;
  while (x < x1) {
    const l = len * (0.5 + r());
    list.push([x, y + (r() - 0.5) * wob, x + l, y + (r() - 0.5) * wob, w * (0.75 + r() * 0.5)]);
    x += l + gap * (0.3 + r() * 1.4);
  }
}

// Bokashi: a band of `ink` from `top` to y1 that fades out downward from y0 (solid) to y1
// (gone), cut in long rows of gouges that widen as they go down.
function bokashi(P, ink, r, x0, x1, y0, y1, gap, { top = -10, wob = 1.2 } = {}) {
  P.ink(ink, (c) => c.fillRect(x0, top, x1 - x0, y1 - top));
  P.carve(ink, (c) => gouges(c, fadeRows(r, x0, x1, y0, y1, gap, wob)));
}

// The cuts for a bokashi: rows of long lenses, thin at y0 and closing up by y1 (either
// way up).
function fadeRows(r, x0, x1, y0, y1, gap, wob = 1.2) {
  const cuts = [];
  const span = x1 - x0;
  for (let y = Math.min(y0, y1); y < Math.max(y0, y1) + gap; y += gap) {
    const t = clamp((y - y0) / (y1 - y0));
    if (t <= 0.02) continue;
    let x = x0 - r() * span * 0.2;
    while (x < x1) {
      const l = Math.max(gap * 8, span * (0.12 + r() * 0.3));
      cuts.push([x, y + (r() - 0.5) * wob, x + l, y + (r() - 0.5) * wob, gap * (0.12 + 1.1 * t ** 1.3)]);
      x += l * (t > 0.9 ? 0.8 : 1) + gap * 2 * r() * (1 - t);
    }
  }
  return cuts;
}

// Map a figure's own units (1 = its height, feet at 0, facing +x) into the plate.
const placer = (ox, oy, s, { flip = 1, lean = 0 } = {}) => ([x, y]) => [ox + (x - y * lean) * s * flip, oy + y * s];

// A small figure made of parts in its own units: {poly}, {line, w} or {disc: [x, y, rx, ry]}.
// `grow` fattens every part, for halos.
function figure(c, parts, ox, oy, s, { flip = 1, lean = 0, grow = 0 } = {}) {
  const T = placer(ox, oy, s, { flip, lean });
  c.lineJoin = 'round';
  c.lineCap = 'round';
  for (const p of parts) {
    if (p.poly) {
      polygon(c, p.poly.map(T));
      c.fill();
      if (grow) {
        c.lineWidth = 2 * grow;
        c.stroke();
      }
    } else if (p.line) {
      c.lineWidth = p.w * s + 2 * grow;
      trace(c, p.line.map(T));
      c.stroke();
    } else if (p.disc) {
      const [x, y] = T(p.disc);
      c.beginPath();
      c.ellipse(x, y, p.disc[2] * s + grow, (p.disc[3] ?? p.disc[2]) * s + grow, 0, 0, TAU);
      c.fill();
    }
  }
}

// Stroke the outlines of a figure's polys and discs, `lw` wide.
function figureEdges(c, parts, ox, oy, s, opt, lw) {
  const T = placer(ox, oy, s, opt);
  c.lineJoin = 'round';
  c.lineWidth = lw;
  for (const p of parts) {
    if (p.poly) {
      polygon(c, p.poly.map(T));
      c.stroke();
    } else if (p.disc) {
      const [x, y] = T(p.disc);
      c.beginPath();
      c.ellipse(x, y, p.disc[2] * s, (p.disc[3] ?? p.disc[2]) * s, 0, 0, TAU);
      c.stroke();
    }
  }
}

// Print a figure: a paper halo cut round it in both blocks, the figure in the dark ink,
// its garment (`light`: polys and discs) in the light ink inside a dark contour, and cuts
// (polylines [pts, w] in figure units) carved through the dark.
function printFigure(P, D, L, { dark, light = [], cuts = [] }, ox, oy, s, opt, halo) {
  const all = (c) => figure(c, [...dark, ...light], ox, oy, s, { ...opt, grow: halo });
  P.carve(D, all);
  P.carve(L, all);
  P.ink(D, (c) => figure(c, [...dark, ...light], ox, oy, s, opt));
  P.ink(L, (c) => figure(c, light, ox, oy, s, opt));
  P.carve(L, (c) => figureEdges(c, light, ox, oy, s, opt, Math.max(1.6, s * 0.028)));
  if (!cuts.length) return;
  const T = placer(ox, oy, s, opt);
  P.carve(D, (c) => {
    c.lineCap = 'round';
    c.lineJoin = 'round';
    for (const [pts, w] of cuts) {
      c.lineWidth = Math.max(0.8, w * s);
      trace(c, pts.map(T));
      c.stroke();
    }
  });
}

// Mount Fuji: the outline (left base, up, a notched summit, down to the right base) of a
// cone whose summit is at (cx, top), `h` tall to where its flanks are `hw` from the axis.
function fujiOutline(cx, top, h, hw, seed) {
  const r = rng(seed);
  const n = 22;
  const flank = (side) => {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const d = i / n;
      const x = hw * (0.055 + 0.66 * d + 0.285 * d * d) + (i && i < n ? (r() - 0.5) * hw * 0.006 : 0);
      pts.push([cx + side * x, top + d * h]);
    }
    return pts;
  };
  const left = flank(-1).reverse();
  const right = flank(1);
  // the crater rim: three low teeth
  const s = hw * 0.055;
  const rim = [[cx - s * 0.55, top - h * 0.012], [cx - s * 0.2, top + h * 0.004], [cx + s * 0.1, top - h * 0.016], [cx + s * 0.5, top + h * 0.002]];
  return [...left, ...rim, ...right];
}

// The snow on Fuji's crown: down the flanks to about `depth` (a fraction of h), its lower
// edge drawn out into long fingers down the gullies.
function fujiSnow(cx, top, h, hw, depth, seed) {
  const r = rng(seed);
  const X = (d) => hw * (0.055 + 0.66 * d + 0.285 * d * d);
  const dl = depth * (0.55 + r() * 0.2);
  const dr = depth * (0.55 + r() * 0.2);
  const pts = [];
  for (let i = 0; i <= 6; i++) {
    const d = dl * (1 - i / 6);
    pts.push([cx - X(d), top + d * h]);
  }
  for (let i = 0; i <= 6; i++) {
    const d = dr * (i / 6);
    pts.push([cx + X(d), top + d * h]);
  }
  const n = 17;
  for (let i = n - 1; i >= 1; i--) {
    const u = -1 + (2 * i) / n;
    const d = i % 2 ? depth * (0.75 + r() * 0.5) : depth * (0.28 + r() * 0.22);
    pts.push([cx + u * X(d) * 0.93, top + d * h]);
  }
  return pts;
}

// ---- Mishima Pass in Kai Province (c. 1830-32) ---------------------------------------------

// A traveller hugging the cedar from the side, facing +x, his arm straight out across its
// trunk (feet at 0, 1 = his height); his kimono, sleeve and straw hat print light.
const HUGGER = {
  dark: [
    { line: [[-0.02, -0.45], [-0.07, -0.22], [-0.1, -0.01]], w: 0.07 },
    { line: [[0.04, -0.45], [0.08, -0.22], [0.1, -0.01]], w: 0.07 },
    { line: [[0.06, -0.71], [0.42, -0.7]], w: 0.055 },
    { disc: [0.07, -0.84, 0.06, 0.064] },
  ],
  light: [
    { poly: [[-0.12, -0.3], [0.12, -0.32], [0.13, -0.56], [0.1, -0.77], [0.0, -0.8], [-0.1, -0.76], [-0.13, -0.52]] },
    { poly: [[0.02, -0.76], [0.2, -0.745], [0.19, -0.64], [0.04, -0.6]] },
    { poly: [[-0.11, -0.87], [0.07, -0.975], [0.25, -0.87], [0.07, -0.9]] },
  ],
  cuts: [[[[-0.1, -0.47], [0.12, -0.48]], 0.025]],
};

// The middle one, seen from behind, arms spread wide across the trunk.
const SPAN = {
  dark: [
    { line: [[-0.04, -0.45], [-0.07, -0.22], [-0.09, -0.01]], w: 0.07 },
    { line: [[0.04, -0.45], [0.07, -0.22], [0.09, -0.01]], w: 0.07 },
    { line: [[-0.08, -0.72], [-0.45, -0.7]], w: 0.055 },
    { line: [[0.08, -0.72], [0.45, -0.7]], w: 0.055 },
    { disc: [0, -0.84, 0.062, 0.064] },
    { poly: [[-0.09, -0.66], [0.09, -0.66], [0.1, -0.48], [-0.1, -0.48]] },
  ],
  light: [
    { poly: [[-0.13, -0.3], [0.13, -0.3], [0.14, -0.58], [0.1, -0.77], [-0.1, -0.77], [-0.14, -0.58]] },
    { poly: [[-0.18, -0.87], [0, -0.975], [0.18, -0.87], [0, -0.9]] },
  ],
  cuts: [[[[-0.12, -0.47], [0.12, -0.47]], 0.025]],
};

// A traveller on the road, striding with his staff, a bundle on his back.
const WALKER = {
  dark: [
    { line: [[-0.02, -0.45], [-0.1, -0.24], [-0.17, -0.02]], w: 0.065 },
    { line: [[0.03, -0.45], [0.12, -0.25], [0.17, -0.02]], w: 0.065 },
    { line: [[0.06, -0.72], [0.14, -0.6], [0.22, -0.56]], w: 0.05 },
    { line: [[0.3, -0.01], [0.17, -0.97]], w: 0.022 },
    { disc: [0.06, -0.84, 0.058, 0.062] },
  ],
  light: [
    { poly: [[-0.12, -0.33], [0.12, -0.35], [0.12, -0.6], [0.09, -0.77], [-0.03, -0.8], [-0.12, -0.74], [-0.13, -0.5]] },
    { poly: [[-0.24, -0.8], [-0.07, -0.82], [-0.06, -0.55], [-0.23, -0.52]] },
    { poly: [[-0.11, -0.87], [0.06, -0.975], [0.23, -0.87], [0.06, -0.9]] },
  ],
  cuts: [[[[-0.1, -0.46], [0.11, -0.48]], 0.025]],
};

// A traveller resting at the foot of the tree, his pack beside him, pipe in hand.
const RESTING = {
  dark: [
    { poly: [[-0.25, 0], [0.22, 0], [0.24, -0.08], [0.06, -0.14], [0.08, -0.4], [-0.02, -0.5], [-0.14, -0.42], [-0.2, -0.16]] },
    { disc: [0.02, -0.6, 0.085, 0.09] },
    { line: [[0.04, -0.4], [0.18, -0.3], [0.24, -0.42]], w: 0.06 },
    { line: [[0.24, -0.42], [0.38, -0.5]], w: 0.02 },
  ],
  light: [
    { poly: [[-0.22, -0.1], [0.05, -0.12], [0.06, -0.38], [-0.02, -0.46], [-0.13, -0.4]] },
    { poly: [[-0.62, 0], [-0.3, 0], [-0.28, -0.26], [-0.45, -0.32], [-0.6, -0.24]] },
  ],
  cuts: [[[[-0.6, -0.12], [-0.3, -0.14]], 0.03], [[[-0.46, -0.3], [-0.44, -0.02]], 0.03]],
};

// A line of overlapping hills: the crest height at x is the highest of a run of rounded
// humps.  Returns crest(x) in plate pixels.
function hills(U, oy, base, seed, { lo = 0.2, hi = 0.5, amp = 0.045, W }) {
  const r = rng(seed);
  const humps = [];
  for (let x = -0.3 * U; x < W + 0.3 * U; x += U * lerp(lo, hi, r()) * 0.6) humps.push([x, U * lerp(lo, hi, r()), U * amp * (0.35 + 0.65 * r())]);
  return (x) => {
    let h = 0;
    for (const [cx, w, a] of humps) {
      const d = (x - cx) / (w / 2);
      if (d > -1 && d < 1) h = Math.max(h, a * Math.cos((d * Math.PI) / 2) ** 1.4);
    }
    return oy + U * base - h;
  };
}

// The edge of a long Hokusai cloud: lobes along its top, larger toward its middle, from
// x0 to x1 above `base`.  Returns [outline points, lobes [cx, base, w, h]].
function cloudTop(r, x0, x1, base, size) {
  const pts = [];
  const lobes = [];
  let x = x0;
  while (x < x1) {
    const t = (x - x0) / (x1 - x0);
    const env = 0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, t * 1.15)) ** 0.6;
    const w = size * (0.45 + r() * 1.1) * (0.6 + 0.4 * env);
    const h = w * (0.35 + r() * 0.2) * env;
    const b = base + (r() - 0.5) * size * 0.12;
    for (let k = 0; k <= 8; k++) {
      const a = Math.PI + (k / 8) * Math.PI;
      pts.push([x + w / 2 + (Math.cos(a) * w) / 2, b + Math.sin(a) * h]);
    }
    lobes.push([x + w / 2, b, w, h]);
    x += w * (0.82 + r() * 0.1);
  }
  return [pts, lobes];
}

function mishimaPass(P, W, H, { horizon = 0.62 } = {}) {
  const D = 'prussian';
  const G = 'sage';
  const r = rng(1832);
  const U = Math.min(H, W / 2.05);
  const oy = H * 0.5 - U * 0.5;
  const Q = ([u, v]) => [u * U, oy + v * U];
  const sw = Math.max(1.5, H * 0.0045);
  const edge = Math.max(1.1, U * 0.0026);
  const hz = H * horizon;
  const gy = Math.min(hz - H * 0.015, oy + U * 0.535); // the ground the travellers stand on
  const halo = Math.max(2, U * 0.0048);

  // the sky: a band of sage cloud along the top, fading to the paper
  bokashi(P, G, r, -10, W + 10, oy + U * 0.01, oy + U * 0.15, H * 0.009);

  // Fuji: a great dark cone, snow-streaked at the crown, paling toward its foot
  const fx = Math.max(0.62 * W, 1.36 * U);
  const fTop = oy + U * 0.1;
  const fH = U * 0.36;
  const fHW = U * 0.72;
  const fuji = fujiOutline(fx, fTop, fH, fHW, 61);
  P.carve(G, (c) => {
    fillPts(c, fuji);
    c.lineWidth = sw * 1.6;
    c.stroke();
  });
  P.ink(D, (c) => fillPts(c, fuji));
  P.carve(D, (c) => {
    fillPts(c, fujiSnow(fx, fTop, fH, fHW, 0.26, 62));
    c.save();
    polygon(c, fuji);
    c.clip();
    const cuts = [];
    for (let x = fx - fHW; x < fx + fHW; x += U * 0.0065) {
      const d = Math.abs(x - fx) / fHW;
      const t = (x - fx) / fHW;
      const y0 = fTop + fH * (0.24 + 0.75 * d * d) + r() * fH * 0.1;
      cuts.push([x, y0, x + t * fH * 0.22, fTop + fH * 1.05, sw * (0.22 + 0.35 * d)]);
    }
    gouges(c, cuts);
    c.restore();
  });
  P.ink(G, (c) => {
    // its foot paling into sage
    c.save();
    polygon(c, fuji);
    c.clip();
    gouges(c, fadeRows(r, fx - fHW, fx + fHW, fTop + fH * 0.45, fTop + fH * 0.92, U * 0.006, 0.8));
    c.fillRect(fx - fHW, fTop + fH * 0.92, fHW * 2, fH);
    c.restore();
  });

  // hills in layers: a pale far range, a dark wooded one, a pale near one
  const far = hills(U, oy, 0.4, 3, { lo: 0.25, hi: 0.6, amp: 0.06, W });
  const mid = hills(U, oy, 0.455, 5, { lo: 0.2, hi: 0.45, amp: 0.05, W });
  const near = hills(U, oy, 0.505, 7, { lo: 0.25, hi: 0.5, amp: 0.035, W });
  const along = (f) => {
    const pts = [];
    for (let x = -20; x <= W + 20; x += 6) pts.push([x, f(x)]);
    return pts;
  };
  const below = (f) => [...along(f), [W + 20, H + 20], [-20, H + 20]];
  const conifers = (f, rr, step, size, k = 1) => {
    const list = [];
    for (let x = -10; x < W + 10; x += U * step * (0.6 + rr())) {
      if (rr() < 0.2) continue;
      const h = U * size * (0.6 + rr() * 0.8);
      list.push([x, f(x) + U * 0.004 * k, h]);
    }
    return list;
  };
  const treePath = (c, list) => {
    c.beginPath();
    for (const [x, yb, h] of list) {
      c.moveTo(x, yb - h);
      c.lineTo(x + h * 0.22, yb);
      c.lineTo(x - h * 0.22, yb);
      c.closePath();
    }
    c.fill();
  };
  {
    const rr = rng(31);
    // the far range: sage, its crest drawn in and dotted with trees
    P.carve(D, (c) => fillPts(c, below(far)));
    P.ink(G, (c) => fillPts(c, below(far)));
    const t1 = conifers(far, rr, 0.012, 0.012);
    knock(P, D, G, (c) => treePath(c, t1));
    P.ink(D, (c) => {
      c.lineWidth = edge;
      trace(c, along(far));
      c.stroke();
      const cuts = [];
      for (let i = 0; i < 300; i++) {
        const x = rr() * W;
        const y = far(x) + U * (0.01 + rr() ** 0.7 * 0.05);
        cuts.push([x, y, x + U * 0.006, y - U * 0.003, sw * 0.32]);
      }
      gouges(c, cuts);
    });
    // the wooded range: Prussian, carved in stands of trees
    P.carve(G, (c) => {
      fillPts(c, below(mid));
      c.lineWidth = sw * 1.4;
      c.stroke();
    });
    P.carve(D, (c) => {
      polygon(c, below(mid));
      c.lineWidth = sw * 1.4;
      c.stroke();
    });
    P.ink(D, (c) => fillPts(c, below(mid)));
    const t2 = conifers(mid, rr, 0.009, 0.03, -1);
    P.carve(D, (c) => {
      c.beginPath();
      for (const [x, yb, h] of t2) {
        c.moveTo(x, yb - h - halo);
        c.lineTo(x + h * 0.22 + halo, yb + halo);
        c.lineTo(x - h * 0.22 - halo, yb + halo);
        c.closePath();
      }
      c.fill();
    });
    P.ink(D, (c) => treePath(c, t2));
    P.carve(D, (c) => {
      const cuts = [];
      for (let i = 0; i < 520; i++) {
        const x = rr() * W;
        const y = mid(x) + U * (0.012 + rr() ** 0.8 * 0.06);
        const l = U * (0.008 + rr() * 0.012);
        cuts.push([x, y, x + (rr() - 0.5) * U * 0.004, y + l, sw * 0.38]);
      }
      gouges(c, cuts);
    });
    // the near range: sage again, with a few darker trees
    P.carve(D, (c) => {
      fillPts(c, below(near));
      c.lineWidth = sw * 1.4;
      c.stroke();
    });
    P.ink(G, (c) => fillPts(c, below(near)));
    const t3 = conifers(near, rr, 0.03, 0.028).map(([x, y, h]) => [x, y + h + U * (0.004 + rr() * 0.02), h]);
    knock(P, D, G, (c) => treePath(c, t3));
    P.ink(D, (c) => {
      c.lineWidth = edge;
      trace(c, along(near));
      c.stroke();
      const cuts = [];
      for (let i = 0; i < 200; i++) {
        const x = rr() * W;
        const y = near(x) + U * (0.012 + rr() * 0.05);
        cuts.push([x - U * 0.005, y, x + U * 0.005, y, sw * 0.3]);
      }
      gouges(c, cuts);
    });
  }

  // the long cloud across Fuji's flank, trailing away to the left: a band of vapour with a
  // row of billows along its top, each printed over the ones behind it
  const cx0 = 0.04 * W;
  const cx1 = fx + fHW * 0.75;
  const cBase = oy + U * 0.3;
  const cBot = oy + U * 0.342;
  const band = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    band.push([lerp(cx0, cx1, t), cBase + (t > 0.88 ? ((t - 0.88) / 0.12) ** 1.5 * (cBot - cBase) * 0.8 : 0)]);
  }
  for (let i = 40; i >= 0; i--) {
    const t = i / 40;
    band.push([lerp(cx0, cx1, t), cBot - U * 0.004 * Math.sin(t * 23) - (t > 0.88 ? ((t - 0.88) / 0.12) ** 1.5 * (cBot - cBase) * 0.2 : 0)]);
  }
  const billows = [];
  {
    const rr = rng(33);
    for (const [row, k] of [[0, 1], [1, 0.72]]) {
      let x = cx0 + U * (0.07 + row * 0.03);
      while (x < cx1 - U * 0.08) {
        const t = (x - cx0) / (cx1 - cx0);
        const env = 0.45 + 0.55 * Math.sin(Math.PI * Math.min(1, t * 1.1)) ** 0.6;
        const w = U * 0.075 * k * (0.6 + rr() * 0.8) * env;
        const h = w * (0.42 + rr() * 0.18);
        billows.push([x + w / 2, cBase + U * 0.006 * row + (rr() - 0.5) * U * 0.004, w / 2, h]);
        x += w * (0.7 + rr() * 0.25);
      }
    }
  }
  const curlR = (cBot - cBase) * 0.72;
  const [ccx, ccy] = [cx0 + curlR * 0.4, cBot - curlR];
  const cloudCut = (fn) => {
    P.carve(D, fn);
    P.carve(G, fn);
  };
  cloudCut((c) => {
    fillPts(c, band);
    c.lineWidth = sw * 1.4;
    c.stroke();
  });
  P.ink(G, (c) => {
    // a soft shade along its underside
    c.save();
    polygon(c, band);
    c.clip();
    gouges(c, fadeRows(r, cx0, cx1, cBot + U * 0.002, cBot - U * 0.026, U * 0.0055, 0.6));
    c.restore();
  });
  P.ink(D, (c) => {
    c.lineWidth = edge;
    c.lineJoin = 'round';
    polygon(c, band);
    c.stroke();
  });
  for (const [bx, by, rx, ry] of billows) {
    const halfEllipse = (c) => {
      c.beginPath();
      c.ellipse(bx, by, rx, ry, 0, Math.PI, TAU);
      c.lineTo(bx + rx, by + ry * 0.3);
      c.lineTo(bx - rx, by + ry * 0.3);
      c.closePath();
      c.fill();
    };
    cloudCut(halfEllipse);
    P.ink(D, (c) => {
      c.lineWidth = edge;
      c.beginPath();
      c.ellipse(bx, by, rx, ry, 0, Math.PI * 1.02, Math.PI * 1.98);
      c.stroke();
      c.lineWidth = edge * 0.8;
      c.beginPath();
      c.ellipse(bx + rx * 0.08, by + ry * 0.12, rx * 0.62, ry * 0.68, 0, Math.PI * 1.1, Math.PI * 1.75);
      c.stroke();
    });
  }
  // the curl at its left end
  cloudCut((c) => {
    c.beginPath();
    c.arc(ccx, ccy, curlR, 0, TAU);
    c.fill();
  });
  P.ink(D, (c) => {
    c.lineWidth = edge;
    c.beginPath();
    c.arc(ccx, ccy, curlR, Math.PI * 0.2, Math.PI * 1.75);
    c.stroke();
    c.beginPath();
    for (let i = 0; i <= 40; i++) {
      const a = Math.PI * 1.75 - (i / 40) * Math.PI * 2.5;
      const rad = curlR * 0.78 * (1 - i / 48);
      const x = ccx + Math.cos(a) * rad;
      const y = ccy + Math.sin(a) * rad;
      if (i) c.lineTo(x, y);
      else c.moveTo(x, y);
    }
    c.stroke();
  });

  // the foreground: the top of the pass, rising to a knoll under the cedar
  const tx = Math.max(0.42 * W, 0.92 * U);
  const groundAt = (x) => {
    const d = (x - tx) / (U * 0.5);
    return gy + U * 0.01 - U * 0.018 * Math.exp(-d * d) + U * 0.008 * Math.sin((x / U) * 5);
  };
  P.carve(G, (c) => {
    fillPts(c, below(groundAt));
    c.lineWidth = sw * 1.4;
    c.stroke();
  });
  P.carve(D, (c) => {
    polygon(c, below(groundAt));
    c.lineWidth = sw * 1.4;
    c.stroke();
  });
  P.ink(D, (c) => fillPts(c, below(groundAt)));
  P.carve(D, (c) => {
    const rr = rng(81);
    const cuts = [];
    for (let i = 0; i < 700; i++) {
      const x = rr() * W;
      const y = groundAt(x) + U * (0.006 + rr() ** 1.3 * 0.12);
      const l = U * (0.008 + rr() * 0.012);
      cuts.push([x, y, x + (rr() - 0.5) * l * 0.6, y - l, sw * 0.32]);
    }
    gouges(c, cuts);
  });

  // the cedar: a trunk too wide for three men's arms, rising out of the top of the print
  const trunkAt = (y) => {
    const t = clamp((gy - y) / (gy - oy + U * 0.05));
    return [tx + U * (0.014 * Math.sin(t * 3.2 + 0.4) - 0.006), U * (0.106 - 0.022 * t)];
  };
  const left = [];
  const right = [];
  for (let y = gy + U * 0.08; y >= -20; y -= 8) {
    const [x, hw] = trunkAt(y);
    const flare = Math.max(0, (y - gy + U * 0.06) / (U * 0.12)) ** 2 * U * 0.07;
    left.push([x - hw - flare * 1.1, y]);
    right.push([x + hw + flare, y]);
  }
  const trunk = handCutPts([...left, ...right.reverse()], U * 0.02, U * 0.002, 9);

  // the crown: tiers of needles on boughs, out of the top of the print
  const masses = [];
  {
    const rr = rng(77);
    const spots = [[0.0, -0.02, 0.26], [-0.21, 0.03, 0.2], [0.2, 0.02, 0.19], [-0.33, 0.1, 0.17], [0.31, 0.09, 0.15], [-0.17, 0.16, 0.14], [0.17, 0.155, 0.13], [-0.08, 0.075, 0.12], [0.1, 0.07, 0.11]];
    for (const [du, v, w] of spots) {
      const y = oy + U * v;
      const [x] = trunkAt(y);
      masses.push({ x: x + du * U, y, w: U * w * (0.9 + rr() * 0.2), h: U * w * (0.42 + rr() * 0.1), from: x });
    }
  }
  const massPts = masses.map(({ x, y, w, h }, k) => {
    const rr = rng(90 + k);
    const pts = [];
    // a ragged clump: an ellipse, flatter below, its edge broken into tufts of needles
    const n = 46;
    const ph = rr() * 6;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const below = Math.sin(a) > 0;
      const wob = 1 + 0.14 * Math.sin(a * 3 + ph) + 0.08 * Math.sin(a * 7 + ph * 2);
      const tuft = i % 2 ? 1.1 + rr() * 0.12 : 0.9;
      pts.push([x + Math.cos(a) * (w / 2) * wob * tuft, y + Math.sin(a) * (h / 2) * (below ? 0.62 : 1) * wob * tuft]);
    }
    return pts;
  });
  const boughs = (c, grow) => {
    c.lineCap = 'round';
    for (const { x, y, w, from } of masses) {
      if (Math.abs(x - from) < U * 0.05) continue;
      c.lineWidth = U * 0.011 + grow * 2;
      c.beginPath();
      c.moveTo(from, y + U * 0.035);
      c.quadraticCurveTo((from + x) / 2, y + U * 0.02, x - Math.sign(x - from) * w * 0.3, y + U * 0.012);
      c.stroke();
    }
  };
  const crownPath = (c, grow) => {
    for (const pts of massPts) {
      polygon(c, pts);
      c.fill();
      if (grow) {
        c.lineWidth = grow * 2;
        c.lineJoin = 'round';
        c.stroke();
      }
    }
    boughs(c, grow);
  };
  const sky = [...along(groundAt).reverse(), [-20, -20], [W + 20, -20]];
  for (const b of [D, G]) {
    P.carve(b, (c) => {
      crownPath(c, halo);
      c.save();
      polygon(c, sky);
      c.clip();
      fillPts(c, trunk);
      c.lineWidth = halo * 2;
      c.stroke();
      c.restore();
    });
  }
  P.ink(D, (c) => {
    crownPath(c, 0);
    fillPts(c, trunk);
  });
  const aboveGround = (c) => {
    polygon(c, [...along((x) => groundAt(x) + U * 0.004).reverse(), [-20, -20], [W + 20, -20]]);
    c.clip();
  };
  P.carve(D, (c) => {
    // needles: short strokes fanning down and out across each clump
    const rr = rng(79);
    const cuts = [];
    for (const { x, y, w, h } of masses) {
      const n = Math.round((w * h) / (U * U * 0.0006));
      for (let i = 0; i < n; i++) {
        const a = rr() * TAU;
        const d = Math.sqrt(rr()) * 0.85;
        const px = x + Math.cos(a) * (w / 2) * d;
        const py = y + Math.sin(a) * (h / 2) * d * (Math.sin(a) > 0 ? 0.6 : 1);
        const out = (px - x) / (w / 2);
        const l = U * (0.007 + rr() * 0.008);
        cuts.push([px, py, px + out * l * 0.8, py + l * 0.75, sw * 0.3]);
      }
    }
    gouges(c, cuts);
  });
  // bark: long fissures up the trunk, those down its lit left side printed pale
  const fissures = [];
  {
    const rr = rng(80);
    for (let f = -0.92; f <= 0.92; f += 0.065 + rr() * 0.045) {
      let y = gy + U * 0.06 - rr() * U * 0.1;
      while (y > -20) {
        const l = U * (0.05 + rr() * 0.14);
        const pts = [];
        for (let yy = y; yy >= y - l; yy -= U * 0.01) {
          const [x, hw] = trunkAt(yy);
          const flare = Math.max(0, (yy - gy + U * 0.06) / (U * 0.12)) ** 2 * U * 0.07;
          pts.push([x + (hw + flare) * (f + 0.03 * Math.sin(yy * 0.05 + f * 9)), yy]);
        }
        const w = sw * (0.45 + 0.65 * (1 - Math.abs(f))) * (0.6 + rr() * 0.7);
        if (pts.length > 2) fissures.push([rr() < 0.5 ? pts : pts.reverse(), f < -0.35 ? w * 1.5 : w, f < -0.35 && rr() < 0.75]);
        y -= l + U * (0.01 + rr() * 0.04);
      }
    }
  }
  const barkPath = (c, lit) => {
    c.save();
    aboveGround(c);
    polygon(c, trunk);
    c.clip();
    c.beginPath();
    for (const [pts, w, l] of fissures) if (l === lit) hornPath(c, pts, w, { blunt: 0.6 });
    c.fill();
    c.restore();
  };
  P.carve(D, (c) => barkPath(c, false));
  knock(P, G, D, (c) => barkPath(c, true));

  // the travellers: three linking arms round the trunk, a fourth resting with his pack
  const s = U * 0.122;
  const [ax] = trunkAt(gy - s * 0.7);
  const reach = (0.42 + 0.45) * s;
  printFigure(P, D, G, HUGGER, ax - reach, gy, s, {}, halo);
  printFigure(P, D, G, HUGGER, ax + reach, gy, s * 0.98, { flip: -1 }, halo);
  printFigure(P, D, G, SPAN, ax, gy + U * 0.006, s, {}, halo);
  printFigure(P, D, G, RESTING, tx + U * 0.36, groundAt(tx + U * 0.36) + U * 0.006, U * 0.085, {}, halo);
  for (const [u, k] of [[0.13, 0.82], [0.2, 0.88]]) printFigure(P, D, G, WALKER, u * W, groundAt(u * W) + U * 0.008, s * k, { lean: 0.06 }, halo);
}

// ---- Under the Wave off Kanagawa (c. 1831) ------------------------------------------------

// The great wave's two edges, in U from its foot: the outer edge runs up its back, over the
// crest and out to the tip of the lip; the inner edge from the trough up the hollow face,
// round the inside of the curl, to the same tip.
const squat = ([u, v]) => [u, 0.5 - (0.5 - v) * 0.92];
const WAVE_OUT = [
  [-0.12, 0.64], [0.02, 0.5], [0.15, 0.37], [0.28, 0.245], [0.4, 0.155], [0.52, 0.098], [0.64, 0.075],
  [0.76, 0.085], [0.86, 0.13], [0.925, 0.2], [0.95, 0.27], [0.93, 0.325],
].map(squat);
const WAVE_IN = [
  [1.0, 0.5], [0.88, 0.455], [0.775, 0.395], [0.705, 0.33], [0.68, 0.27], [0.695, 0.22], [0.74, 0.19],
  [0.8, 0.19], [0.855, 0.22], [0.895, 0.27], [0.93, 0.325],
].map(squat);

// Points along a curling stroke from (x, y) heading `a`, `len` long, turning by `turn`
// radians (positive: clockwise on the plate), more toward its end.  Returns [pts, heads].
function curling(x, y, a, len, turn, n = 8) {
  const pts = [[x, y]];
  const heads = [a];
  let ang = a;
  for (let i = 1; i <= n; i++) {
    ang += (turn / n) * (0.3 + (1.4 * i) / n);
    x += (Math.cos(ang) * len) / n;
    y += (Math.sin(ang) * len) / n;
    pts.push([x, y]);
    heads.push(ang);
  }
  return [pts, heads];
}

// A hand of foam: a short palm from (x, y) heading `a`, and three or four fingers spreading
// from it, each curling forward by about `turn`; with talons of their own when depth > 1.
// Returns a list of [pts, w] strokes.
function hand(r, x, y, a, len, w, turn, depth = 2, { palm = 0.32, fingers = 0.58 } = {}) {
  const out = [];
  const [pp, ph] = curling(x, y, a, len * palm, turn * 0.2, 4);
  out.push([pp, w, 0.4]);
  const [px, py] = pp[pp.length - 1];
  const m = 3 + (r() < 0.5 ? 1 : 0);
  for (let j = 0; j < m; j++) {
    const f = j / (m - 1);
    const fa = ph[ph.length - 1] + lerp(-0.6, 0.55, f) + (r() - 0.5) * 0.15;
    const fl = len * (0.55 + 0.4 * Math.sin(Math.PI * (0.2 + 0.6 * f))) * (0.85 + r() * 0.3);
    const [pts, hs] = curling(px - Math.cos(fa) * len * 0.05, py - Math.sin(fa) * len * 0.05, fa, fl, turn * (0.8 + r() * 0.4));
    out.push([pts, w * fingers, 0]);
    if (depth > 1 && r() < 0.7) {
      const i = 3 + Math.floor(r() * 3);
      const [tp] = curling(pts[i][0], pts[i][1], hs[i] - 0.7 - r() * 0.3, fl * 0.4, turn * 1.2, 5);
      out.push([tp, w * fingers * 0.52, 0]);
    }
  }
  return out;
}

// Print a list of hands of foam, each over the ones before it: paper fingers with a
// Prussian edge, cut from the sand where they reach into the sky.
function printFoam(P, D, S, hands, edge) {
  const path = (c, list) => {
    c.beginPath();
    for (const [pts, w, end] of list) hornPath(c, pts, w, { end });
  };
  for (const list of hands) {
    P.carve(S, (c) => {
      path(c, list);
      c.fill();
      c.lineJoin = 'round';
      c.lineWidth = edge * 2;
      c.stroke();
    });
    P.ink(D, (c) => {
      path(c, list);
      c.lineJoin = 'round';
      c.lineWidth = edge * 2;
      c.stroke();
    });
    P.carve(D, (c) => {
      path(c, list);
      c.fill();
    });
  }
}

// A long boat (oshiokuri-bune) from its stern (x0, y0) to its bow (x1, y1), with `n`
// rowers crouched along it.  `u` is the size unit.
function longBoat(P, D, S, x0, y0, x1, y1, u, n, seed) {
  const r = rng(seed);
  const L = Math.hypot(x1 - x0, y1 - y0);
  const ax = (x1 - x0) / L;
  const ay = (y1 - y0) / L;
  // "up" from the boat: the normal on the sky side
  let ux = ay;
  let uy = -ax;
  if (uy > 0) {
    ux = -ux;
    uy = -uy;
  }
  const T = (t, v) => [x0 + ax * L * t + ux * v * u, y0 + ay * L * t + uy * v * u];
  const gun = [];
  const keel = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    gun.push(T(t, 0.008 + 0.038 * Math.max(0, (t - 0.84) / 0.16) ** 2 + 0.005 * Math.max(0, (0.1 - t) / 0.1)));
    keel.push(T(t * 0.975, -0.013 * Math.sin(Math.PI * Math.min(1, t * 1.04)) ** 0.5));
  }
  const hull = [...gun, T(1.012, 0.05), ...keel.reverse()];
  const men = [];
  for (let k = 0; k < n; k++) men.push([0.1 + (0.72 * (k + 0.3 + 0.4 * r())) / n, 0.85 + r() * 0.3]);
  const crew = (c, grow) => {
    c.beginPath();
    for (const [t, s] of men) {
      const [bx, by] = T(t - 0.006, 0.014 * s);
      const [hx, hy] = T(t + 0.004, 0.026 * s);
      c.moveTo(bx + 0.012 * u * s + grow, by);
      c.ellipse(bx, by, 0.012 * u * s + grow, 0.011 * u * s + grow, Math.atan2(ay, ax), 0, TAU);
      c.moveTo(hx + 0.0068 * u * s + grow, hy);
      c.arc(hx, hy, 0.0068 * u * s + grow, 0, TAU);
    }
    c.fill();
  };
  const halo = Math.max(1.6, u * 0.0042);
  const all = (c) => {
    fillPts(c, hull);
    c.lineWidth = halo * 2;
    c.lineJoin = 'round';
    c.stroke();
    crew(c, halo);
  };
  P.carve(D, all);
  P.carve(S, all);
  P.ink(S, (c) => fillPts(c, hull));
  P.ink(D, (c) => {
    c.lineJoin = 'round';
    c.lineWidth = Math.max(1.1, u * 0.0028);
    polygon(c, hull);
    c.stroke();
    // the strake under the gunwale
    trace(c, gun.slice(2, 21).map(([x, y]) => [x - ux * u * 0.009, y - uy * u * 0.009]));
    c.lineWidth = Math.max(0.8, u * 0.0018);
    c.stroke();
    crew(c, 0);
  });
  // a sliver of light down each rower's back
  P.carve(D, (c) => {
    const cuts = [];
    for (const [t, s] of men) cuts.push([...T(t - 0.016, 0.017 * s), ...T(t - 0.004, 0.026 * s), Math.max(0.5, u * 0.0018)]);
    gouges(c, cuts);
  });
}

function greatWave(P, W, H, { horizon = 0.62 } = {}) {
  const D = 'prussian';
  const S = 'sand';
  const r = rng(1831);
  const U = Math.min(H, W / 2.05);
  const oy = H * 0.5 - U * 0.47; // keep the troughs at the same height on any plate
  const Q = ([u, v]) => [u * U, oy + v * U];
  const sw = Math.max(1.5, H * 0.0045);
  const edge = Math.max(1.1, U * 0.0026);
  const hz = H * horizon;

  // the sky: sand, under a band of Prussian cloud that fades down into it, and paling
  // toward the sea
  const cloud = oy + U * 0.17;
  P.ink(D, (c) => c.fillRect(-10, -10, W + 20, cloud + 10));
  P.ink(S, (c) => c.fillRect(-10, -10, W + 20, H + 20));
  {
    // (a bokashi upside down: the sand is cut away at the top to show the cloud)
    const ya = oy - U * 0.04;
    const cuts = fadeRows(r, -10, W + 10, ya, cloud, H * 0.011).map(([x0, y0, x1, y1, w]) => [x0, ya + cloud - y0, x1, ya + cloud - y1, w]);
    P.carve(S, (c) => gouges(c, cuts));
    const pale = [];
    for (let y = oy + U * 0.3, g = U * 0.016; y < oy + U * 0.5; y += g, g *= 0.94) {
      const t = clamp((y - oy - U * 0.3) / (U * 0.17));
      rowCuts(pale, r, -20, W + 20, y, g * 0.55 * t ** 1.2, W * (0.15 + 0.2 * t), W * 0.04 * (1 - t), 1);
    }
    P.carve(S, (c) => gouges(c, pale));
  }

  // Fuji, small and far, in the dip between the waves
  const fx = Math.max(0.6 * W, 1.38 * U);
  const fTop = oy + U * 0.318;
  const fH = U * 0.15;
  const fHW = U * 0.25;
  const fuji = fujiOutline(fx, fTop, fH, fHW, 36);
  P.carve(S, (c) => {
    fillPts(c, fuji);
    c.lineWidth = sw * 1.2;
    c.stroke();
  });
  P.ink(D, (c) => fillPts(c, fuji));
  P.carve(D, (c) => {
    // the far slopes, hatched pale
    const cuts = [];
    for (let x = fx - fHW; x < fx + fHW; x += U * 0.0065) {
      const y0 = fTop + fH * 0.25 + r() * fH * 0.2;
      cuts.push([x, y0, x + (x - fx) * 0.06, y0 + fH * (0.3 + r() * 0.5), sw * 0.32]);
    }
    gouges(c, cuts);
    fillPts(c, fujiSnow(fx, fTop, fH, fHW, 0.42, 37));
  });
  P.ink(D, (c) => {
    c.lineWidth = edge;
    c.lineJoin = 'round';
    polygon(c, fuji);
    c.stroke();
  });

  // the sea beyond the great wave: a small wave before Fuji, shaped like it, and a swell
  // rising at the right
  const sx = W - 0.26 * U;
  const surf = (x) => {
    const u = x / U;
    let v = 0.47 + 0.01 * Math.sin(u * 9);
    v -= 0.115 * Math.exp(-(((u - 1.13) / 0.115) ** 2) * (u < 1.13 ? 1 : 0.85));
    v -= 0.13 * Math.exp(-(((x - sx) / (0.3 * U)) ** 2)) * (x < sx ? 1 : 0.8);
    return oy + v * U;
  };
  const seaPts = [];
  for (let x = 0.9 * U; x <= W + 20; x += 6) seaPts.push([x, surf(x)]);
  const sea = [...seaPts, [W + 20, H + 20], [0.9 * U, H + 20]];
  knock(P, D, S, (c) => fillPts(c, sea));
  P.carve(S, (c) => {
    c.lineWidth = sw;
    trace(c, seaPts);
    c.stroke();
  });
  P.carve(D, (c) => {
    c.save();
    polygon(c, sea);
    c.clip();
    // lines following the surface, closing in on each crest
    const pinch = (x) => 0.25 + 0.75 * clamp(Math.min(Math.abs(x - 1.13 * U) / (0.16 * U), Math.abs(x - sx) / (0.4 * U)));
    c.beginPath();
    for (let k = 1; k < 13; k++) {
      for (let x = 0.9 * U + r() * 40; x < W + 10; ) {
        const l = U * (0.03 + r() * 0.07);
        const pts = [];
        for (let xx = x; xx <= x + l; xx += U * 0.008) pts.push([xx, surf(xx) + U * 0.009 * k * pinch(xx)]);
        if (pts.length > 2) hornPath(c, r() < 0.5 ? pts : pts.reverse(), sw * 0.62 * (1 - k / 15) * (0.6 + r() * 0.6), { blunt: 0.6 });
        x += l + U * (0.008 + k * 0.004) * (0.5 + r());
      }
    }
    c.fill();
    c.restore();
  });

  // the great wave
  const N = 200;
  const O = resample(spline(WAVE_OUT.map(Q), 10), N);
  const I = resample(spline(WAVE_IN.map(Q), 10), N);
  const body = [...O, ...I.slice().reverse(), [I[0][0], H + 20], [O[0][0] - 10, H + 20]];
  P.carve(S, (c) => {
    // a paper edge round the wave, against the sky
    polygon(c, body);
    c.lineWidth = sw * 1.4;
    c.stroke();
  });
  knock(P, D, S, (c) => fillPts(c, body));
  // its striations: lines between the two edges, sweeping up into the curl
  const at = (s, k) => {
    const i = Math.min(N - 1, Math.round(s * (N - 1)));
    return [lerp(O[i][0], I[i][0], k), lerp(O[i][1], I[i][1], k)];
  };
  P.carve(D, (c) => {
    c.save();
    polygon(c, body);
    c.clip();
    c.beginPath();
    for (let k = 0.05; k < 0.97; k += 0.032 + r() * 0.012) {
      let s = r() * 0.08;
      while (s < 0.93) {
        const l = 0.1 + r() * 0.25;
        const pts = [];
        for (let t = s; t <= Math.min(0.95, s + l); t += 0.008) pts.push(at(t, k + Math.sin(t * 9 + k * 7) * 0.008));
        const lit = 0.25 + 0.85 * clamp((k - 0.5) / 0.45) + 0.45 * clamp((s - 0.45) / 0.4);
        if (pts.length > 2) hornPath(c, pts.reverse(), sw * lit * (0.6 + r() * 0.5), { blunt: 0.5 });
        s += l + 0.02 + r() * 0.06;
      }
    }
    c.fill();
    c.restore();
  });

  // the foam on its crest: a paper band along the outer edge, flecked with blue
  const foamFrom = Math.round(N * 0.26);
  const band = [];
  const inner = [];
  for (let i = foamFrom; i < N; i++) {
    const [tx, ty] = tangent(O, i);
    const t = (i - foamFrom) / (N - 1 - foamFrom);
    const bw = U * (0.008 + 0.03 * Math.sin(Math.PI * Math.min(1, t * 1.15)) ** 0.8);
    band.push(O[i]);
    inner.push([O[i][0] - ty * bw, O[i][1] + tx * bw]);
  }
  P.carve(D, (c) => {
    c.beginPath();
    ribbonPath(c, band, inner);
    c.fill();
  });
  P.ink(D, (c) => {
    const flecks = [];
    for (let i = 6; i < band.length - 10; i += 2 + Math.floor(r() * 4)) {
      const t = 0.3 + r() * 0.45;
      const [x, y] = [lerp(band[i][0], inner[i][0], t), lerp(band[i][1], inner[i][1], t)];
      const [tx, ty] = tangent(band, i);
      const l = U * (0.004 + r() * 0.008);
      flecks.push([x - tx * l, y - ty * l, x + tx * l, y + ty * l, U * (0.0018 + r() * 0.0022)]);
    }
    gouges(c, flecks);
    c.lineWidth = edge;
    trace(c, inner);
    c.stroke();
  });

  // hands of foam along the crest, growing toward the lip, then talons under its tip
  const hands = [];
  for (let i = foamFrom + 3; i < N - 6; ) {
    const [tx, ty] = tangent(O, i);
    const t = (i - foamFrom) / (N - 1 - foamFrom);
    const big = r() < 0.25 ? 1.35 : 1;
    const len = U * (0.028 + 0.1 * t ** 1.2) * (0.75 + r() * 0.4) * big;
    const head = Math.atan2(ty, tx) - 1.15 + r() * 0.3;
    hands.push(hand(r, O[i][0] - ty * U * 0.006, O[i][1] + tx * U * 0.006, head, len, U * (0.012 + 0.013 * t) * big, 1.55 + t * 0.2, t > 0.2 ? 2 : 1));
    i += Math.max(3, Math.round((len / U) * lerp(95, 60, t) * (0.6 + r() * 0.6)));
  }
  for (const k of [32, 19, 7]) {
    const i = N - 1 - k;
    const [tx, ty] = tangent(I, i);
    hands.push(hand(r, I[i][0], I[i][1], Math.atan2(ty, tx) + 1.05 + r() * 0.2, U * (0.085 + r() * 0.025), U * 0.017, 1.75 + r() * 0.3, 2, { palm: 0.16, fingers: 0.7 }));
  }
  printFoam(P, D, S, hands, edge);

  // spray falling from the claws like snow, over Fuji
  {
    const drops = [];
    const lip = O[N - 1];
    for (let i = 0; i < 420; i++) {
      // streams flung off the lip, arcing down and away
      const t = r();
      const v = 0.15 + r() * 0.9;
      const x = lip[0] + U * (-0.25 + r() * 0.3) + U * v * t;
      const y = oy + U * (0.08 + r() * 0.1) + U * (0.42 * t * t) * (0.5 + r() * 0.5);
      if (y < oy + U * 0.44) drops.push([x, y, U * (0.0022 + r() * 0.003) * (1 - t * 0.4)]);
    }
    for (let i = 0; i < 260; i++) {
      const x = 0.8 * U + r() * (W - 0.8 * U);
      const y = oy + r() ** 1.3 * U * 0.4;
      drops.push([x, y, U * (0.0016 + r() * 0.0022)]);
    }
    const cut = (c) => dots(c, drops);
    P.carve(S, cut);
    P.carve(D, cut);
  }

  // the small wave before Fuji: a cap of foam
  {
    const list = [];
    const cx = 1.13 * U;
    for (let k = 0; k < 7; k++) {
      const u = (k - 3) / 3;
      const x = cx + u * U * 0.06 - U * 0.01;
      const y = surf(x) + U * 0.008;
      const slope = (surf(x + 2) - surf(x - 2)) / 4;
      const head = Math.atan2(slope, 1) - 1.0 + r() * 0.2;
      list.push(hand(r, x, y, head, U * (0.035 + 0.025 * (1 - Math.abs(u))), U * 0.012, 1.8, 1));
    }
    printFoam(P, D, S, list, edge);
  }

  // the swell at the right: a crest of foam breaking the same way
  {
    const list = [];
    for (let x = sx - 0.3 * U; x < sx + 0.24 * U; x += U * (0.022 + r() * 0.012)) {
      const t = clamp(1 - Math.abs(x - sx) / (0.3 * U));
      if (t < 0.1) continue;
      const y = surf(x) + U * 0.007;
      const slope = (surf(x + 2) - surf(x - 2)) / 4;
      const head = Math.atan2(slope, 1) - 1.0 + r() * 0.25;
      list.push(hand(r, x, y, head, U * (0.03 + 0.055 * t) * (0.8 + r() * 0.4), U * (0.01 + 0.008 * t), 1.7, t > 0.5 ? 2 : 1));
    }
    printFoam(P, D, S, list, edge);
  }

  // the boats: one at the wave's foot, one under the lip, one on the far swell
  longBoat(P, D, S, ...Q([0.44, 0.485]), ...Q([0.07, 0.425]), U, 10, 1);
  longBoat(P, D, S, ...Q([1.06, 0.478]), ...Q([0.71, 0.405]), U, 9, 2);
  {
    const a = sx - 0.5 * U;
    const b = sx - 0.19 * U;
    longBoat(P, D, S, a, surf(a) + U * 0.034, b, surf(b) + U * 0.05, U, 8, 3);
  }

  // the foreground troughs, mostly under the playfield
  const fore = [];
  for (let y = oy + U * 0.565; y < Math.max(hz, oy + U * 0.6) + U * 0.06; y += U * 0.05) {
    for (let x = -r() * U * 0.3; x < W; ) {
      const w = U * (0.3 + r() * 0.3);
      if (r() < 0.55) fore.push([x, x + w, y + (r() - 0.5) * U * 0.02, w * 0.08]);
      x += w * (0.8 + r() * 0.6);
    }
  }
  for (const [x0, x1, y, h] of fore) lobe(P, D, S, r, x0, x1, y, h, U, sw * 0.8, edge, 0.5);
}

// ---- Fishermen at Kajikazawa in Kai Province (c. 1830-32) ---------------------------------

// A lobe of rough water: a hump whose crest runs from x0 to x1 at y, rising `h` and leaning
// forward, with lines under it following the crest and a lip of foam curling to the right.
// Printed over whatever lobes came before it.  On light water (`light`) the lobe is the
// pale ink lined in Prussian; otherwise Prussian carved with paper lines.
function lobe(P, D, L, r, x0, x1, y, h, u, sw, edge, foam = 1, light = false) {
  const n = 18;
  const crest = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    crest.push([lerp(x0, x1, t), y - h * Math.sin(Math.PI * t ** 1.35) ** 0.85]);
  }
  const body = [...crest, [x1, y + h * 3], [x0, y + h * 3]];
  const gap = Math.max(sw * 1.3, h * 0.2);
  const lines = [];
  for (let k = 1; k < 9; k++) {
    const a = 0.04 + r() * 0.1 + k * 0.02;
    const b = 0.96 - r() * 0.12 - k * 0.03;
    const pts = [];
    for (let t = a; t <= b; t += 1 / n) {
      const i = Math.min(n, Math.round(t * n));
      pts.push([crest[i][0], crest[i][1] + gap * k * (0.45 + 0.55 * Math.sin(Math.PI * t))]);
    }
    if (pts.length > 2) lines.push([r() < 0.6 ? pts : pts.reverse(), sw * (light ? 0.6 - k * 0.04 : 0.75 - k * 0.06) * (0.7 + r() * 0.5)]);
  }
  const linePath = (c) => {
    c.save();
    polygon(c, body);
    c.clip();
    c.beginPath();
    for (const [pts, w] of lines) hornPath(c, pts, w, { blunt: 0.5 });
    c.fill();
    c.restore();
  };
  if (light) {
    P.carve(D, (c) => fillPts(c, body));
    P.ink(L, (c) => fillPts(c, body));
    knock(P, D, L, linePath);
  } else {
    knock(P, D, L, (c) => fillPts(c, body));
    P.carve(D, linePath);
  }
  if (foam <= 0) return;
  // the lip: a paper band along the crest and hands of foam on it
  const band = crest.slice(2, n);
  const inner = band.map(([x, y], i) => [x, y + h * 0.22 * Math.sin((Math.PI * (i + 1)) / band.length)]);
  const lip = (c) => {
    c.beginPath();
    ribbonPath(c, band, inner);
    c.fill();
  };
  P.carve(D, lip);
  P.carve(L, lip);
  if (light) {
    P.ink(D, (c) => {
      c.lineWidth = edge;
      trace(c, inner);
      c.stroke();
    });
  }
  const hands = [];
  for (let i = 3; i < n - 1 && h > u * 0.016 && foam > 0.45; i += 2 + Math.floor(r() * 2)) {
    const [tx, ty] = tangent(crest, i);
    const t = i / n;
    const len = h * (0.5 + 0.75 * Math.sin(Math.PI * t ** 1.35)) * foam * (0.8 + r() * 0.4);
    hands.push(hand(r, crest[i][0], crest[i][1] + h * 0.05, Math.atan2(ty, tx) - 1.1 + r() * 0.3, len, len * 0.28, 1.6 + r() * 0.4, foam > 0.9 ? 2 : 1));
  }
  printFoam(P, D, L, hands, edge);
}

// The fisherman, bent forward from the hips over the water, both hands out on his lines
// (feet at 0, facing +x, 1 = his height); his short coat and his hat print light.
const FISHER = {
  dark: [
    { line: [[-0.02, -0.46], [-0.08, -0.25], [-0.16, -0.03]], w: 0.075 },
    { line: [[0.06, -0.46], [0.2, -0.3], [0.19, -0.03]], w: 0.08 },
    { line: [[-0.21, -0.012], [-0.12, -0.012]], w: 0.045 },
    { line: [[0.16, -0.012], [0.27, -0.012]], w: 0.045 },
    { line: [[0.25, -0.72], [0.36, -0.64], [0.47, -0.6]], w: 0.055 },
    { line: [[0.21, -0.7], [0.33, -0.6], [0.45, -0.565]], w: 0.055 },
    { disc: [0.345, -0.815, 0.056, 0.06] },
  ],
  light: [
    { poly: [[-0.13, -0.37], [0.13, -0.4], [0.18, -0.52], [0.26, -0.64], [0.31, -0.74], [0.2, -0.8], [0.06, -0.73], [-0.07, -0.58]] },
    { poly: [[0.22, -0.75], [0.34, -0.68], [0.33, -0.6], [0.22, -0.62]] },
    { poly: [[0.19, -0.855], [0.35, -0.955], [0.52, -0.835], [0.35, -0.87]] },
  ],
  cuts: [
    [[[-0.09, -0.5], [0.15, -0.53]], 0.03],
    [[[0.17, -0.77], [0.1, -0.64], [0.02, -0.56]], 0.016],
    [[[-0.06, -0.44], [0.06, -0.39]], 0.014],
  ],
};

// The boy, crouched on his heels beside a creel, watching the water.
const BOY = {
  dark: [
    { poly: [[-0.2, 0], [0.22, 0], [0.2, -0.16], [0.09, -0.24], [0.1, -0.5], [-0.02, -0.6], [-0.15, -0.5], [-0.2, -0.24]] },
    { disc: [0.08, -0.7, 0.11, 0.115] },
    { line: [[0.03, -0.48], [0.2, -0.36], [0.27, -0.22]], w: 0.075 },
  ],
  light: [{ poly: [[-0.17, -0.18], [0.1, -0.2], [0.08, -0.48], [-0.02, -0.57], [-0.13, -0.48]] }],
  cuts: [],
};

// The rock, in U: its upper edge climbing in steps out of the water to the tip, then the
// cut-back face under the tip and down into the water.
const ROCK_TOP = [
  [0.22, 0.62], [0.28, 0.555], [0.33, 0.52], [0.37, 0.505], [0.41, 0.48], [0.46, 0.474], [0.5, 0.452],
  [0.55, 0.445], [0.59, 0.428], [0.64, 0.42], [0.69, 0.414], [0.72, 0.396], [0.75, 0.38], [0.78, 0.368],
  [0.81, 0.352], [0.84, 0.341], [0.87, 0.334],
];
const ROCK_FACE = [
  [0.888, 0.342], [0.878, 0.358], [0.856, 0.372], [0.838, 0.395], [0.842, 0.428], [0.862, 0.458], [0.882, 0.5],
  [0.9, 0.56], [0.93, 0.66], [0.97, 1.4], [0.1, 1.4],
];

function kajikazawa(P, W, H, { horizon = 0.62 } = {}) {
  const D = 'prussian';
  const L = 'indigo';
  const r = rng(1830);
  const U = Math.min(H, W / 2.05);
  const oy = H * 0.49 - U * 0.49;
  const Q = ([u, v]) => [u * U, oy + v * U];
  const sw = Math.max(1.5, H * 0.0045);
  const edge = Math.max(1.1, U * 0.0026);
  const hz = H * horizon;
  const mist0 = oy + U * 0.265;
  const mist1 = oy + U * 0.322;
  const sea = oy + U * 0.375; // where the far water turns to rapids

  // the sky: Prussian at the top, fading to the paper
  bokashi(P, D, r, -10, W + 10, oy + U * 0.02, oy + U * 0.21, H * 0.0095);

  // Fuji, faint beyond the mist
  const fx = Math.max(0.64 * W, 1.4 * U);
  const fTop = oy + U * 0.1;
  const fH = mist1 - fTop;
  const fHW = U * 0.46;
  const fuji = fujiOutline(fx, fTop, fH, fHW, 41);
  P.carve(D, (c) => {
    fillPts(c, fuji);
    c.lineWidth = sw * 1.6;
    c.stroke();
  });
  P.ink(L, (c) => fillPts(c, fuji));
  P.carve(L, (c) => {
    fillPts(c, fujiSnow(fx, fTop, fH, fHW, 0.3, 43));
    // its foot dissolves into the mist
    gouges(c, fadeRows(r, fx - fHW * 1.05, fx + fHW * 1.05, mist0 - U * 0.075, mist0 + U * 0.004, U * 0.0075, 0.8));
    c.fillRect(fx - fHW * 1.1, mist0, fHW * 2.2, mist1 - mist0 + 2);
  });
  P.ink(D, (c) => {
    // the ridges of the crown, drawn in with a fine line
    c.lineWidth = edge;
    c.lineJoin = 'round';
    trace(c, fuji.filter(([, y]) => y < fTop + fH * 0.36));
    c.stroke();
  });

  // the mist: a band of paper, its upper edge drawn with faint pale strokes
  P.ink(L, (c) => {
    const lines = [];
    for (let k = 0; k < 3; k++) {
      const y = mist0 + U * 0.005 * k;
      for (let x = -r() * U * 0.2; x < W; ) {
        const l = U * (0.1 + r() * 0.3);
        lines.push([x, y + (r() - 0.5) * 2, x + l, y + (r() - 0.5) * 2, sw * (0.55 - k * 0.15)]);
        x += l + U * (0.04 + r() * 0.12);
      }
    }
    gouges(c, lines);
  });

  // the far water: pale, finely lined in Prussian, the lines thickening toward us
  P.ink(L, (c) => c.fillRect(-10, mist1, W + 20, H));
  P.ink(D, (c) => {
    const cuts = [];
    for (let y = mist1 + U * 0.005, g = U * 0.0055; y < sea + U * 0.01; y += g, g *= 1.04) {
      const t = clamp((y - mist1) / (sea - mist1));
      rowCuts(cuts, r, -20, W + 20, y + Math.sin(y) * 1.5, g * (0.1 + 0.75 * t ** 1.3), U * (0.03 + 0.05 * t), U * (0.04 - 0.035 * t), 1.2);
    }
    gouges(c, cuts);
  });

  // the rapids: the pale water ruled with rolling Prussian lines, heavier toward us
  {
    const rolls = [];
    for (let y = sea - U * 0.01, g = U * 0.0095, k = 0; y < H + 10; y += g, g *= 1.045, k++) {
      for (let x = -r() * U * 0.1; x < W; ) {
        const l = U * (0.06 + r() * 0.12) * (1 + k * 0.03);
        const pts = [];
        const amp = g * 0.28;
        const ph = r() * TAU;
        for (let xx = x; xx <= x + l; xx += U * 0.01) pts.push([xx, y + amp * Math.sin((xx / U) * 22 + ph)]);
        if (pts.length > 2) rolls.push([r() < 0.5 ? pts : pts.reverse(), sw * (0.3 + k * 0.03) * (0.6 + r() * 0.6)]);
        x += l + U * (0.012 + r() * 0.04);
      }
    }
    knock(P, D, L, (c) => {
      c.beginPath();
      for (const [pts, w] of rolls) hornPath(c, pts, w, { blunt: 0.6 });
      c.fill();
    });
  }

  // lobes of rough water: scattered and calm far off, heaped up where it breaks on the rock
  const lobes = [];
  for (let y = sea + U * 0.012; y < hz + U * 0.08; ) {
    const t = clamp((y - sea) / (U * 0.2));
    const w = U * (0.1 + 0.2 * t);
    for (let x = -w * r(); x < W + w; ) {
      const ww = w * (0.75 + r() * 0.5);
      const mid = (x + ww / 2) / U;
      if (r() < 0.38 && (mid < 0.2 || mid > 1.5 || y > oy + U * 0.56)) lobes.push([x, x + ww, y + (r() - 0.5) * U * 0.01, ww * 0.1, 0.4]);
      x += ww * (0.85 + r() * 0.5);
    }
    y += U * (0.024 + 0.035 * t);
  }
  for (const [u0, u1, v, k] of [[1.18, 1.46, 0.405, 0.5], [0.95, 1.16, 0.415, 0.7], [1.08, 1.4, 0.455, 0.8], [0.84, 1.08, 0.45, 1], [1.28, 1.62, 0.49, 0.7], [0.9, 1.25, 0.5, 1], [0.84, 1.1, 0.55, 1], [1.72, 1.98, 0.43, 0.35], [1.9, 2.22, 0.47, 0.45], [1.6, 1.88, 0.52, 0.4], [0.02, 0.3, 0.44, 0.3]]) {
    lobes.push([u0 * U, u1 * U, oy + v * U, (u1 - u0) * U * (0.12 + 0.06 * k), 0.45 + 0.45 * k]);
  }
  lobes.sort((a, b) => a[2] - b[2]);
  for (const [x0, x1, y, h, foam] of lobes) lobe(P, D, L, r, x0, x1, y, h, U, sw * 0.8, edge, foam, true);

  // the rock: a long wedge out from the left, its tip leaning over the water
  const outline = [...ROCK_TOP, ...ROCK_FACE].map(Q);
  const rock = handCutPts(outline, U * 0.012, U * 0.003, 5);
  for (const b of [D, L]) {
    P.carve(b, (c) => {
      fillPts(c, rock);
      c.lineWidth = sw * 2;
      c.lineJoin = 'round';
      c.stroke();
    });
  }
  P.ink(D, (c) => fillPts(c, rock));
  const top = resample(spline(ROCK_TOP.map(Q), 6), 110);
  // pale strata along the top, stepping down the slope; the face under the tip in shadow
  const ledges = [];
  {
    let depth = U * 0.004;
    for (let k = 0; k < 6; k++) {
      const th = U * (0.007 + r() * 0.006) * (1 - k * 0.1);
      for (let i = Math.floor(r() * 5); i < top.length - 3; ) {
        const j = Math.min(top.length - 1, i + 6 + Math.floor(r() * 14));
        const shift = depth * 0.55;
        const pts = [];
        for (let m = i; m <= j; m++) pts.push([top[m][0] - shift, top[m][1] + depth + (r() - 0.5) * U * 0.0015]);
        if (r() < 0.85 - k * 0.12 && top[j][0] < 0.85 * U) ledges.push([r() < 0.5 ? pts : pts.reverse(), th]);
        i = j + 1 + Math.floor(r() * 5);
      }
      depth += th + U * (0.01 + r() * 0.012);
    }
  }
  P.ink(L, (c) => {
    c.save();
    polygon(c, rock);
    c.clip();
    c.beginPath();
    for (const [pts, th] of ledges) hornPath(c, pts, th, { blunt: 0.4 });
    c.fill();
    c.restore();
  });
  P.carve(D, (c) => {
    // axe-cut strokes down the dark of the rock, and cracks in the face
    c.save();
    polygon(c, rock);
    c.clip();
    c.beginPath();
    for (let i = 0; i < 230; i++) {
      const [x, y] = top[Math.floor(r() * (top.length - 1))];
      const d = U * (0.05 + r() ** 1.3 * 0.3);
      const len = U * (0.02 + r() * 0.05);
      const a = Math.PI * (0.6 + r() * 0.12);
      const x0 = x - d * 0.5;
      const y0 = y + d;
      const pts = [];
      for (let j = 0; j <= 4; j++) pts.push([x0 + Math.cos(a) * len * (j / 4) + Math.sin(j) * U * 0.002, y0 + Math.sin(a) * len * (j / 4)]);
      hornPath(c, pts, sw * (0.4 + r() * 0.5), { blunt: 0.7 });
    }
    for (let i = 0; i < 22; i++) {
      const [x, y] = Q([0.845 + r() * 0.05, 0.36 + r() * 0.2]);
      const pts = [[x, y], [x + U * 0.004, y + U * 0.015], [x + U * (0.002 + r() * 0.008), y + U * (0.03 + r() * 0.03)]];
      hornPath(c, pts, sw * 0.5, { blunt: 0.7 });
    }
    c.fill();
    c.restore();
  });

  // the water breaking on the rock: foam flung up against its face, and spray
  {
    const hands = [];
    for (let k = 0; k < 8; k++) {
      const v = 0.4 + k * 0.022;
      const [x, y] = Q([0.84 + (v - 0.4) * 0.6 + r() * 0.015, v]);
      hands.push(hand(r, x, y, -Math.PI / 2 - 0.1 - r() * 0.5, U * (0.04 + r() * 0.035) * (1 - k * 0.06), U * 0.012, 1.8, 2));
    }
    printFoam(P, D, L, hands, edge);
    const drops = [];
    for (let i = 0; i < 150; i++) {
      const a = -Math.PI / 2 + (r() - 0.25) * 1.6;
      const d = U * (0.02 + r() ** 0.7 * 0.13);
      const [x, y] = Q([0.88 + r() * 0.08, 0.4 + r() * 0.08]);
      drops.push([x + Math.cos(a) * d, y + Math.sin(a) * d, U * (0.0018 + r() * 0.0026)]);
    }
    P.carve(D, (c) => dots(c, drops));
    P.carve(L, (c) => dots(c, drops));
  }

  // the boy and his creel, up the rock behind the fisherman
  {
    const edgeAt = (u) => {
      for (let i = 1; i < ROCK_TOP.length; i++) {
        const [u0, v0] = ROCK_TOP[i - 1];
        const [u1, v1] = ROCK_TOP[i];
        if (u <= u1) return oy + U * lerp(v0, v1, (u - u0) / (u1 - u0));
      }
      return oy + U * ROCK_TOP[ROCK_TOP.length - 1][1];
    };
    const s = U * 0.085;
    const bx = 0.74 * U;
    const by = edgeAt(0.74) + U * 0.006;
    const crx = s * 0.25;
    const cry = s * 0.31;
    const cx = bx - s * 0.6;
    const cy = edgeAt(cx / U) - cry + U * 0.008;
    const creel = (c, grow) => {
      c.beginPath();
      c.ellipse(cx, cy, crx + grow, cry + grow, 0, 0, TAU);
      c.fill();
    };
    P.carve(D, (c) => creel(c, Math.max(1.6, U * 0.004)));
    P.carve(L, (c) => creel(c, Math.max(1.6, U * 0.004)));
    P.ink(D, (c) => creel(c, 0));
    P.ink(L, (c) => creel(c, -Math.max(1, s * 0.03)));
    knock(P, D, L, (c) => {
      // the weave, and the mouth
      c.lineWidth = Math.max(0.8, s * 0.024);
      for (let k = -2; k <= 2; k++) {
        c.beginPath();
        c.moveTo(cx + k * crx * 0.3, cy - cry * 0.95);
        c.quadraticCurveTo(cx + k * crx * 0.45, cy, cx + k * crx * 0.32, cy + cry * 0.95);
        c.stroke();
      }
      for (const f of [-0.35, 0.1, 0.55]) {
        c.beginPath();
        c.moveTo(cx - crx * Math.sqrt(1 - f * f), cy + cry * f);
        c.lineTo(cx + crx * Math.sqrt(1 - f * f), cy + cry * f);
        c.stroke();
      }
      c.lineWidth = Math.max(1.2, s * 0.04);
      c.beginPath();
      c.ellipse(cx, cy - cry * 0.92, crx * 0.55, cry * 0.14, 0, 0, TAU);
      c.stroke();
    });
    printFigure(P, D, L, BOY, bx, by, s, { lean: 0.05 }, Math.max(1.6, U * 0.004));
  }

  // the fisherman, and his lines fanning out from his hands into the water
  const [mx, my] = Q([0.83, 0.343]);
  const ms = U * 0.17;
  const opt = { lean: 0.04 };
  const grip = placer(mx, my, ms, opt)([0.46, -0.59]);
  const ends = [];
  for (let k = 0; k < 6; k++) ends.push(Q([1.0 + k * 0.085 + r() * 0.02, 0.455 + k * 0.012 + Math.sin(k * 1.7) * 0.012]));
  const lines = (c) => {
    c.beginPath();
    for (const [ex, ey] of ends) {
      c.moveTo(...grip);
      c.quadraticCurveTo((grip[0] + ex) / 2, (grip[1] + ey) / 2 + U * 0.006, ex, ey);
    }
    c.stroke();
  };
  for (const b of [D, L]) {
    P.carve(b, (c) => {
      c.lineCap = 'round';
      c.lineWidth = Math.max(3.2, U * 0.0072);
      lines(c);
    });
  }
  P.ink(D, (c) => {
    c.lineCap = 'round';
    c.lineWidth = Math.max(1, U * 0.0022);
    lines(c);
  });
  printFigure(P, D, L, FISHER, mx, my, ms, opt, Math.max(1.8, U * 0.0045));
}

// ---- the room -----------------------------------------------------------------------------

export const HOKUSAI_B = {
  kajikazawa: {
    title: 'Fishermen at Kajikazawa in Kai Province',
    artist: 'Katsushika Hokusai',
    year: 'c. 1830–32',
    note: 'From Thirty-six Views of Mount Fuji: a fisherman leans out from a rock over the rapids of the Fuji River, his lines taut, with Fuji faint beyond the mist.',
    after: 'print',
    inks: [
      ['prussian', '#26567A'],
      ['indigo', '#9FB7C8'],
    ],
    draw: kajikazawa,
  },
  'mishima-pass': {
    title: 'Mishima Pass in Kai Province',
    artist: 'Katsushika Hokusai',
    year: 'c. 1830–32',
    note: 'From Thirty-six Views of Mount Fuji: travellers on the Mishima pass link arms round a giant cedar, with Fuji beyond, half wrapped in a long cloud.',
    after: 'print',
    inks: [
      ['prussian', '#2A5872'],
      ['sage', '#A8B68C'],
    ],
    draw: mishimaPass,
  },
  'great-wave': {
    title: 'Under the Wave off Kanagawa',
    artist: 'Katsushika Hokusai',
    year: 'c. 1831',
    note: 'From Thirty-six Views of Mount Fuji: a great wave curls over three boats of rowers, with Fuji small in the trough beyond.',
    after: 'print',
    inks: [
      ['prussian', '#20517C'],
      ['sand', '#D8BD84'],
    ],
    draw: greatWave,
  },
};
