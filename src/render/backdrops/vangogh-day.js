// World 1 backdrops (daylight paintings).  See vangogh.js for the conventions.
//
// Three more woodcut homages to Van Gogh.  Each painting gets two blocks of its own, picked
// to suggest its palette: a cerulean and an ochre for the bridge at Arles, an ultramarine
// and a wheat yellow for the field at Auvers, a chrome yellow and a violet for the sower.
// The second ink of each pair prints over the first, so the dark block carries the
// contours and the light one shows through wherever the dark one is cut away.

import { gouge, taper, polygon, streamlines, rng } from '../print.js';
import { hillLine } from './vangogh.js';

// ---- shared tools ---------------------------------------------------------------------

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

// Points along a gently bowed stroke from (x, y), `len` long at angle `a`, bowing by `b`.
function bowed(x, y, len, a, b, n = 6) {
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const o = b * Math.sin(Math.PI * t);
    pts.push([x + ca * len * t - sa * o, y + sa * len * t + ca * o]);
  }
  return pts;
}

function trace(c, pts) {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
}

// Rows of slightly bowed strokes across a band: the flat sky or water of a woodcut.
// width(x, y) gives each stroke's width (under 0.3 skips it).
function rows(c, r, x0, x1, y0, y1, gap, len, width, { wave = 0 } = {}) {
  let row = 0;
  for (let y = y0; y < y1; y += gap, row++) {
    let x = x0 - r() * len;
    while (x < x1) {
      const l = len * (0.5 + r());
      const yy = y + (r() - 0.5) * gap * 0.35 + wave * Math.sin((x / len) * 0.9 + row * 1.7);
      const w = width(x + l / 2, yy);
      if (w > 0.3) taper(c, bowed(x, yy, l, (r() - 0.5) * 0.03, (r() - 0.5) * gap * 0.5), w);
      x += l + len * (0.06 + r() * 0.3);
    }
  }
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
      c.ellipse(x, y, p.disc[2] * s + grow, (p.disc[3] ?? p.disc[2]) * s + grow, 0, 0, Math.PI * 2);
      c.fill();
    }
  }
}

// Print a figure solid in `ink`, after cutting a paper halo round it in every block listed.
function cutFigure(P, ink, parts, ox, oy, s, opt, halo, blocks) {
  for (const b of blocks) P.carve(b, (c) => figure(c, parts, ox, oy, s, { ...opt, grow: halo }));
  P.ink(ink, (c) => figure(c, parts, ox, oy, s, opt));
}

// Cut the middle out of a shape in `line` and print it in `fill` (a skirt, a wall).
function inlay(P, line, fill, pts, k) {
  const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
  const cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  const q = pts.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k]);
  P.carve(line, (c) => {
    polygon(c, q);
    c.fill();
  });
  P.ink(fill, (c) => {
    polygon(c, q);
    c.fill();
  });
}

// Woodwork with a contour.  Each member [x0, y0, x1, y1, w] prints in `fill` inside a
// contour of `line` ink `edge` wide, with a paper halo cut round it in the line block; all
// halos go first and all insides last, so crossing members merge into one carved frame.
// w = 0 prints a bare line in `line` ink (a chain, a stay).
function timbers(P, line, fill, members, edge, halo) {
  const seg = (c, [x0, y0, x1, y1], ext) => {
    const l = Math.hypot(x1 - x0, y1 - y0) || 1;
    const ux = ((x1 - x0) / l) * ext;
    const uy = ((y1 - y0) / l) * ext;
    c.beginPath();
    c.moveTo(x0 - ux, y0 - uy);
    c.lineTo(x1 + ux, y1 + uy);
    c.stroke();
  };
  const outer = (m) => (m[4] ? m[4] + 2 * edge : edge);
  P.carve(line, (c) => {
    for (const m of members) {
      c.lineWidth = outer(m) + 2 * halo;
      seg(c, m, m[4] ? edge + halo : halo * 0.5);
    }
  });
  P.ink(fill, (c) => {
    for (const m of members) {
      if (!m[4]) continue;
      c.lineWidth = m[4] + edge;
      seg(c, m, edge / 2);
    }
  });
  P.ink(line, (c) => {
    for (const m of members) {
      c.lineWidth = outer(m);
      seg(c, m, m[4] ? edge : 0);
    }
  });
  P.carve(line, (c) => {
    for (const m of members) {
      if (!m[4]) continue;
      c.lineWidth = m[4];
      seg(c, m, 0);
    }
  });
  // grain: a fine cut along the thicker members
  P.carve(fill, (c) => {
    for (const m of members) {
      if (m[4] < edge * 3) continue;
      const [x0, y0, x1, y1, w] = m;
      const l = Math.hypot(x1 - x0, y1 - y0) || 1;
      const nx = (-(y1 - y0) / l) * w * 0.18;
      const ny = ((x1 - x0) / l) * w * 0.18;
      const at = (t) => [x0 + nx + (x1 - x0) * t, y0 + ny + (y1 - y0) * t];
      gouge(c, ...at(0.1), ...at(0.7), Math.max(0.6, w * 0.1));
    }
  });
}

// Dressed stone: `fill` inside a `line` contour, coursed with `line` joints.
function stonework(P, line, fill, pts, edge, halo, course, seed) {
  const r = rng(seed);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  P.carve(line, (c) => {
    polygon(c, pts);
    c.fill();
    c.lineWidth = 2 * (edge + halo);
    c.stroke();
  });
  P.ink(fill, (c) => {
    polygon(c, pts);
    c.fill();
  });
  P.ink(line, (c) => {
    c.lineJoin = 'round';
    polygon(c, pts);
    c.lineWidth = 2 * edge;
    c.stroke();
    c.save();
    polygon(c, pts);
    c.clip();
    let k = 0;
    for (let y = y1 - course; y > y0; y -= course, k++) {
      gouge(c, x0 - 4, y + (r() - 0.5) * 2, x1 + 4, y + (r() - 0.5) * 2, edge * 0.45);
      for (let x = x0 + (k % 2) * course * 1.1; x < x1; x += course * (1.8 + r() * 0.8)) {
        gouge(c, x, y, x + (r() - 0.5) * 2, y + course, edge * 0.4);
      }
    }
    c.restore();
  });
}

// ---- The Langlois Bridge at Arles (1888) ------------------------------------------------

const LANGLOIS_INKS = [
  ['ochre', '#D69E3C'],
  ['cerulean', '#2B74A6'],
];

