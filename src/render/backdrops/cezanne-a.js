// Room III backdrops (A): Paul Cézanne (1839-1906), four Provençal landscapes of the
// 1880s and 90s, all in the public domain.  See vangogh.js for the conventions.
//
// Cézanne built his landscapes from planes, and each plane from patches of short parallel
// strokes all slanting the same way (his "constructive stroke"), the slant changing from
// plane to plane.  Cut in wood that becomes: every plane is cut clear of what lies behind
// it, inked in one of the two colours (or left paper), then worked over in patches of
// parallel cuts (paper showing through) or parallel strokes of the other ink.  The first
// ink is always a mid-dark blue or blue-green and the second a warm ochre printed over
// it, so an ochre stroke over blue reads green, as his greens do.  A blue shape that must
// sit in front of the ochre is "knocked out": inked on the blue block and carved from the
// ochre one.  Nothing is red (the player's ink is the only red) and nothing is near-black.

import { polygon, rng } from '../print.js';

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2;

// ---- shared tools ---------------------------------------------------------------------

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

function strokePts(c, pts) {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.stroke();
}

// The mark-making tools below fill their marks in small batches: the canvas fills a few
// thousand small shapes much faster in batches of a few dozen than as one path.
const BATCH = 32;

// Wedge cuts [x0, y0, x1, y1, w]: a gouge pushed in at (x0, y0) and lifted at (x1, y1),
// pointed where it starts and broad and round where it ends, like a short brush stroke.
// (Built of curves, which the canvas fills much faster than straight-sided shapes.)
function wedges(c, list) {
  for (let i = 0; i < list.length; i++) {
    if (i % BATCH === 0) c.beginPath();
    const [x0, y0, x1, y1, w] = list[i];
    const len = Math.hypot(x1 - x0, y1 - y0) || 1;
    const ux = (x1 - x0) / len;
    const uy = (y1 - y0) / len;
    const nx = -uy * w;
    const ny = ux * w;
    const mx = x0 + (x1 - x0) * 0.6;
    const my = y0 + (y1 - y0) * 0.6;
    c.moveTo(x0, y0);
    c.quadraticCurveTo(mx + nx * 0.7, my + ny * 0.7, x1 + nx * 0.45, y1 + ny * 0.45);
    c.quadraticCurveTo(x1 + ux * w * 0.7, y1 + uy * w * 0.7, x1 - nx * 0.45, y1 - ny * 0.45);
    c.quadraticCurveTo(mx - nx * 0.7, my - ny * 0.7, x0, y0);
    if (i % BATCH === BATCH - 1 || i === list.length - 1) c.fill();
  }
}

// Tapered strokes [pts, w]: widest in the middle, pointed at both ends.
function tapers(c, list) {
  for (const [pts, w] of list) {
    const n = pts.length;
    if (n < 2) continue;
    const L = [];
    const R = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(n - 1, i + 1)];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1;
      const hw = (w / 2) * Math.sin(Math.PI * (i / (n - 1))) ** 0.5;
      L.push([pts[i][0] - (dy / len) * hw, pts[i][1] + (dx / len) * hw]);
      R.push([pts[i][0] + (dy / len) * hw, pts[i][1] - (dx / len) * hw]);
    }
    c.beginPath();
    c.moveTo(L[0][0], L[0][1]);
    for (const p of L) c.lineTo(p[0], p[1]);
    for (let i = n - 1; i >= 0; i--) c.lineTo(R[i][0], R[i][1]);
    c.closePath();
    c.fill();
  }
}

// Corner-cutting (Chaikin) for a closed outline.
function smooth(pts, k = 2) {
  let p = pts;
  for (let j = 0; j < k; j++) {
    const q = [];
    for (let i = 0; i < p.length; i++) {
      const [ax, ay] = p[i];
      const [bx, by] = p[(i + 1) % p.length];
      q.push([ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25], [ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75]);
    }
    p = q;
  }
  return p;
}

// A rounded, lumpy outline round (x, y): a crown of foliage or a bush.
function blob(r, x, y, rx, ry, n = 12, rough = 1) {
  const ph = [r() * TAU, r() * TAU];
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const k = 1 + rough * (0.13 * Math.sin(2 * a + ph[0]) + 0.09 * Math.sin(3 * a + ph[1]) + (r() - 0.5) * 0.16);
    pts.push([x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k * (a < Math.PI ? 0.8 : 1)]);
  }
  return smooth(pts, 2);
}

// Is (x, y) inside the closed outline?
function inside(outline, x, y) {
  let k = false;
  const n = outline.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const a = outline[i];
    const b = outline[j];
    const ay = a[1];
    const by = b[1];
    if (ay > y !== by > y && x < ((b[0] - a[0]) * (y - ay)) / (by - ay) + a[0]) k = !k;
  }
  return k;
}

function bounds(pts) {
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
}

// The constructive stroke: patches of short parallel strokes laid on a staggered grid over
// a region, as gouge marks.  Each patch is `size` across, its strokes `gap` apart and `w`
// half-wide, slanting at `angle` (radians, or a function of x, y) give or take `jit`.
// dens(x, y) (or a number) is the chance of a patch; keep(x, y) where one may sit.  With
// `poly`, only strokes lying wholly inside that outline are kept.
function patches(r, [x0, y0, x1, y1], { size, gap, w, angle, jit = 0.18, dens = 1, keep = null, len = 1, poly = null }) {
  const out = [];
  const k = Math.max(2, Math.round(size / gap));
  for (let row = 0, y = y0 - size * 0.3; y < y1 + size * 0.5; row++, y += size * 0.78) {
    for (let x = x0 - size * (0.3 + (row % 2) * 0.5); x < x1 + size * 0.5; x += size * 0.92) {
      const px = x + (r() - 0.5) * size * 0.5;
      const py = y + (r() - 0.5) * size * 0.35;
      const d = typeof dens === 'function' ? dens(px, py) : dens;
      const roll = r();
      const a = (typeof angle === 'function' ? angle(px, py) : angle) + (r() - 0.5) * 2 * jit;
      const L = size * len * (0.75 + r() * 0.4);
      if (roll > d || (keep && !keep(px, py))) continue;
      const ux = Math.cos(a);
      const uy = Math.sin(a);
      for (let i = 0; i < k; i++) {
        if (r() < 0.12) continue;
        const o = (i - (k - 1) / 2) * gap + (r() - 0.5) * gap * 0.25;
        const l = L * (0.65 + r() * 0.4);
        const s = (r() - 0.5) * L * 0.2;
        const cx = px - uy * o + ux * s;
        const cy = py + ux * o + uy * s;
        const m = [cx - (ux * l) / 2, cy - (uy * l) / 2, cx + (ux * l) / 2, cy + (uy * l) / 2, w * (0.7 + r() * 0.55)];
        if (!poly || (inside(poly, m[0], m[1]) && inside(poly, m[2], m[3]))) out.push(m);
      }
    }
  }
  return out;
}

// A plane of the picture, printed over whatever lies behind it.  The ochre block prints
// over the blue one, so an ochre plane needs nothing cleared behind it; a blue plane
// clears the ochre, and a paper one (base null) both blocks.  `halo` cuts a paper line
// round it.  Then it is worked over: marks is a list of [ink, wedge cuts], where ink is
// D, Y or 'paper' (cut from both blocks, so no blue left under an ochre plane shows
// through).  A blue mark on an ochre plane is knocked out of the ochre.  Keep the marks
// inside the plane with patches' `poly` (clipping to it costs far more on large planes).
function plane(P, D, Y, pts, base, marks = [], { halo = 0, clear = true } = {}) {
  if (clear && base !== Y) P.carve(Y, (c) => fillPts(c, pts));
  if (clear && !base) P.carve(D, (c) => fillPts(c, pts));
  if (halo) {
    for (const b of [D, Y]) {
      P.carve(b, (c) => {
        c.lineJoin = 'round';
        c.lineWidth = halo * 2;
        polygon(c, pts);
        c.stroke();
      });
    }
  }
  if (base) P.ink(base, (c) => fillPts(c, pts));
  for (const [ink, list] of marks) {
    if (!list.length) continue;
    const fn = (c) => wedges(c, list);
    if (ink === 'paper') {
      if (base) P.carve(base, fn);
      if (base === Y) P.carve(D, fn);
    } else if (ink === D && base === Y) knock(P, D, Y, fn);
    else P.ink(ink, fn);
  }
}

// Cézanne's contour: a blue line along an edge, drawn again and broken, as tapered runs.
// Returns [pts, w] strokes for tapers(); pts is an open polyline.
function contour(r, pts, w, { brk = 0.2, step = 14 } = {}) {
  // resample to roughly `step` apart
  const dense = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / step));
    for (let j = 0; j < n; j++) dense.push([lerp(ax, bx, j / n), lerp(ay, by, j / n)]);
  }
  dense.push(pts[pts.length - 1]);
  const out = [];
  let run = [];
  for (const p of dense) {
    if (run.length > 2 && r() < brk) {
      out.push([run, w * (0.6 + r() * 0.7)]);
      run = [];
      continue;
    }
    run.push([p[0] + (r() - 0.5) * w * 0.4, p[1] + (r() - 0.5) * w * 0.4]);
  }
  if (run.length > 1) out.push([run, w * (0.6 + r() * 0.7)]);
  return out;
}

// ---- Gardanne, 1885-86 ---------------------------------------------------------------------

