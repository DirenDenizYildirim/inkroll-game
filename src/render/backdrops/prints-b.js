// The Print Room backdrops (B): woodcut homages to two famous old prints, both in the
// public domain.  See vangogh.js for the conventions.
//
// An etching or an engraving is all line: there is no colour, and the tone is how close
// the lines lie and how deep they were bitten.  These plates keep that, and cut it in
// wood: fine parallel hatching that swells into the shade and thins to a hair in the
// light, with the paper itself left for the light, and a second block printing a pale
// flat under the lines where the stone or the cloth is in half-light.  The shapes are few
// and large, and the hatching runs one way on each surface so that it stays quiet behind
// the game.
//
// Every spot of the print is paper, the dark block, or the light block printed over it;
// put() makes a shape print as one of the three whatever was there before, so a picture
// is laid back to front like paint.  tonal() lays a flat of the light block and rules it
// from one tone field: dark lines where the field is above 0, paper lines where it is
// below.  The dark block prints first, the light one over it.
//
// Two pictures: Piranesi's imaginary prison with its drawbridge (an iron-gall brown and a
// rose-grey, like a warm proof of an etching), and Dürer's Melencolia I (a blue-black
// and a pale verditer, like a silvery impression of the engraving).  Nothing is red,
// nothing near the key black.
//
// Shapes are laid out in units of U (the plate height on a wide plate, less on a narrow
// one) up from the ground line, and across in U from a point set as a fraction of W, so a
// plate keeps its composition on any aspect.

import { rng } from '../print.js';

// ---- shared tools ---------------------------------------------------------------------

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const bell = (x, m, s) => Math.exp(-(((x - m) / s) ** 2));
const TAU = Math.PI * 2;

// put(kind, fn): make whatever fn fills print as 'paper', 'dark' or 'light', whatever
// was under it.  fn may be called twice, so it must not draw random numbers itself.
// put.both() lays a flat of both inks, light over dark; put.cut() then cuts the light
// block only, so the dark shows through; put.clear() cuts both blocks (as 'paper');
// put.plain() inks dark without cutting the light, put.over() light without cutting the
// dark.  Cutting a block is slow for intricate shapes, so the ruling of large areas only
// ever inks (see rule()).
function press(P, D, L) {
  const used = { [D]: false, [L]: false };
  const put = (kind, fn) => {
    if (kind === 'paper') {
      if (used[D]) P.carve(D, fn);
      if (used[L]) P.carve(L, fn);
    } else if (kind === 'dark') {
      if (used[L]) P.carve(L, fn);
      used[D] = true;
      P.ink(D, fn);
    } else {
      if (used[D]) P.carve(D, fn);
      used[L] = true;
      P.ink(L, fn);
    }
  };
  put.both = (fn) => {
    used[D] = used[L] = true;
    P.ink(D, fn);
    P.ink(L, fn);
  };
  put.cut = (fn) => P.carve(L, fn);
  put.clear = (fn) => {
    if (used[D]) P.carve(D, fn);
    if (used[L]) P.carve(L, fn);
  };
  put.over = (fn) => {
    used[L] = true;
    P.ink(L, fn);
  };
  put.plain = (fn) => {
    used[D] = true;
    P.ink(D, fn);
  };
  return put;
}

// Polygons are wound one way, so that any number of them fill as their union in one path;
// hole() winds one the other way, so that it is cut out of the shape it lies in.
function area(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % pts.length];
    a += x0 * y1 - x1 * y0;
  }
  return a;
}
const orient = (pts) => (area(pts) < 0 ? pts.slice().reverse() : pts);
const hole = (pts) => (area(pts) > 0 ? pts.slice().reverse() : pts);

function addPts(c, pts) {
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
}

function fillAll(c, list) {
  c.beginPath();
  for (const p of list) addPts(c, p);
  c.fill();
}

function strokeAll(c, list, w, closed = true) {
  c.lineWidth = w;
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.beginPath();
  for (const p of list) {
    p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    if (closed) c.closePath();
  }
  c.stroke();
}

function ell(cx, cy, rx, ry, n = 16, rot = 0) {
  const out = [];
  const cr = Math.cos(rot);
  const sr = Math.sin(rot);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const x = Math.cos(a) * rx;
    const y = Math.sin(a) * ry;
    out.push([cx + x * cr - y * sr, cy + x * sr + y * cr]);
  }
  return orient(out);
}

function rect(x0, y0, x1, y1) {
  return orient([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
}

// A field over a box, sampled on a grid d apart: tone fields are asked for at every point
// of every cut, so they are worked out once.
function grid(f, [x0, x1, y0, y1], d) {
  const nx = Math.ceil((x1 - x0) / d) + 2;
  const ny = Math.ceil((y1 - y0) / d) + 2;
  const v = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) v[j * nx + i] = f(x0 + i * d, y0 + j * d);
  return (x, y) => {
    const tx = clamp((x - x0) / d, 0, nx - 1.0001);
    const ty = clamp((y - y0) / d, 0, ny - 1.0001);
    const i = Math.floor(tx);
    const j = Math.floor(ty);
    const u = tx - i;
    const k = j * nx + i;
    const a = v[k] + (v[k + 1] - v[k]) * u;
    const b = v[k + nx] + (v[k + nx + 1] - v[k + nx]) * u;
    return a + (b - a) * (ty - j);
  };
}

// Smooth value noise in about [-1, 1], a few octaves.
function noise(seed) {
  const r = rng(seed);
  const g = new Float32Array(65536);
  for (let i = 0; i < g.length; i++) g[i] = r() * 2 - 1;
  const at = (i, j) => g[((j & 255) << 8) | (i & 255)];
  const f = (x, y) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const u = x - i;
    const v = y - j;
    const su = u * u * (3 - 2 * u);
    const sv = v * v * (3 - 2 * v);
    return lerp(lerp(at(i, j), at(i + 1, j), su), lerp(at(i, j + 1), at(i + 1, j + 1), su), sv);
  };
  return (x, y, oct = 3) => {
    let s = 0;
    let a = 0.62;
    let k = 1;
    for (let o = 0; o < oct; o++) {
      s += a * f(x * k + o * 17.3, y * k - o * 9.1);
      k *= 2.03;
      a *= 0.5;
    }
    return s;
  };
}

// A ribbon along `run` ([x, y, halfWidth] points), added to the current path.
function ribbon(c, run) {
  const n = run.length;
  const L = [];
  const R = [];
  for (let i = 0; i < n; i++) {
    const a = run[Math.max(0, i - 1)];
    const b = run[Math.min(n - 1, i + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    const w = run[i][2];
    L.push([run[i][0] - (dy / l) * w, run[i][1] + (dx / l) * w]);
    R.push([run[i][0] + (dy / l) * w, run[i][1] - (dx / l) * w]);
  }
  c.moveTo(L[0][0], L[0][1]);
  for (let i = 1; i < n; i++) c.lineTo(L[i][0], L[i][1]);
  for (let i = n - 1; i >= 0; i--) c.lineTo(R[i][0], R[i][1]);
  c.closePath();
}

function ribbons(c, list) {
  c.beginPath();
  for (const run of list) if (run.length > 1) ribbon(c, run);
  c.fill();
}

// A run that swells from nothing to w and back along a polyline.
function lens(pts, w, pow = 0.7) {
  const n = pts.length - 1;
  return pts.map(([x, y], i) => [x, y, w * Math.sin((Math.PI * i) / n) ** pow]);
}

// A tapering stroke (rope, pole, arm) added to the current path: w0 wide at its first
// point, w1 at its last, `grow` wider all round.
function horn(c, pts, w0, w1, grow = 0) {
  const n = pts.length;
  const L = [];
  const R = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    const hw = lerp(w0, w1, i / (n - 1)) / 2 + grow;
    L.push([pts[i][0] - (dy / l) * hw, pts[i][1] + (dx / l) * hw]);
    R.push([pts[i][0] + (dy / l) * hw, pts[i][1] - (dx / l) * hw]);
  }
  c.moveTo(L[0][0], L[0][1]);
  for (let i = 1; i < n; i++) c.lineTo(L[i][0], L[i][1]);
  for (let i = n - 1; i >= 0; i--) c.lineTo(R[i][0], R[i][1]);
  c.closePath();
}

function horns(c, list, grow = 0) {
  c.beginPath();
  for (const [pts, w0, w1] of list) horn(c, pts, w0, w1, grow);
  c.fill();
}

// Clip to a polygon (or several; holes cut out) while fn draws.
function within(shapes, fn) {
  return (c) => {
    c.save();
    c.beginPath();
    for (const s of shapes) addPts(c, s);
    c.clip();
    fn(c);
    c.restore();
  };
}

function bounds(list, pad = 0) {
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const p of list) {
    for (const [x, y] of p) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  }
  return [x0 - pad, x1 + pad, y0 - pad, y1 + pad];
}

// A smooth closed (or open) curve through control points (Catmull-Rom), n points a span.
function spline(ctrl, n = 6, closed = true) {
  const m = ctrl.length;
  const out = [];
  const spans = closed ? m : m - 1;
  for (let i = 0; i < spans; i++) {
    const p0 = ctrl[closed ? (i - 1 + m) % m : Math.max(0, i - 1)];
    const p1 = ctrl[i];
    const p2 = ctrl[(i + 1) % m];
    const p3 = ctrl[closed ? (i + 2) % m : Math.min(m - 1, i + 2)];
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (j) => 0.5 * (2 * p1[j] + (p2[j] - p0[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t3);
      out.push([f(0), f(1)]);
    }
  }
  if (!closed) out.push(ctrl[m - 1].slice(0, 2));
  return out;
}

// A family of parallel lines across a box at angle `ang`, about `gap` apart, all sampled
// at the same steps along, so that each lies beside the next point for point.  A line is
// { x, y } (typed arrays).
function family(r, [x0, x1, y0, y1], ang, gap, step, jit = 0.15) {
  const dx = Math.cos(ang);
  const dy = Math.sin(ang);
  const nx = -dy;
  const ny = dx;
  let t0 = Infinity;
  let t1 = -Infinity;
  let s0 = Infinity;
  let s1 = -Infinity;
  for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) {
    const t = x * nx + y * ny;
    const s = x * dx + y * dy;
    t0 = Math.min(t0, t);
    t1 = Math.max(t1, t);
    s0 = Math.min(s0, s);
    s1 = Math.max(s1, s);
  }
  // (the samples run exactly from edge to edge of the box, so a cut can end square on it)
  const n = Math.ceil((s1 - s0) / step) + 1;
  const d = (s1 - s0) / (n - 1);
  const out = [];
  for (let t = t0 - gap; t <= t1 + gap; t += gap * (1 + (r() - 0.5) * jit)) {
    const x = new Float64Array(n);
    const y = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      const s = s0 + k * d;
      x[k] = nx * t + dx * s;
      y[k] = ny * t + dy * s;
    }
    out.push({ x, y });
  }
  return out;
}

// Polylines (lists of [x, y], all of one length) as a family.
function curves(list) {
  return list.map((pts) => ({ x: Float64Array.from(pts, (p) => p[0]), y: Float64Array.from(pts, (p) => p[1]) }));
}