// Washerwomen, facing the water (+x).  The first part is the skirt, printed in ochre.
const WASHERWOMEN = [
  // bent double, rinsing
  [
    { poly: [[-0.27, 0], [0.14, 0], [0.1, -0.36], [-0.1, -0.46], [-0.22, -0.3]] },
    { line: [[-0.04, -0.42], [0.28, -0.6]], w: 0.19 },
    { disc: [0.42, -0.58, 0.085] },
    { line: [[0.26, -0.56], [0.42, -0.34], [0.52, -0.14]], w: 0.07 },
    { line: [[0.2, -0.53], [0.32, -0.32], [0.44, -0.16]], w: 0.06 },
  ],
  // kneeling, wringing a sheet
  [
    { poly: [[-0.3, 0], [0.24, 0], [0.14, -0.25], [-0.18, -0.32]] },
    { line: [[-0.03, -0.3], [0.1, -0.66]], w: 0.2 },
    { disc: [0.15, -0.8, 0.085] },
    { line: [[0.12, -0.62], [0.3, -0.46], [0.42, -0.32]], w: 0.07 },
    { disc: [0.45, -0.3, 0.09, 0.06] },
  ],
  // standing, a basket of washing on her hip
  [
    { poly: [[-0.2, 0], [0.2, 0], [0.1, -0.5], [-0.1, -0.5]] },
    { line: [[0, -0.5], [0.02, -0.78]], w: 0.17 },
    { disc: [0.03, -0.89, 0.08] },
    { disc: [-0.16, -0.5, 0.15, 0.08] },
    { line: [[-0.03, -0.75], [-0.11, -0.6], [-0.18, -0.55]], w: 0.06 },
  ],
];
const CAPS = [[0.42, -0.58], [0.15, -0.8], [0.03, -0.89]];

// A covered cart and its horse, facing right; the hood (second part) is printed in ochre.
const CART = [
  { disc: [0, -0.27, 0.27] },
  { poly: [[-0.5, -0.54], [-0.46, -0.8], [-0.3, -0.93], [-0.05, -0.97], [0.18, -0.88], [0.3, -0.56]] },
  { poly: [[-0.48, -0.3], [0.36, -0.3], [0.36, -0.56], [-0.48, -0.56]] },
  { line: [[0.22, -0.56], [0.26, -0.72]], w: 0.12 },
  { disc: [0.28, -0.8, 0.07] },
  { line: [[0.33, -0.4], [0.8, -0.5]], w: 0.05 },
  { disc: [1.0, -0.55, 0.3, 0.14] },
  { line: [[1.2, -0.6], [1.3, -0.82], [1.45, -0.78]], w: 0.12 },
  { line: [[1.3, -0.86], [1.31, -0.95]], w: 0.04 },
  { line: [[0.8, -0.5], [0.74, -0.25], [0.77, 0]], w: 0.06 },
  { line: [[0.88, -0.5], [0.92, 0]], w: 0.06 },
  { line: [[1.12, -0.5], [1.06, 0]], w: 0.06 },
  { line: [[1.2, -0.5], [1.26, -0.25], [1.3, -0.02]], w: 0.06 },
  { line: [[0.71, -0.6], [0.66, -0.38]], w: 0.05 },
];