// A cubic house in oblique view.  dx, dy: how its depth recedes (dx < 0 shows the left
// side).  kind: 'ridge' (a low roof sloping up from the front eave), 'gable' (a gable over
// the front, the roof slope showing over the side), 'flat' (a terrace) or 'tower' (a
// pyramid cap).  Returns its faces as outlines.
function houseFaces(x, yb, w, h, dx, dy, roofH, kind) {
  const yt = yb - h;
  const f = { front: [[x, yb], [x, yt], [x + w, yt], [x + w, yb]] };
  const sx = dx > 0 ? x + w : x;
  f.side = [[sx, yb], [sx, yt], [sx + dx, yt + dy], [sx + dx, yb + dy]];
  const e = Math.abs(dx) * 0.12 + w * 0.04;
  const s = Math.sign(dx);
  if (kind === 'ridge') {
    f.roof = [[x - e, yt], [x + w + e, yt], [x + w + e * 0.5 + dx / 2, yt + dy / 2 - roofH], [x - e * 0.5 + dx / 2, yt + dy / 2 - roofH]];
    f.gable = [[sx, yt], [sx + dx, yt + dy], [sx + dx / 2, yt + dy / 2 - roofH]];
  } else if (kind === 'gable') {
    f.gable = [[x, yt], [x + w, yt], [x + w / 2, yt - roofH]];
    const ax = sx + s * e * 0.6;
    f.roof = [[x + w / 2, yt - roofH], [ax, yt + e * 0.25], [ax + dx, yt + dy + e * 0.25], [x + w / 2 + dx, yt + dy - roofH]];
  } else if (kind === 'flat') {
    f.top = [[x, yt], [x + w, yt], [x + w + dx, yt + dy], [x + dx, yt + dy]];
  } else {
    const apex = [x + w / 2 + dx / 2, yt + dy / 2 - roofH];
    f.roof = [[x - e, yt], [x + w + e, yt], apex];
    f.gable = [[sx + s * e, yt], [sx + dx + s * e * 0.5, yt + dy], apex];
  }
  return f;
}

// Smooth noise: a few crossed waves, about -1 to 1, with features `scale` across.
function waves(r, scale) {
  const list = [];
  for (let i = 0; i < 4; i++) {
    const a = r() * TAU;
    const k = (TAU / scale) * (0.6 + r() * 0.8);
    list.push([Math.cos(a) * k, Math.sin(a) * k, r() * TAU]);
  }
  return (x, y) => list.reduce((s, [kx, ky, ph]) => s + Math.sin(kx * x + ky * y + ph), 0) / 2.2;
}

// A face in one of seven tones, light to dark: 'lit' (paper worked in ochre), 'warm'
// (ochre cut with paper), 'ochre' (ochre, a little cut and a little worked in blue), 'dusk'
// (ochre worked in blue), 'green' (blue worked thickly in ochre), 'shade' (blue cut with
// paper) and 'deep' (blue worked in ochre).
function face(P, D, Y, r, pts, tone, angle, u, dens = 0.6, { scale = 1, halo = 0 } = {}) {
  const bb = bounds(pts);
  const o = { size: 18 * u * scale, gap: 6 * u * scale, w: 1.9 * u * scale, len: 0.85, angle, jit: 0.12, dens, poly: pts };
  const q = { halo };
  if (tone === 'lit') plane(P, D, Y, pts, null, [[Y, patches(r, bb, { ...o, dens: dens * 0.8 })]], q);
  else if (tone === 'warm') plane(P, D, Y, pts, Y, [['paper', patches(r, bb, o)]], q);
  else if (tone === 'ochre') plane(P, D, Y, pts, Y, [['paper', patches(r, bb, { ...o, dens: dens * 0.45 })], [D, patches(r, bb, { ...o, dens: dens * 0.25 })]], q);
  else if (tone === 'dusk') plane(P, D, Y, pts, Y, [[D, patches(r, bb, { ...o, w: o.w * 1.3, dens: Math.min(1, dens * 1.2) })]], q);
  else if (tone === 'shade') plane(P, D, Y, pts, D, [['paper', patches(r, bb, o)]], q);
  else if (tone === 'green') plane(P, D, Y, pts, D, [[Y, patches(r, bb, { ...o, dens: 0.9 })]], q);
  else plane(P, D, Y, pts, D, [[Y, patches(r, bb, o)]], q);
}