// A ribbon along points xs, ys with half-widths ws, from index k0 to k1, added to `path`
// (without making arrays: the hatching of a plate is many thousands of these).
let NX = new Float64Array(256);
let NY = new Float64Array(256);
function strip(path, xs, ys, ws, k0, k1) {
  const n = k1 - k0 + 1;
  if (NX.length < n) {
    NX = new Float64Array(n * 2);
    NY = new Float64Array(n * 2);
  }
  for (let i = 0; i < n; i++) {
    const a = k0 + Math.max(0, i - 1);
    const b = k0 + Math.min(n - 1, i + 1);
    const dx = xs[b] - xs[a];
    const dy = ys[b] - ys[a];
    const l = Math.hypot(dx, dy) || 1;
    const w = ws[k0 + i];
    NX[i] = (-dy / l) * w;
    NY[i] = (dx / l) * w;
  }
  path.moveTo(xs[k0] + NX[0], ys[k0] + NY[0]);
  for (let i = 1; i < n; i++) path.lineTo(xs[k0 + i] + NX[i], ys[k0 + i] + NY[i]);
  for (let i = n - 1; i >= 0; i--) path.lineTo(xs[k0 + i] - NX[i], ys[k0 + i] - NY[i]);
  path.closePath();
}

// Along a line of points, ribbons wherever ws is above min (pointed off at both ends).
function strips(path, xs, ys, ws, n, min) {
  let k0 = -1;
  let count = 0;
  for (let k = 0; k <= n; k++) {
    const on = k < n && ws[k] > min;
    if (on && k0 < 0) k0 = k;
    if (!on && k0 >= 0) {
      const a = Math.max(0, k0 - 1);
      const b = Math.min(n - 1, k);
      if (k0 > 0) ws[a] = 0;
      if (k < n) ws[b] = 0;
      if (b > a) {
        strip(path, xs, ys, ws, a, b);
        count++;
      }
      k0 = -1;
    }
  }
  return count;
}

// Rule a tone field T(x, y) in [-1, 1] along a family of lines: where T is above 0 the
// dark runs along each line, swelling until it fills the gap at 1; the light block
// fills what is left between the lines, narrowing as |T| grows; below 0 what it leaves
// is paper, and where T is NaN nothing is inked.  Neither block is cut, so nothing here
// costs a carve: the shape is cleared first (a plain polygon), then only inked.
let BUF = null;
function rule(fams, T, { min = 0.3, light = true, dark: cuts = true, k = 1, edges = true } = {}) {
  const dark = new Path2D();
  const pale = new Path2D();
  let nd = 0;
  let nl = 0;
  for (const lines of Array.isArray(fams[0]) ? fams : [fams]) {
    for (let i = edges ? 0 : 1; i < lines.length - (edges ? 0 : 1); i++) {
      const A = lines[i];
      const B = lines[i + 1] || lines[i - 1];
      const n = A.x.length;
      if (!BUF || BUF.cap < n) BUF = { cap: n * 2, mx: new Float64Array(n * 2), my: new Float64Array(n * 2), wd: new Float64Array(n * 2), wl: new Float64Array(n * 2) };
      const { mx, my, wd, wl } = BUF;
      const mid = light && i + (edges ? 1 : 2) < lines.length;
      for (let j = 0; j < n; j++) {
        const x = A.x[j];
        const y = A.y[j];
        const bx = B.x[j];
        const by = B.y[j];
        const half = Math.hypot(bx - x, by - y) * 0.5;
        if (cuts) {
          const td = T(x, y) * k;
          wd[j] = td > 0 ? half * Math.min(td, 1) + 0.3 : 0;
        }
        if (mid) {
          mx[j] = (x + bx) * 0.5;
          my[j] = (y + by) * 0.5;
          const tl = T(mx[j], my[j]);
          wl[j] = half * (1 - Math.min(Math.abs(tl), 1)) + 0.35;
        }
      }
      if (cuts) nd += strips(dark, A.x, A.y, wd, n, min);
      if (mid) nl += strips(pale, mx, my, wl, n, min);
    }
  }
  return { dark, light: pale, nd, nl };
}

// Dark lines only, on whatever is there (for put.plain): T as for rule(), scaled by k.
function inked(lines, T, k = 1, min = 0.3) {
  const { dark } = rule(lines, T, { min, light: false, k });
  return (c) => c.fill(dark);
}

// A shape ruled from one tone field: see rule().  With clip = false the ruling is not held
// to the shape, and T must keep it there (NaN outside: nothing is inked); clip may also be
// a list of other shapes to hold it to.
function tonal(put, shapes, lines, T, { min = 0.3, clip = true, edges = true, solid = false } = {}) {
  const { dark, light, nd, nl } = rule(lines, T, { min, edges, dark: !solid });
  const hold = (fn) => (clip ? within(clip === true ? shapes : clip, fn) : fn);
  put.clear((c) => fillAll(c, shapes));
  // (solid: a dark ground printed whole, the pale lines over it; for tones that are dark
  // throughout, and much cheaper than cutting every dark line)
  if (solid) put.plain((c) => fillAll(c, shapes));
  if (nd) put.plain(hold((c) => c.fill(dark)));
  if (nl) put.over(hold((c) => c.fill(light)));
}

// ---- Carceri d'invenzione, Plate VII: The Drawbridge (1761) ---------------------------

// A small figure in silhouette, standing on (x, y), h tall: 'stand', 'walk', 'lean' (over
// a rail, to the left) or 'point' (an arm raised).  Shapes for fillAll.
function figure(x, y, h, kind = 'stand', facing = 1) {
  const f = facing;
  const P = (u, v) => [x + u * h * f, y - v * h];
  const out = [];
  if (kind === 'lean') {
    out.push(orient([P(-0.12, 0), P(0.02, 0), P(0.06, 0.45), P(-0.02, 0.7), P(-0.3, 0.82), P(-0.34, 0.74), P(-0.12, 0.55)]));
    out.push(ell(...P(-0.36, 0.84), h * 0.085, h * 0.09));
    return out;
  }
  const lean = kind === 'walk' ? 0.06 : 0;
  out.push(orient([P(-0.13, 0.08), P(0.13, 0.08), P(0.1 + lean, 0.62), P(0.06 + lean, 0.8), P(-0.07 + lean, 0.8), P(-0.12 + lean, 0.6)]));
  out.push(ell(...P(lean, 0.89), h * 0.085, h * 0.095));
  if (kind === 'walk') {
    out.push(orient([P(-0.08, 0.12), P(-0.2, 0), P(-0.13, 0), P(0.0, 0.14)]));
    out.push(orient([P(0.02, 0.14), P(0.16, 0), P(0.23, 0), P(0.1, 0.12)]));
  } else {
    out.push(orient([P(-0.09, 0.1), P(-0.09, 0), P(-0.02, 0), P(-0.02, 0.1)]));
    out.push(orient([P(0.02, 0.1), P(0.02, 0), P(0.09, 0), P(0.09, 0.1)]));
  }
  if (kind === 'point') out.push(orient([P(0.05, 0.72), P(0.38, 1.02), P(0.42, 0.98), P(0.1, 0.62)]));
  return out;
}