function langloisBridge(P, W, H, { horizon = 0.6 } = {}) {
  const r = rng(1888);
  const B = 'cerulean';
  const O = 'ochre';
  const sw = Math.max(2, H * 0.0055);
  const edge = Math.max(1.4, H * 0.0032);
  const halo = Math.max(1.6, H * 0.0042);
  const yDk = H * (horizon - 0.205); // top of the deck
  const dk = H * 0.022;
  const yHz = yDk + dk + H * 0.004; // the far fields
  const yW = yHz + H * 0.022; // the water at the bridge
  const xa = 0.395 * W;
  const xb = 0.655 * W;
  const xm = (xa + xb) / 2;
  const mir = (x) => 2 * xm - x;
  const yTop = yDk - H * 0.235;
  const yr = yDk - H * 0.03; // the hand rail

  // the canal comes toward us from under the bridge, and runs on beyond it
  const edgeL = (y) => lerp(xa + 0.004 * W, -0.25 * W, (y - yW) / (H - yW));
  const edgeR = (y) => lerp(xb - 0.004 * W, 1.25 * W, (y - yW) / (H - yW));
  const water = [
    [xm - 0.02 * W, yHz], [xm + 0.02 * W, yHz], [edgeR(yW), yW], [edgeR(H + 10), H + 10],
    [edgeL(H + 10), H + 10], [edgeL(yW), yW],
  ];
  const inWater = (x, y) => y > yW && x > edgeL(y) && x < edgeR(y);

  // the sky: a solid block, cut in long lines that open up toward the horizon
  P.ink(B, (c) => c.fillRect(0, 0, W, H));
  P.carve(B, (c) =>
    rows(c, r, 0, W, H * 0.01, yHz - H * 0.003, H * 0.0125, W * 0.16, (x, y) => sw * (1.75 * (y / yHz) ** 1.5 - 0.12), {
      wave: H * 0.002,
    }),
  );

  // land and water
  P.carve(B, (c) => c.fillRect(0, yHz, W, H));
  P.ink(O, (c) => c.fillRect(0, yHz - 1, W, H));
  P.ink(B, (c) => {
    polygon(c, water);
    c.fill();
  });
  P.carve(O, (c) => {
    polygon(c, water);
    c.fill();
  });
  // fields beyond, grass on the banks
  P.ink(B, (c) => {
    for (let y = yHz + H * 0.004; y < yW; y += H * 0.007) {
      let x = r() * 30;
      while (x < W) {
        const l = W * (0.01 + r() * 0.03);
        if (!(x + l > xa && x < xb)) gouge(c, x, y, x + l, y + (r() - 0.5), Math.max(0.6, H * 0.0012));
        x += l + W * (0.005 + r() * 0.02);
      }
    }
    for (let y = yW + H * 0.006; y < H; y += H * (0.008 + ((y - yW) / H) * 0.03)) {
      const t = (y - yW) / (H - yW);
      for (let x = -10; x < W; x += W * (0.008 + t * 0.02) * (0.6 + r() * 0.8)) {
        if (inWater(x, y) || inWater(x - W * 0.015, y) || inWater(x + W * 0.015, y)) continue;
        const len = H * (0.008 + t * 0.05) * (0.6 + r() * 0.8);
        const lean = (x < xm ? 1 : -1) * len * (0.2 + r() * 0.4);
        gouge(c, x, y, x + lean, y - len, Math.max(0.7, sw * (0.25 + t * 0.6)));
      }
    }
    // the lip of each bank, and reeds along it
    c.lineWidth = edge;
    for (const f of [edgeL, edgeR]) {
      c.beginPath();
      for (let y = yW; y <= H; y += 8) (y === yW ? c.moveTo : c.lineTo).call(c, f(y), y);
      c.stroke();
      for (let y = yW + H * 0.02; y < H; y += H * (0.006 + r() * 0.01)) {
        const t = (y - yW) / (H - yW);
        const l = H * (0.01 + t * 0.05) * (0.5 + r());
        const x = f(y) + (f === edgeL ? -1 : 1) * r() * 6;
        gouge(c, x, y, x + (r() - 0.5) * l * 0.5, y - l, Math.max(0.6, sw * (0.2 + t * 0.4)));
      }
    }
  });
  // the water: ripples, darker under the bridge, the bridge's reflection broken in it
  const reflect = [];
  const posts = [xa + 0.012 * W, xb - 0.012 * W];
  P.carve(B, (c) => {
    for (let y = yW + H * 0.004; y < H; y += H * (0.006 + ((y - yW) / H) * 0.02)) {
      const t = (y - yW) / (H - yW);
      let x = edgeL(y) + r() * 10;
      while (x < edgeR(y)) {
        const l = W * (0.008 + t * 0.05) * (0.5 + r());
        const shade = x > xa - 0.02 * W && x < xb + 0.02 * W && y < yW + H * 0.035;
        const post = posts.some((p) => Math.abs(x + l * 0.35 - p) < 0.012 * W);
        const deck = y > yW + H * 0.04 && y < yW + H * 0.06 && x > xa && x < xb;
        if (post || deck) reflect.push([x, y, l, t]);
        else if (!shade || r() < 0.25) gouge(c, x, y, Math.min(x + l, edgeR(y) - 2), y + (r() - 0.5) * 2, Math.max(0.7, sw * (0.3 + t * 0.8)));
        x += l + W * (0.004 + t * 0.02) * (0.5 + r());
      }
    }
    for (const [x, y, l, t] of reflect) gouge(c, x, y, x + l * 0.7, y, Math.max(1, sw * (0.5 + t)));
  });
  P.ink(O, (c) => {
    for (const [x, y, l, t] of reflect) gouge(c, x, y, x + l * 0.7, y, Math.max(1, sw * (0.5 + t)) + 1);
  });

  // the far bank: a farmhouse, poplars and bushes
  const poplar = (x, h, w, seed) => {
    const q = rng(seed);
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      pts.push([x - w * Math.sin(Math.PI * (0.1 + 0.9 * t)) ** 0.7 * (0.85 + q() * 0.3), yHz - h * (1 - t)]);
    }
    for (let i = 12; i >= 0; i--) {
      const t = i / 12;
      pts.push([x + w * Math.sin(Math.PI * (0.1 + 0.9 * t)) ** 0.7 * (0.85 + q() * 0.3), yHz - h * (1 - t)]);
    }
    P.carve(B, (c) => {
      polygon(c, pts);
      c.lineWidth = halo * 2;
      c.stroke();
    });
    P.ink(B, (c) => {
      polygon(c, pts);
      c.fill();
    });
    P.carve(B, (c) => {
      for (let i = 0; i < h / 6; i++) {
        const t = 0.1 + q() * 0.75;
        const y = yHz - h * (1 - t);
        const xx = x + (q() - 0.5) * w * 1.1;
        gouge(c, xx, y, xx + (q() - 0.5) * w * 0.6, y - h * 0.08, Math.max(0.8, w * 0.08));
      }
    });
  };
  const bush = (x, rad, seed) => {
    const q = rng(seed);
    const blobs = [];
    for (let k = 0; k < 4; k++) blobs.push([x + (k - 1.5) * rad * 0.55, yHz - rad * (0.5 + q() * 0.4), rad * 0.6, rad * 0.55]);
    const draw = (c, g) => {
      for (const [bx, by, rx, ry] of blobs) {
        c.beginPath();
        c.ellipse(bx, by, rx + g, ry + g, 0, 0, Math.PI * 2);
        c.fill();
      }
      c.fillRect(x - rad * 1.2 - g, yHz - rad * 0.5, rad * 2.4 + 2 * g, rad * 0.5 + 2);
    };
    P.carve(B, (c) => draw(c, halo));
    P.ink(B, (c) => draw(c, 0));
    P.carve(B, (c) => {
      c.lineWidth = Math.max(0.8, rad * 0.08);
      for (let i = 0; i < 10; i++) {
        const a = Math.PI * (1.1 + q() * 0.8);
        c.beginPath();
        c.arc(x + (q() - 0.5) * rad * 1.6, yHz - rad * 0.5, rad * (0.4 + q() * 0.5), a, a + 0.6);
        c.stroke();
      }
    });
  };
  const farmhouse = (x, w, h) => {
    const y = yHz + H * 0.003;
    const roof = h * 0.4;
    const shape = [
      [x - w / 2, y], [x - w / 2, y - h], [x - w * 0.58, y - h], [x - w * 0.1, y - h - roof],
      [x + w * 0.58, y - h], [x + w / 2, y - h], [x + w / 2, y],
    ];
    P.carve(B, (c) => {
      polygon(c, shape);
      c.fill();
      c.lineWidth = halo * 2;
      c.stroke();
    });
    P.ink(B, (c) => {
      polygon(c, shape);
      c.fill();
    });
    const [wl, wr] = [x - w / 2 + edge, x + w / 2 - edge];
    const wall = [[wl, y - edge], [wl, y - h + edge], [wr, y - h + edge], [wr, y - edge]];
    inlay(P, B, O, wall, 1);
    P.ink(B, (c) => {
      c.fillRect(x - w * 0.3, y - h * 0.62, w * 0.12, h * 0.22);
      c.fillRect(x + w * 0.12, y - h * 0.62, w * 0.12, h * 0.22);
      c.fillRect(x - w * 0.06, y - h * 0.5, w * 0.12, h * 0.5);
    });
    P.carve(B, (c) => {
      for (let k = 1; k < 4; k++) {
        const t = k / 4;
        const yy = y - h - roof * (1 - t);
        gouge(c, x - w * 0.1 - w * 0.48 * t, yy, x - w * 0.1 + w * 0.68 * t, yy, Math.max(0.6, edge * 0.5));
      }
    });
  };
  bush(0.025 * W, H * 0.03, 1);
  farmhouse(0.085 * W, H * 0.085, H * 0.05);
  poplar(0.135 * W, H * 0.13, H * 0.016, 3);
  poplar(0.155 * W, H * 0.09, H * 0.012, 2);
  bush(0.2 * W, H * 0.024, 8);
  bush(0.81 * W, H * 0.026, 4);
  poplar(0.86 * W, H * 0.16, H * 0.019, 5);
  poplar(0.885 * W, H * 0.11, H * 0.014, 6);
  farmhouse(0.935 * W, H * 0.07, H * 0.04);
  bush(0.985 * W, H * 0.028, 7);

  // the bridge: stone abutments, the far truss, the cart, the rail, the near truss
  const abut = [
    [xa - 0.15 * W, yHz + H * 0.002], [xa - 0.055 * W, yDk + dk], [xa + 0.006 * W, yDk + dk],
    [xa + 0.006 * W, yW + H * 0.018], [xa - 0.16 * W, yW + H * 0.018],
  ];
  stonework(P, B, O, abut, edge, halo, H * 0.012, 11);
  stonework(P, B, O, abut.map(([x, y]) => [mir(x), y]), edge, halo, H * 0.012, 12);

  const xo = xa - 0.105 * W; // outer (counterweight) end of the balance beam
  const xi = xm - 0.008 * W; // inner end, over the middle of the canal
  const yo = yTop + H * 0.032;
  const yi = yTop - H * 0.012;
  const by = (x) => lerp(yo, yi, (x - xo) / (xi - xo));
  const xp = xa + 0.012 * W; // the post
  const xq = (xo + xp) / 2;
  const low = H * 0.05;
  const truss = (dx, dy, k, near) => {
    const ms = [
      [xp, yDk, xp, by(xp), H * 0.013 * k],
      [xo, yo, xi, yi, H * 0.015 * k],
      [xo, yo + low, xp, by(xp) + low, H * 0.008 * k],
      [xo, yo - H * 0.004, xo, yo + low + H * 0.006, H * 0.01 * k],
    ];
    if (near) {
      ms.push(
        [xq, by(xq), xq, by(xq) + low, H * 0.006],
        [xo, yo, xq, by(xq) + low, H * 0.005],
        [xq, by(xq), xp, by(xp) + low, H * 0.005],
        [xp, by(xp) + H * 0.07, xp + 0.035 * W, by(xp + 0.035 * W), H * 0.007],
        [xi - 0.002 * W, yi, xi - 0.006 * W, yr, 0],
        [xo + 0.01 * W, yo + low, xo + 0.03 * W, yHz - H * 0.02, 0],
      );
    }
    const out = [];
    for (const [x0, y0, x1, y1, w] of ms) {
      out.push([x0 + dx, y0 + dy, x1 + dx, y1 + dy, w]);
      out.push([mir(x0) + dx, y0 + dy, mir(x1) + dx, y1 + dy, w]);
    }
    return out;
  };
  timbers(P, B, O, truss(0.012 * W, -0.012 * H, 0.7, false), edge * 0.8, halo * 0.8);

  // the rail: open sky between deck and hand rail, with balusters across it
  const rampTop = [xa - 0.145 * W, yHz - H * 0.018];
  const rampFoot = [xa - 0.15 * W, yHz + H * 0.002 - dk * 0.35];
  const band = [
    rampFoot, rampTop, [xa - 0.05 * W, yr], [xb + 0.05 * W, yr], [mir(rampTop[0]), rampTop[1]],
    [mir(rampFoot[0]), rampFoot[1]], [xb + 0.055 * W, yDk], [xa - 0.055 * W, yDk],
  ];
  P.carve(B, (c) => {
    polygon(c, band);
    c.fill();
  });

  const cs = H * 0.1;
  const cx = xa + 0.075 * W;
  cutFigure(P, B, CART, cx, yDk + 1, cs, {}, halo, [B]);
  inlay(P, B, O, CART[1].poly.map(placer(cx, yDk + 1, cs)), 0.72);
  P.carve(B, (c) => {
    const [wx, wy] = [cx, yDk + 1 - 0.27 * cs];
    c.lineWidth = Math.max(1, cs * 0.035);
    c.beginPath();
    c.arc(wx, wy, cs * 0.19, 0, Math.PI * 2);
    c.stroke();
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.3;
      gouge(c, wx, wy, wx + Math.cos(a) * cs * 0.19, wy + Math.sin(a) * cs * 0.19, cs * 0.02);
    }
    gouge(c, cx - 0.42 * cs, yDk - 0.43 * cs, cx + 0.3 * cs, yDk - 0.43 * cs, cs * 0.02);
  });

  P.ink(B, (c) => {
    c.lineWidth = edge * 0.9;
    for (let x = rampFoot[0] + 0.006 * W; x < mir(rampFoot[0]) - 0.004 * W; x += 0.013 * W) {
      const ramp = x < xa - 0.05 * W ? (xa - 0.05 * W - x) / (0.095 * W) : x > xb + 0.05 * W ? (x - xb - 0.05 * W) / (0.095 * W) : 0;
      c.beginPath();
      c.moveTo(x, lerp(yr, rampTop[1], ramp));
      c.lineTo(x, lerp(yDk, rampFoot[1], ramp));
      c.stroke();
    }
  });
  const deck = [
    [xa - 0.055 * W, yDk + dk / 2, xb + 0.055 * W, yDk + dk / 2, dk],
    [xa - 0.055 * W, yDk + dk / 2, xa - 0.15 * W, yHz + H * 0.002, dk * 0.7],
    [xb + 0.055 * W, yDk + dk / 2, xb + 0.15 * W, yHz + H * 0.002, dk * 0.7],
    [xm, yDk - 2, xm, yDk + dk + 2, 0],
    [xa - 0.05 * W, yr, xb + 0.05 * W, yr, H * 0.005],
    [xa - 0.05 * W, yr, rampTop[0], rampTop[1], H * 0.005],
    [xb + 0.05 * W, yr, mir(rampTop[0]), rampTop[1], H * 0.005],
  ];
  timbers(P, B, O, [...deck, ...truss(0, 0, 1, true)], edge, halo);

  // the washerwomen at the water's edge, and the rings they make
  const women = [
    [horizon - 0.097, 0, 0.07, 0],
    [horizon - 0.08, 2, 0.078, -0.045],
    [horizon - 0.063, 1, 0.086, 0],
    [horizon - 0.036, 0, 0.096, 0],
  ];
  for (const [v, pose, k, back] of women) {
    const y = H * v;
    const s = H * k;
    const x = edgeL(y) - s * 0.42 + back * W;
    if (pose !== 2) {
      P.carve(B, (c) => {
        for (let i = 1; i <= 3; i++) {
          c.lineWidth = Math.max(1, sw * (0.75 - i * 0.12));
          c.beginPath();
          c.ellipse(x + s * 0.75, y + s * 0.08, s * 0.28 * i, s * 0.075 * i, 0, 0, Math.PI * 2);
          c.stroke();
        }
      });
    }
    const parts = WASHERWOMEN[pose];
    cutFigure(P, B, parts, x, y, s, {}, halo * 0.8, [B, O]);
    inlay(P, B, O, parts[0].poly.map(placer(x, y, s)), 0.62);
    if (pose === 2) inlay(P, B, O, [[-0.27, -0.5], [-0.16, -0.56], [-0.05, -0.5], [-0.16, -0.44]].map(placer(x, y, s)), 0.7);
    // white caps
    P.carve(B, (c) => {
      const [hx, hy] = CAPS[pose];
      c.beginPath();
      c.ellipse(x + (hx - 0.035) * s, y + (hy - 0.03) * s, s * 0.05, s * 0.035, -0.5, 0, Math.PI * 2);
      c.fill();
    });
  }
}