function gardanne(P, W, H, { horizon = 0.62 } = {}) {
  const D = 'viridian';
  const Y = 'ochre';
  const hz = H * horizon;
  const u = H / 828; // sizes are tuned at 828 high
  const sw = Math.max(1.2, 2.4 * u);
  const halo = Math.max(1, 1.5 * u);

  // the hill: a heap rising to the crest, a shoulder off to the right
  const cx = 0.46 * W;
  const crest = Math.max(hz * 0.29, H * 0.16);
  const hill = (x) => {
    const t = (x - cx) / W;
    const left = crest + (hz * 0.92 - crest) * clamp(-t / 0.42) ** 1.15;
    const right = crest + (hz * 0.9 - crest) * clamp(t / 0.5) ** 1.05 - hz * 0.11 * Math.exp(-(((t - 0.25) / 0.1) ** 2));
    return (t < 0 ? left : right) + H * 0.005 * Math.sin(x * 0.013);
  };
  // the foot of the town, where the trees and fields begin
  const foot = (x) => Math.max(hill(x), hz * 0.84 + H * 0.012 * Math.sin(x * 0.006 + 1));
  const hillPts = [];
  for (let x = -20; x <= W + 20; x += 8) hillPts.push([x, hill(x)]);
  const footPts = [];
  for (let x = W + 20; x >= -20; x -= 16) footPts.push([x, foot(x) + H * 0.04]);

  // the town: rows of houses stacked up the hill (laid out first, printed far rows first)
  const rt = rng(1885);
  const houses = [];
  for (let row = 0, yb = crest + H * 0.1; yb < hz * 0.9; row++) {
    const near = clamp((yb - crest) / (hz - crest));
    const half = (0.05 + 0.3 * near ** 0.8) * W;
    const xL = cx - half * 1.1 + Math.sin(row * 1.3) * W * 0.015;
    const xR = cx + half * (0.9 + near * 0.5);
    for (let x = xL + rt() * 20 * u; x < xR; ) {
      const s = (0.8 + near * 0.6) * u;
      const w = (40 + rt() * 44) * s;
      const h = (30 + rt() * 26) * s * (rt() < 0.15 ? 1.5 : 1);
      const edge = Math.min(x - xL, xR - x) / (xR - xL);
      const yy = yb + (rt() - 0.5) * 10 * s;
      const side = x + w / 2 < cx - W * 0.02 ? -1 : 1;
      const d = (15 + rt() * 17) * s;
      const roll = rt();
      const kind = roll < 0.55 ? 'ridge' : roll < 0.8 ? 'gable' : 'flat';
      const tone = rt();
      const roofH = (6 + rt() * 6) * s;
      const win = rt();
      if (yy - h * 0.35 > hill(x + w / 2) && rt() < 0.3 + edge * 4) houses.push({ x, yb: yy, w, h, dx: side * d, dy: -d * 0.42, roofH, kind, tone, win });
      x += w * (0.8 + rt() * 0.45) + (rt() < 0.12 ? 34 * s : 0);
    }
    yb += H * (0.04 + near * 0.03) * (0.85 + rt() * 0.3);
  }
  // the church on the crest: a nave and a square bell tower
  const tw = 44 * u;
  const tb = crest + H * 0.045;
  const church = [
    { x: cx - 64 * u, yb: tb + 12 * u, w: 104 * u, h: 50 * u, dx: 26 * u, dy: -11 * u, roofH: 12 * u, kind: 'ridge', tone: 0.5, win: 1, nave: true },
    { x: cx - tw * 0.35, yb: tb + 8 * u, w: tw, h: tb + 8 * u - H * 0.125, dx: 17 * u, dy: -7 * u, roofH: 24 * u, kind: 'tower', tone: 0.5, win: 1, tower: true },
  ];
  const covered = (x, y) => houses.some((hs) => x > hs.x && x < hs.x + hs.w && y > hs.yb - hs.h && y < hs.yb);

  // the sky: blue, cut in blocks of short strokes that open it up toward the hill, where
  // the paper shows nearly clear round the town
  const rs = rng(1886);
  const nz = waves(rs, W * 0.2);
  const tilt = waves(rs, W * 0.5);
  const sky = [[-20, -20], [W + 20, -20], ...hillPts.slice().reverse()];
  const skyAngle = (x, y) => -0.8 + 0.42 * clamp(Math.round(tilt(x, y) * 1.3), -1, 1);
  const open = (x, y) => clamp(y / hill(x)) ** 2.5; // 1 down at the hill (the sky ends there)
  plane(P, D, Y, sky, D, [
    ['paper', patches(rs, [0, 0, W, hz * 0.95], {
      size: 46 * u, gap: 11 * u, w: 4.8 * u, jit: 0.06, len: 0.8,
      angle: skyAngle,
      dens: (x, y) => (y < hill(x) ? clamp(0.6 + 0.35 * nz(x, y) + open(x, y)) : 0),
    })],
    // round the town the cuts run together and the sky opens up to the paper
    ['paper', patches(rs, [0, hz * 0.1, W, hz * 0.95], {
      size: 42 * u, gap: 11.5 * u, w: 5.4 * u, jit: 0.04, len: 0.9,
      angle: skyAngle,
      dens: (x, y) => (y < hill(x) ? clamp(1.6 * open(x, y) - 0.25 + 0.2 * nz(x, y)) : 0),
    })],
  ], { clear: false });

  // the hillside, between the houses: ochre worked in blue strokes that follow its slopes
  const rh = rng(1887);
  const hillPoly = [...hillPts, ...footPts];
  plane(P, D, Y, hillPoly, Y, [
    [D, patches(rh, [0, crest - 10, W, hz], { size: 34 * u, gap: 7.5 * u, w: 2 * u, angle: (x) => (x < cx ? -0.6 : 0.55), dens: 0.5, keep: (x, y) => !covered(x, y), poly: hillPoly })],
  ]);
  knock(P, D, Y, (c) => tapers(c, contour(rng(7), hillPts.filter(([x]) => x > 0.04 * W && x < 0.98 * W), sw * 1.2, { brk: 0.08 })));

  // the houses, each cleared with a paper line round it, then face by face
  const rf = rng(1888);
  for (const hs of [...church, ...houses]) {
    const F = houseFaces(hs.x, hs.yb, hs.w, hs.h, hs.dx, hs.dy, hs.roofH, hs.kind);
    const all = [F.front, F.side, F.roof, F.gable, F.top].filter(Boolean);
    for (const b of [D, Y]) {
      P.carve(b, (c) => {
        c.lineJoin = 'round';
        c.lineWidth = halo * 2;
        for (const f of all) {
          polygon(c, f);
          c.stroke();
        }
      });
    }
    // light from the left: a right-hand side is in shade, a left-hand one lit
    const right = hs.dx > 0;
    const t = hs.tone;
    const frontTone = right ? (t < 0.6 ? 'lit' : t < 0.85 ? 'warm' : 'dusk') : t < 0.35 ? 'warm' : t < 0.75 ? 'dusk' : 'shade';
    const sideTone = right ? (t < 0.75 ? 'shade' : 'deep') : t < 0.6 ? 'lit' : 'warm';
    const fq = { scale: 1.2 };
    face(P, D, Y, rf, F.front, frontTone, -1.45 + (t - 0.5) * 0.4, u, 0.6, fq);
    face(P, D, Y, rf, F.side, sideTone, right ? 1.05 : -1.05, u, 0.6, fq);
    if (F.gable) face(P, D, Y, rf, F.gable, hs.kind === 'gable' ? frontTone : sideTone, -1.45, u, 0.6, fq);
    if (F.top) face(P, D, Y, rf, F.top, 'lit', -0.2, u, 0.4, fq);
    if (F.roof) face(P, D, Y, rf, F.roof, hs.kind === 'tower' || t > 0.15 ? 'warm' : 'dusk', hs.kind === 'gable' ? Math.atan2(hs.dy, hs.dx) : -0.2, u, 0.5, fq);
    // the shadow under the eaves, windows, the belfry
    const [fx0, fy0, fx1, fy1] = bounds(F.front);
    const fw = fx1 - fx0;
    const fh = fy1 - fy0;
    const cuts = [];
    if (hs.tower) {
      cuts.push([fx0 + fw * 0.3, fy0 + fh * 0.07, fw * 0.4, fh * 0.13]);
      cuts.push([fx0 + fw * 0.4, fy0 + fh * 0.42, fw * 0.2, fh * 0.08]);
    } else if (hs.nave) {
      for (let i = 0; i < 4; i++) cuts.push([fx0 + fw * (0.12 + i * 0.22), fy0 + fh * 0.3, fw * 0.07, fh * 0.32]);
    } else if (hs.win > 0.25) {
      const n = fw > 55 * u && hs.win > 0.55 ? 2 : 1;
      const slit = hs.win > 0.85;
      for (let i = 0; i < n; i++) {
        const wx = fx0 + fw * (n === 1 ? 0.3 + hs.win * 0.25 : 0.2 + i * 0.42);
        cuts.push([wx, fy0 + fh * (slit ? 0.25 : 0.3), fw * (slit ? 0.07 : 0.15), fh * (slit ? 0.45 : 0.22)]);
      }
    }
    knock(P, D, Y, (c) => {
      for (const [x, y, w, h] of cuts) c.fillRect(x, y, w, h);
      if (hs.kind !== 'flat') {
        c.lineWidth = sw;
        strokePts(c, [[fx0, fy0 + sw * 0.5], [fx1, fy0 + sw * 0.5]]);
      }
    });
  }

  // the fields below the town: terraces following the slope, each broken into planes by
  // slanting cuts, each plane worked its own way
  const rl = rng(1889);
  {
    const N = 5;
    const lines = [];
    for (let k = 0; k <= N; k++) {
      const tl = (rl() - 0.5) * H * 0.04;
      const ph = rl() * TAU;
      lines.push((x) => lerp(foot(x) + H * 0.012, H + 30, (k / N) ** 1.5) + (k && k < N ? tl * (x / W - 0.5) + H * 0.006 * Math.sin(x * 0.005 + ph) : 0));
    }
    const tones = ['olive', 'ochre', 'pale', 'olive', 'ochre', 'green', 'ochre'];
    for (let k = 0; k < N; k++) {
      let prev = -1;
      let sb = 0;
      for (let x = -W * 0.05 - rl() * W * 0.1; x < W * 1.05; ) {
        const w = W * (0.12 + rl() * 0.2) * (1 + k * 0.3);
        const sa = sb;
        sb = (rl() - 0.5) * W * 0.05;
        const pts = [];
        const xa = x;
        const xb = x + w;
        for (let t = 0; t <= 1.001; t += 0.125) pts.push([lerp(xa, xb, t), lines[k](lerp(xa, xb, t))]);
        for (let t = 1; t >= -0.001; t -= 0.125) {
          const xx = lerp(xa + sa, xb + sb, t);
          pts.push([xx, lines[k + 1](xx)]);
        }
        let tone;
        do tone = Math.floor(rl() * tones.length);
        while (tones[tone] === tones[prev]);
        prev = tone;
        const bb = bounds(pts);
        const o = { poly: pts, size: (34 + k * 8) * u, gap: (8 + k * 2) * u, w: (2.6 + k * 0.4) * u, len: 0.85, angle: [0.05, -0.45, 0.4, -0.2][Math.floor(rl() * 4)], jit: 0.08, dens: 0.75 - k * 0.1 };
        const kind = k > 0 && tones[tone] === 'green' ? 'olive' : k > 2 && tones[tone] === 'pale' ? 'ochre' : tones[tone];
        if (kind === 'olive') plane(P, D, Y, pts, Y, [[D, patches(rl, bb, o)]], { halo });
        else if (kind === 'ochre') plane(P, D, Y, pts, Y, [['paper', patches(rl, bb, o)]], { halo });
        else if (kind === 'pale') plane(P, D, Y, pts, null, [[Y, patches(rl, bb, { ...o, dens: 0.95 })]], { halo });
        else plane(P, D, Y, pts, D, [[Y, patches(rl, bb, { ...o, dens: 0.8 })], ['paper', patches(rl, bb, { ...o, dens: 0.3 })]], { halo });
        x = xb;
      }
    }
  }

  // trees at the foot of the town: crowns built of a few masses, each hatched its own way,
  // in clumps along the foot of the slope
  const rr = rng(1890);
  const trees = [];
  for (let x = -30 * u; x < W + 30 * u; ) {
    const s = (0.8 + rr() * 0.7) * u;
    const rx = (26 + rr() * 24) * s;
    const ry = (30 + rr() * 28) * s;
    const y = foot(x) - ry * (0.25 + rr() * 0.45);
    if (rr() < 0.86) trees.push([x, y, rx, ry, rr()]);
    x += rx * (rr() < 0.2 ? 2.4 + rr() * 2 : 0.8 + rr() * 0.6);
  }
  trees.sort((a, b) => a[1] + a[3] - (b[1] + b[3]));
  for (const [x, y, rx, ry, k] of trees) {
    const trunk = [[x - rx * 0.06, y], [x + rx * 0.06, y], [x + rx * 0.09, foot(x) + H * 0.02], [x - rx * 0.09, foot(x) + H * 0.02]];
    plane(P, D, Y, trunk, D, [], { halo });
    const masses = [[x, y, rx, ry * 0.72]];
    const n = Math.floor(k * 2.6);
    for (let i = 0; i < n; i++) masses.push([x + (rr() - 0.5) * rx * 1.1, y - ry * (0.12 + rr() * 0.38), rx * (0.5 + rr() * 0.25), ry * (0.42 + rr() * 0.2)]);
    masses.sort((a, b) => a[1] - b[1]);
    const light = 0.45 + k * 0.45; // how much ochre is worked into the blue
    for (const [mx, my, mrx, mry] of masses) {
      const crown = blob(rr, mx, my, mrx, mry, 10, 1.1);
      const bb = bounds(crown);
      const a = -0.5 - rr() * 0.8;
      plane(P, D, Y, crown, D, [
        [Y, patches(rr, bb, { poly: crown, size: 20 * u, gap: 6.5 * u, w: 2.4 * u, len: 0.85, angle: a, dens: light, keep: (px, py) => py > my - mry * 0.3 || px > mx })],
        ['paper', patches(rr, bb, { poly: crown, size: 16 * u, gap: 6 * u, w: 1.8 * u, len: 0.85, angle: a + 0.35, dens: 0.75, keep: (px, py) => px < mx + mrx * 0.15 && py < my - mry * 0.1 })],
      ], { halo });
    }
  }
}

// ---- Bibémus Quarry, c. 1895 ------------------------------------------------------------------

// Points along a cubic Bezier.
function bez(p0, p1, p2, p3, n = 16) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const v = 1 - t;
    out.push([
      v * v * v * p0[0] + 3 * v * v * t * p1[0] + 3 * v * t * t * p2[0] + t * t * t * p3[0],
      v * v * v * p0[1] + 3 * v * v * t * p1[1] + 3 * v * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return out;
}

// A band of half-width hw(t) along a polyline, as a closed outline.
function ribbon(pts, hw) {
  const n = pts.length;
  const L = [];
  const R = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    const w = hw(i / (n - 1));
    L.push([pts[i][0] - (dy / len) * w, pts[i][1] + (dx / len) * w]);
    R.push([pts[i][0] + (dy / len) * w, pts[i][1] - (dx / len) * w]);
  }
  return [...L, ...R.reverse()];
}

// A point in the quad q = [bottom-left, top-left, top-right, bottom-right]; s runs across
// (0 at the left) and t up (0 at the bottom).
function bilerp(q, s, t) {
  const [bl, tl, tr, br] = q;
  const bx = lerp(bl[0], br[0], s);
  const by = lerp(bl[1], br[1], s);
  return [lerp(bx, lerp(tl[0], tr[0], s), t), lerp(by, lerp(tl[1], tr[1], s), t)];
}