function drawbridge(P, W, H, { horizon = 0.6 } = {}) {
  const put = press(P, 'irongall', 'rosegrey');
  const r = rng(1761);
  const nz = noise(61);
  const U = Math.min(H, W / 1.15);
  const hz = H * horizon;
  const Y = (h) => hz - h * U;
  const xm = W * 0.5;
  const g = Math.max(2.8, U * 0.0098);
  const step = Math.max(3, U * 0.012);
  const sw = Math.max(0.8, U * 0.0022);
  // one-point perspective, the eye low: a point X across (in U from xm) and h up, on a
  // plane parallel to the picture, shrinks by s toward (vx, vy)
  const vx = xm - 0.04 * U;
  const vy = Y(0.14);
  const at = (s, X, h) => [vx + (xm + X * U - vx) * s, vy + (Y(h) - vy) * s];
  const Xof = (s, x) => ((x - vx) / s + vx - xm) / U;
  const floorY = (s) => at(s, 0, 0)[1];
  const full = rect(-20, -20, W + 20, H + 20);
  const gd = Math.max(6, U * 0.014);

  // an arched opening in plane s: jambs at X0 and X1, springing at hs, down to hb
  const arch = (s, X0, X1, hs, hb = 0, n = 30) => {
    const rr = (X1 - X0) / 2;
    const cx = (X0 + X1) / 2;
    const pts = [at(s, X0, hb)];
    for (let i = 0; i <= n; i++) {
      const a = Math.PI * (1 - i / n);
      pts.push(at(s, cx + rr * Math.cos(a), hs + rr * Math.sin(a)));
    }
    pts.push(at(s, X1, hb));
    return pts;
  };
  const opening = (s, X0, X1, hs, hb = 0) => ({ X0, X1, hs, hb, pts: arch(s, X0, X1, hs, hb) });
  // the openings of an arcade repeating every `period` across plane s's view
  const arcade = (s, X0, width, period, hs, hb = 0) => {
    const lo = Xof(s, -40) - width;
    const hi = Xof(s, W + 40);
    const out = [];
    for (let k = Math.floor((lo - X0) / period); X0 + k * period < hi; k++) out.push(opening(s, X0 + k * period, X0 + k * period + width, hs, hb));
    return out;
  };
  // is (x, y) inside one of these openings of plane s (scaled back by k)?
  const through = (s, ops, k = 1) => {
    const m = new Float64Array(ops.length * 6);
    ops.forEach((o, i) => {
      const [x0, yb] = at(s * k, o.X0, o.hb);
      const [x1] = at(s * k, o.X1, o.hb);
      const [cx, ys] = at(s * k, (o.X0 + o.X1) / 2, o.hs);
      m.set([x0, x1, cx, ys, ((x1 - x0) / 2) ** 2, yb], i * 6);
    });
    return (x, y) => {
      for (let i = 0; i < m.length; i += 6) {
        if (x > m[i] && x < m[i + 1] && y < m[i + 5]) return y >= m[i + 3] || (x - m[i + 2]) ** 2 + (y - m[i + 3]) ** 2 < m[i + 4];
      }
      return false;
    };
  };
  // the reveals of a row of openings, from their face at s back to s * k: ruled along the
  // curve of each arch, the jamb turned from the light and the vault dark, the other pale
  const reveals = (s, ops, k, dark = 0.9, pale = -0.5, nl = 0, clip = false) => {
    const regs = [];
    const fams = [];
    const meta = [];
    for (const o of ops) {
      const [ox0, ox1, oy0] = bounds([o.pts]);
      if (ox1 < -20 || ox0 > W + 20 || oy0 > H) continue;
      if (s < sA && ![[o.X0, o.hs * 0.5], [o.X1, o.hs * 0.5], [o.X0, o.hs], [o.X1, o.hs], [(o.X0 + o.X1) / 2, o.hs + (o.X1 - o.X0) / 2]].some(([X, h]) => seenA(...at(s, X, h)))) continue;
      regs.push(orient(o.pts), hole(arch(s * k, o.X0, o.X1, o.hs, o.hb)));
      const rs = ((o.X1 - o.X0) / 2) * U * s;
      const n = nl || Math.max(3, Math.ceil((rs * (1 - k)) / g));
      const fam = [];
      for (let i = -1; i <= n + 1; i++) fam.push(arch(lerp(s, s * k, i / n), o.X0, o.X1, o.hs, o.hb, 40));
      fams.push(curves(fam));
      meta.push([ox0, ox1, at(s, (o.X0 + o.X1) / 2, o.hs)[0], rs, at(s, 0, o.hs)[1]]);
    }
    const T = (x, y) => {
      const m = meta.find((q) => x >= q[0] - 2 && x <= q[1] + 2);
      if (!m) return 0;
      const u = (x - m[2]) / m[3];
      const up = smooth(m[4] + U * 0.05 * s, m[4] - U * 0.25 * s, y);
      return lerp(lerp(dark, pale, smooth(-0.3, 0.45, u)), lerp(dark, dark - 0.3, smooth(-0.5, 0.95, u)), up);
    };
    if (regs.length) tonal(put, regs, fams, T, { clip: clip && regs.filter((q, i) => i % 2 === 0), edges: false });
    return regs;
  };

  // light pours in from high on the left: broad shafts falling to the right, thinning the
  // hatching of everything behind the great arches toward the paper
  const shafts = [[-0.7, 0.13], [-0.25, 0.07], [0.3, 0.1], [0.95, 0.08]].map(([X, w]) => [xm + X * U, w * U]);
  const sdx = Math.cos(1.1);
  const sdy = Math.sin(1.1);
  const shaft = (x, y) => {
    let v = 0;
    for (const [x0, w] of shafts) v = Math.max(v, bell((x - x0) * sdy - y * sdx, 0, w));
    return v * smooth(Y(-0.2), Y(0.5), y);
  };

  // the near arcade (drawn last) decides what shows of everything behind it
  const sA = 1;
  const period = 1.36;
  const pier = 0.34;
  const hsA = 0.18;
  const sT = 0.8; // how deep its arches' soffits run back
  const opsA = arcade(sA, -0.53, period - pier, period, hsA);
  const seenA = through(sA, opsA);
  const view = bounds(opsA.map((o) => arch(sA * sT, o.X0, o.X1, o.hs)), g * 2);
  view[0] = Math.max(view[0], -20);
  view[1] = Math.min(view[1], W + 20);
  view[2] = Math.max(view[2], -20);

  // the middle arcade: a pier with a landing on the left, the gate tower on the right
  const sB = 0.68;
  const gate = { X0: 0.2, X1: 0.42, hs: 0.6, sill: 0.5 };
  const land = { X: -0.44, h: 0.3 };
  const opsB = [opening(sB, land.X, 0.12, 0.8)];
  for (let k = 0; k < 3; k++) opsB.push(opening(sB, 0.72 + k * 0.92, 1.34 + k * 0.92, 0.58), opening(sB, -1.06 - k * 0.92, -0.44 - k * 0.92, 0.58));
  const seenB = through(sB, opsB);

  // ---- the farthest wall: tall windows full of daylight, the stone a hair of line
  const sE = 0.25;
  const sC = 0.42;
  const lowC = arcade(sC, -0.28, 0.44, 0.7, 0.5);
  const highC = arcade(sC, -0.19, 0.26, 0.7, 1.06, 0.9);
  const seenC = through(sC, [...lowC, ...highC]);
  {
    const wins = arcade(sE, -0.15, 0.2, 0.56, 1.0, 0.56);
    const G = grid((x, y) => 0.3 + 0.3 * smooth(Y(0.5), Y(0.9), y) - 0.5 * shaft(x, y) + 0.05 * nz(x / (U * 0.1), y / (U * 0.1), 2), view, gd);
    const inWin = through(sE, wins);
    const T = (x, y) => (seenA(x, y) && seenB(x, y) && seenC(x, y) && !inWin(x, y) ? G(x, y) : NaN);
    put.plain(inked(family(r, view, 0, g * 0.8, step * 3), T, 0.8));
    const bars = [];
    for (const w of wins) {
      const cx = (w.X0 + w.X1) / 2;
      bars.push([at(sE, cx, 0.56), at(sE, cx, 1.1)]);
      for (let h = 0.66; h < 1.05; h += 0.1) bars.push([at(sE, w.X0, h), at(sE, w.X1, h)]);
    }
    put.plain((c) => {
      strokeAll(c, wins.map((o) => o.pts), sw * 0.8);
      strokeAll(c, bars, sw * 0.6, false);
    });
  }

  // ---- the far arcade: two storeys, a gallery across the lower one
  {
    const yF = floorY(sC);
    const wall = [rect(view[0], view[2], view[1], yF), ...lowC.map((o) => hole(o.pts)), ...highC.map((o) => hole(o.pts))];
    const G = grid((x, y) => -0.15 + 0.4 * smooth(Y(0.4), Y(1.3), y) + 0.1 * nz(x / (U * 0.15), y / (U * 0.15), 2) - 0.95 * shaft(x, y), view, gd);
    tonal(put, wall, family(r, [view[0], view[1], view[2], yF], 0, g * 0.8, step * 3), (x, y) => (seenA(x, y) && seenB(x, y) ? G(x, y) : NaN));
    const revs = [];
    for (const o of [...lowC, ...highC]) revs.push(orient(o.pts), hole(arch(sC * 0.93, o.X0, o.X1, o.hs, o.hb)));
    put('dark', (c) => fillAll(c, revs));
    // the floor, from here forward to the bottom of the plate: the nearer planes stand on it
    put('paper', (c) => fillAll(c, [rect(-20, yF, W + 20, H + 20)]));
    put.plain(inked(family(r, [-20, W + 20, yF, hz], 0, g, step * 4), (x, y) => (seenA(x, y) ? 0.45 - 0.6 * shaft(x, y) : NaN), 0.85));
    // (nearer, the boards of the floor open out)
    put.plain(inked(family(r, [-20, W + 20, hz, H + 20], 0, g * 1.4, step * 5), (x, y) => 0.3 + 0.25 * smooth(hz, H, y), 0.85));
    // the gallery: a slab on corbels, a rail of balusters, people along it
    const hG = 0.3;
    const xa = Xof(sC, view[0]);
    const xb = Xof(sC, view[1]);
    const slab = orient([at(sC, xa, hG), at(sC, xb, hG), at(sC, xb, hG - 0.04), at(sC, xa, hG - 0.04)]);
    const rail = orient([at(sC, xa, hG + 0.1), at(sC, xb, hG + 0.1), at(sC, xb, hG + 0.085), at(sC, xa, hG + 0.085)]);
    const bal = [];
    for (let X = xa; X < xb; X += 0.035) bal.push([at(sC, X, hG), at(sC, X, hG + 0.09)]);
    const figs = [];
    const rf = rng(7);
    for (let X = xa + 0.15; X < xb; X += 0.3 + rf() * 0.5) {
      const [x, y] = at(sC, X, hG);
      figs.push(...figure(x, y, 0.13 * U * sC, rf() < 0.4 ? 'walk' : 'stand', rf() < 0.5 ? 1 : -1));
    }
    put('dark', (c) => {
      fillAll(c, [slab, rail, ...figs]);
      strokeAll(c, bal, sw * 0.9, false);
    });
  }

  // ---- the middle arcade, the stair, the landing, the gate and the drawbridge
  {
    const yF = floorY(sB);
    const wall = [rect(view[0], view[2], view[1], yF), ...opsB.map((o) => hole(o.pts))];
    const G = grid((x, y) => {
      const X = Xof(sB, x);
      let t = 0.05 + 0.5 * smooth(Y(0.4), Y(1.4), y) + 0.08 * nz(x / (U * 0.12), y / (U * 0.12), 2);
      t -= 0.95 * shaft(x, y);
      t += 0.3 * smooth(0.5, 0.72, X) * smooth(0.95, 0.72, X); // the tower's shaded side
      return t;
    }, view, gd);
    const inB = through(sB, opsB, 0.97);
    tonal(put, wall, family(r, [view[0], view[1], view[2], yF], Math.PI / 2, g * 0.85, step * 3), (x, y) => (seenA(x, y) && !inB(x, y) ? G(x, y) : NaN), { clip: false });
    const joints = [];
    for (let h = 0.07; h < 1.6; h += 0.07) joints.push([at(sB, Xof(sB, view[0]), h), at(sB, Xof(sB, view[1]), h)]);
    put('paper', within(wall, (c) => strokeAll(c, joints, sw * 0.7, false)));
    reveals(sB, opsB, 0.9, 0.85, -0.6, 6);
    put('paper', (c) => strokeAll(c, opsB.map((o) => o.pts.slice(1, -1)), sw * 0.8, false));

    // the stair: from the floor up to the landing, its underside in shadow
    {
      const sS = sB * 1.12;
      const X0 = 0.08;
      const X1 = land.X - 0.02;
      const h1 = land.h;
      const n = 10;
      const prof = [];
      for (let i = 0; i < n; i++) {
        const h = (h1 * (i + 1)) / n;
        prof.push(at(sS, lerp(X0, X1, i / n), h), at(sS, lerp(X0, X1, (i + 1) / n), h));
      }
      const body = orient([at(sS, X0 + 0.03, -0.02), ...prof, at(sS, X1 - 0.03, h1), at(sS, X1 - 0.03, h1 - 0.07), at(sS, X0 - 0.06, -0.02)]);
      const y0 = at(sS, 0, 0.25)[1];
      const y1 = at(sS, 0, 0)[1];
      tonal(put, [body], family(r, bounds([body], 4), -0.5, g * 0.8, step * 2), (x, y) => 0.5 + 0.35 * smooth(y0, y1, y) - 0.4 * shaft(x, y));
      const treads = [];
      for (let i = 0; i < n; i++) treads.push([prof[2 * i], prof[2 * i + 1]]);
      const [fx, fy] = at(sS, lerp(X0, X1, 0.6), h1 * 0.6);
      put('paper', (c) => strokeAll(c, treads, sw * 1.4, false));
      put('dark', (c) => {
        strokeAll(c, [[at(sS, X0 - 0.06, -0.02), at(sS, X1 - 0.03, h1 - 0.07)]], sw * 1.2, false);
        fillAll(c, figure(fx, fy, 0.13 * U * sS, 'walk', -1));
      });
    }
    // the landing: a ledge on stepped corbels against the left pier
    {
      const s1 = sB * 1.12;
      const L = (X0, X1, h0, h1) => orient([at(s1, X0, h1), at(s1, X1, h1), at(s1, X1, h0), at(s1, X0, h0)]);
      const ledge = L(land.X - 0.18, land.X + 0.02, land.h - 0.045, land.h);
      const corb = [L(land.X - 0.15, land.X - 0.03, land.h - 0.09, land.h - 0.045), L(land.X - 0.12, land.X - 0.06, land.h - 0.14, land.h - 0.09)];
      put('paper', (c) => strokeAll(c, [ledge, ...corb], sw * 2));
      put('dark', (c) => fillAll(c, [ledge, ...corb]));
      put('paper', (c) => strokeAll(c, [[at(s1, land.X - 0.18, land.h - 0.004), at(s1, land.X + 0.02, land.h - 0.004)]], sw * 0.9, false));
    }

    // the gate in the tower: a deep doorway, its portcullis drawn up into the arch
    {
      const door = arch(sB, gate.X0, gate.X1, gate.hs, gate.sill);
      const grate = [];
      for (let X = gate.X0 + 0.03; X < gate.X1; X += 0.04) grate.push([at(sB, X, gate.hs + 0.1), at(sB, X, gate.hs - 0.03)]);
      for (let h = gate.hs - 0.02; h < gate.hs + 0.1; h += 0.04) grate.push([at(sB, gate.X0, h), at(sB, gate.X1, h)]);
      const vs = [];
      const cx = (gate.X0 + gate.X1) / 2;
      const rr = (gate.X1 - gate.X0) / 2;
      for (let i = 0; i <= 9; i++) {
        const a = Math.PI * (1 - i / 9);
        vs.push([at(sB, cx + rr * Math.cos(a), gate.hs + rr * Math.sin(a)), at(sB, cx + (rr + 0.06) * Math.cos(a), gate.hs + (rr + 0.06) * Math.sin(a))]);
      }
      put('paper', (c) => strokeAll(c, [door], sw * 3));
      put('dark', (c) => {
        fillAll(c, [orient(door)]);
        strokeAll(c, vs, sw * 1.4, false);
        strokeAll(c, [arch(sB, gate.X0 - 0.06, gate.X1 + 0.06, gate.hs, gate.hs, 24).slice(1, -1)], sw * 1.4, false);
      });
      put('light', within([orient(door)], (c) => strokeAll(c, grate, sw * 0.9, false)));
    }

    // the drawbridge, let down on its chains from the gate to the landing: a timber deck
    // seen from below, a rail along it, two chains up to the wheels beside the gate
    {
      const sF = sB * 1.08; // its near edge
      const XL = land.X - 0.02;
      const XR = gate.X0 + 0.01;
      const hL = land.h + 0.005;
      const hR = gate.sill;
      const hAt = (X) => lerp(hL, hR, (X - XL) / (XR - XL));
      const N = 18;
      const edgeF = [];
      const edgeB = [];
      const topF = [];
      const rail = [];
      const posts = [];
      const ends = [];
      for (let i = 0; i <= N; i++) {
        const X = lerp(XL, XR, i / N);
        edgeF.push(at(sF, X, hAt(X) - 0.035));
        topF.push(at(sF, X, hAt(X)));
        edgeB.push(at(sB, X, hAt(X) - 0.035));
        rail.push(at(sF, X, hAt(X) + 0.075));
        if (i % 2 === 0) posts.push([at(sF, X, hAt(X)), at(sF, X, hAt(X) + 0.075)]);
      }
      for (let i = 0; i <= N * 2; i++) {
        const X = lerp(XL, XR, i / (N * 2));
        ends.push([at(sF, X, hAt(X) + 0.002), at(sF, X, hAt(X) - 0.037)]);
      }
      const under = orient([...edgeF, ...edgeB.slice().reverse()]);
      const face = orient([...topF, ...edgeF.slice().reverse()]);
      const joists = [];
      for (let i = 1; i < N; i++) joists.push([edgeF[i], edgeB[i]]);
      const people = [];
      for (const [X, kind, f] of [[-0.27, 'walk', 1], [-0.19, 'stand', -1], [0.06, 'point', 1]]) {
        const [x, y] = at(sB * 1.04, X, hAt(X));
        people.push(...figure(x, y, 0.13 * U * sB, kind, f));
      }
      put('paper', (c) => {
        strokeAll(c, [under, face, ...people], sw * 3);
        strokeAll(c, [rail], sw * 3.4, false);
      });
      put('dark', (c) => fillAll(c, [under]));
      put('light', (c) => fillAll(c, [face]));
      put.over(within([under], (c) => strokeAll(c, joists, sw * 0.9, false)));
      put.plain((c) => {
        strokeAll(c, ends, sw * 0.6, false);
        strokeAll(c, [topF], sw * 0.9, false);
        strokeAll(c, [rail], sw * 1.8, false);
        strokeAll(c, posts, sw * 1.2, false);
      });
      put('dark', (c) => fillAll(c, people));
      // the chains, link by link, from the deck's free end up to the wheels
      const wheels = [[gate.X0 - 0.07, gate.hs + 0.13], [gate.X1 + 0.07, gate.hs + 0.13]].map(([X, h]) => at(sB, X, h));
      const chain = [];
      const links = [];
      for (const [k, s] of [[0, sF], [1, sB * 1.02]]) {
        const a = at(s, XL + 0.03, hL + 0.01);
        const b = wheels[k];
        chain.push([a, b]);
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
        const lk = Math.max(2.5, U * 0.0085);
        for (let i = 0, d = 0; d < len; i++, d += lk * 1.45) links.push(ell(a[0] + Math.cos(ang) * d, a[1] + Math.sin(ang) * d, lk, i % 2 ? lk * 0.22 : lk * 0.45, 8, ang));
      }
      const R = U * 0.032 * sB;
      put('paper', (c) => strokeAll(c, chain, sw * 4.5, false));
      put('dark', (c) => {
        strokeAll(c, links, sw * 0.9);
        fillAll(c, wheels.map(([x, y]) => ell(x, y, R * 1.25, R * 1.25, 18)));
      });
      put('paper', (c) => strokeAll(c, wheels.map(([x, y]) => ell(x, y, R * 0.75, R * 0.75, 18)), sw * 0.8));
      // over the wheels the chains fall to the counterweights hung against the tower
      const falls = [];
      const weights = [];
      for (const [k, X] of [[1, gate.X1 + 0.07]]) {
        const [x, y0] = wheels[k];
        const x1 = x + (k ? R : -R);
        const [, y1] = at(sB, X, 0.2 + 0.05 * k);
        const lk = Math.max(2.5, U * 0.0085);
        for (let i = 0, y = y0; y < y1; i++, y += lk * 1.45) falls.push(ell(x1, y, i % 2 ? lk * 0.22 : lk * 0.45, lk, 8));
        weights.push(rect(x1 - U * 0.022 * sB, y1, x1 + U * 0.022 * sB, y1 + U * 0.06 * sB));
      }
      put('dark', (c) => {
        strokeAll(c, falls, sw * 0.9);
        fillAll(c, weights);
      });
      put('paper', (c) => strokeAll(c, weights.map((q) => [[q[0][0], q[0][1] + U * 0.012 * sB], [q[1][0], q[1][1] + U * 0.012 * sB]]), sw * 0.8, false));
    }
  }

  // ---- the near arcade: colossal rusticated piers and great arches, deep in shadow,
  // and on a tall plate the storey above, its windows full of light
  {
    const upper = arcade(sA, -0.53 + (period - pier) / 2 - 0.2, 0.4, period / 2, 1.08, 0.96);
    const wall = [rect(-20, -20, W + 20, hz), ...opsA.map((o) => hole(o.pts)), ...upper.map((o) => hole(o.pts))];
    const inA = through(sA, opsA, 0.92);
    const G = grid((x, y) => 0.7 + 0.15 * smooth(Y(0.1), Y(0.8), y) + 0.08 * nz(x / (U * 0.2), y / (U * 0.2), 2), [-20, W + 20, -20, hz + 4], gd * 1.5);
    const top = Y(0.96);
    tonal(put, wall, family(r, [-20, W + 20, Math.max(-20, top), hz], Math.PI / 2, g, step * 3.5), (x, y) => (inA(x, y) ? NaN : G(x, y)), { clip: false, solid: true });
    if (top > 0) {
      // (the storey above has lines of its own, so that its openings stay clean)
      const box = [-20, W + 20, -20, top];
      tonal(put, [rect(-20, -20, W + 20, top), ...upper.map((o) => hole(o.pts))], family(r, box, Math.PI / 2, g, step * 2.5), (x, y) => 0.75 + 0.1 * smooth(top, top - U * 0.4, y), { solid: true });
      const bars = [];
      for (const o of upper) {
        const cx = (o.X0 + o.X1) / 2;
        bars.push([at(sA, cx, o.hb), at(sA, cx, o.hs + 0.2)]);
        for (let h = o.hb + 0.1; h < o.hs + 0.15; h += 0.1) bars.push([at(sA, o.X0, h), at(sA, o.X1, h)]);
      }
      put.plain((c) => strokeAll(c, bars, sw * 1.6, false));
      reveals(sA, upper, 0.9, 0.9, -0.4, 4, true);
    }
    // the blocks: deep joints between the courses of the piers, voussoirs over the arches
    const joints = [];
    const course = 0.08;
    for (const o of opsA) {
      const a = o.X1;
      const b = o.X1 + pier;
      for (let h = 0, k = 0; h < hsA + 0.04; h += course, k++) {
        joints.push([at(sA, a, h), at(sA, b, h)]);
        for (const f of k % 2 ? [0.5] : [0.22, 0.78]) joints.push([at(sA, a + pier * f, h), at(sA, a + pier * f, h + course)]);
      }
      const cx = (o.X0 + o.X1) / 2;
      const rr = (o.X1 - o.X0) / 2;
      const n = 23;
      for (let i = 0; i <= n; i++) {
        const an = Math.PI * (1 - i / n);
        const ext = i === (n - 1) / 2 || i === (n + 1) / 2 ? 0.2 : 0.15;
        joints.push([at(sA, cx + rr * Math.cos(an), hsA + rr * Math.sin(an)), at(sA, cx + (rr + ext) * Math.cos(an), hsA + (rr + ext) * Math.sin(an))]);
      }
      joints.push(arch(sA, o.X0 - 0.15, o.X1 + 0.15, hsA, hsA, 48).slice(1, -1));
    }
    put('paper', (c) => strokeAll(c, joints, sw * 1.2, false));
    // a cornice between the storeys
    const yE = Y(0.9);
    if (yE > 0) put('paper', (c) => strokeAll(c, [[[-20, yE], [W + 20, yE]], [[-20, yE + U * 0.05], [W + 20, yE + U * 0.05]]], sw * 1.6, false));
    reveals(sA, opsA, sT, 0.95, -0.55);
    // the coffers of the vaults: ribs across them, catching the light at their edges
    const ribs = [];
    for (const o of opsA) {
      const cx = (o.X0 + o.X1) / 2;
      const rr = (o.X1 - o.X0) / 2;
      for (let i = 1; i < 12; i++) {
        const an = Math.PI * (1 - i / 12);
        const X = cx + rr * Math.cos(an);
        const h = o.hs + rr * Math.sin(an);
        ribs.push([at(sA, X, h), at(sA * sT, X, h)]);
      }
    }
    put('paper', (c) => strokeAll(c, ribs, sw * 1.2, false));
    put('paper', (c) => strokeAll(c, opsA.map((o) => o.pts.slice(1, -1)), sw * 1.8, false));
  }


  // ---- a timber walkway across the arch on the left, a figure leaning on its rail
  {
    const o = opsA.find((q) => q.X0 === -0.53);
    const s1 = 0.9;
    const X0 = o.X0 - period - 0.1;
    const X1 = o.X0 - pier + 0.05;
    const hW = 0.34;
    const deck = orient([at(s1, X0, hW), at(s1, X1, hW), at(s1, X1, hW - 0.035), at(s1, X0, hW - 0.035)]);
    const rail = [at(s1, X0, hW + 0.08), at(s1, X1, hW + 0.08)];
    const posts = [];
    for (let X = X0; X <= X1; X += 0.09) posts.push([at(s1, X, hW), at(s1, X, hW + 0.08)]);
    const [fx, fy] = at(s1, X1 - 0.35, hW);
    const man = figure(fx, fy, 0.13 * U * s1, 'stand', -1);
    put('paper', (c) => {
      fillAll(c, [deck]);
      strokeAll(c, [rail, ...posts], sw * 4, false);
      strokeAll(c, man, sw * 3);
    });
    put('dark', (c) => {
      fillAll(c, [deck, ...man]);
      strokeAll(c, [rail], sw * 2.2, false);
      strokeAll(c, posts, sw * 1.6, false);
    });
  }

  // ---- a timber beam out from the right pier, a pulley at its end, a rope hanging down
  {
    const o = opsA.find((q) => q.X0 === -0.53);
    const sP = 0.94;
    const hb = 0.44;
    const X0 = o.X1 + pier * 0.6;
    const X1 = o.X1 + pier + 0.34;
    const beam = orient([at(sP, X0, hb), at(sP, X1, hb), at(sP, X1, hb - 0.04), at(sP, X0, hb - 0.04)]);
    const [px, py] = at(sP, X1 - 0.03, hb - 0.075);
    const R = U * 0.032;
    const ropeA = [[px + R, py], [px + R * 1.05, Y(0.2)], [px + R * 1.1, Y(0.06)]];
    const ropeB = [[px - R, py], [px - R * 1.1, Y(0.25)], [px - R * 0.6, Y(-0.05)]];
    const hk = [px + R * 1.1, Y(0.06)];
    put('paper', (c) => {
      fillAll(c, [beam, ell(px, py, R + sw * 2.5, R + sw * 2.5, 20)]);
      horns(c, [[ropeA, sw * 4, sw * 4.6], [ropeB, sw * 4, sw * 4]], sw * 1.5);
    });
    put('dark', (c) => {
      fillAll(c, [beam, ell(px, py, R, R, 20), rect(hk[0] - R * 0.35, hk[1], hk[0] + R * 0.35, hk[1] + R * 0.9)]);
      horns(c, [[ropeA, sw * 2.6, sw * 3.2], [ropeB, sw * 2.4, sw * 2.4]]);
      strokeAll(c, [[[px, py], at(sP, X1 - 0.03, hb - 0.03)]], sw * 2.4, false);
      c.lineWidth = sw * 2;
      c.beginPath();
      c.arc(hk[0], hk[1] + R * 1.5, R * 0.45, -Math.PI * 0.5, Math.PI * 0.9);
      c.stroke();
    });
    put('paper', (c) => strokeAll(c, [ell(px, py, R * 0.62, R * 0.62, 20), [at(sP, X0, hb - 0.006), at(sP, X1, hb - 0.006)]], sw * 0.9));
  }
}