// ---- Wheatfield with Crows (1890) -------------------------------------------------------

const WHEATFIELD_INKS = [
  ['wheat', '#DCA12F'],
  ['ultramarine', '#2C4494'],
];

function wheatfieldCrows(P, W, H, { horizon = 0.6 } = {}) {
  const r = rng(1890);
  const B = 'ultramarine';
  const Y = 'wheat';
  const sw = Math.max(2, H * 0.0055);
  const halo = Math.max(1.6, H * 0.004);
  const top = hillLine(W, H, horizon - 0.25, 0.006, 13); // where the wheat meets the sky

  // the sky: dark at the top, lighter low down and in two drifts of cloud
  P.ink(B, (c) => {
    c.beginPath();
    c.moveTo(-10, -10);
    for (let x = -10; x <= W + 10; x += 16) c.lineTo(x, top(x));
    c.lineTo(W + 10, -10);
    c.fill();
  });
  const clouds = [
    [0.24 * W, top(0.24 * W) - H * 0.1, 0.1 * W, 0.06 * H, 0.7],
    [0.7 * W, top(0.7 * W) - H * 0.13, 0.09 * W, 0.055 * H, 0.65],
    [0.42 * W, H * 0.05, 0.12 * W, 0.06 * H, -0.3],
    [0.93 * W, H * 0.12, 0.08 * W, 0.07 * H, -0.3],
    [0.05 * W, H * 0.06, 0.08 * W, 0.06 * H, -0.25],
  ];
  const light = (x, y) => {
    let l = 0.04 + 0.3 * clamp(y / top(x)) ** 2 + 0.15 * clamp(1 - (top(x) - y) / (H * 0.06));
    for (const [cx, cy, rx, ry, k] of clouds) l += k * Math.exp(-(((x - cx) / rx) ** 2) - ((y - cy) / ry) ** 2);
    return clamp(l);
  };
  const vort = [];
  for (let i = 0; i < 12; i++) {
    const [x, y] = [((i + 0.2 + r() * 0.6) / 12) * W, H * (0.04 + r() * 0.26)];
    vort.push([x, y, W * (0.025 + r() * 0.03), H * (0.03 + r() * 0.04), (i % 2 ? -1 : 1) * (1.2 + r() * 1.2)]);
  }
  const field = (x, y) => {
    const [u, v] = [x / W, y / H];
    const a = 0.45 * Math.sin(u * 11 + v * 7) + 0.4 * Math.sin(u * 37 - v * 29 + 2) + 0.25 * Math.sin(u * 71 + v * 53);
    let vx = Math.cos(a);
    let vy = Math.sin(a);
    for (const [cx, cy, rx, ry, s] of vort) {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      const f = s * Math.exp(-(dx * dx + dy * dy));
      vx += -dy * f;
      vy += dx * f * (ry / rx);
    }
    return [vx, vy];
  };
  // long swirling cuts where the sky opens up, short agitated dabs everywhere
  const inSky = (x, y) => x > -20 && x < W + 20 && y > 0 && y < top(x) - 2;
  const seeds = [];
  const gap = H * 0.03;
  for (let y = gap / 2; y < H * horizon; y += gap) {
    for (let x = 0; x < W; x += gap * 1.5) {
      const p = [x + r() * gap * 1.2, y + r() * gap * 0.6];
      if (inSky(...p) && light(...p) > 0.4) seeds.push(p);
    }
  }
  const lines = streamlines(field, inSky, seeds, { step: H * 0.008, maxSteps: 12, minLen: 4 });
  P.carve(B, (c) => {
    for (const pts of lines) {
      const [x, y] = pts[pts.length >> 1];
      taper(c, pts, sw * 1.2 * light(x, y) * (0.75 + r() * 0.5));
    }
    const gy = H * 0.013;
    const gx = H * 0.024;
    for (let y = gy / 2; y < H * horizon; y += gy) {
      for (let x = -gx * r(); x < W + gx; x += gx * (0.7 + r() * 0.6)) {
        const yy = y + (r() - 0.5) * gy;
        if (!inSky(x, yy)) continue;
        const [fx, fy] = field(x, yy);
        const a = Math.atan2(fy, fx) + (r() - 0.5) * 0.7;
        const l = H * (0.016 + r() * 0.026);
        const w = sw * (0.15 + 1.05 * light(x, yy)) * (0.6 + r() * 0.7);
        taper(c, bowed(x - (Math.cos(a) * l) / 2, yy - (Math.sin(a) * l) / 2, l, a, (r() - 0.5) * l * 0.35, 4), w);
      }
    }
    // the clouds' hearts are cut right back to the paper
    for (const [cx, cy, rx, ry] of clouds.slice(0, 2)) {
      const pts = [];
      for (let i = 0; i < 32; i++) {
        const a = (i / 32) * Math.PI * 2;
        const k = 0.55 + 0.14 * Math.sin(a * 3 + cx) + 0.09 * Math.sin(a * 7 + cy) + (i % 2 ? 0.16 : 0) * r();
        pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
      }
      polygon(c, pts);
      c.fill();
    }
  });
  // a few blue strokes drifting through them
  P.ink(B, (c) => {
    for (const [cx, cy, rx, ry] of clouds.slice(0, 2)) {
      for (let i = 0; i < 6; i++) {
        const x = cx + (r() - 0.5) * rx;
        const y = cy + (r() - 0.5) * ry * 0.9;
        const [fx, fy] = field(x, y);
        const a = Math.atan2(fy, fx);
        const l = H * (0.02 + r() * 0.03);
        taper(c, bowed(x - (Math.cos(a) * l) / 2, y - (Math.sin(a) * l) / 2, l, a, (r() - 0.5) * l * 0.3, 4), sw * (0.25 + r() * 0.3));
      }
    }
  });

  // the wheat: a solid block cut with agitated strokes, worked over in blue
  P.ink(Y, (c) => {
    c.beginPath();
    c.moveTo(-10, H + 10);
    for (let x = -10; x <= W + 10; x += 16) c.lineTo(x, top(x) - H * 0.02);
    c.lineTo(W + 10, H + 10);
    c.fill();
  });
  // ears standing up against the sky
  P.carve(B, (c) => {
    for (let x = 0; x < W; x += H * 0.005 + r() * H * 0.007) {
      const y = top(x) + 1;
      const l = H * (0.006 + r() * 0.018);
      gouge(c, x, y, x + (r() - 0.5) * l * 0.6, y - l, Math.max(0.7, sw * 0.35));
    }
  });
  const yEnd = H * 1.02; // mostly behind the ground, but it shows at the edges and in pits
  const strokes = [];
  for (let y = top(W / 2); y < yEnd; ) {
    const t = clamp((y - top(W / 2)) / (yEnd - top(W / 2)));
    const step = H * (0.0075 + t * 0.018) * (y > H * horizon ? 1.8 : 1);
    y += step;
    for (let x = -10; x < W + 10; x += step * (0.7 + r() * 0.6)) {
      const yy = y + (r() - 0.5) * step;
      if (yy < top(x) + H * 0.004) continue;
      const tt = clamp((yy - top(x)) / (yEnd - top(x)));
      const a = -Math.PI / 2 + 0.9 * Math.sin((x / W) * 23 + (yy / H) * 17) + (r() - 0.5) * 0.9 + (tt < 0.1 ? 1.35 * (r() < 0.5 ? 1 : -1) : 0);
      const len = H * (0.012 + tt * 0.045) * (0.6 + r() * 0.8);
      strokes.push([x, yy, a, len, tt]);
    }
  }
  P.carve(Y, (c) => {
    for (const [x, y, a, len, t] of strokes) {
      if (r() < 0.5) taper(c, bowed(x, y, len, a, len * 0.25 * (r() - 0.5), 4), sw * (0.45 + t * 1.1));
    }
  });
  P.ink(B, (c) => {
    for (const [x, y, a, len, t] of strokes) {
      if (r() < 0.2) {
        const b = a + (r() - 0.5) * 1.2;
        const l = len * 0.7;
        gouge(c, x, y, x + Math.cos(b) * l, y + Math.sin(b) * l, sw * (0.3 + t * 0.7));
      }
    }
  });

  // three paths running off into the wheat: two ruts with grass between and along them
  const paths = [
    [[0.36, 1.05], [0.21, horizon - 0.02], [-0.03, horizon - 0.15], 0.075, 0.014],
    [[0.5, 1.05], [0.495, horizon - 0.1], [0.535, horizon - 0.185], 0.065, 0.005],
    [[0.61, 1.05], [0.78, horizon - 0.02], [1.03, horizon - 0.12], 0.075, 0.016],
  ];
  for (const [[ax, ay], [bx, bY], [ex, ey], w0, w1] of paths) {
    const pt = (t) => {
      const u = 1 - t;
      return [W * (u * u * ax + 2 * u * t * bx + t * t * ex), H * (u * u * ay + 2 * u * t * bY + t * t * ey)];
    };
    const left = [];
    const right = [];
    const mid = [];
    for (let i = 0; i <= 30; i++) {
      const t = i / 30;
      const [x, y] = pt(t);
      const [x2, y2] = pt(Math.min(1, t + 0.01));
      const [x1, y1] = pt(Math.max(0, t - 0.01));
      const l = Math.hypot(x2 - x1, y2 - y1) || 1;
      const tx = (x2 - x1) / l;
      const ty = (y2 - y1) / l;
      const hw = (W * lerp(w0, w1, t ** 0.6)) / 2;
      left.push([x - ty * hw, y + tx * hw]);
      right.push([x + ty * hw, y - tx * hw]);
      mid.push([x, y, hw, tx, ty]);
    }
    // the path is laid flat in wheat ink, its two ruts cut along it in broken lengths
    const shape = [...left, ...right.slice().reverse()];
    P.ink(Y, (c) => {
      polygon(c, shape);
      c.fill();
    });
    P.carve(B, (c) => {
      polygon(c, shape);
      c.fill();
    });
    P.carve(Y, (c) => {
      for (const o of [-0.5, 0.5]) {
        for (let i = 0; i < mid.length - 1; ) {
          const n = 2 + Math.floor(r() * 3);
          const run = mid.slice(i, Math.min(mid.length, i + n + 1));
          if (run.length > 1) {
            const hw = run[run.length >> 1][2];
            taper(c, run.map(([x, y, h, tx, ty]) => [x - ty * h * o, y + tx * h * o]), Math.max(1.2, hw * 0.42));
          }
          i += n;
        }
      }
    });
    // grass along the verges and down the middle
    P.ink(B, (c) => {
      for (let i = 0; i < mid.length; i++) {
        const [x0, y0, hw, tx, ty] = mid[i];
        for (const o of [-1, 0, 1]) {
          for (let k = 0; k < (o ? 3 : 2); k++) {
            const t = (r() - 0.5) * 0.3;
            const x = x0 - ty * hw * (o + t) + tx * hw * (r() - 0.5);
            const y = y0 + tx * hw * (o + t) + ty * hw * (r() - 0.5);
            const l = hw * (o ? 0.35 + r() * 0.6 : 0.2 + r() * 0.3);
            gouge(c, x, y, x + (r() - 0.5) * l, y - l, Math.max(0.7, hw * (o ? 0.1 : 0.07)));
          }
        }
      }
    });
  }

  // the crows: a loose flock low over the wheat, bigger as they come near
  // (a blue crow only reads where the sky has been cut light: in the two clouds)
  const flocks = [[0.16, 7], [0.36, 9], [0.56, 7], [0.8, 7]];
  const crows = [];
  const bird = (x, y, s) => crows.push([x, y, s * (0.75 + r() * 0.5), (r() - 0.5) * 0.4, 0.55 + r() * 0.45]);
  for (const [fx, n] of flocks) {
    for (let i = 0; i < n; i++) {
      const x = W * (fx + (r() - 0.5) * 0.18);
      const d = r();
      bird(x, top(x) + H * (0.008 + d * 0.15), H * (0.018 + d * 0.022));
    }
  }
  for (const [cx, cy, rx, ry] of clouds.slice(0, 2)) {
    for (let i = 0; i < 3; i++) bird(cx + (i - 1 + (r() - 0.5) * 0.4) * rx * 0.3, cy + (r() - 0.5) * ry * 0.5, H * 0.03);
  }
  // a crow is two quick strokes: a V with the wings up, an M as they come down
  const wing = (x, y, s, a, f, side) => {
    const pts = [[0, 0], [side * 0.3, -0.2 - 0.12 * f], [side * 0.65, -0.3 - 0.22 * f], [side * (1 - 0.12 * f), lerp(0.02, -0.66, f)]];
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    return pts.map(([u, v]) => [x + (u * ca - v * sa) * s, y + (u * sa + v * ca) * s]);
  };
  const crow = (c, [x, y, s, a, f], grow) => {
    for (const side of [-1, 1]) {
      taper(c, wing(x, y, s, a, f * (0.8 + 0.4 * ((side + 1) / 2)), side), s * 0.34);
      if (grow) c.stroke();
    }
    c.beginPath();
    c.ellipse(x, y, s * 0.11 + grow, s * 0.08 + grow, a, 0, Math.PI * 2);
    c.fill();
  };
  // a paper halo round each crow: wide against the sky, so it reads darker than the sky
  for (const [b, g] of [[B, halo], [Y, halo * 0.6]]) {
    P.carve(b, (c) => {
      c.lineJoin = 'round';
      for (const k of crows) {
        const gg = b === B && k[1] < top(k[0]) ? g * 1.2 : g;
        c.lineWidth = gg * 2;
        crow(c, k, gg);
      }
    });
  }
  P.ink(B, (c) => {
    for (const k of crows) crow(c, k, 0);
  });
}