// Split a face (a quad as for bilerp) into facets: courses of stone, each broken by
// slanting joints.  Returns outlines.
function facets(r, q, rows, cols) {
  const out = [];
  const ts = [0];
  for (let j = 1; j < rows; j++) ts.push((j + (r() - 0.5) * 0.6) / rows);
  ts.push(1);
  for (let j = 0; j < rows; j++) {
    const n = Math.max(1, Math.round(cols * (0.6 + r() * 0.8)));
    let sb0 = 0;
    let st0 = 0;
    for (let i = 1; i <= n; i++) {
      const sb = i === n ? 1 : (i + (r() - 0.5) * 0.7) / n;
      const st = i === n ? 1 : clamp(sb + (r() - 0.5) * 0.2, 0.02, 0.98);
      const pts = [];
      for (let k = 0; k <= 4; k++) pts.push(bilerp(q, lerp(sb0, st0, k / 4), lerp(ts[j], ts[j + 1], k / 4)));
      for (let k = 4; k >= 0; k--) pts.push(bilerp(q, lerp(sb, st, k / 4), lerp(ts[j], ts[j + 1], k / 4)));
      out.push(pts);
      sb0 = sb;
      st0 = st;
    }
  }
  return out;
}

// A pine as Cézanne painted them in Provence: a tall, bending trunk, a few long limbs and
// loose, flat clumps of needles, blue worked in ochre, with a paper line cut round it.
// spread: how far the limbs reach (in units of h); clumps: how many.
function pine(P, D, Y, r, x, yb, h, lean, u, { halo, spread = 0.35, clumps = 6, tw = 9, light = 0.95 } = {}) {
  const top = [x + lean * h, yb - h];
  const trunk = bez([x, yb], [x + (r() - 0.5) * h * 0.1, yb - h * 0.4], [x + lean * h * 0.9, yb - h * 0.65], top, 18);
  const at = (t) => trunk[Math.round(clamp(t) * 18)];
  const limbs = [];
  const tufts = [];
  for (let k = 0; k < clumps; k++) {
    const t = lerp(0.5, 1, k / Math.max(1, clumps - 1)) - r() * 0.05;
    const side = k % 2 ? 1 : -1;
    const [tx, ty] = at(t);
    const reach = h * spread * (0.5 + r() * 0.6) * (1.15 - t * 0.5);
    const ex = tx + side * reach;
    const ey = ty - h * (0.04 + r() * 0.08);
    if (k < clumps - 1) limbs.push(bez([tx, ty], [lerp(tx, ex, 0.4), ty - h * 0.02], [lerp(tx, ex, 0.7), ey + h * 0.03], [ex, ey], 6));
    const cw = h * (0.12 + r() * 0.07) * (1 + spread);
    tufts.push([k < clumps - 1 ? lerp(tx, ex, 0.8) : top[0], (k < clumps - 1 ? ey : top[1]) - cw * 0.15, cw, cw * (0.55 + r() * 0.2)]);
  }
  const twu = tw * u;
  const trunkPoly = ribbon(trunk, (t) => twu * (1 - t * 0.6));
  const limbPolys = limbs.map((l) => ribbon(l, (t) => twu * 0.35 * (1 - t * 0.7)));
  for (const p of [trunkPoly, ...limbPolys]) plane(P, D, Y, p, D, [], { halo });
  P.carve(D, (c) => {
    c.lineWidth = Math.max(0.8, twu * 0.18);
    strokePts(c, trunk.slice(1, 15).map(([px, py]) => [px - twu * 0.3, py]));
  });
  foliage(P, D, Y, r, tufts.map(([cx, cy, cw, ch]) => [cx, cy, cw, ch, -0.5 + (r() - 0.5) * 0.7]), u, { light });
}

// Clumps of foliage [cx, cy, rx, ry, angle] as Cézanne built them: a mass of blue whose
// ragged edge is made of strokes slanting with the clump, worked over in ochre so it reads
// green, with a few paper cuts where the light catches the top.
function foliage(P, D, Y, r, clumps, u, { light = 0.9, size = 1 } = {}) {
  const cores = [];
  const edge = [];
  const needles = [];
  const cuts = [];
  const s = size * u;
  for (const [cx, cy, rx, ry, a] of clumps) {
    const core = blob(r, cx, cy, rx * 0.8, ry * 0.75, 12, 1.4);
    const outer = blob(r, cx, cy - ry * 0.05, rx * 1.12, ry * 1.12, 12, 1.5);
    cores.push(core);
    const bb = bounds(outer);
    edge.push(...patches(r, bb, { size: 15 * s, gap: 4.6 * s, w: 2.7 * s, len: 0.9, angle: a, jit: 0.2, dens: 0.9, keep: (x, y) => inside(outer, x, y) && !inside(core, x, y) }));
    needles.push(...patches(r, bb, { size: 15 * s, gap: 5 * s, w: 2.9 * s, len: 0.85, angle: a + 0.25, jit: 0.2, dens: light, keep: (x, y) => inside(core, x, y) && y > cy - ry * 0.6, poly: outer }));
    cuts.push(...patches(r, bb, { size: 12 * s, gap: 5 * s, w: 1.7 * s, len: 0.8, angle: a - 0.35, dens: 0.55, keep: (x, y) => inside(core, x, y) && y < cy - ry * 0.25 && x < cx + rx * 0.3 }));
  }
  P.carve(Y, (c) => cores.forEach((k) => fillPts(c, k)));
  P.ink(D, (c) => cores.forEach((k) => fillPts(c, k)));
  knock(P, D, Y, (c) => wedges(c, edge));
  P.ink(Y, (c) => wedges(c, needles));
  P.carve(D, (c) => wedges(c, cuts));
  P.carve(Y, (c) => wedges(c, cuts));
}

// The y of a polyline running left to right, at x.
function profile(pts, x) {
  const n = pts.length;
  if (x <= pts[0][0]) return pts[0][1];
  if (x >= pts[n - 1][0]) return pts[n - 1][1];
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (pts[mid][0] < x) lo = mid;
    else hi = mid;
  }
  const a = pts[lo];
  const b = pts[hi];
  return b[0] > a[0] ? lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0])) : b[1];
}

// A block of cut stone in oblique view.  Its top edge T runs from yt0 at the left to yt1
// at the right in flat steps with chipped corners; the ledge on top and the side recede
// by (dx, dy).  Returns the outlines of its front, ledge and side, and T.
function stoneFaces(r, x, yb, w, yt0, yt1, dx, dy, steps, u) {
  const T = [[x, yt0]];
  const cuts = [];
  for (let i = 0; i < steps; i++) cuts.push(0.15 + r() * 0.7);
  cuts.sort((a, b) => a - b);
  let off = 0;
  for (const c of cuts) {
    const xs = x + w * c;
    const y = lerp(yt0, yt1, c) + off;
    const jump = (r() < 0.5 ? -1 : 1) * (8 + r() * 22) * u;
    const chip = (3 + r() * 6) * u;
    T.push([xs - chip, y], jump > 0 ? [xs, y + chip * 0.6] : [xs + chip * 0.3, y + jump + chip]);
    off += jump;
    T.push([xs + chip * 0.6, lerp(yt0, yt1, c) + off]);
  }
  T.push([x + w, yt1 + off]);
  const front = [[x, yb], ...T, [x + w, yb]];
  const top = [...T, ...T.slice().reverse().map(([px, py]) => [px + dx, py + dy])];
  const [sx, sy] = dx > 0 ? T[T.length - 1] : T[0];
  const side = [[sx, yb], [sx, sy], [sx + dx, sy + dy], [sx + dx, yb + dy]];
  return { front, top, side, T };
}

// The front of a block split into courses of stone, fitted between its top edge T and yb:
// beds that lean a little, each broken by slanting joints, as the rock split.  Returns
// outlines.
function courses(r, x, w, yb, T, rows, cols) {
  const ymin = Math.min(...T.map((p) => p[1]));
  const levels = [yb + 2];
  const tilts = [0];
  for (let j = 1; j < rows; j++) {
    levels.push(lerp(yb, ymin, (j + (r() - 0.5) * 0.6) / rows));
    tilts.push((r() - 0.5) * 0.12);
  }
  levels.push(ymin - 2);
  tilts.push(0);
  const xm = x + w / 2;
  const out = [];
  for (let j = 0; j < rows; j++) {
    const lo = (xx) => levels[j] + tilts[j] * (xx - xm);
    const hi = (xx) => levels[j + 1] + tilts[j + 1] * (xx - xm);
    const lean = (levels[j] - levels[j + 1]) * 0.35;
    const n = Math.max(1, Math.round(cols * (0.6 + r() * 0.8)));
    const jb = [x];
    const jt = [x];
    for (let i = 1; i < n; i++) {
      const jx = x + (w * (i + (r() - 0.5) * 0.7)) / n;
      jb.push(jx);
      jt.push(clamp(jx + (r() - 0.5) * 2 * lean, jt[i - 1] + 10, x + w - 10 * (n - i)));
    }
    jb.push(x + w);
    jt.push(x + w);
    for (let i = 0; i < n; i++) {
      const xa = jt[i];
      const xb = jt[i + 1];
      const xs = [xa, xb];
      for (const [px] of T) if (px > xa && px < xb) xs.push(px - 0.01, px + 0.01);
      for (let xx = xa + 24; xx < xb; xx += 24) xs.push(xx);
      xs.sort((p, q) => q - p);
      const topEdge = xs.map((xx) => [xx, Math.min(Math.max(hi(xx), profile(T, xx)), lo(xx))]);
      if (topEdge.every(([xx, yy]) => yy >= lo(xx) - 1)) continue;
      out.push([[jb[i], lo(jb[i])], [jb[i + 1], lo(jb[i + 1])], ...topEdge]);
    }
  }
  return out;
}