// ---- Melencolia I (1514) ----------------------------------------------------------------

// The outline of a run (as ribbon() would fill it), as a polygon.
function outline(run) {
  const n = run.length;
  const L = [];
  const R = [];
  for (let i = 0; i < n; i++) {
    const a = run[Math.max(0, i - 1)];
    const b = run[Math.min(n - 1, i + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    const w = run[i][2];
    L.push([run[i][0] - (dy / l) * w, run[i][1] + (dx / l) * w]);
    R.push([run[i][0] + (dy / l) * w, run[i][1] - (dx / l) * w]);
  }
  return orient(L.concat(R.reverse()));
}

// The truncated rhombohedron: a cube drawn out along a diagonal until its faces are
// rhombi of 72 and 108 degrees, its two sharp corners cut off square to that diagonal.
// Faces as lists of 3-D points (z up), centred on the origin.
function solid(cut = 0.42) {
  const c = Math.sqrt((1 + 2 * Math.cos((72 * Math.PI) / 180)) / 3);
  const sa = Math.sqrt(1 - c * c);
  const e = [0, 1, 2].map((k) => [sa * Math.cos((k * TAU) / 3), sa * Math.sin((k * TAU) / 3), c]);
  const add = (...v) => v.reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], [0, 0, 0]);
  const top = 3 * c;
  // clip a polygon to lo <= z <= hi
  const clipZ = (poly, lo, hi) => {
    let out = poly;
    for (const [sgn, lim] of [[1, lo], [-1, hi]]) {
      const res = [];
      for (let i = 0; i < out.length; i++) {
        const a = out[i];
        const b = out[(i + 1) % out.length];
        const ia = sgn * (a[2] - lim) >= 0;
        const ib = sgn * (b[2] - lim) >= 0;
        if (ia) res.push(a);
        if (ia !== ib) {
          const t = (lim - a[2]) / (b[2] - a[2]);
          res.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, lim]);
        }
      }
      out = res;
    }
    return out;
  };
  const faces = [];
  for (let k = 0; k < 3; k++) {
    const i = (k + 1) % 3;
    const j = (k + 2) % 3;
    faces.push(clipZ([[0, 0, 0], e[i], add(e[i], e[j]), e[j]], cut, top - cut));
    faces.push(clipZ([e[k], add(e[k], e[i]), add(e[k], e[i], e[j]), add(e[k], e[j])], cut, top - cut));
  }
  const f = cut / c;
  const apex = add(e[0], e[1], e[2]);
  faces.push(e.map((v) => v.map((q) => q * f)));
  faces.push(e.map((v) => apex.map((q, m) => q - v[m] * f)));
  return faces.map((fc) => fc.map(([x, y, z]) => [x - apex[0] / 2, y - apex[1] / 2, z - top / 2]));
}