// ---- The Sower (1888) ---------------------------------------------------------------------

const SOWER_INKS = [
  ['chrome', '#E8B832'],
  ['violet', '#5A4B9A'],
];

// Facing right, striding, his arm flung out mid-cast.  The far limbs print first.
const SOWER_BACK = [
  { line: [[-0.03, -0.46], [-0.1, -0.26], [-0.19, -0.07]], w: 0.08 },
  { line: [[-0.19, -0.07], [-0.25, -0.015]], w: 0.05 },
  { line: [[-0.05, -0.76], [-0.08, -0.62], [0.05, -0.58]], w: 0.055 },
];
const SOWER_FRONT = [
  { line: [[0.04, -0.46], [0.14, -0.27], [0.18, -0.04]], w: 0.09 },
  { line: [[0.16, -0.025], [0.27, -0.015]], w: 0.055 },
  { poly: [[-0.075, -0.815], [0.075, -0.83], [0.115, -0.72], [0.135, -0.55], [0.12, -0.43], [-0.13, -0.44], [-0.12, -0.6], [-0.1, -0.74]] },
  { disc: [0.13, -0.56, 0.08, 0.095] },
  { line: [[0.01, -0.82], [0.025, -0.85]], w: 0.045 },
  { disc: [0.035, -0.875, 0.05, 0.055] },
  { disc: [0.03, -0.915, 0.115, 0.022] },
  { poly: [[-0.035, -0.92], [-0.025, -0.985], [0.075, -0.99], [0.09, -0.92]] },
  { line: [[0.06, -0.77], [0.19, -0.7], [0.31, -0.615]], w: 0.062 },
  { line: [[0.31, -0.615], [0.37, -0.645]], w: 0.026 },
  { line: [[0.31, -0.615], [0.38, -0.615]], w: 0.026 },
  { line: [[0.31, -0.615], [0.365, -0.582]], w: 0.026 },
];
// Cuts inside the figure: the light along his front, folds, the bag's strap.
const SOWER_CUTS = [
  [[[0.072, -0.43], [0.165, -0.27], [0.2, -0.08]], 0.45],
  [[[0.07, -0.795], [0.19, -0.728], [0.3, -0.648]], 0.4],
  [[[0.065, -0.805], [0.1, -0.72]], 0.4],
  [[[0.18, -0.6], [0.2, -0.54], [0.18, -0.49]], 0.4],
  [[[-0.07, -0.79], [0.04, -0.67], [0.1, -0.62]], 0.55],
  [[[-0.12, -0.455], [0.1, -0.447]], 0.4],
  [[[-0.02, -0.72], [-0.04, -0.56]], 0.3],
  [[[0.07, -0.4], [0.1, -0.32]], 0.3],
  [[[-0.06, -0.4], [-0.09, -0.3]], 0.3],
  [[[0.08, -0.15], [0.1, -0.06]], 0.3],
  [[[-0.02, -0.933], [0.08, -0.935]], 0.3],
];