// A cut-stone block: the front split into courses and joints, worked in strokes slanting
// a new way on each, lighter on the upper courses (light from the upper left) and darker
// low down or across the whole block (`key`); the side in shadow or light, the ledge pale
// or grown over with scrub; a dark line under the lip and cracks cut down the front.
const KEYS = {
  light: [['warm', 'warm', 'ochre'], ['warm', 'ochre', 'warm'], ['ochre', 'dusk', 'warm']],
  mid: [['warm', 'ochre'], ['ochre', 'dusk', 'warm'], ['dusk', 'ochre', 'dusk']],
  dark: [['ochre', 'dusk'], ['dusk', 'ochre', 'dusk'], ['dusk', 'ochre', 'dusk']],
};
function stone(P, D, Y, r, S, u, halo) {
  const F = stoneFaces(r, S.x, S.yb, S.w, S.yt0, S.yt1, S.dx, S.dy, S.steps ?? 2, u);
  // a paper line round the block
  for (const b of [D, Y]) {
    P.carve(b, (c) => {
      c.lineJoin = 'round';
      c.lineWidth = halo * 2;
      for (const f of [F.front, F.top, F.side]) {
        polygon(c, f);
        c.stroke();
      }
    });
  }
  const pick = (list) => list[Math.floor(r() * list.length)];
  const sc = S.scale ?? 1.8;
  const key = KEYS[S.key || 'mid'];
  const ymin = Math.min(...F.T.map((p) => p[1]));
  let prev = '';
  for (const f of courses(r, S.x, S.w, S.yb, F.T, S.rows || 3, Math.max(1, Math.round(S.w / (120 * u))))) {
    const [, fy0, , fy1] = bounds(f);
    const low = clamp(((fy0 + fy1) / 2 - ymin) / (S.yb - ymin));
    const tones = key[low < 0.35 ? 0 : low < 0.7 ? 1 : 2];
    let tone = pick(tones);
    if (tone === prev) tone = pick(tones);
    prev = tone;
    face(P, D, Y, r, f, tone, pick([-0.65, -0.95, -1.25, 0.75, -0.95]) + (r() - 0.5) * 0.2, u, 0.62, { scale: sc, halo: halo * 0.5 });
  }
  // the side
  const sideTones = S.side || (S.dx > 0 ? ['deep', 'shade'] : ['warm', 'lit']);
  for (const f of facets(r, F.side, S.rows || 3, 1)) face(P, D, Y, r, f, pick(sideTones), (r() < 0.5 ? Math.atan2(S.dy, S.dx) : -1.5) + (r() - 0.5) * 0.3, u, 0.6, { scale: sc, halo: halo * 0.5 });
  // the ledge, pale or grown over with scrub
  const ledge = pick(S.top || ['lit', 'green', 'lit']);
  face(P, D, Y, r, F.top, ledge, Math.atan2(S.dy, S.dx) * 0.3 + (r() - 0.5) * 0.3, u, 0.8, { scale: sc * 0.55, halo: halo * 0.5 });
  // the shadow under the lip of the ledge, and cracks down the front
  const lip = [];
  for (let i = 0; i < F.T.length - 1; i++) {
    const [ax, ay] = F.T[i];
    const [bx, by] = F.T[i + 1];
    if (Math.abs(bx - ax) > 12 * u) lip.push([[[ax + 3 * u, ay + 3 * u], [bx - 3 * u, by + 3 * u]], (3 + r() * 3) * u]);
  }
  const cracks = [];
  for (let i = 0; i < (S.cracks ?? 2); i++) {
    let cx = S.x + S.w * (0.1 + r() * 0.8);
    let cy = profile(F.T, cx) + (S.yb - ymin) * r() * 0.3;
    const pts = [[cx, cy]];
    for (let k = 0; k < 6; k++) {
      cx += (r() - 0.45) * 10 * u;
      cy += (S.yb - ymin) * (0.06 + r() * 0.05);
      pts.push([cx, Math.min(cy, S.yb)]);
    }
    cracks.push([pts, (2.2 + r() * 2.5) * u]);
  }
  knock(P, D, Y, (c) => tapers(c, [...lip, ...cracks]));
  // scrub growing on the ledge
  const scrub = [];
  if (ledge === 'green' && S.scrub !== false) {
    for (let i = 1; i < F.T.length - 1; i++) {
      if (r() < 0.4) continue;
      const [bx, by] = F.T[i];
      scrub.push([bx + S.dx * 0.5, by + S.dy * 0.5 - 4 * u, (14 + r() * 16) * u, (8 + r() * 6) * u, -0.5]);
    }
  }
  if (scrub.length) foliage(P, D, Y, r, scrub, u, { light: 0.8 });
}

function bibemus(P, W, H, { horizon = 0.62 } = {}) {
  const D = 'cobalt';
  const Y = 'sandstone';
  const hz = H * horizon;
  const u = H / 828;
  const halo = Math.max(1, 1.6 * u);
  // heights are laid out for a horizon at 0.62 and stretched to the one asked for
  const V = (v) => (v <= 0.62 ? (v / 0.62) * hz : hz + ((v - 0.62) / 0.38) * (H - hz));
  const X = (x) => x * W;

  // the sky: paper worked in blocks of blue strokes, thick at the top, thinning low down in
  // the gap between the rocks
  const rs = rng(1895);
  const nz = waves(rs, W * 0.2);
  const tilt = waves(rs, W * 0.5);
  const skyAngle = (x, y) => -0.75 + 0.42 * clamp(Math.round(tilt(x, y) * 1.3), -1, 1);
  P.ink(D, (c) => wedges(c, patches(rs, [0, 0, W, hz * 0.7], {
    size: 34 * u, gap: 8 * u, w: 3 * u, jit: 0.06, len: 0.85, angle: skyAngle,
    dens: (x, y) => clamp(0.8 + 0.35 * nz(x, y) - 1.1 * clamp((y - H * 0.04) / (hz * 0.55))),
  })));

  const r = rng(1896);
  const sh = (x0, x1, top0, top1, base, dx, dy, o = {}) => ({ x: X(x0), w: X(x1) - X(x0), yt0: V(top0), yt1: V(top1), yb: V(base), dx: dx * W, dy: dy * H, ...o });
  // far blocks in the gap, pale with distance, and the pines among them
  for (const S of [
    sh(0.37, 0.5, 0.36, 0.34, 0.58, -0.016, -0.014, { key: 'light', side: ['warm', 'lit'], top: ['green'], cracks: 1, steps: 1, rows: 2, scale: 1.3 }),
    sh(0.5, 0.65, 0.33, 0.35, 0.58, 0.018, -0.015, { key: 'light', side: ['dusk', 'shade'], top: ['green'], cracks: 1, steps: 1, rows: 2, scale: 1.3 }),
  ]) stone(P, D, Y, r, S, u, halo);
  pine(P, D, Y, r, X(0.45), V(0.36), H * 0.29, 0.05, u, { halo, spread: 0.45, clumps: 6 });
  pine(P, D, Y, r, X(0.545), V(0.34), H * 0.22, -0.1, u, { halo, spread: 0.5, clumps: 5 });
  pine(P, D, Y, r, X(0.605), V(0.34), H * 0.13, 0.06, u, { halo, spread: 0.6, clumps: 4, tw: 6 });

  // the quarry floor, pale, worked in level strokes, scrub along its back edge
  {
    const fl = [];
    for (let x = -20; x <= W + 20; x += 40) fl.push([x, V(0.575) + Math.sin(x * 0.01) * H * 0.006]);
    const pts = [...fl, [W + 20, H + 20], [-20, H + 20]];
    plane(P, D, Y, pts, null, [
      [Y, patches(r, [0, V(0.55), W, H], { poly: pts, size: 48 * u, gap: 11 * u, w: 3.6 * u, len: 0.85, angle: (x, y) => 0.08 * Math.sin(x * 0.01 + y * 0.02), dens: (x, y) => 0.95 - 0.6 * clamp((y - hz) / (H - hz)) })],
      [D, patches(r, [0, V(0.55), W, H], { poly: pts, size: 44 * u, gap: 11 * u, w: 2.4 * u, len: 0.8, angle: -0.1, dens: (x, y) => 0.4 - 0.35 * clamp((y - hz) / (H - hz)) })],
    ], { halo, clear: false });
    const scrub = [];
    for (let x = X(0.33); x < X(0.68); x += (34 + r() * 50) * u) scrub.push([x, V(0.575) - 8 * u, (20 + r() * 24) * u, (12 + r() * 9) * u, -0.6 + (r() - 0.5) * 0.6]);
    foliage(P, D, Y, r, scrub, u, { light: 0.8 });
  }

  // the near rock walls: sheer faces stepping down toward the gap, side faces turned to it
  for (const S of [
    sh(0.83, 1.04, 0.1, 0.13, 0.72, -0.045, -0.03, { key: 'mid', rows: 4, steps: 2, cracks: 3, side: ['warm', 'ochre'], top: ['lit'] }),
    sh(-0.04, 0.18, 0.11, 0.095, 0.72, 0.05, -0.03, { key: 'light', rows: 4, steps: 2, cracks: 3, top: ['lit'] }),
    sh(0.65, 0.85, 0.23, 0.2, 0.72, -0.045, -0.026, { key: 'light', rows: 3, steps: 2, cracks: 2, side: ['warm', 'ochre'], top: ['green', 'lit'] }),
    sh(0.15, 0.32, 0.24, 0.28, 0.72, 0.045, -0.026, { key: 'dark', rows: 3, steps: 2, cracks: 2, top: ['green'] }),
    sh(0.28, 0.43, 0.5, 0.485, 0.74, 0.035, -0.02, { key: 'light', rows: 2, steps: 2, cracks: 1, side: ['dusk'], top: ['green'] }),
    sh(0.59, 0.74, 0.49, 0.505, 0.74, -0.035, -0.02, { key: 'dark', rows: 2, steps: 2, cracks: 1, side: ['warm', 'ochre'], top: ['green', 'lit'] }),
  ]) stone(P, D, Y, r, S, u, halo);
  // trees crowning the walls, breaking their edges
  const crowns = [];
  for (const [x0, x1, y0, y1] of [[0.0, 0.12, 0.11, 0.1], [0.17, 0.3, 0.25, 0.27], [0.67, 0.8, 0.22, 0.2], [0.86, 1.02, 0.1, 0.13]]) {
    for (let x = X(x0); x < X(x1); x += (40 + r() * 60) * u) {
      if (r() < 0.35) continue;
      const y = V(lerp(y0, y1, (x - X(x0)) / (X(x1) - X(x0))));
      const rx = (24 + r() * 26) * u;
      crowns.push([x, y - rx * (0.3 + r() * 0.4), rx, rx * (0.7 + r() * 0.25), -0.6 + (r() - 0.5) * 0.7]);
    }
  }
  foliage(P, D, Y, r, crowns, u, { light: 1 });
  // a small pine clinging to the left-hand ledge
  pine(P, D, Y, r, X(0.26), V(0.27), H * 0.15, -0.08, u, { halo, spread: 0.55, clumps: 4, tw: 6 });
}