function melencolia(P, W, H, { horizon = 0.6 } = {}) {
  const put = press(P, 'lampblack', 'verditer');
  const r = rng(1514);
  const nz = noise(14);
  const U = Math.min(H, W / 1.5);
  const hz = H * horizon;
  const Y = (h) => hz - h * U;
  const g = Math.max(2.8, U * 0.0098);
  const step = Math.max(3, U * 0.012);
  const sw = Math.max(0.8, U * 0.0022);
  const gd = Math.max(6, U * 0.014);
  const hTop = hz / U; // the top of the plate, in U up from the ground
  // The group runs from the sphere at X(-1) to the wing at X(0.47), placed so the figure
  // is in the first two-thirds of a wide plate; the building closes the right.
  const xg = Math.max(W * 0.68 - U * 0.47, U * 1.02);
  const X = (u) => xg + u * U;
  const xB = X(0.1); // the corner of the building
  const hS = 0.2; // the sea's horizon
  const hN = 0.08; // the near shore
  const hT = 0.062; // the step she sits on
  const yS = Y(hS);
  const hc = clamp(hTop * 0.6, 0.36, 0.95);
  const xc = Math.max(X(-1.0), W * 0.1, U * 0.18);
  const yc = Y(hc);
  const xr = xc + U * 0.05;
  const R0 = (hc + 0.14) * U; // the rainbow's outer radius, about a point on the ground

  // ---- the sky: engraved in level lines, closer toward the top; the comet blazing low in it
  const sky = rect(-20, -20, xB, yS);
  {
    const box = [-20, xB, -20, yS];
    const T = grid((x, y) => {
      const d = Math.hypot(x - xc, y - yc) / U;
      return 0.32 + 0.36 * smooth(yS, Y(hS + 0.6), y) + 0.06 * nz(x / (U * 0.25), y / (U * 0.06), 2) - 1.6 * Math.exp(-d / 0.05) - 0.4 * Math.exp(-d / 0.15);
    }, box, gd);
    put.plain(inked(family(r, box, 0, g * 0.85, step * 3), T));
    // the rainbow: bands of the light block between fine dark lines
    const bands = [];
    const lines = [];
    for (let k = 0; k < 4; k++) {
      const rr = R0 - k * U * 0.024;
      const run = [];
      const ln = [];
      for (let i = 0; i <= 72; i++) {
        const a = Math.PI * (1 + i / 72);
        run.push([xr + Math.cos(a) * rr, Y(0) + Math.sin(a) * rr, U * 0.0085]);
        ln.push([xr + Math.cos(a) * (rr + U * 0.012), Y(0) + Math.sin(a) * (rr + U * 0.012)]);
      }
      if (k < 3) bands.push(run);
      lines.push(ln);
    }
    put.over(within([sky], (c) => ribbons(c, bands)));
    put.plain(within([sky], (c) => strokeAll(c, lines, sw * 0.6, false)));
    // the comet: a ball of light, its rays cut long into the sky
    const cr = U * 0.02;
    const rays = [];
    const n = 26;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + 0.1;
      const len = U * (i % 2 ? 0.09 : 0.19) * (0.75 + 0.5 * r());
      const p0 = cr * 1.1;
      rays.push([[0, 0.5, 1].map((t) => [xc + Math.cos(a) * (p0 + len * t), yc + Math.sin(a) * (p0 + len * t)]), sw * (i % 2 ? 2.5 : 3.6), 0]);
    }
    put('paper', (c) => {
      fillAll(c, [ell(xc, yc, cr * 1.7, cr * 1.7, 24)]);
      horns(c, rays);
    });
    put('light', (c) => fillAll(c, [ell(xc, yc, cr, cr, 20)]));
    put.plain((c) => strokeAll(c, [ell(xc, yc, cr, cr, 20)], sw * 0.7));
  }

  // ---- the sea, a far shore with a town on it, and the near ground
  {
    const sea = rect(-20, yS, xB, Y(hN));
    tonal(put, [sea], family(r, bounds([sea]), 0, g * 0.8, step * 3), (x, y) => -0.3 + 0.5 * smooth(yS, Y(hN), y) + 0.15 * nz(x / (U * 0.15), y / (U * 0.02), 1));
    const x1 = Math.max(X(-1.15), W * 0.12);
    const hill = [[-20, yS + 1]];
    for (let x = -20; x <= x1 + 1; x += U * 0.015) hill.push([x, yS - U * (0.01 + 0.016 * Math.sin(x / (U * 0.06) + 1) ** 2) * smooth(x1, x1 - U * 0.15, x)]);
    hill.push([x1, yS + 1]);
    const town = [];
    const rt = rng(31);
    for (let x = U * 0.02; x < x1 - U * 0.12; x += U * (0.016 + rt() * 0.012)) {
      const w = U * (0.01 + rt() * 0.008);
      const h = U * (0.008 + rt() * 0.012);
      const base = yS - U * 0.008;
      town.push(orient([[x, base], [x, base - h], [x + w / 2, base - h - w * 0.6], [x + w, base - h], [x + w, base]]));
      if (rt() < 0.15) town.push(rect(x + w * 0.3, base - h - U * 0.035, x + w * 0.7, base - h));
    }
    put('light', (c) => fillAll(c, [orient(hill)]));
    put.plain(within([orient(hill)], inked(family(r, bounds([hill]), 0, g * 0.7, step * 2), () => 0.3)));
    put('dark', (c) => fillAll(c, town));
    // the ground, with the shadows of the things lying on it
    const ground = rect(-20, Y(hN), W + 20, H + 20);
    const shade = [[X(-0.98), Y(-0.03), 0.07, 0.014], [X(-0.6), Y(-0.01), 0.22, 0.02], [X(-0.36), Y(0.02), 0.1, 0.012]];
    const Tg = grid((x, y) => {
      let t = 0.28 + 0.3 * smooth(Y(hN), hz + U * 0.15, y) + 0.1 * nz(x / (U * 0.12), y / (U * 0.025), 2);
      for (const [sx, sy, rx, ry] of shade) t += 0.5 * Math.exp(-(((x - sx) / (rx * U)) ** 2) - ((y - sy) / (ry * U)) ** 2);
      return t;
    }, bounds([ground]), gd);
    tonal(put, [ground], family(r, bounds([ground]), 0, g, step * 3), Tg, { clip: false });
    put('paper', (c) => strokeAll(c, [[[-20, Y(hN)], [xB, Y(hN)]]], sw * 1.2, false));
  }

  // ---- the building: a wall of squared stone and the step at its foot
  {
    const wall = rect(xB, -20, W + 20, Y(hT));
    const T = grid((x, y) => 0.26 + 0.12 * smooth(xB, xB + U * 0.5, x) + 0.08 * smooth(Y(0.2), Y(0.9), y) + 0.06 * nz(x / (U * 0.1), y / (U * 0.1), 2), bounds([wall]), gd);
    tonal(put, [wall], family(r, bounds([wall]), 0, g, step * 3), T, { clip: false });
    const joints = [];
    const course = 0.07;
    for (let h = hT, k = 0; h < hTop + 0.1; h += course, k++) {
      joints.push([[xB, Y(h)], [W + 20, Y(h)]]);
      for (let x = xB + (k % 2 ? 0.09 : 0.03) * U; x < W + 20; x += U * 0.16) joints.push([[x, Y(h)], [x, Y(h + course)]]);
    }
    put('paper', (c) => strokeAll(c, joints, sw * 0.8, false));
    put('paper', (c) => fillAll(c, [rect(xB, -20, xB + U * 0.01, Y(hT))]));
    const x0 = xB - U * 0.03;
    const st = rect(x0, Y(hT), W + 20, Y(-0.006));
    tonal(put, [st], family(r, bounds([st]), 0, g * 0.8, step * 3), (x, y) => -0.1 + 0.5 * smooth(Y(hT), Y(-0.006), y), { clip: false });
    put('paper', (c) => strokeAll(c, [[[x0, Y(-0.006)], [x0, Y(hT)], [W + 20, Y(hT)]]], sw * 1.6, false));
    put.plain((c) => strokeAll(c, [[[x0, Y(-0.006)], [W + 20, Y(-0.006)]], [[x0, Y(hT) + sw * 1.6], [W + 20, Y(hT) + sw * 1.6]]], sw * 1.1, false));
  }
  // the magic square: four by four cells, cut into a tablet on the wall
  {
    const s = U * 0.12;
    const x0 = X(0.56);
    const y0 = Y(0.33);
    const cell = s / 4;
    put('paper', (c) => fillAll(c, [rect(x0 - U * 0.016, y0 - U * 0.016, x0 + s + U * 0.016, y0 + s + U * 0.016)]));
    put('dark', (c) => fillAll(c, [rect(x0 - U * 0.01, y0 - U * 0.01, x0 + s + U * 0.01, y0 + s + U * 0.01)]));
    const cells = [];
    const marks = [];
    const rm = rng(16);
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        const a = x0 + i * cell + cell * 0.1;
        const b = y0 + j * cell + cell * 0.1;
        cells.push(rect(a, b, a + cell * 0.8, b + cell * 0.8));
        // a nick in each, as if a figure were cut there
        const k = Math.floor(rm() * 3);
        const cx = a + cell * 0.4;
        const cy = b + cell * 0.4;
        const q = cell * 0.16;
        if (k === 0) marks.push([[cx - q, cy - q], [cx + q, cy - q], [cx - q * 0.4, cy + q * 1.2]]);
        else if (k === 1) marks.push([[cx, cy - q * 1.2], [cx, cy + q * 1.2]]);
        else marks.push([[cx - q, cy - q], [cx + q, cy - q], [cx + q, cy + q], [cx - q, cy + q], [cx - q, cy - q]]);
      }
    }
    put('light', (c) => fillAll(c, cells));
    put.plain((c) => strokeAll(c, marks, sw * 0.9, false));
  }
  // the bell on a bracket, its rope hanging down
  {
    const bx = X(0.66);
    const by = Y(0.45);
    const bs = U * 0.045;
    const bell = orient(spline([[bx - bs * 0.18, by - bs * 0.55], [bx + bs * 0.18, by - bs * 0.55], [bx + bs * 0.35, by - bs * 0.2], [bx + bs * 0.4, by + bs * 0.25], [bx + bs * 0.58, by + bs * 0.42], [bx - bs * 0.58, by + bs * 0.42], [bx - bs * 0.4, by + bs * 0.25], [bx - bs * 0.35, by - bs * 0.2]], 4));
    put('paper', (c) => strokeAll(c, [bell], sw * 3));
    put('dark', (c) => {
      fillAll(c, [bell]);
      strokeAll(c, [[[X(0.58), by - bs * 1.1], [X(0.58), by - bs * 0.9], [bx, by - bs * 0.9], [bx, by - bs * 0.5]]], sw * 2.4, false);
      strokeAll(c, [[[bx + bs * 0.12, by + bs * 0.42], [bx + bs * 0.14, Y(0.36)]]], sw * 0.9, false);
    });
    put('light', (c) => ribbons(c, [lens([[bx - bs * 0.16, by - bs * 0.38], [bx - bs * 0.26, by], [bx - bs * 0.38, by + bs * 0.32]], sw * 1.8)]));
  }
  // the hourglass in its frame, the sand run half through
  {
    const hx = X(0.36);
    const hy = Y(0.465);
    const w = U * 0.035;
    const h = U * 0.085;
    const frame = [rect(hx - w * 0.7, hy - h * 0.56, hx + w * 0.7, hy - h * 0.47), rect(hx - w * 0.7, hy + h * 0.47, hx + w * 0.7, hy + h * 0.56), rect(hx - w * 0.68, hy - h * 0.5, hx - w * 0.54, hy + h * 0.5), rect(hx + w * 0.54, hy - h * 0.5, hx + w * 0.68, hy + h * 0.5)];
    const glass = orient([[hx - w * 0.45, hy - h * 0.46], [hx + w * 0.45, hy - h * 0.46], [hx + w * 0.06, hy], [hx + w * 0.45, hy + h * 0.46], [hx - w * 0.45, hy + h * 0.46], [hx - w * 0.06, hy]]);
    const sand = [orient([[hx - w * 0.2, hy - h * 0.2], [hx + w * 0.2, hy - h * 0.2], [hx, hy]]), orient([[hx - w * 0.42, hy + h * 0.46], [hx + w * 0.42, hy + h * 0.46], [hx, hy + h * 0.24]])];
    put('paper', (c) => fillAll(c, [rect(hx - w * 0.8, hy - h * 0.62, hx + w * 0.8, hy + h * 0.62)]));
    put('light', (c) => fillAll(c, [glass]));
    put('dark', (c) => {
      fillAll(c, [...frame, ...sand]);
      strokeAll(c, [glass], sw * 0.8);
      strokeAll(c, [[[hx, hy], [hx, hy + h * 0.24]]], sw * 0.6, false);
    });
  }
  // the scales, hung from a beam out from the corner of the building
  {
    const sx = X(0.0);
    const sy = Y(0.515);
    const half = U * 0.045;
    const pans = [[sx - half, Y(0.43)], [sx + half, Y(0.445)]];
    const strings = [];
    for (const [px, py] of pans) strings.push([[px, sy], [px - U * 0.017, py]], [[px, sy], [px + U * 0.017, py]]);
    put('dark', (c) => {
      strokeAll(c, [[[xB + U * 0.01, sy - U * 0.025], [sx, sy - U * 0.025], [sx, sy]], [[sx - half, sy + U * 0.003], [sx + half, sy - U * 0.003]]], sw * 1.5, false);
      strokeAll(c, strings, sw * 0.6, false);
      c.beginPath();
      for (const [px, py] of pans) {
        c.moveTo(px - U * 0.022, py);
        c.quadraticCurveTo(px, py + U * 0.028, px + U * 0.022, py);
        c.closePath();
      }
      c.fill();
    });
  }

  // ---- the ladder, standing behind the putto and running up out of the picture
  {
    const lean = 0.25;
    const top = hTop + 0.05;
    const foot = [X(-0.3), X(-0.2)];
    const at = (x, h) => [x + lean * h * U, Y(h)];
    const rails = foot.map((x) => [at(x, 0), at(x, top)]);
    const rungs = [];
    for (let h = 0.07; h < top; h += 0.095) rungs.push([at(foot[0], h), at(foot[1], h)]);
    put('paper', (c) => strokeAll(c, [...rails, ...rungs], sw * 5.5, false));
    put('dark', (c) => {
      strokeAll(c, rails, sw * 3.2, false);
      strokeAll(c, rungs, sw * 2.2, false);
    });
    put('paper', (c) => strokeAll(c, rails.map(([a, b]) => [[a[0] - sw * 0.9, a[1]], [b[0] - sw * 0.9, b[1]]]), sw * 0.7, false));
  }

  // ---- the great stone, tipped on an edge: lit from the left, each facet ruled its own way
  {
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const unit = (a) => {
      const m = Math.hypot(a[0], a[1], a[2]);
      return [a[0] / m, a[1] / m, a[2] / m];
    };
    const outward = (f) => {
      const ctr = f.reduce((s, p) => [s[0] + p[0], s[1] + p[1], s[2] + p[2]], [0, 0, 0]);
      const n = unit(cross(sub(f[1], f[0]), sub(f[2], f[0])));
      return dot(n, ctr) < 0 ? [-n[0], -n[1], -n[2]] : n;
    };
    const F0 = solid(0.42);
    // turn it to rest on one of its pentagons, then about the upright, tip it, and look
    // down on it a little
    const a = outward(F0[0]);
    const v = cross(a, [0, 0, -1]);
    const cc = -a[2];
    const kk = 1 / (1 + cc);
    const Rm = [
      [v[0] * v[0] * kk + cc, v[0] * v[1] * kk - v[2], v[0] * v[2] * kk + v[1]],
      [v[1] * v[0] * kk + v[2], v[1] * v[1] * kk + cc, v[1] * v[2] * kk - v[0]],
      [v[2] * v[0] * kk - v[1], v[2] * v[1] * kk + v[0], v[2] * v[2] * kk + cc],
    ];
    const [spin, lean, elev] = [Math.PI / 2, 0.3, 0.25];
    const tf = (p) => {
      let q = [dot(Rm[0], p), dot(Rm[1], p), dot(Rm[2], p)];
      q = [q[0] * Math.cos(spin) - q[1] * Math.sin(spin), q[0] * Math.sin(spin) + q[1] * Math.cos(spin), q[2]];
      q = [q[0] * Math.cos(lean) - q[2] * Math.sin(lean), q[1], q[0] * Math.sin(lean) + q[2] * Math.cos(lean)];
      return [q[0], q[1] * Math.cos(elev) - q[2] * Math.sin(elev), q[1] * Math.sin(elev) + q[2] * Math.cos(elev)];
    };
    const F = F0.map((f) => f.map(tf));
    let zmin = Infinity;
    for (const f of F) for (const p of f) zmin = Math.min(zmin, p[2]);
    const k = U * 0.2;
    const cx = X(-0.64);
    const proj = ([x, , z]) => [cx + x * k, Y(0) - (z - zmin) * k];
    const L = unit([-0.55, -0.55, 0.62]);
    const shapes = [];
    for (const f of F) {
      const n = outward(f);
      if (n[1] >= -0.02) continue; // turned away (we look along +y)
      const lit = dot(n, L);
      const pts = orient(f.map(proj));
      // rule each face along its longest edge
      let best = 0;
      let ang = 0;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const q = pts[(i + 1) % pts.length];
        const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (d > best) {
          best = d;
          ang = Math.atan2(q[1] - p[1], q[0] - p[0]);
        }
      }
      shapes.push({ pts, lit, ang, tri: f.length === 3 });
    }
    const all = shapes.map((q) => q.pts);
    put('paper', (c) => strokeAll(c, all, sw * 3));
    for (const { pts, lit, ang, tri } of shapes) {
      const t0 = tri ? -0.75 : lerp(0.9, -0.45, smooth(-0.2, 0.9, lit));
      const box = bounds([pts], 2);
      tonal(put, [pts], family(r, box, ang, g * 0.7, step * 2), (x, y) => t0 + (0.15 * (y - box[2])) / (box[3] - box[2]));
    }
    put.plain((c) => strokeAll(c, all, sw * 1.4));
  }

  // ---- the millstone, and the putto on it scribbling on a slate
  {
    const mx = X(-0.36);
    const mr = U * 0.075;
    const my = Y(0.03);
    const th = U * 0.045;
    const topF = ell(mx, my - th, mr, mr * 0.3, 28);
    const body = orient([[mx - mr, my - th], ...Array.from({ length: 15 }, (_, i) => [mx - mr * Math.cos((i / 14) * Math.PI), my + mr * 0.3 * Math.sin((i / 14) * Math.PI)]), [mx + mr, my - th]]);
    put('paper', (c) => strokeAll(c, [body, topF], sw * 2.5));
    tonal(put, [body], family(r, bounds([body], 2), Math.PI / 2, g * 0.75, step), (x) => 0.25 + 0.6 * smooth(mx - mr, mx + mr, x));
    tonal(put, [topF], family(r, bounds([topF], 2), 0, g * 0.75, step * 2), () => -0.3);
    put.plain((c) => {
      strokeAll(c, [body, topF], sw);
      fillAll(c, [ell(mx, my - th, mr * 0.12, mr * 0.04, 12)]);
    });
    // the putto, sitting on the stone, its slate on its knee
    const s = U * 0.1;
    const M = (u, v) => [mx + u * s, my - th - v * s];
    const S = (list, n = 4) => orient(spline(list.map(([u, v]) => M(u, v)), n));
    const wing = S([[0.18, 0.62], [0.3, 0.9], [0.5, 1.12], [0.62, 1.08], [0.6, 0.88], [0.48, 0.66], [0.32, 0.5]]);
    const torso = S([[-0.05, 0.05], [0.3, 0.02], [0.35, 0.3], [0.25, 0.72], [0.05, 0.82], [-0.15, 0.62], [-0.15, 0.3]]);
    const legs = S([[-0.1, 0.1], [-0.55, 0.15], [-0.62, 0.05], [-0.55, -0.25], [-0.45, -0.28], [-0.42, 0.0], [0.1, -0.02]]);
    const head = ell(...M(0.06, 1.08), s * 0.26, s * 0.27, 18);
    const slate = orient([M(-0.68, 0.36), M(-0.32, 0.58), M(-0.18, 0.28), M(-0.52, 0.04)]);
    const arm = [M(0.0, 0.58), M(-0.25, 0.46), M(-0.42, 0.4)];
    put('paper', (c) => strokeAll(c, [torso, legs, head, wing, slate], sw * 2.5));
    tonal(put, [wing], family(r, bounds([wing], 2), 1.0, g * 0.6, step), (x, y) => -0.2 + 0.6 * smooth(M(0, 1.1)[1], M(0, 0.5)[1], y));
    put.plain((c) => {
      strokeAll(c, [wing], sw * 0.9);
      strokeAll(c, [[M(0.28, 0.64), M(0.5, 1.0)], [M(0.38, 0.6), M(0.58, 0.92)]], sw * 0.6, false);
    });
    tonal(put, [torso, legs, head], family(r, bounds([torso, legs, head], 2), -0.9, g * 0.7, step), (x) => -0.2 + 0.9 * smooth(mx - s * 0.2, mx + s * 0.4, x));
    // curls
    const curls = [];
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * (0.05 + i * 0.12);
      const [hx, hy] = M(0.06, 1.08);
      curls.push(ell(hx + Math.cos(a) * s * 0.24, hy - Math.sin(a) * s * 0.24, s * 0.075, s * 0.07, 10));
    }
    put('dark', (c) => {
      fillAll(c, [slate]);
      strokeAll(c, [torso, legs, head], sw * 0.9);
      strokeAll(c, curls, sw * 0.9);
      horns(c, [[arm, sw * 3.2, sw * 2.4]]);
    });
    put('paper', (c) => strokeAll(c, [[M(-0.58, 0.15), M(-0.38, 0.32)], [M(-0.52, 0.27), M(-0.38, 0.38)]], sw * 0.6, false));
  }

  // ---- the sphere, in front of the stone
  {
    const cx = X(-0.98);
    const rr = U * 0.05;
    const cy = Y(-0.03) - rr;
    const disc = ell(cx, cy, rr, rr, 32);
    // circles closing in on a point at the shadowed side
    const dx = 0.62;
    const dy = 0.78;
    const arcs = [];
    for (let k = -1; k <= 16; k++) {
      const q = 1.06 - k * 0.062;
      const ox = cx + dx * rr * (1 - q);
      const oy = cy + dy * rr * (1 - q);
      const pts = [];
      for (let i = 0; i <= 32; i++) {
        const a = (i / 32) * TAU;
        pts.push([ox + Math.cos(a) * rr * Math.max(q, 0.02), oy + Math.sin(a) * rr * Math.max(q, 0.02)]);
      }
      arcs.push(pts);
    }
    put('paper', (c) => strokeAll(c, [disc], sw * 2.5));
    tonal(put, [disc], curves(arcs), (x, y) => -0.7 + 1.6 * smooth(-0.9, 0.9, ((x - cx) * dx + (y - cy) * dy) / rr));
    put.plain((c) => strokeAll(c, [disc], sw));
  }

  // ---- the dog, starved and asleep, curled on the ground before the stone, its chin
  // on its paws
  {
    const s = U * 0.17;
    const dx = X(-0.6);
    const dy = Y(-0.035);
    const M = (u, v) => [dx + u * s, dy - v * s];
    const S = (list, n = 4) => orient(spline(list.map(([u, v]) => M(u, v)), n));
    const body = S([[-0.44, 0.12], [-0.44, 0.32], [-0.3, 0.44], [0.0, 0.5], [0.3, 0.53], [0.48, 0.44], [0.56, 0.26], [0.5, 0.08], [0.34, 0.0], [0.0, 0.02], [-0.3, 0.02]]);
    const head = S([[-0.4, 0.2], [-0.42, 0.36], [-0.52, 0.45], [-0.64, 0.43], [-0.71, 0.33], [-0.84, 0.25], [-0.91, 0.18], [-0.87, 0.12], [-0.7, 0.11], [-0.52, 0.13]]);
    const paws = S([[-0.4, 0.1], [-0.92, 0.1], [-0.97, 0.05], [-0.92, 0.0], [-0.4, 0.0]], 2);
    const ear = S([[-0.57, 0.43], [-0.46, 0.46], [-0.37, 0.33], [-0.39, 0.18], [-0.47, 0.24], [-0.52, 0.34]], 3);
    const tail = [M(0.5, 0.1), M(0.44, 0.0), M(0.2, -0.03), M(-0.02, -0.01)];
    const thigh = spline([[0.38, 0.48], [0.3, 0.3], [0.2, 0.1], [0.04, 0.05], [-0.06, 0.06]].map(([u, v]) => M(u, v)), 4, false);
    put('paper', (c) => strokeAll(c, [body, head, paws], sw * 2.5));
    tonal(put, [body], family(r, bounds([body], 2), 0.05, g * 0.65, step), (x, y) => -0.25 + 0.95 * smooth(M(0, 0.5)[1], M(0, 0.02)[1], y));
    put.plain((c) => strokeAll(c, [body], sw * 0.9));
    const ribs = [];
    for (let u = -0.3; u < 0.12; u += 0.085) ribs.push(lens(spline([M(u, 0.42), M(u + 0.045, 0.28), M(u + 0.025, 0.12)], 3, false), sw * 1.1));
    put('dark', (c) => {
      ribbons(c, ribs);
      strokeAll(c, [thigh], sw * 1.2, false);
    });
    put('paper', (c) => strokeAll(c, [spline([M(-0.32, 0.43), M(0.0, 0.49), M(0.3, 0.515)], 3, false)], sw * 0.9, false));
    tonal(put, [paws], family(r, bounds([paws], 2), 0, g * 0.6, step), () => 0.2);
    tonal(put, [head], family(r, bounds([head], 2), -0.35, g * 0.6, step), (x, y) => -0.2 + 0.8 * smooth(M(0, 0.38)[1], M(0, 0.12)[1], y));
    put('dark', (c) => {
      strokeAll(c, [head, paws], sw * 0.9);
      strokeAll(c, [[M(-0.82, 0.05), M(-0.82, 0.1)], [M(-0.88, 0.05), M(-0.88, 0.09)]], sw * 0.7, false);
      fillAll(c, [ear, ell(...M(-0.885, 0.17), s * 0.018, s * 0.015, 8)]);
      horns(c, [[tail, sw * 2.8, sw * 0.6]]);
      strokeAll(c, [[M(-0.68, 0.33), M(-0.62, 0.32)]], sw * 1.1, false);
    });
  }

  // ---- the tools of the work she has let fall: a saw, a rule and nails on the ground
  {
    const [x0, y0] = [X(-0.9), Y(-0.125)];
    const [x1, y1] = [X(-0.67), Y(-0.065)];
    const l = Math.hypot(x1 - x0, y1 - y0);
    const ux = (x1 - x0) / l;
    const uy = (y1 - y0) / l;
    const at = (t, o) => [x0 + ux * t * l - uy * o * U, y0 + uy * t * l + ux * o * U];
    const blade = orient([at(0, -0.016), at(1, -0.008), at(1, 0.006), at(0, 0.012)]);
    const teeth = [];
    for (let t = 0.02; t < 0.98; t += 0.035) teeth.push(at(t, 0.012 - 0.006 * t), at(t + 0.0175, 0.02 - 0.006 * t));
    const grip = orient([at(-0.02, -0.03), at(-0.2, -0.04), at(-0.24, 0.0), at(-0.2, 0.03), at(-0.02, 0.026)]);
    const eye = orient([at(-0.07, -0.016), at(-0.17, -0.02), at(-0.18, 0.006), at(-0.08, 0.01)]);
    const [r0, r1] = [[X(-0.3), Y(-0.07)], [X(-0.07), Y(-0.13)]];
    const rl = Math.hypot(r1[0] - r0[0], r1[1] - r0[1]);
    const rx = (r1[0] - r0[0]) / rl;
    const ry = (r1[1] - r0[1]) / rl;
    const rw = U * 0.016;
    const rule = orient([r0, r1, [r1[0] - ry * rw, r1[1] + rx * rw], [r0[0] - ry * rw, r0[1] + rx * rw]]);
    const ticks = [];
    for (let t = 0.05; t < 1; t += 0.05) ticks.push([[r0[0] + rx * t * rl, r0[1] + ry * t * rl], [r0[0] + rx * t * rl - ry * rw * (t * 20 % 2 < 1 ? 0.6 : 0.35), r0[1] + ry * t * rl + rx * rw * (t * 20 % 2 < 1 ? 0.6 : 0.35)]]);
    const nails = [];
    const rn = rng(9);
    for (let i = 0; i < 4; i++) {
      const nx = X(-0.52 + i * 0.045 + rn() * 0.02);
      const ny = Y(-0.085 - rn() * 0.03);
      const a = -0.4 + rn() * 2.5;
      nails.push([[nx, ny], [nx + Math.cos(a) * U * 0.035, ny + Math.sin(a) * U * 0.035]]);
    }
    put('paper', (c) => {
      strokeAll(c, [blade, grip, rule], sw * 2.5);
      strokeAll(c, nails, sw * 4, false);
    });
    put('light', (c) => fillAll(c, [blade, grip, rule]));
    put('paper', (c) => fillAll(c, [eye]));
    put('dark', (c) => {
      strokeAll(c, [blade, grip, rule, eye], sw * 0.9);
      strokeAll(c, [teeth], sw * 0.8, false);
      strokeAll(c, ticks, sw * 0.6, false);
      strokeAll(c, nails, sw * 1.4, false);
      fillAll(c, nails.map(([p]) => ell(p[0], p[1], sw * 1.8, sw * 1.8, 8)));
      strokeAll(c, [[at(0.1, -0.006), at(0.9, -0.003)]], sw * 0.6, false);
    });
  }

  // ---- Melancholy herself: winged, seated on the step at the foot of the building, her
  // cheek on her fist and her elbow on her knee, the dividers idle in her other hand and a
  // book shut on her lap
  {
    const F = U * 0.44;
    const fx = X(0.2);
    const fy = Y(0);
    const M = (u, v) => [fx + u * F, fy - v * F];
    const S = (list, n = 4) => orient(spline(list.map(([u, v]) => M(u, v)), n));
    const O = (list, n = 4) => spline(list.map(([u, v]) => M(u, v)), n, false);
    // the wing, feather by feather: the long flight feathers first, then two rows of
    // coverts over their roots
    {
      const feather = (root, tip, w, bend) => {
        const mx = (root[0] + tip[0]) / 2;
        const my = (root[1] + tip[1]) / 2;
        const l = Math.hypot(tip[0] - root[0], tip[1] - root[1]);
        const nx = (tip[1] - root[1]) / l;
        const ny = -(tip[0] - root[0]) / l;
        const pts = spline([root, [mx + nx * bend * l, my + ny * bend * l], tip], 4, false);
        const run = lens(pts, w, 0.8);
        return { poly: outline(run), pts, shade: lens(pts.map(([x, y]) => [x - nx * w * 0.45, y - ny * w * 0.45]), w * 0.4, 0.6) };
      };
      const tipAt = (t) => {
        const a = [0.17, 0.5];
        const b = [0.5, 0.36];
        const e = [0.66, 0.04];
        const q = 1 - t;
        return M(q * q * a[0] + 2 * q * t * b[0] + t * t * e[0], q * q * a[1] + 2 * q * t * b[1] + t * t * e[1]);
      };
      const rows = [];
      for (let i = 9; i >= 0; i--) {
        const t = i / 9;
        rows.push(feather(M(lerp(0.08, 0.36, t), lerp(0.66, 0.8, t)), tipAt(t), F * (0.034 + 0.016 * t), 0.06));
      }
      const edge = (t) => {
        const p = [[0.02, 0.68], [0.08, 0.8], [0.18, 0.87], [0.29, 0.88], [0.38, 0.83], [0.44, 0.74]];
        const f = t * (p.length - 1);
        const i = Math.min(p.length - 2, Math.floor(f));
        const u = f - i;
        return [lerp(p[i][0], p[i + 1][0], u), lerp(p[i][1], p[i + 1][1], u)];
      };
      for (const [n, drop, len, w] of [[10, 0.07, 0.22, 0.03], [12, 0.0, 0.13, 0.022]]) {
        for (let i = n - 1; i >= 0; i--) {
          const t = (i + 0.5) / n;
          const [u, v] = edge(t);
          const ru = u + 0.02;
          const rv = v - drop;
          rows.push(feather(M(ru, rv), M(ru + len * 0.45, rv - len * 0.9), F * w, 0.04));
        }
      }
      put('paper', (c) => strokeAll(c, rows.map((f) => f.poly), sw * 3));
      for (const f of rows) {
        put('paper', (c) => strokeAll(c, [f.poly], sw * 1.1));
        put('light', (c) => fillAll(c, [f.poly]));
        put.plain((c) => {
          ribbons(c, [f.shade]);
          strokeAll(c, [f.pts.slice(0, -1)], sw * 0.6, false);
        });
      }
    }
    const gown = S([[-0.27, 0.5], [-0.34, 0.46], [-0.39, 0.36], [-0.43, 0.22], [-0.49, 0.08], [-0.56, 0.0], [-0.3, -0.012], [-0.05, 0.0], [0.18, 0.0], [0.3, 0.012], [0.29, 0.12], [0.25, 0.28], [0.21, 0.42], [0.15, 0.52], [0.02, 0.535], [-0.12, 0.525], [-0.2, 0.52]], 4);
    const torso = S([[-0.06, 0.5], [0.15, 0.5], [0.18, 0.6], [0.16, 0.72], [0.07, 0.775], [-0.05, 0.765], [-0.1, 0.7], [-0.09, 0.6]], 4);
    const book = orient([M(-0.03, 0.535), M(0.11, 0.555), M(0.12, 0.505), M(-0.02, 0.485)]);
    const rarm = S([[0.15, 0.72], [0.2, 0.62], [0.18, 0.53], [0.07, 0.48], [-0.05, 0.46], [-0.11, 0.47], [-0.1, 0.52], [-0.01, 0.53], [0.09, 0.57], [0.11, 0.66]], 4);
    const hand = ell(...M(-0.11, 0.495), F * 0.032, F * 0.026, 12);
    const larm = S([[-0.02, 0.755], [-0.11, 0.765], [-0.2, 0.67], [-0.31, 0.53], [-0.29, 0.46], [-0.22, 0.47], [-0.13, 0.57], [-0.04, 0.65]], 4);
    const fore = S([[-0.32, 0.52], [-0.26, 0.47], [-0.2, 0.6], [-0.15, 0.75], [-0.16, 0.8], [-0.23, 0.8], [-0.26, 0.71]], 4);
    const fist = ell(...M(-0.18, 0.805), F * 0.044, F * 0.038, 14, -0.3);
    const [hx, hy] = M(-0.125, 0.875);
    const head = ell(hx, hy, F * 0.064, F * 0.08, 20, -0.3);
    const nose = orient([M(-0.183, 0.895), M(-0.205, 0.862), M(-0.18, 0.856)]);
    const hair = S([[-0.13, 0.955], [-0.06, 0.945], [-0.01, 0.89], [0.03, 0.8], [0.03, 0.7], [-0.02, 0.72], [-0.06, 0.8], [-0.09, 0.86]], 4);
    const keys = [O([[0.17, 0.5], [0.19, 0.44], [0.2, 0.36]], 3), O([[0.18, 0.5], [0.22, 0.43], [0.23, 0.37]], 3)];
    const purse = ell(...M(0.25, 0.33), F * 0.03, F * 0.042, 12, 0.2);
    const dividers = [[M(-0.11, 0.5), M(-0.24, 0.31)], [M(-0.11, 0.5), M(-0.17, 0.3)]];
    put('paper', (c) => strokeAll(c, [gown, torso, rarm, larm, fore, fist, head, hair], sw * 3.2));
    // the gown: heavy folds falling from the knee and over the step, deep shade under the
    // knee and at her back, the fall from the knee and the lap in the light
    const box = bounds([gown], 3);
    const gT = grid((x, y) => {
      const u = (x - fx) / F;
      const v = (fy - y) / F;
      let t = 0.32 + 0.45 * smooth(-0.02, 0.24, u);
      t += 0.5 * smooth(0.46, 0.3, v) * smooth(-0.4, -0.25, u) * smooth(0.2, 0.0, u);
      t -= 0.55 * smooth(-0.3, -0.46, u + 0.15 * (0.5 - v));
      t -= 0.45 * smooth(0.44, 0.52, v) * smooth(0.12, -0.08, u);
      return t + 0.12 * nz(x / (U * 0.03), y / (U * 0.12), 2);
    }, box, gd * 0.6);
    {
      const n = Math.max(8, Math.round((F * 0.7) / (g * 0.75)));
      const fan = [];
      for (let i = -1; i <= n + 1; i++) {
        const t = i / n;
        const top = [lerp(-0.3, 0.22, t), lerp(0.6, 0.6, t)];
        const knee = [lerp(-0.34, 0.24, t), lerp(0.46, 0.44, t)];
        const hem = [lerp(-0.6, 0.32, t), -0.02];
        const mid = [lerp(knee[0], hem[0], 0.5) - 0.03 * (1 - t), 0.22];
        fan.push(spline([top, knee, mid, hem].map(([u, v]) => M(u, v)), 6, false));
      }
      tonal(put, [gown], curves(fan), gT);
    }
    const folds = [
      [[-0.3, 0.45], [-0.37, 0.25], [-0.47, 0.03]],
      [[-0.24, 0.42], [-0.28, 0.22], [-0.35, 0.02]],
      [[-0.16, 0.44], [-0.18, 0.2], [-0.21, 0.02]],
      [[-0.06, 0.47], [-0.07, 0.25], [-0.09, 0.02]],
      [[0.06, 0.47], [0.08, 0.25], [0.07, 0.02]],
      [[0.16, 0.42], [0.19, 0.2], [0.21, 0.02]],
      [[-0.52, 0.05], [-0.42, 0.1], [-0.36, 0.03]],
      [[-0.22, 0.06], [-0.14, 0.11], [-0.07, 0.04]],
      [[0.0, 0.08], [0.1, 0.12], [0.16, 0.04]],
    ];
    put.plain((c) => ribbons(c, folds.map((p) => lens(O(p, 5), sw * 3, 0.6))));
    put('paper', (c) => ribbons(c, folds.slice(0, 6).map((p) => lens(O(p.map(([u, v]) => [u - 0.02, v]), 5), sw * 1.3, 0.6))));
    put.plain((c) => strokeAll(c, [gown], sw * 0.9));
    // the body and the arm across her lap
    tonal(put, [torso], family(r, bounds([torso], 2), 1.25, g * 0.7, step), (x) => 0.3 + 0.45 * smooth(fx - F * 0.05, fx + F * 0.15, x));
    put.plain((c) => strokeAll(c, [torso], sw * 0.9));
    put('dark', (c) => fillAll(c, [book]));
    put('paper', (c) => strokeAll(c, [[M(-0.025, 0.52), M(0.11, 0.54)]], sw * 0.7, false));
    tonal(put, [rarm], family(r, bounds([rarm], 2), 0.45, g * 0.7, step), (x, y) => 0.15 + 0.4 * smooth(M(0, 0.6)[1], M(0, 0.48)[1], y));
    put('light', (c) => fillAll(c, [hand]));
    put.plain((c) => strokeAll(c, [rarm, hand], sw * 0.9));
    // the propping arm, the fist, and the head bowed on it
    tonal(put, [larm], family(r, bounds([larm], 2), 0.9, g * 0.7, step), (x) => 0.05 + 0.4 * smooth(fx - F * 0.25, fx, x));
    put.plain((c) => strokeAll(c, [larm], sw * 0.9));
    tonal(put, [fore, fist], family(r, bounds([fore, fist], 2), -1.2, g * 0.7, step), (x) => 0.0 + 0.4 * smooth(fx - F * 0.27, fx - F * 0.15, x));
    put.plain((c) => strokeAll(c, [fore, fist], sw * 0.9));
    put('dark', (c) => fillAll(c, [hair]));
    put('paper', (c) => strokeAll(c, [O([[-0.09, 0.93], [-0.03, 0.88], [0.0, 0.8], [0.0, 0.73]], 3), O([[-0.06, 0.94], [-0.01, 0.9], [0.02, 0.82]], 3)], sw * 0.7, false));
    tonal(put, [head, nose], family(r, bounds([head, nose], 2), 0.55, g * 0.6, step), (x) => 0.45 + 0.3 * smooth(hx - F * 0.04, hx + F * 0.05, x));
    // the eye, white in the shadowed face, staring
    put('paper', (c) => fillAll(c, [ell(...M(-0.155, 0.885), F * 0.014, F * 0.008, 10, -0.3)]));
    put.plain((c) => {
      fillAll(c, [ell(...M(-0.162, 0.886), F * 0.006, F * 0.006, 8)]);
      strokeAll(c, [[M(-0.17, 0.85), M(-0.155, 0.845)]], sw * 0.8, false);
    });
    // a wreath of leaves on her hair
    const leaves = [];
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * (0.18 + i * 0.1);
      const [lx, ly] = [hx + Math.cos(a) * F * 0.068, hy - Math.sin(a) * F * 0.082];
      leaves.push(ell(lx, ly, F * 0.022, F * 0.01, 8, -a + Math.PI / 2 + 0.6));
    }
    put('paper', (c) => strokeAll(c, leaves, sw * 1.6));
    put('light', (c) => fillAll(c, leaves));
    // the purse and keys at her belt, the dividers in her hand
    put('paper', (c) => strokeAll(c, [purse, ...keys], sw * 2.4, false));
    put('dark', (c) => {
      strokeAll(c, [head], sw * 0.9);
      strokeAll(c, leaves, sw * 0.6);
      fillAll(c, [purse]);
      strokeAll(c, keys, sw * 1.2, false);
      strokeAll(c, dividers, sw * 1.4, false);
    });
  }
}

export const PRINTS_B = {
  'the-drawbridge': {
    title: 'The Drawbridge',
    artist: 'Giovanni Battista Piranesi',
    year: '1761',
    after: 'print',
    note: 'An imaginary prison of colossal arches and piers rises into the dark, a drawbridge let down on chains across its vaults, with stairs and timber walkways climbing between them, ropes and pulleys hanging, and tiny figures lost in the light from high openings.',
    inks: [
      ['irongall', '#5C2E32'],
      ['rosegrey', '#C09690'],
    ],
    draw: drawbridge,
  },
  'melencolia-i': {
    title: 'Melencolia I',
    artist: 'Albrecht D\u00fcrer',
    year: '1514',
    after: 'print',
    note: 'A winged woman sits brooding with her cheek on her fist among the idle tools of measure and craft, a great cut stone, a sphere, a starved sleeping dog and a ladder against the wall, while a comet blazes under a rainbow over the sea.',
    inks: [
      ['lampblack', '#423250'],
      ['verditer', '#88C0B8'],
    ],
    draw: melencolia,
  },
};