function theSower(P, W, H, { horizon = 0.6 } = {}) {
  const r = rng(1888 + 6);
  const C = 'chrome';
  const V = 'violet';
  const sw = Math.max(2, H * 0.0055);
  const halo = Math.max(1.8, H * 0.0042);
  const yHz = H * (horizon - 0.29); // top of the wheat
  const yB = yHz + H * 0.075; // the ploughed field starts
  const [sx, sy, sr] = [0.6 * W, yHz - H * 0.005, H * 0.19]; // the sun
  const zone = sr * 2.35; // its rays

  // the sky: chrome cut in long stripes, a burst of rays round the sun
  P.ink(C, (c) => c.fillRect(0, 0, W, yB + 2));
  P.carve(C, (c) => {
    c.save();
    c.beginPath();
    c.rect(0, 0, W, yHz);
    c.arc(sx, sy, zone, 0, Math.PI * 2);
    c.clip('evenodd');
    const stripe = (x, y) => sw * (0.9 + 0.5 * clamp((Math.hypot(x - sx, y - sy) - zone) / (sr * 2))) * (1.1 - 0.3 * (y / yHz));
    rows(c, r, 0, W, H * 0.012, yHz - H * 0.01, H * 0.02, W * 0.14, stripe, { wave: H * 0.003 });
    c.restore();
    c.save();
    c.beginPath();
    c.rect(0, 0, W, yHz - 3);
    c.clip();
    c.lineWidth = sw * 2.2;
    c.beginPath();
    c.arc(sx, sy, sr * 1.08, 0, Math.PI * 2);
    c.stroke();
    c.lineWidth = sw * 0.8;
    c.beginPath();
    c.arc(sx, sy, sr * 1.0, 0, Math.PI * 2);
    c.stroke();
    const n = 72;
    for (let i = 0; i < n; i++) {
      const a = Math.PI + ((i + 0.5) / n) * Math.PI * 2 + (r() - 0.5) * 0.02;
      const long = i % 2 === 0;
      const r0 = sr * (long ? 1.18 : 1.3);
      const r1 = sr * (long ? 2.3 : 1.75) * (0.9 + r() * 0.15);
      const da = (Math.PI / n) * 0.55;
      c.beginPath();
      c.moveTo(sx + Math.cos(a) * r0, sy + Math.sin(a) * r0);
      c.lineTo(sx + Math.cos(a - da) * r1, sy + Math.sin(a - da) * r1);
      c.lineTo(sx + Math.cos(a + da) * r1, sy + Math.sin(a + da) * r1);
      c.closePath();
      c.fill();
    }
    // the disc's own texture: broken rings
    for (const k of [0.3, 0.5, 0.68, 0.84]) {
      c.lineWidth = sw * (0.4 + k * 0.6);
      for (let a = r() * 0.6; a < Math.PI * 2; a += 0.35 + r() * 0.35) {
        c.beginPath();
        c.arc(sx, sy, sr * k, a, a + 0.18 + r() * 0.22);
        c.stroke();
      }
    }
    c.restore();
  });
  // violet stripes darkening the sky away from the sun
  P.ink(V, (c) =>
    rows(c, r, 0, W, H * 0.008, yHz - H * 0.02, H * 0.02, W * 0.1, (x, y) => {
      const d = (Math.hypot(x - sx, (y - sy) * 1.4) - zone * 1.1) / (sr * 2.5);
      return d > 0 ? sw * clamp(d) * 1.1 : 0;
    }),
  );

  // the wheat band at the horizon: chrome with violet stalks, a paper cut along its top
  P.carve(C, (c) => {
    c.lineWidth = sw * 0.9;
    c.beginPath();
    for (let x = -10; x <= W + 10; x += 12) c.lineTo(x, yHz - 3 + Math.sin(x * 0.05) * 1.5);
    c.stroke();
  });
  P.ink(V, (c) => {
    for (let x = -4; x < W + 4; x += H * 0.004 + r() * H * 0.005) {
      const y0 = yHz + H * (0.006 + r() * 0.03);
      const l = H * (0.015 + r() * 0.03);
      gouge(c, x, y0, x + (r() - 0.5) * H * 0.008, y0 + l, Math.max(0.7, sw * 0.34));
    }
    for (let x = -4; x < W + 4; x += H * 0.007 + r() * H * 0.009) {
      const y0 = yHz + H * (0.002 + r() * 0.006);
      gouge(c, x, y0, x + (r() - 0.5) * 3, y0 - H * (0.008 + r() * 0.008), Math.max(0.7, sw * 0.4));
    }
  });

  // the ploughed field: violet, its furrows running away toward the sun
  P.ink(V, (c) => {
    c.beginPath();
    c.moveTo(-10, H + 10);
    for (let x = -10; x <= W + 10; x += 6) c.lineTo(x, yB - (r() < 0.3 ? H * 0.006 * r() : 0));
    c.lineTo(W + 10, H + 10);
    c.fill();
  });
  const [vx, vy] = [0.62 * W, yHz];
  const yEnd = H * 1.02;
  const dashes = [];
  for (let k = -150; k <= 150; k++) {
    const xb = vx + Math.sign(k) * (Math.abs(k) * W * 0.03) ** 1.08 + (r() - 0.5) * W * 0.012;
    const l = Math.hypot(xb - vx, H - vy);
    const [ux, uy] = [(xb - vx) / l, (H - vy) / l];
    let s = (yB + H * 0.004 - vy) / uy + r() * H * 0.03;
    for (;;) {
      const y = vy + uy * s;
      if (y > yEnd) break;
      const d = (y - vy) / (H - vy);
      const s1 = s + H * (0.01 + d * 0.09) * (0.5 + r());
      const [x0, x1] = [vx + ux * s, vx + ux * s1];
      if (Math.max(x0, x1) > -20 && Math.min(x0, x1) < W + 20) dashes.push([x0, y, x1, vy + uy * s1, d]);
      s = s1 + H * (0.004 + d * 0.03) * (0.4 + r());
    }
  }
  P.carve(V, (c) => {
    for (const [x0, y0, x1, y1, d] of dashes) gouge(c, x0, y0, x1, y1, sw * (0.2 + d * 2.2) * (0.6 + r() * 0.7));
  });
  P.ink(C, (c) => {
    for (const [x0, y0, x1, y1, d] of dashes) if (r() < 0.45) gouge(c, x0, y0, x1, y1, sw * (0.2 + d * 2.2) + 1.5);
  });
  // clods: short diagonal strokes across the furrows, some catching the light
  const clods = [];
  for (let i = 0; i < 700; i++) {
    const y = lerp(yB + H * 0.008, yEnd, r() ** 0.9);
    const d = (y - vy) / (H - vy);
    const x = r() * W;
    const l = H * (0.004 + d * 0.035) * (0.6 + r() * 0.8);
    clods.push([x, y, x + l, y - l * (0.35 + r() * 0.3), sw * (0.15 + d * 0.9)]);
  }
  P.carve(V, (c) => {
    for (const [x0, y0, x1, y1, w] of clods) gouge(c, x0, y0, x1, y1, w);
  });
  P.ink(C, (c) => {
    for (const [x0, y0, x1, y1, w] of clods) if (r() < 0.3) gouge(c, x0, y0, x1, y1, w + 1.5);
  });

  // the sower
  const fx = 0.36 * W;
  const fy = H * (horizon - 0.022);
  const fs = H * 0.3;
  const opt = { lean: 0.08 };
  const T = placer(fx, fy, fs, opt);
  for (const b of [V, C]) P.carve(b, (c) => figure(c, [...SOWER_BACK, ...SOWER_FRONT], fx, fy, fs, { ...opt, grow: halo }));
  P.ink(V, (c) => figure(c, SOWER_BACK, fx, fy, fs, opt));
  P.carve(V, (c) => figure(c, SOWER_FRONT, fx, fy, fs, { ...opt, grow: Math.max(1.2, halo * 0.45) }));
  P.ink(V, (c) => figure(c, SOWER_FRONT, fx, fy, fs, opt));
  P.carve(V, (c) => {
    c.lineCap = 'round';
    c.lineJoin = 'round';
    for (const [pts, w] of SOWER_CUTS) {
      c.lineWidth = sw * w;
      trace(c, pts.map(T));
      c.stroke();
    }
  });
  // the seed, flung out in an arc ahead of him
  const hand = T([0.37, -0.615]);
  const grains = [];
  for (let i = 0; i < 80; i++) {
    const t = 0.05 + r() ** 0.7 * 0.95;
    const spread = (r() - 0.5) * t;
    const x = hand[0] + fs * (0.04 + t * 0.48 - spread * 0.12);
    const y = hand[1] + fs * (-0.08 * Math.sin(Math.PI * t) + t * t * 0.42 + spread * 0.42);
    const l = fs * (0.022 + r() * 0.022) * (1 - t * 0.3);
    const a = Math.atan2(0.84 * t - 0.08 * Math.PI * Math.cos(Math.PI * t), 0.48) + (r() - 0.5) * 0.8;
    grains.push([x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, Math.max(1.6, fs * 0.017 * (1 - t * 0.3))]);
  }
  for (const b of [V, C]) {
    P.carve(b, (c) => {
      for (const [x0, y0, x1, y1, w] of grains) gouge(c, x0, y0, x1, y1, w + halo * 1.4);
    });
  }
  P.ink(C, (c) => {
    for (const [x0, y0, x1, y1, w] of grains) gouge(c, x0, y0, x1, y1, w);
  });
}

export const VAN_GOGH_DAY = {
  'langlois-bridge': {
    title: 'The Langlois Bridge at Arles',
    artist: 'Vincent van Gogh',
    year: 1888,
    note: 'Painted at Arles in 1888: the Langlois drawbridge over a canal, with women washing linen at the water.',
    inks: LANGLOIS_INKS,
    draw: langloisBridge,
  },
  'wheatfield-crows': {
    title: 'Wheatfield with Crows',
    artist: 'Vincent van Gogh',
    year: 1890,
    note: 'Painted at Auvers-sur-Oise in July 1890: a wheat field under a stormy sky, cut by paths and crossed by crows.',
    inks: WHEATFIELD_INKS,
    draw: wheatfieldCrows,
  },
  'the-sower': {
    title: 'The Sower',
    artist: 'Vincent van Gogh',
    year: 1888,
    note: 'Painted at Arles in June 1888: a sower striding across a ploughed field under an enormous sun.',
    inks: SOWER_INKS,
    draw: theSower,
  },
};