// ---- Mont Sainte-Victoire with Large Pine, c. 1887 ---------------------------------------------

// A smooth curve through points (Catmull-Rom), sampled every `step` along x.
function spline(pts, step) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const n = Math.max(2, Math.round((p2[0] - p1[0]) / step));
    for (let j = 0; j < n; j++) {
      const t = j / n;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

function victoire(P, W, H, { horizon = 0.62 } = {}) {
  const D = 'cobalt';
  const Y = 'ochre';
  const hz = H * horizon;
  const u = H / 828;
  const halo = Math.max(1, 1.5 * u);
  const V = (v) => (v <= 0.62 ? (v / 0.62) * hz : hz + ((v - 0.62) / 0.38) * (H - hz));
  const X = (x) => x * W;

  // the mountain's profile: a long slope rising from the left to the peak, then a steep
  // fall and a shoulder to the right
  const ridge = spline([
    [-0.05, 0.47], [0.1, 0.455], [0.22, 0.425], [0.32, 0.385], [0.4, 0.35], [0.47, 0.3], [0.53, 0.265], [0.58, 0.225],
    [0.625, 0.19], [0.65, 0.17], [0.668, 0.162], [0.684, 0.168], [0.7, 0.19], [0.715, 0.235], [0.735, 0.262], [0.765, 0.276],
    [0.8, 0.29], [0.84, 0.31], [0.88, 0.335], [0.94, 0.37], [1.05, 0.41],
  ].map(([x, v]) => [X(x), V(v)]), 8 * u);
  const mtn = (x) => profile(ridge, x);
  const plainTop = (x) => V(0.445) + Math.sin(x * 0.004) * 3 * u;

  // the sky: paper, worked thinly in blue, a little more at the top
  const rs = rng(1887);
  const nz = waves(rs, W * 0.2);
  const tilt = waves(rs, W * 0.5);
  P.ink(D, (c) => wedges(c, patches(rs, [0, 0, W, hz * 0.75], {
    size: 34 * u, gap: 8.5 * u, w: 2.8 * u, jit: 0.06, len: 0.85,
    angle: (x, y) => -0.55 + 0.4 * clamp(Math.round(tilt(x, y) * 1.3), -1, 1),
    dens: (x, y) => clamp(0.48 + 0.4 * nz(x, y) - 0.9 * clamp(y / mtn(x)) ** 2) * (y < mtn(x) - 6 * u ? 1 : 0),
  })));

  // the mountain, far off: planes slanting down from the crest, pale blue for the most
  // part, the long western slope lit with ochre near the top, the steep east face in shade
  const rm = rng(1888);
  const peak = X(0.66);
  const crest = [];
  for (let x = X(0.06); x < X(1.04); x += W * (0.035 + rm() * 0.035)) crest.push(x);
  const foot = (x) => {
    const h = plainTop(x) - mtn(x);
    return x < peak ? x - h * (0.9 + rm() * 0.5) : x + h * (0.5 + rm() * 0.5);
  };
  const feet = crest.map(foot);
  for (let i = 1; i < feet.length; i++) feet[i] = Math.max(feet[i], feet[i - 1] + 6 * u);
  for (let i = 0; i < crest.length - 1; i++) {
    const xa = crest[i];
    const xb = crest[i + 1];
    const fa = feet[i];
    const fb = feet[i + 1];
    const top = [];
    for (let x = xa; x <= xb + 0.1; x += 6 * u) top.push([x, mtn(x)]);
    // break the strip once across, between crest and plain
    const k = 0.3 + rm() * 0.35;
    const ma = [lerp(xa, fa, k), lerp(mtn(xa), plainTop(fa), k)];
    const mb = [lerp(xb, fb, k), lerp(mtn(xb), plainTop(fb), k)];
    const upper = [...top, mb, ma];
    const lower = [ma, mb, [fb, plainTop(fb) + 8 * u], [fa, plainTop(fa) + 8 * u]];
    const west = (xa + xb) / 2 < peak;
    for (const [pts, low] of [[upper, 0], [lower, 1]]) {
      const roll = rm();
      const tone = west ? (roll < 0.3 && !low ? 'lit' : roll < 0.75 ? 'haze' : 'shade') : roll < 0.4 - low * 0.15 ? 'shade' : roll < 0.55 ? 'lit' : 'haze';
      const bb = bounds(pts);
      const a = Math.atan2(plainTop(fa) - mtn(xa), fa - xa) + (rm() - 0.5) * 0.3;
      const o = { size: 22 * u, gap: 6 * u, w: 2 * u, len: 0.85, angle: a, jit: 0.08, poly: pts };
      if (tone === 'lit') plane(P, D, Y, pts, null, [[Y, patches(rm, bb, { ...o, w: o.w * 1.2, dens: 0.9 })], [D, patches(rm, bb, { ...o, dens: 0.35, angle: a + 0.5 })]], { clear: false });
      else if (tone === 'haze') plane(P, D, Y, pts, null, [[D, patches(rm, bb, { ...o, w: o.w * 1.35, dens: 0.95 })]], { clear: false });
      else plane(P, D, Y, pts, D, [['paper', patches(rm, bb, { ...o, w: o.w * 1.5, gap: o.gap * 0.9, dens: 1 })]], { clear: false });
    }
  }
  // the contour of the crest, cut in blue and broken, as he drew it again and again
  knock(P, D, Y, (c) => tapers(c, contour(rng(9), ridge.filter(([x]) => x > X(0.08)), 3 * u, { brk: 0.1 })));

  // the plain of the Arc: a patchwork of fields, narrowing into the distance
  const rp = rng(1889);
  {
    const rows = [];
    for (let v = 0.445, k = 0; v < 0.9; k++) {
      rows.push(v);
      v += 0.014 + k * 0.01;
    }
    rows.push(1.05);
    for (let j = 0; j < rows.length - 1; j++) {
      const y0 = V(rows[j]);
      const y1 = V(rows[j + 1]);
      let sPrev = 0;
      for (let x = -W * 0.05 - rp() * W * 0.08; x < W * 1.05; ) {
        const w = W * (0.05 + rp() * 0.09) * (1 + j * 0.35);
        const s1 = (rp() - 0.5) * (y1 - y0) * 3 + (x - X(0.55)) * 0.12 * (y1 - y0) / H;
        const pts = [[x, j ? y0 : plainTop(x)], [x + w, j ? y0 : plainTop(x + w)], [x + w + s1, y1], [x + sPrev, y1]];
        sPrev = s1;
        const bb = bounds(pts);
        const roll = rp();
        const o = { size: (22 + j * 5) * u, gap: (6 + j) * u, w: (2 + j * 0.25) * u, len: 0.85, angle: [0.05, -0.35, 0.3, -0.15][Math.floor(rp() * 4)], jit: 0.08, poly: pts };
        const kind = roll < 0.38 ? 'olive' : roll < 0.68 ? 'warm' : 'pale';
        if (kind === 'olive') plane(P, D, Y, pts, Y, [[D, patches(rp, bb, { ...o, dens: 0.7 })]], { halo: halo * 0.7 });
        else if (kind === 'warm') plane(P, D, Y, pts, Y, [['paper', patches(rp, bb, { ...o, dens: 0.6 })]], { halo: halo * 0.7 });
        else if (kind === 'green') plane(P, D, Y, pts, D, [[Y, patches(rp, bb, { ...o, dens: 0.9 })]], { halo: halo * 0.7 });
        else plane(P, D, Y, pts, null, [[Y, patches(rp, bb, { ...o, dens: 0.85 })]], { halo: halo * 0.7 });
        x += w;
      }
    }
  }
  // rows of trees and farmhouses across the plain
  {
    const clumps = [];
    for (let i = 0; i < 26; i++) {
      const v = 0.455 + rp() ** 1.5 * 0.14;
      const x = X(0.12 + rp() * 0.9);
      const k = (v - 0.44) / 0.14;
      const n = 2 + Math.floor(rp() * 4);
      for (let j = 0; j < n; j++) clumps.push([x + j * (8 + k * 14) * u, V(v) - (3 + k * 6) * u, (5 + k * 10) * u, (5 + k * 9) * u, -0.6]);
    }
    foliage(P, D, Y, rp, clumps, u, { light: 0.7, size: 0.6 });
    for (let i = 0; i < 9; i++) {
      const v = 0.47 + rp() * 0.1;
      const s = (0.25 + (v - 0.44) * 3) * u;
      const x = X(0.2 + rp() * 0.78);
      const F = houseFaces(x, V(v), 30 * s, 20 * s, 12 * s, -5 * s, 6 * s, 'ridge');
      face(P, D, Y, rp, F.front, 'lit', -1.4, s, 0.5, { halo: halo * 0.6 });
      face(P, D, Y, rp, F.side, 'shade', 1, s, 0.5, { halo: halo * 0.6 });
      face(P, D, Y, rp, F.gable, 'shade', 1, s, 0.5);
      face(P, D, Y, rp, F.roof, 'warm', -0.2, s, 0.4, { halo: halo * 0.6 });
    }
  }
  // the railway viaduct, small in the plain: a pale band carried on arches
  {
    const x0 = X(0.7);
    const x1 = X(0.9);
    const yt = V(0.452);
    const yb = V(0.472);
    const deck = [[x0, yt], [x1, yt - 2 * u], [x1, yb], [x0, yb]];
    plane(P, D, Y, deck, null, [[Y, patches(rp, bounds(deck), { size: 10 * u, gap: 3.5 * u, w: 1.3 * u, angle: -0.1, dens: 0.6, poly: deck })]], { halo });
    const n = 15;
    knock(P, D, Y, (c) => {
      c.beginPath();
      for (let i = 0; i < n; i++) {
        const ax = lerp(x0, x1, (i + 0.2) / n);
        const bw = ((x1 - x0) / n) * 0.6;
        c.moveTo(ax, yb);
        c.lineTo(ax, yt + (yb - yt) * 0.55);
        c.arc(ax + bw / 2, yt + (yb - yt) * 0.55, bw / 2, Math.PI, 0);
        c.lineTo(ax + bw, yb);
        c.closePath();
      }
      c.fill();
      c.lineWidth = 1.2 * u;
      strokePts(c, [[x0, yt + 1.5 * u], [x1, yt - 0.5 * u]]);
    });
  }

  // the near slope, bottom left, dark with scrub, rising to the foot of the pine
  const rn = rng(1890);
  {
    const pts = [[X(-0.02), V(0.5)], [X(0.1), V(0.515)], [X(0.2), V(0.555)], [X(0.3), V(0.61)], [X(0.4), V(0.68)], [X(0.52), V(0.8)], [X(0.62), H + 20], [X(-0.02), H + 20]];
    const bb = bounds(pts);
    plane(P, D, Y, pts, Y, [
      [D, patches(rn, bb, { size: 40 * u, gap: 9 * u, w: 3.2 * u, len: 0.85, angle: -0.7, dens: 0.75, poly: pts })],
      ['paper', patches(rn, bb, { size: 34 * u, gap: 9 * u, w: 2.8 * u, len: 0.85, angle: 0.4, dens: 0.3, poly: pts })],
    ], { halo });
    const scrub = [];
    const rq = rng(1892);
    for (let i = 0; i < 14; i++) {
      const t = rq();
      scrub.push([X(lerp(0.0, 0.36, t)), V(lerp(0.51, 0.64, t ** 1.3)) + rq() * 20 * u, (20 + rq() * 30) * u, (14 + rq() * 18) * u, -0.6 + (rq() - 0.5) * 0.6]);
    }
    foliage(P, D, Y, rq, scrub, u, { light: 0.85 });
  }

  // the great pine at the left: its trunk rising out of the frame, its crooked limbs
  // reaching across the sky in long arcs that follow the line of the mountain
  const rt = rng(1891);
  const trunk = bez([X(0.07), H + 20], [X(0.035), V(0.5)], [X(0.14), V(0.25)], [X(0.095), -30 * u], 24);
  const at = (y) => trunk.reduce((best, p) => (Math.abs(p[1] - y) < Math.abs(best[1] - y) ? p : best), trunk[0]);
  const tw = 24 * u;
  // a crooked limb: a few straight-ish runs, each turning a little, rising then falling
  const limb = (sy, len, dir, rise, n = 5) => {
    const [sx, syy] = at(V(sy));
    const pts = [[sx - dir * tw * 0.4, syy + tw * 0.2]];
    let a = dir > 0 ? -rise : Math.PI + rise;
    let [x, y] = [sx, syy];
    for (let i = 0; i < n; i++) {
      const l = (len / n) * (0.8 + rt() * 0.4);
      a += dir * ((rise * 2.2) / n + (rt() - 0.5) * 0.4);
      x += Math.cos(a) * l;
      y += Math.sin(a) * l;
      pts.push([x, y]);
    }
    return pts;
  };
  const limbs = [
    [0.13, W * 0.56, 1, 0.3, 6],
    [0.21, W * 0.4, 1, 0.22, 5],
    [0.3, W * 0.26, 1, 0.15, 4],
    [0.38, W * 0.16, 1, 0.1, 3],
    [0.11, W * 0.12, -1, 0.35, 3],
    [0.25, W * 0.1, -1, 0.25, 3],
  ].map(([sy, len, dir, rise, n]) => limb(sy, len, dir, rise, n));
  const polys = [...limbs.map((l, i) => ribbon(l, (t) => tw * (i < 2 ? 0.36 : 0.28) * (1 - t * 0.8))), ribbon(trunk, (t) => tw * (1 - t * 0.5))];
  for (const p of polys) plane(P, D, Y, p, D, [], { halo });
  // bark: long cuts down the lit side of the trunk
  P.carve(D, (c) => {
    c.lineCap = 'round';
    for (let k = 0; k < 3; k++) {
      c.lineWidth = (1.3 + k * 0.5) * u;
      strokePts(c, trunk.slice(3 + k * 2, 21 - k * 2).map(([px, py]) => [px - tw * (0.5 - k * 0.17), py]));
    }
  });
  // the needles: heavy clumps along the limbs and hanging from them
  const clumps = [];
  limbs.forEach((l, i) => {
    const len = l.length - 1;
    const n = i < 3 ? 7 + 2 * (2 - i) : 3;
    for (let k = 0; k < n; k++) {
      const t = 0.18 + (0.82 * (k + rt() * 0.6)) / n;
      const j = Math.min(len - 1, Math.floor(t * len));
      const f = t * len - j;
      const px = lerp(l[j][0], l[j + 1][0], f);
      const py = lerp(l[j][1], l[j + 1][1], f);
      const sz = (i < 3 ? 40 : 30) * u * (1.15 - t * 0.45) * (0.75 + rt() * 0.5);
      clumps.push([px + (rt() - 0.5) * sz * 0.6, py + sz * (0.05 + rt() * 0.35), sz * (1.1 + rt() * 0.4), sz * (0.6 + rt() * 0.25), -0.55 + (rt() - 0.5) * 0.8]);
    }
  });
  foliage(P, D, Y, rt, clumps, u, { light: 0.85, size: 1.2 });
}

// ---- The Bay of Marseilles, Seen from L'Estaque, c. 1885 ------------------------------------------

function estaque(P, W, H, { horizon = 0.62 } = {}) {
  const D = 'ultramarine';
  const Y = 'tile';
  const hz = H * horizon;
  const u = H / 828;
  const halo = Math.max(1, 1.5 * u);
  const sw = Math.max(1.2, 2.4 * u);
  const V = (v) => (v <= 0.62 ? (v / 0.62) * hz : hz + ((v - 0.62) / 0.38) * (H - hz));
  const X = (x) => x * W;

  // the hills of the far shore along the top: a long range, rising to the right
  const hills = spline([
    [-0.05, 0.19], [0.05, 0.175], [0.12, 0.15], [0.19, 0.14], [0.26, 0.158], [0.33, 0.165], [0.41, 0.142], [0.48, 0.12],
    [0.55, 0.108], [0.61, 0.118], [0.67, 0.112], [0.74, 0.095], [0.8, 0.088], [0.86, 0.1], [0.93, 0.128], [1.05, 0.14],
  ].map(([x, v]) => [X(x), V(v)]), 8 * u);
  const top = (x) => profile(hills, x);
  const shore = (x) => V(0.24) + Math.sin(x * 0.003 + 1) * 3 * u;

  // the sky: a strip of paper worked thinly in blue
  const rs = rng(1884);
  const nz = waves(rs, W * 0.18);
  P.ink(D, (c) => wedges(c, patches(rs, [0, 0, W, V(0.19)], {
    size: 40 * u, gap: 8.5 * u, w: 2.8 * u, jit: 0.04, len: 0.9, angle: -0.22,
    dens: (x, y) => (y < top(x) - 14 * u ? clamp(1.6 * nz(x, y) - 0.1 - 0.9 * clamp(y / top(x)) ** 2) : 0),
  })));

  // the far shore: planes slanting down from the crests to the water, hazy blue, paler
  // where the light falls, the faces turned from it in shade
  const rh = rng(1885);
  {
    const peak = X(0.8);
    const crest = [];
    for (let x = -X(0.04); x < X(1.06); x += W * (0.04 + rh() * 0.04)) crest.push(x);
    const feet = crest.map((x) => {
      const h = shore(x) - top(x);
      return x < peak ? x - h * (0.8 + rh() * 0.8) : x + h * (0.5 + rh() * 0.6);
    });
    for (let i = 1; i < feet.length; i++) feet[i] = Math.max(feet[i], feet[i - 1] + 8 * u);
    for (let i = 0; i < crest.length - 1; i++) {
      const xa = crest[i];
      const xb = crest[i + 1];
      const fa = feet[i];
      const fb = feet[i + 1];
      const pts = [];
      for (let x = xa; x <= xb + 0.1; x += 6 * u) pts.push([x, top(x)]);
      pts.push([fb, shore(fb) + 4 * u], [fa, shore(fa) + 4 * u]);
      const bb = bounds(pts);
      const roll = rh();
      const east = (xa + xb) / 2 > peak;
      const tone = east ? (roll < 0.55 ? 'shade' : 'haze') : roll < 0.3 ? 'pale' : roll < 0.82 ? 'haze' : 'shade';
      const a = Math.atan2(shore(fa) - top(xa), fa - xa) + (rh() - 0.5) * 0.25;
      const o = { size: 20 * u, gap: 5.5 * u, w: 1.9 * u, len: 0.85, angle: a, jit: 0.08, poly: pts };
      if (tone === 'pale') plane(P, D, Y, pts, null, [[D, patches(rh, bb, { ...o, dens: 0.5 })]], { clear: false });
      else if (tone === 'haze') plane(P, D, Y, pts, null, [[D, patches(rh, bb, { ...o, w: o.w * 1.3, dens: 0.9 })]], { clear: false });
      else plane(P, D, Y, pts, D, [['paper', patches(rh, bb, { ...o, w: o.w * 1.5, gap: o.gap * 0.9, dens: 1 })]], { clear: false });
    }
    knock(P, D, Y, (c) => tapers(c, contour(rng(11), hills, 2.6 * u, { brk: 0.1 })));
    // Marseilles on the far shore: a line of small pale blocks at the water's edge
    const town = [];
    for (let x = X(0.5); x < X(0.97); x += (6 + rh() * 10) * u) {
      if (rh() < 0.3) continue;
      const w = (5 + rh() * 9) * u;
      const h = (3 + rh() * 6) * u * (1 - Math.abs(x / W - 0.72) * 2);
      if (h > 1.5 * u) town.push([x, shore(x) - h, w, h]);
    }
    for (const b of [D, Y]) P.carve(b, (c) => town.forEach(([x, y, w, h]) => c.fillRect(x - 1, y - 1, w + 2, h + 2)));
    P.ink(Y, (c) => town.forEach(([x, y, w, h], i) => i % 3 === 0 && c.fillRect(x, y, w, h * 0.4)));
  }

  // the bay: one flat plane of deep blue across the middle, cut in long level strokes,
  // more of them toward the far shore where the light lies on the water
  const rb = rng(1886);
  const ground = (x) => V(0.5) + Math.sin(x * 0.005 + 2) * 4 * u;
  const bayBot = V(0.52);
  {
    const pts = [];
    for (let x = -20; x <= W + 20; x += 20) pts.push([x, shore(x)]);
    for (let x = W + 20; x >= -20; x -= 24) pts.push([x, ground(x) + 1]);
    plane(P, D, Y, pts, D, [
      ['paper', patches(rb, [0, shore(0), W, bayBot], {
        size: 44 * u, gap: 7.5 * u, w: 2.2 * u, len: 1.15, jit: 0.03, poly: pts,
        angle: (x, y) => 0.02 * Math.sin(x * 0.004 + y * 0.01),
        dens: (x, y) => 0.72 - 0.62 * clamp((y - shore(x)) / (V(0.46) - shore(x))) ** 0.6,
      })],
      [Y, patches(rb, [X(0.05), shore(0), X(0.62), V(0.32)], { size: 30 * u, gap: 6 * u, w: 1.6 * u, len: 1.1, jit: 0.03, angle: 0, dens: 0.16, poly: pts })],
    ], { clear: false });
  }

  // the hillside of L'Estaque below: pale ground worked lightly in ochre
  const rg = rng(1888);
  {
    const pts = [];
    for (let x = -20; x <= W + 20; x += 24) pts.push([x, ground(x)]);
    pts.push([W + 20, H + 20], [-20, H + 20]);
    const bb = bounds(pts);
    const tilt = waves(rg, W * 0.3);
    plane(P, D, Y, pts, null, [[Y, patches(rg, bb, {
      size: 30 * u, gap: 8 * u, w: 2.2 * u, len: 0.85, jit: 0.1, dens: 0.24, poly: pts,
      angle: (x, y) => -0.7 + 0.45 * clamp(Math.round(tilt(x, y) * 1.3), -1, 1),
    })]], { clear: false });
  }

  // the village: rows of houses stepping down the hill, pale walls and ochre tile roofs, blue
  // where the walls turn from the light, trees between them, and the factory chimney rising
  // out of them in front of the bay
  const rv = rng(1887);
  const rows = [];
  for (let v = 0.505, k = 0; v < 1.12; k++) {
    rows.push(v);
    v += 0.062 + k * 0.024;
  }
  const chimney = { x: X(0.3), base: V(0.58), top: V(0.255), w: 30 * u };
  rows.forEach((v, j) => {
    const near = Math.min(1, j / 4);
    const s = (0.8 + near * 1.0) * u;
    const items = [];
    for (let x = -X(0.03) - rv() * 60 * u; x < X(1.03); ) {
      const roll = rv();
      if (roll < 0.22) {
        // a few trees in a gap between houses
        const n = 1 + Math.floor(rv() * 3);
        for (let i = 0; i < n; i++) items.push(['tree', x + i * 26 * s, V(v) + (rv() - 0.5) * 10 * s, (24 + rv() * 16) * s, (20 + rv() * 14) * s]);
        x += (30 + n * 24) * s;
      } else if (roll < 0.3) {
        x += (30 + rv() * 50) * s;
      } else {
        const w = (46 + rv() * 54) * s;
        const h = (26 + rv() * 26) * s;
        const d = (16 + rv() * 16) * s;
        const side = x + w / 2 < X(0.42) ? -1 : 1;
        items.push(['house', x, V(v) + (rv() - 0.5) * 14 * s, w, h, side * d, -d * 0.8, (8 + rv() * 9) * s, rv() < 0.7 ? 'ridge' : 'gable', rv(), rv()]);
        x += w * (0.8 + rv() * 0.35);
      }
    }
    // trees first, so the houses of the row stand in front of them
    const trees = items.filter((it) => it[0] === 'tree');
    if (trees.length) {
      foliage(P, D, Y, rv, trees.flatMap(([, x, y, rx, ry]) => [
        [x, y - ry * 0.7, rx, ry, -0.6 + (rv() - 0.5) * 0.6],
        [x + rx * 0.45, y - ry * 1.05, rx * 0.7, ry * 0.7, -0.5],
      ]), u, { light: 0.8, size: (1.15 * s) / u });
    }
    for (const it of items) {
      if (it[0] !== 'house') continue;
      const [, x, yb, w, h, dx, dy, roofH, kind, t, win] = it;
      const F = houseFaces(x, yb, w, h, dx, dy, roofH, kind);
      for (const b of [D, Y]) {
        P.carve(b, (c) => {
          c.lineJoin = 'round';
          c.lineWidth = halo * 2;
          for (const f of [F.front, F.side, F.roof, F.gable]) {
            polygon(c, f);
            c.stroke();
          }
        });
      }
      const right = dx > 0;
      const front = t < 0.74 ? 'lit' : 'warm';
      const sideTone = right ? (t > 0.3 ? 'shade' : 'deep') : t < 0.5 ? 'dusk' : 'warm';
      const q = { scale: 1.25 };
      face(P, D, Y, rv, F.front, front, -1.45 + (t - 0.5) * 0.4, s, 0.5, q);
      face(P, D, Y, rv, F.side, sideTone, right ? 1.1 : -1.1, s, 0.55, q);
      face(P, D, Y, rv, F.gable, kind === 'gable' ? front : sideTone, -1.45, s, 0.5, q);
      face(P, D, Y, rv, F.roof, 'warm', kind === 'gable' ? Math.atan2(dy, dx) : -0.15 + (t - 0.5) * 0.3, s, 0.4, q);
      const [fx0, fy0, fx1, fy1] = bounds(F.front);
      const fw = fx1 - fx0;
      const fh = fy1 - fy0;
      knock(P, D, Y, (c) => {
        if (win > 0.78) c.fillRect(fx0 + fw * (0.2 + (win - 0.78) * 2), fy0 + fh * 0.32, Math.max(3 * u, fw * 0.1), fh * 0.26);
        if (win < 0.1) c.fillRect(fx0 + fw * 0.55, fy0 + fh * 0.5, Math.max(4 * u, fw * 0.12), fh * 0.5);
        c.lineWidth = sw;
        strokePts(c, [[fx0, fy0 + sw * 0.5], [fx1, fy0 + sw * 0.5]]);
      });
    }
    // the chimney stands behind the second row of houses
    if (j === 0) {
      const { x, base, top: ct, w } = chimney;
      const front = [[x - w / 2, base], [x - w * 0.34, ct], [x + w * 0.34, ct], [x + w / 2, base]];
      const side = [[x + w / 2, base], [x + w * 0.34, ct], [x + w * 0.58, ct - 4 * u], [x + w * 0.8, base - 6 * u]];
      const lip = [[x - w * 0.44, ct], [x - w * 0.44, ct - 8 * u], [x + w * 0.66, ct - 11 * u], [x + w * 0.66, ct - 3 * u]];
      for (const b of [D, Y]) {
        P.carve(b, (c) => {
          c.lineJoin = 'round';
          c.lineWidth = halo * 3;
          for (const f of [front, side, lip]) {
            polygon(c, f);
            c.fill();
            c.stroke();
          }
        });
      }
      face(P, D, Y, rv, front, 'warm', -1.5, u, 0.6, { scale: 0.7 });
      face(P, D, Y, rv, side, 'shade', -1.4, u, 0.5, { scale: 0.6 });
      face(P, D, Y, rv, lip, 'ochre', 0, u, 0.5, { scale: 0.5 });
      // the brick courses, cut across
      P.carve(Y, (c) => {
        c.lineWidth = 1.2 * u;
        for (let y = ct + 14 * u; y < base; y += 16 * u) {
          const k = (y - ct) / (base - ct);
          strokePts(c, [[x - w * lerp(0.34, 0.5, k) + 2 * u, y], [x + w * lerp(0.34, 0.5, k) - 2 * u, y]]);
        }
      });
    }
  });
}

export const CEZANNE_A = {
  gardanne: {
    title: 'Gardanne',
    artist: 'Paul Cézanne',
    year: '1885–86',
    note: 'The hill town of Gardanne near Aix, its houses stacked like blocks up the slope to the church tower on the crest.',
    inks: [
      ['viridian', '#2D5763'],
      ['ochre', '#CF9F55'],
    ],
    draw: gardanne,
  },
  'bibemus-quarry': {
    title: 'Bibémus Quarry',
    artist: 'Paul Cézanne',
    year: 'c. 1895',
    note: 'The abandoned sandstone quarry of Bibémus near Aix: sheer ochre blocks of cut rock, a few pines and the blue sky between them.',
    inks: [
      ['cobalt', '#2D5874'],
      ['sandstone', '#C98646'],
    ],
    draw: bibemus,
  },
  'sainte-victoire': {
    title: 'Mont Sainte-Victoire with Large Pine',
    artist: 'Paul Cézanne',
    year: 'c. 1887',
    note: 'Mont Sainte-Victoire seen from above the valley of the Arc, a railway viaduct small in the plain, framed by the limbs of a tall pine.',
    inks: [
      ['cobalt', '#3B5E88'],
      ['ochre', '#CDA65B'],
    ],
    draw: victoire,
  },
  'estaque-bay': {
    title: "The Bay of Marseilles, Seen from L'Estaque",
    artist: 'Paul Cézanne',
    year: 'c. 1885',
    note: "From the hillside at L'Estaque: ochre roofs and a factory chimney in front, the flat blue bay across the middle, the hills of the far shore along the top.",
    inks: [
      ['ultramarine', '#2D5486'],
      ['tile', '#D2924F'],
    ],
    draw: estaque,
  },
};
