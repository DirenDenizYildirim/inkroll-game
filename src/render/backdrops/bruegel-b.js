// Room IV backdrops (B): woodcut homages to paintings by Pieter Bruegel the Elder
// (c. 1525-1569), all in the public domain.  See vangogh.js for the conventions.
//
// Bruegel's world went out across Europe in engravings after his drawings, and these
// plates borrow the engraver's means: runs of parallel lines that swell to darken and
// thin to a hair to lighten, crossed where the shadow is deepest, and laid along the form
// (round a hill, along a furrow, down a wall).  Each line is cut as a ribbon whose width
// follows the tone it crosses (swelled()).  Every spot of the print is paper, the dark
// block, or the light block printed over it; put() makes a shape print as one of the
// three whatever was there before, so the picture is laid back to front like paint.
//
// Three pictures: the herd driven home under an autumn storm (a grey-violet bistre and a
// fawn), Icarus falling unnoticed into the bay (an olive bronze and a pale celadon), and the
// Tower of Babel over its harbour town (a chestnut and a pale smalt).  The dark block prints
// first, the light one over it.
//
// Shapes are laid out in units of U (the plate height on a wide plate, less on a narrow
// one) up from the ground line; positions across are fractions of W.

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
// Hatching is cheaper cut on one block alone where the other is known: put.both() lays a
// flat of both inks, light over dark, and put.cut() then cuts the light block only, so
// dark (or paper, where there is no dark) shows through; put.over() prints light over
// whatever is there without cutting the dark under it; put.plain() inks dark where there
// is no light to cut.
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

// Polygons are wound one way, so that any number of them fill as their union in one path.
function orient(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % pts.length];
    a += x0 * y1 - x1 * y0;
  }
  return a < 0 ? pts.slice().reverse() : pts;
}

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
  c.lineJoin = 'miter';
  c.miterLimit = 2.5;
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
  return out;
}

// A function of x sampled every d from a to b and read back by linear interpolation:
// profiles are asked for at every point of every cut, so they are worked out once.
function table(f, a, b, d = 2) {
  const n = Math.ceil((b - a) / d) + 2;
  const v = new Float64Array(n);
  for (let i = 0; i < n; i++) v[i] = f(a + i * d);
  return (x) => {
    const t = clamp((x - a) / d, 0, n - 1.0001);
    const i = Math.floor(t);
    return v[i] + (v[i + 1] - v[i]) * (t - i);
  };
}

// The same for a field over a box, sampled on a grid d apart.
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

// Parallel rows across a box at angle `ang`, `gap` apart, sampled every `step`, each
// gently waved: polylines for swelled().
function rows(r, [x0, x1, y0, y1], ang, gap, step, { wave = 0, freq = 0, jit = 0.2 } = {}) {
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
  const out = [];
  for (let t = t0 + gap * r() * 0.5; t <= t1; t += gap * (1 + (r() - 0.5) * jit)) {
    const ph = r() * TAU;
    const pts = [];
    for (let s = s0 - r() * step; s <= s1 + step; s += step) {
      const o = wave ? wave * Math.sin(s * freq + ph) : 0;
      pts.push([nx * (t + o) + dx * s, ny * (t + o) + dy * s]);
    }
    out.push(pts);
  }
  return out;
}

// Rows that follow a curve y = f(x): offsets `offs` below it (negative: above).
function contours(f, x0, x1, step, offs, wob = null) {
  const out = [];
  offs.forEach((o, k) => {
    const pts = [];
    for (let x = x0; x <= x1 + step; x += step) pts.push([x, f(x) + o + (wob ? wob(x, k) : 0)]);
    out.push(pts);
  });
  return out;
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

// The engraver's line: along each polyline, a cut whose half-width is hw(x, y, row),
// broken (and pointed) wherever that falls below `min`.  Returns a fill function for put();
// the path is built once, on first use, however many blocks it is cut on.
function swelled(list, hw, min = 0.3) {
  let path = null;
  return (c) => {
    if (!path) {
      path = new Path2D();
      list.forEach((pts, i) => {
        let run = [];
        let prev = null;
        for (const p of pts) {
          const w = hw(p[0], p[1], i);
          if (w > min) {
            if (!run.length && prev) run.push([prev[0], prev[1], 0]);
            run.push([p[0], p[1], w]);
          } else if (run.length) {
            run.push([p[0], p[1], 0]);
            if (run.length > 2) ribbon(path, run);
            run = [];
          }
          prev = p;
        }
        if (run.length > 1) ribbon(path, run);
      });
    }
    c.fill(path);
  };
}

// A tapering stroke (trunk, bough, mast) added to the current path: w0 wide at its first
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

// Clip to a polygon (or several) while fn draws.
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

// The polygon under a skyline y = f(x) from x0 to x1, down to `bottom`.
function under(f, x0, x1, bottom, step) {
  const pts = [];
  for (let x = x0; x <= x1 + step * 0.5; x += step) pts.push([x, f(x)]);
  pts.push([x1, bottom], [x0, bottom]);
  return pts;
}

// A bare tree as tapering strokes [pts, w0, w1]: a trunk forking into boughs and twigs
// that turn upward, as Bruegel drew them in winter.
function bareTree(r, x, y, h, w, { lean = 0, depth = 3, spread = 0.6, kids = 7 } = {}) {
  const out = [];
  const grow = (x0, y0, ang, len, wd, d) => {
    const n = Math.max(3, 7 - d);
    const pts = [[x0, y0]];
    let a = ang;
    let px = x0;
    let py = y0;
    for (let i = 1; i <= n; i++) {
      a += (r() - 0.5) * 0.32 + (-Math.PI / 2 - a) * 0.1;
      px += (Math.cos(a) * len) / n;
      py += (Math.sin(a) * len) / n;
      pts.push([px, py]);
    }
    const tip = d < depth ? 0.4 : 0.1;
    out.push([pts, wd, Math.max(0.5, wd * tip)]);
    if (d >= depth) return;
    const m = d === 0 ? kids + Math.floor(r() * 3) : 2 + Math.floor(r() * 2);
    for (let k = 0; k < m; k++) {
      const t = d === 0 ? lerp(0.32, 0.94, (k + r() * 0.6) / m) : lerp(0.3, 0.92, r());
      const i = Math.max(1, Math.min(n, Math.round(t * n)));
      const [bx, by] = pts[i];
      const la = Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]);
      const side = (k + d) % 2 ? 1 : -1;
      const ca = la + side * spread * (0.55 + r() * 0.8);
      const cl = len * (d === 0 ? lerp(0.5, 0.22, t) : 0.45 + r() * 0.25);
      grow(bx, by, ca, cl, Math.max(0.6, wd * lerp(1, tip, t) * 0.55), d + 1);
    }
  };
  grow(x, y, -Math.PI / 2 + lean, h, w, 0);
  return out;
}

// Figures as polygons in a local frame: x along the body (facing -x when dir is 1, i.e.
// these face left unless flipped), y up from the feet, in units of `s`.
function place(x, y, s, dir) {
  return (pts) => orient(pts.map(([a, b]) => [x - dir * a * s, y + b * s]));
}

const COW = [
  [0.53, -0.56], [0.42, -0.66], [0.1, -0.61], [-0.3, -0.66], [-0.45, -0.6], [-0.56, -0.52], [-0.61, -0.52],
  [-0.66, -0.45], [-0.72, -0.32], [-0.73, -0.25], [-0.67, -0.23], [-0.62, -0.3], [-0.55, -0.38], [-0.5, -0.33],
  [-0.44, -0.27], [-0.38, -0.3], [-0.2, -0.27], [0.05, -0.25], [0.25, -0.28], [0.34, -0.33], [0.5, -0.43],
];

// A cow walking, head low: body, legs mid-step (the far pair a shade behind), tail, horns
// and an ear.
function cow(x, y, s, dir, step = 0, horn = 1) {
  const T = place(x, y, s, dir);
  const parts = [T(COW)];
  const fore = (lx, sg) => T([[lx - 0.05, -0.34], [lx + 0.045, -0.32], [lx + 0.02 + sg * 0.6, -0.14], [lx + sg + 0.02, 0], [lx + sg - 0.035, 0], [lx - 0.03 + sg * 0.6, -0.14]]);
  const hind = (lx, sg) => T([[lx - 0.08, -0.3], [lx + 0.09, -0.44], [lx + 0.06 + sg * 0.5, -0.16], [lx + sg + 0.02, 0], [lx + sg - 0.035, 0], [lx + sg * 0.5 - 0.02, -0.14], [lx - 0.07, -0.24]]);
  parts.push(fore(-0.33, step * 0.1), fore(-0.24, -step * 0.08), hind(0.36, -step * 0.09), hind(0.43, step * 0.07));
  parts.push(T([[0.51, -0.55], [0.555, -0.5], [0.575, -0.22], [0.6, -0.12], [0.545, -0.12], [0.55, -0.22], [0.52, -0.47]]));
  if (horn) parts.push(T([[-0.58, -0.52], [-0.555, -0.6], [-0.6, -0.67], [-0.585, -0.59], [-0.62, -0.53]]));
  parts.push(T([[-0.57, -0.51], [-0.49, -0.56], [-0.53, -0.48]]));
  return parts;
}

const HORSE = [
  [0.48, -0.74], [0.2, -0.7], [-0.22, -0.76], [-0.34, -0.86], [-0.44, -0.92], [-0.52, -0.93], [-0.53, -1.0],
  [-0.57, -0.92], [-0.64, -0.83], [-0.72, -0.71], [-0.75, -0.64], [-0.69, -0.6], [-0.6, -0.66], [-0.5, -0.72],
  [-0.43, -0.62], [-0.42, -0.5], [-0.34, -0.44], [0.0, -0.42], [0.3, -0.45], [0.42, -0.5], [0.52, -0.58],
  [0.53, -0.68],
];

function horse(x, y, s, dir, step = 0) {
  const T = place(x, y, s, dir);
  const parts = [T(HORSE)];
  for (const [lx, sg] of [[-0.35, step * 0.12], [-0.24, -step * 0.08], [0.33, -step * 0.1], [0.44, step * 0.09]]) {
    parts.push(T([[lx - 0.055, -0.5], [lx + 0.05, -0.5], [lx + sg * 0.6 + 0.03, -0.2], [lx + sg + 0.035, -0.02], [lx + sg + 0.04, 0], [lx + sg - 0.045, 0], [lx + sg * 0.6 - 0.03, -0.2]]));
  }
  parts.push(T([[0.5, -0.72], [0.58, -0.64], [0.6, -0.36], [0.53, -0.38], [0.52, -0.6]]));
  parts.push(T([[-0.22, -0.76], [-0.34, -0.9], [-0.46, -0.97], [-0.52, -0.95], [-0.44, -0.9], [-0.33, -0.83]]));
  return parts;
}

// A peasant `s` tall, feet at (x, y), facing left (dir 1) or right (-1): legs mid-stride,
// a smock, a head under a hat, an arm, and if asked a staff.
function person(x, y, s, dir, { stride = 0.14, lean = 0.06, hat = 1, staff = 0, arm = 0.35, reach = 0 } = {}) {
  const T = (pts) => place(x, y, s, dir)(pts.map(([a, b]) => [a + lean * b, b]));
  const parts = [];
  parts.push(T([[-0.06, -0.42], [0.03, -0.42], [-stride * 0.5 + 0.035, 0], [-stride * 0.5 - 0.05, 0]]));
  parts.push(T([[-0.03, -0.42], [0.06, -0.42], [stride * 0.5 + 0.04, 0], [stride * 0.5 - 0.045, 0]]));
  parts.push(T([[-0.1, -0.8], [0.1, -0.8], [0.13, -0.6], [0.17, -0.36], [0.0, -0.34], [-0.17, -0.37], [-0.13, -0.6]]));
  parts.push(T(ell(-0.01, -0.875, 0.068, 0.072, 10)));
  if (hat) parts.push(T([[-0.13, -0.9], [0.13, -0.9], [0.07, -0.95], [0.04, -1.01], [-0.05, -1.01], [-0.08, -0.95]]));
  const hx = -arm * 0.55;
  const hy = -0.56 - reach * 0.25;
  parts.push(T([[0.0, -0.78], [-0.08, -0.77], [hx - 0.03, hy], [hx + 0.04, hy + 0.03]]));
  if (staff) parts.push(T([[hx - 0.02, hy - staff * 0.55], [hx + 0.015, hy - staff * 0.55], [hx - 0.1 + 0.015, 0], [hx - 0.1 - 0.02, 0]]));
  return parts;
}

// ---- The Return of the Herd (1565) ------------------------------------------------------

// A bank of cloud: a long flat base under lobes heaped highest in the middle.  Returns the
// lobes as polygons, and top(x), the cloud's upper edge (Infinity where there is none).
function bank(r, x, y, w, h, n = 7) {
  const lobes = [[x, y, w * 0.5, h * 0.2]];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const bump = Math.sin(Math.PI * t) ** 0.6 * (0.5 + r() * 0.7);
    const ry = h * (0.22 + 0.5 * bump);
    const rx = (w / n) * (0.6 + r() * 0.5) + ry * 0.5;
    lobes.push([x + (t - 0.5) * w * 0.92 + (r() - 0.5) * (w / n) * 0.3, y - ry * 0.55, rx, ry]);
  }
  const top = (px) => {
    let t = Infinity;
    for (const [cx, cy, rx, ry] of lobes) {
      const d = (px - cx) / rx;
      if (d * d < 1) t = Math.min(t, cy - ry * Math.sqrt(1 - d * d));
    }
    return t;
  };
  return { polys: lobes.map(([cx, cy, rx, ry]) => ell(cx, cy, rx, ry, 28)), top, box: [x - w * 0.62, x + w * 0.62, y - h * 1.1, y + h * 0.25] };
}

// A skyline made of crags: each crag a polyline [[x, height], ...] over the ground; the
// highest one at x wins.
function cragline(list, base) {
  return (x) => {
    let h = base;
    for (const pts of list) {
      if (x < pts[0][0] || x > pts[pts.length - 1][0]) continue;
      for (let i = 1; i < pts.length; i++) {
        if (x <= pts[i][0]) {
          const t = (x - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0] || 1);
          h = Math.max(h, lerp(pts[i - 1][1], pts[i][1], t));
          break;
        }
      }
    }
    return h;
  };
}

function returnOfTheHerd(P, W, H, { horizon = 0.62 } = {}) {
  const put = press(P, 'bistre', 'fawn');
  const r = rng(1565);
  const nz = noise(65);
  const U = Math.min(H, W / 1.5);
  const hz = H * horizon;
  const X = (u) => u * W;
  const Y = (v) => hz - v * U;
  const g = Math.max(3.2, U * 0.0095);
  const step = Math.max(3, U * 0.0095);
  const sw = Math.max(1, U * 0.0024);

  // the sky: an overcast ruled in fine lines, heavier upward and breaking low on the left,
  // with storm clouds rolling over it, their bellies dark and their tops caught by the light
  put.both((c) => c.fillRect(-10, -10, W + 20, hz + 10));
  {
    // [across, down the sky (0 top, 1 ground line), width (of W), height (of U), darkness]
    const banks = [
      [0.1, 0.6, 0.2, 0.05, 0.45],
      [0.42, 0.46, 0.34, 0.1, 0.7],
      [0.88, 0.4, 0.45, 0.17, 0.95],
      [0.26, 0.22, 0.38, 0.12, 0.72],
      [0.7, 0.16, 0.55, 0.17, 0.92],
    ];
    const lobes = [];
    for (const [u, f, w, h, k] of banks) {
      const n = Math.max(4, Math.round((w * W) / (h * U * 1.3)));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const bump = Math.sin(Math.PI * t) ** 0.6 * (0.45 + r() * 0.75);
        const ry = h * U * (0.25 + 0.5 * bump);
        const rx = ((w * W) / n) * (0.6 + r() * 0.5) + ry * 0.6;
        lobes.push([X(u) + (t - 0.5) * w * W * 0.92 + (r() - 0.5) * ((w * W) / n) * 0.3, hz * f - ry * 0.5, rx, ry, k]);
      }
    }
    const field = grid((x, y) => {
      let tone = 0;
      let lit = 0;
      for (const [cx, cy, rx, ry, k] of lobes) {
        const dx = (x - cx) / rx;
        const dy = (y - cy) / ry;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > 1.25) continue;
        // darker toward the belly; the upper rim lit
        tone = Math.max(tone, k * smooth(1.2, 0.75, d) * (0.55 + 0.45 * clamp(0.5 + dy)));
      }
      const base = 0.1 + 0.2 * smooth(Y(0.35), -U * 0.1, y) + 0.15 * smooth(0.35, 1, x / W) - 0.75 * bell(x / W, 0.14, 0.24) * smooth(Y(0.62), Y(0.3), y);
      return clamp(Math.max(base, tone) + 0.06 * nz(x / (U * 0.14), y / (U * 0.05), 2) * tone, -1, 1);
    }, [-30, W + 30, -20, hz + 10], Math.max(5, U * 0.014));
    const sky = rows(r, [-20, W + 20, -10, hz], 0, g, step * 1.5, { wave: g * 0.18, freq: 4 / U });
    const cross = rows(r, [-20, W + 20, -10, Y(0.15)], -0.42, g * 1.15, step * 1.5);
    put.cut(swelled(sky, (x, y) => g * 0.5 * clamp(field(x, y)), 0.3));
    put.cut(swelled(cross, (x, y) => g * 0.42 * smooth(0.7, 1, field(x, y)), 0.3));
    put('paper', swelled(sky, (x, y) => g * 0.5 * clamp(-field(x, y) * 1.6), 0.3));
    // the light along the tops of the clouds: a cut following each lobe where it shows
    const rims = [];
    for (const [cx, cy, rx, ry] of lobes) {
      let run = [];
      const n = 24;
      for (let i = 0; i <= n; i++) {
        const a = Math.PI * (1.12 + (0.76 * i) / n);
        const x = cx + rx * Math.cos(a);
        const y = cy + ry * Math.sin(a);
        const hidden = lobes.some(([ox, oy, orx, ory]) => ((x - ox) / orx) ** 2 + ((y - oy) / ory) ** 2 < 0.9);
        if (!hidden) run.push([x, y]);
        if ((hidden || i === n) && run.length) {
          if (run.length > 2) rims.push(run.map(([px, py], j) => [px, py, U * 0.0028 * Math.sin((Math.PI * j) / (run.length - 1)) ** 0.6]));
          run = [];
        }
      }
    }
    put('paper', (c) => {
      c.beginPath();
      for (const rim of rims) ribbon(c, rim);
      c.fill();
    });
  }
  // a shower trailing from the storm on the right
  {
    const rain = rows(r, [X(0.55), W + 40, hz * 0.4, Y(0.2)], 1.36, g * 1.5, step);
    put.cut(swelled(rain, (x, y) => g * 0.2 * smooth(0.6, 0.85, x / W) * smooth(hz * 0.45, hz * 0.55, y) * smooth(Y(0.2), Y(0.4), y) * (0.4 + 0.6 * nz(x / (U * 0.04), 3.3)), 0.25));
  }

  // the far crags beyond the valley, pale, their shadowed faces hatched
  const C = (u, pts) => pts.map(([a, b]) => [X(u) + a * U, b]);
  const ridgeH = table(cragline(
    [
      C(0.05, [[-0.34, 0.2], [-0.27, 0.25], [-0.23, 0.25], [-0.2, 0.3], [-0.15, 0.32], [-0.13, 0.38], [-0.09, 0.4], [-0.075, 0.47], [-0.05, 0.48], [-0.03, 0.54], [0.0, 0.545], [0.015, 0.5], [0.04, 0.49], [0.05, 0.43], [0.09, 0.41], [0.1, 0.35], [0.15, 0.33], [0.17, 0.27], [0.24, 0.23], [0.3, 0.2]]),
      C(0.215, [[-0.14, 0.2], [-0.1, 0.24], [-0.07, 0.25], [-0.055, 0.33], [-0.035, 0.34], [-0.025, 0.41], [0.012, 0.42], [0.02, 0.37], [0.035, 0.36], [0.045, 0.29], [0.08, 0.27], [0.1, 0.23], [0.15, 0.2]]),
      C(0.35, [[-0.17, 0.2], [-0.12, 0.23], [-0.08, 0.24], [-0.06, 0.29], [-0.02, 0.31], [0.0, 0.325], [0.03, 0.32], [0.05, 0.28], [0.1, 0.26], [0.13, 0.23], [0.2, 0.2]]),
      C(0.52, [[-0.2, 0.2], [-0.12, 0.23], [-0.05, 0.245], [0.0, 0.27], [0.06, 0.265], [0.1, 0.25], [0.2, 0.225], [0.3, 0.2]]),
    ],
    0.215,
  ), -40, W + 40);
  const ridge = table((x) => Y(ridgeH(x)) + U * 0.004 * nz(x / (U * 0.012), 7.7), -40, W + 40);
  const crags = under(ridge, -20, X(0.72), Y(0.18), step * 0.7);
  put('paper', (c) => strokeAll(c, [crags], sw * 2.2));
  put.both((c) => fillAll(c, [crags]));
  {
    const shade = (x, y) => {
      const s = (ridgeH(x - 3) - ridgeH(x + 3)) / 6; // > 0: the face turns away from the light
      return clamp(s * 3 + 0.12) * (0.45 + 0.55 * smooth(U * 0.22, 0, y - ridge(x)));
    };
    const vert = rows(r, [-20, X(0.72), Y(0.6), Y(0.18)], Math.PI / 2 - 0.08, g * 0.8, step, { wave: g * 0.15, freq: 10 / U });
    put.cut(swelled(vert, (x, y) => (y > ridge(x) + sw ? g * 0.5 * shade(x, y) : 0), 0.25));
    const strata = rows(r, [-20, X(0.72), Y(0.6), Y(0.18)], 0.12, g * 2.2, step);
    put.cut(swelled(strata, (x, y) => (y > ridge(x) + sw * 2 && x < X(0.72) ? g * 0.16 * smooth(0.2, 0.6, nz(x / (U * 0.05), y / (U * 0.02))) : 0), 0.25));
    put('dark', (c) => {
      c.lineWidth = sw * 0.9;
      c.beginPath();
      for (let x = -20; x <= X(0.72); x += step) (x === -20 ? c.moveTo(x, ridge(x)) : c.lineTo(x, ridge(x)));
      c.stroke();
    });
    // a castle on the pinnacle
    const cx = X(0.215);
    const cy = ridge(cx) + U * 0.004;
    const k = U * 0.01;
    put('dark', (c) => {
      c.fillRect(cx - k * 1.8, cy - k * 1.4, k * 3.6, k * 1.6);
      c.fillRect(cx - k * 0.7, cy - k * 3.4, k * 1.3, k * 2.4);
      c.fillRect(cx + k * 1.1, cy - k * 2.3, k * 0.8, k * 1.4);
    });
  }

  // the valley floor: fields in rows, small far off, and the river winding out of it
  const valley = [[-20, Y(0.215)], [X(0.8), Y(0.215)], [X(0.8), H + 10], [-20, H + 10]];
  put.both((c) => fillAll(c, [valley]));
  {
    const fl = rows(r, [-20, X(0.8), Y(0.22), hz + U * 0.1], 0.02, g * 0.85, step * 1.3);
    const field = (x, y) => {
      const depth = clamp((y - Y(0.215)) / (U * 0.25));
      const j = Math.floor(depth ** 0.7 * 9);
      const i = Math.floor((x + (y - hz) * 1.4) / (U * lerp(0.05, 0.16, depth)));
      const k = ((i * 73856093) ^ (j * 19349663)) >>> 0;
      return [0.0, 0.08, 0.15, 0.24][k % 4] * (0.6 + 0.4 * depth);
    };
    put.cut(swelled(fl, (x, y) => (x < X(0.8) ? g * field(x, y) : 0), 0.25));
  }
  const river = [];
  for (let i = 0; i <= 70; i++) {
    const t = i / 70;
    const y = lerp(Y(0.205), Y(-0.05), t ** 1.3);
    const x = X(lerp(0.62, -0.2, t)) + U * (0.04 + 0.14 * t) * Math.sin(t * 8 + 0.4);
    river.push([x, y, U * (0.003 + 0.028 * t * t)]);
  }
  put('paper', (c) => {
    c.beginPath();
    ribbon(c, river);
    c.fill();
  });
  put('light', (c) => {
    c.beginPath();
    for (let i = 6; i < 70; i += 2) {
      const [x, y, w] = river[i];
      ribbon(c, [[x - w * 0.8, y, 0], [x, y, w * 0.12], [x + w * 0.7, y, 0]]);
    }
    c.fill();
  });
  // copses along the river and the hedges, and a village with its church at the bend
  {
    const rr = rng(71);
    const dots = [];
    for (let i = 0; i < 26; i++) {
      const [bx, by, bw] = river[8 + Math.floor(rr() * 58)];
      const side = rr() < 0.5 ? -1 : 1;
      const depth = clamp((by - Y(0.215)) / (U * 0.22));
      const s = U * lerp(0.004, 0.011, depth);
      const m = 1 + Math.floor(rr() * 4);
      for (let j = 0; j < m; j++) dots.push(ell(bx + side * (bw + s * 1.5 + j * s * (1.2 + rr())), by - s * 0.5 + (rr() - 0.5) * s * 1.5, s * (1 + rr() * 0.5), s * (0.8 + rr() * 0.4), 8));
    }
    for (let i = 0; i < 24; i++) {
      const u = rr() * 0.75;
      const v = 0.02 + rr() * 0.17;
      const s = U * lerp(0.004, 0.011, 1 - v / 0.2);
      dots.push(ell(X(u), Y(v), s * 1.3, s, 8));
    }
    put('dark', (c) => fillAll(c, dots));
    const vx = X(0.445);
    const vy = Y(0.165);
    const hs = [];
    for (let i = 0; i < 10; i++) {
      const x = vx + (i - 5) * U * 0.014 + rr() * U * 0.005;
      const y = vy + rr() * U * 0.012;
      const w = U * 0.01;
      hs.push([[x, y], [x, y - w * 0.7], [x + w / 2, y - w * 1.3], [x + w, y - w * 0.7], [x + w, y]]);
    }
    hs.push([[vx, vy], [vx, vy - U * 0.035], [vx + U * 0.006, vy - U * 0.056], [vx + U * 0.012, vy - U * 0.035], [vx + U * 0.012, vy]]);
    put('paper', (c) => strokeAll(c, hs, sw * 1.6));
    put('dark', (c) => fillAll(c, hs));
  }

  // the hill on the right, dark, hatched along the lie of the land, crags on its brow
  const crest = table((x) => {
    const u = x / W;
    return Y(0.08 + 0.48 * smooth(0.34, 1.04, u) + 0.06 * bell(u, 0.8, 0.04) + 0.035 * bell(u, 0.87, 0.02)) + U * 0.012 * nz(x / (U * 0.07), 3.1);
  }, -40, W + 40);
  const hill = under(crest, X(0.3), W + 20, H + 10, step);
  put('paper', (c) => strokeAll(c, [hill], sw * 2.4));
  put('dark', (c) => fillAll(c, [hill]));
  {
    const offs = [];
    for (let o = g * 1.2, k = 0; o < U * 0.8; o += g * (1.1 + k * 0.015), k++) offs.push(o);
    const lines = contours(crest, X(0.3), W + 20, step, offs, (x, k) => U * 0.008 * Math.sin(x / (U * 0.1) + k * 0.5));
    put.over(
      swelled(lines, (x, y) => (y > hz + U * 0.12 ? 0 : 1) * g * 0.34 * smooth(U * 0.02, U * 0.3, y - crest(x)) * clamp(0.6 + 0.8 * nz(x / (U * 0.07), y / (U * 0.035), 2)), 0.35),
    );
  }
  // bare trees along the brow, against the storm
  {
    const tr = [];
    const rt = rng(19);
    for (let u = 0.44; u < 1.04; u += 0.03 + rt() * 0.035) {
      const x = X(u) + rt() * U * 0.02;
      const h = U * (0.07 + rt() * 0.07);
      tr.push(...bareTree(rt, x, crest(x) + U * 0.015, h, U * 0.006, { depth: 2, kids: 4, spread: 0.5 }));
    }
    put('dark', (c) => horns(c, tr));
  }

  // the slope in front, where the herd comes down: pale, ruled along its fall
  const fg = table((x) => Y(-0.09 + 0.43 * smooth(0.14, 1.04, x / W)) + U * 0.006 * nz(x / (U * 0.05), 8.2), -40, W + 40);
  const slope = under(fg, -20, W + 20, H + 10, step);
  put('paper', (c) => strokeAll(c, [slope], sw * 2.6));
  put.both((c) => fillAll(c, [slope]));
  {
    const offs = [];
    for (let o = U * 0.02, k = 0; o < U * 0.9; k++) {
      offs.push(o);
      o += g * (0.9 + o / (U * 0.25));
    }
    const lines = contours(fg, -20, W + 20, step, offs, (x, k) => U * 0.004 * Math.sin(x / (U * 0.45) + k * 0.4));
    put.cut(swelled(lines, (x, y, i) => (y < fg(x) + sw || y > hz + U * 0.22 ? 0 : smooth(hz + U * 0.22, hz + U * 0.04, y)) * g * (0.1 + 0.36 * smooth(0, U * 0.4, y - fg(x))) * (nz(x / (U * 0.1), i * 3.7, 1) > -0.45 ? 1 : 0) * clamp(0.75 + 0.4 * nz(x / (U * 0.2), y / (U * 0.1), 2)), 0.35));
    // the track along the brow, trodden pale
    const track = [];
    for (let x = -20; x <= W + 20; x += step) track.push([x, fg(x) + U * 0.012, U * 0.008]);
    put('paper', (c) => {
      c.beginPath();
      ribbon(c, track);
      c.fill();
    });
  }

  // the herd, driven down from the right in a long press, and the herdsmen behind it
  {
    const rh = rng(1565 * 3);
    const s = U * 0.1;
    const lanes = [[], [], []];
    for (let lane = 0; lane < 3; lane++) {
      let x = X(1.0) - lane * s * 0.45;
      const x1 = X(lerp(0.44, 0.5, lane / 2));
      while (x > x1) {
        const y = fg(x) + U * (0.008 + lane * 0.02);
        const k = s * (0.88 + rh() * 0.22) * (1 + lane * 0.06);
        lanes[lane].push({ parts: cow(x, y, k, 1, rh() * 2 - 1, rh() < 0.85), pale: rh() < 0.2, x, y, k });
        x -= s * (1.15 + rh() * 0.7);
      }
    }
    const men = [];
    {
      const xr = X(0.96);
      const yr = fg(xr) + U * 0.05;
      men.push(...horse(xr, yr, s * 1.15, 1, 0.6));
      men.push(...person(xr + s * 0.02, yr - s * 0.7, s * 0.8, 1, { stride: 0.0, staff: 1.3, arm: 0.5, reach: 0.4 }).slice(2));
      for (const u of [0.72, 0.55]) {
        const xm = X(u) + s * 0.4;
        men.push(...person(xm, fg(xm) + U * 0.055, s * 1.2, 1, { staff: 1.15, stride: 0.22, arm: 0.6, reach: 0.35 }));
      }
    }
    for (const lane of lanes) {
      const dark = lane.filter((b) => !b.pale);
      const pale = lane.filter((b) => b.pale);
      put('paper', (c) => strokeAll(c, lane.flatMap((b) => b.parts), sw * 2.4));
      put('dark', (c) => fillAll(c, dark.flatMap((b) => b.parts)));
      put('paper', (c) => fillAll(c, pale.flatMap((b) => b.parts)));
      if (pale.length) {
        put('dark', (c) => strokeAll(c, pale.flatMap((b) => b.parts), sw * 0.9));
        // their flanks and bellies shaded in long lines following the barrel
        put('dark', (c) => {
          c.beginPath();
          for (const { x, y, k } of pale) {
            for (const [v, w] of [[0.31, 0.022], [0.36, 0.015], [0.41, 0.009]]) {
              ribbon(c, [[x + k * 0.42, y - k * (v + 0.05), 0], [x + k * 0.02, y - k * v, k * w], [x - k * 0.38, y - k * (v + 0.04), 0]]);
            }
          }
          c.fill();
        });
      }
      // the light along the backs of the dark ones
      put('light', (c) => {
        c.beginPath();
        for (const { x, y, k } of dark) ribbon(c, [[x + k * 0.45, y - k * 0.55, 0], [x + k * 0.1, y - k * 0.56, k * 0.025], [x - k * 0.25, y - k * 0.6, 0]]);
        c.fill();
      });
    }
    put('paper', (c) => strokeAll(c, men, sw * 2.4));
    put('dark', (c) => fillAll(c, men));
  }

  // two tall bare trees before the valley, and another at the far left
  {
    const rt = rng(23);
    const tr = [
      ...bareTree(rt, X(0.27), hz + U * 0.1, U * 0.95, U * 0.024, { lean: 0.03, depth: 3, kids: 8 }),
      ...bareTree(rt, X(0.305), hz + U * 0.1, U * 0.78, U * 0.018, { lean: -0.05, depth: 3, kids: 7 }),
      ...bareTree(rt, X(0.035), hz + U * 0.1, U * 0.62, U * 0.016, { lean: -0.04, depth: 3, kids: 6 }),
    ];
    put('paper', (c) => horns(c, tr.filter((t) => t[1] > sw * 2), sw * 1.1));
    put('dark', (c) => horns(c, tr));
  }
}

// ---- Landscape with the Fall of Icarus (c. 1560) ----------------------------------------

// A carrack running before the wind to the right: hull, masts, bellied sails, rigging.
// s is the hull's length; (x, y) the middle of its waterline.
function carrack(x, y, s) {
  const T = (pts) => orient(pts.map(([a, b]) => [x + a * s, y + b * s]));
  const L = (pts) => pts.map(([a, b]) => [x + a * s, y + b * s]);
  const hull = T([[-0.5, -0.37], [-0.38, -0.39], [-0.36, -0.31], [-0.2, -0.27], [0.18, -0.22], [0.25, -0.29], [0.42, -0.32], [0.48, -0.27], [0.43, -0.13], [0.35, 0], [-0.36, 0], [-0.46, -0.1]]);
  const masts = [[-0.3, -0.3, -0.98], [0.02, -0.24, -1.32], [0.31, -0.28, -1.04]].map(([mx, b, t]) => T([[mx - 0.009, b], [mx - 0.005, t], [mx + 0.005, t], [mx + 0.009, b]]));
  const sail = (mx, top, bot, w, belly) =>
    T([[mx - w, top], [mx + w, top], [mx + w + belly, (top * 0.6 + bot * 0.4)], [mx + w * 0.92 + belly * 0.5, bot], [mx + belly * 0.3, bot + belly * 0.7], [mx - w * 0.92, bot], [mx - w - belly * 0.4, (top * 0.6 + bot * 0.4)]]);
  const sails = [
    sail(0.02, -1.1, -0.5, 0.21, 0.07),
    sail(0.02, -1.29, -1.13, 0.13, 0.03),
    sail(0.31, -0.86, -0.42, 0.17, 0.06),
    sail(0.31, -1.0, -0.89, 0.1, 0.02),
    T([[-0.3, -0.96], [-0.1, -0.47], [-0.31, -0.44], [-0.47, -0.5]]),
  ];
  const yards = [[0.02, -1.1, 0.23], [0.02, -1.29, 0.15], [0.31, -0.86, 0.19], [0.31, -1.0, 0.12]].map(([mx, yy, w]) => L([[mx - w, yy], [mx + w, yy]]));
  const rigging = [
    L([[0.02, -1.32], [0.62, -0.45]]),
    L([[0.31, -1.04], [0.66, -0.47]]),
    L([[0.45, -0.29], [0.7, -0.47]]),
    L([[0.02, -1.32], [-0.3, -0.98]]),
    L([[-0.3, -0.98], [-0.52, -0.38]]),
    ...[-0.2, -0.12, -0.04].map((a) => L([[0.02, -1.25], [a, -0.25]])),
    ...[0.2, 0.26].map((a) => L([[0.31, -0.98], [a, -0.25]])),
  ];
  const flag = T([[0.02, -1.32], [0.13, -1.35], [0.1, -1.31], [0.13, -1.28], [0.02, -1.28]]);
  return { hull, masts, sails, yards, rigging, flag };
}

function fallOfIcarus(P, W, H, { horizon = 0.62 } = {}) {
  const put = press(P, 'bronze', 'celadon');
  const r = rng(1560);
  const nz = noise(15);
  const U = Math.min(H, W / 1.5);
  const hz = H * horizon;
  const X = (u) => u * W;
  const Y = (v) => hz - v * U;
  const g = Math.max(3.2, U * 0.0095);
  const step = Math.max(3, U * 0.0095);
  const sw = Math.max(1, U * 0.0024);
  const yS = Math.max(Y(0.37), hz * 0.36); // the sea's horizon
  const sx = X(0.6);
  const sr = U * 0.042;

  // the sky: a celadon glow round the low sun, ruled darker upward
  put.both((c) => c.fillRect(-10, -10, W + 20, yS + 10));
  {
    const sky = rows(r, [-20, W + 20, -10, yS], 0, g, step, { wave: g * 0.15, freq: 4 / U });
    const dist = (x, y) => Math.hypot((x - sx) / 1.7, y - yS) / U;
    put.cut(swelled(sky, (x, y) => g * 0.42 * clamp(smooth(yS * 0.85, -yS * 0.2, y) * 0.9 * smooth(0.12, 0.6, dist(x, y)) + 0.18 * nz(x / (U * 0.3), y / (U * 0.05)) * smooth(yS, 0, y)), 0.3));
    put('paper', swelled(sky, (x, y) => g * 0.48 * smooth(0.32, 0.06, dist(x, y)), 0.3));
    // long low clouds lying along the horizon, lit from beneath
    const streaks = [];
    const rc = rng(6);
    for (let i = 0; i < 9; i++) {
      const cx = X(rc() * 1.1 - 0.05);
      const cy = yS - (yS * 0.08 + rc() * yS * 0.3);
      const l = U * (0.12 + rc() * 0.22);
      const pts = [];
      for (let k = 0; k <= 12; k++) pts.push([cx - l / 2 + (l * k) / 12, cy + Math.sin(k * 0.6 + i) * U * 0.002, U * 0.0055 * Math.sin((Math.PI * k) / 12) ** 0.7]);
      streaks.push(pts);
    }
    put('dark', (c) => {
      c.beginPath();
      for (const p of streaks) ribbon(c, p);
      c.fill();
    });
    put('paper', (c) => {
      c.beginPath();
      for (const p of streaks) ribbon(c, p.map(([x, y, w]) => [x + U * 0.01, y + w + sw * 0.8, w * 0.35]));
      c.fill();
    });
    // the sun on the sea's rim, and its rays
    const rays = [];
    for (let i = 0; i < 34; i++) {
      const a = Math.PI + ((i + 0.5) / 34) * Math.PI;
      const l = U * (0.1 + 0.12 * r() + (i % 2) * 0.08);
      const a0 = sr * 1.6;
      rays.push([0, 0.5, 1].map((t) => [sx + Math.cos(a) * (a0 + l * t), yS + Math.sin(a) * (a0 + l * t), t === 0.5 ? sw * 0.8 : 0]));
    }
    put('paper', (c) => {
      c.beginPath();
      for (const p of rays) ribbon(c, p);
      c.arc(sx, yS, sr * 1.25, 0, TAU);
      c.fill();
    });
    put('light', (c) => {
      c.beginPath();
      c.arc(sx, yS, sr, 0, TAU);
      c.fill();
    });
  }

  // far shores: a walled town on the left, crags rising from the sea on the right
  {
    const shore = (x) => yS - U * (0.006 + 0.005 * nz(x / (U * 0.05), 1.3));
    const land = under(shore, -20, X(0.36), yS + 2, step);
    const rc = rng(9);
    const town = [];
    for (let x = X(0.03); x < X(0.3); x += U * (0.008 + rc() * 0.008)) {
      const w = U * (0.006 + rc() * 0.006);
      const h = U * (0.005 + rc() * 0.008);
      const y = shore(x) + 1;
      town.push([[x, y], [x, y - h], [x + w / 2, y - h - w * 0.6], [x + w, y - h], [x + w, y]]);
    }
    for (const [u, hh] of [[0.08, 0.04], [0.15, 0.03], [0.22, 0.05], [0.27, 0.025]]) {
      const x = X(u);
      const y = shore(x) + 1;
      const w = U * 0.008;
      town.push([[x, y], [x, y - hh * U], [x + w / 2, y - hh * U - w * 1.8], [x + w, y - hh * U], [x + w, y]]);
    }
    put('paper', (c) => strokeAll(c, town, sw * 1.2));
    put('dark', (c) => fillAll(c, [land, ...town]));
    const C = (u, pts) => pts.map(([a, b]) => [X(u) + a * U, b]);
    const ridgeH = table(cragline(
      [
        C(0.87, [[-0.22, 0], [-0.15, 0.06], [-0.11, 0.07], [-0.08, 0.15], [-0.04, 0.17], [-0.02, 0.25], [0.02, 0.26], [0.04, 0.2], [0.08, 0.19], [0.1, 0.12], [0.16, 0.1], [0.2, 0.04], [0.26, 0]]),
        C(1.0, [[-0.14, 0], [-0.08, 0.08], [-0.05, 0.16], [-0.01, 0.19], [0.03, 0.13], [0.08, 0.11], [0.15, 0]]),
      ],
      0,
    ), -40, W + 40);
    const ridge = table((x) => yS - ridgeH(x) * U + U * 0.003 * nz(x / (U * 0.012), 2.2), -40, W + 40);
    const rock = under(ridge, X(0.6), W + 20, yS + 2, step * 0.7);
    // pale stone, its faces turned from the sun hatched in the dark
    put('paper', (c) => fillAll(c, [rock]));
    put('dark', (c) => {
      c.lineWidth = sw * 0.9;
      c.beginPath();
      for (let x = X(0.6); x <= W + 20; x += step) (x === X(0.6) ? c.moveTo(x, ridge(x)) : c.lineTo(x, ridge(x)));
      c.stroke();
    });
    const vert = rows(r, [X(0.6), W + 20, yS - U * 0.3, yS], Math.PI / 2 - 0.06, g * 0.75, step, { wave: g * 0.15, freq: 9 / U });
    put.plain(
      swelled(vert, (x, y) => {
        if (y < ridge(x) + sw || x < X(0.6)) return 0;
        const s = ((ridgeH(x - 3) - ridgeH(x + 3)) / 6) * U;
        return g * 0.42 * Math.min(0.7, clamp(s * 0.3 + 0.2 + 0.3 * smooth(yS - U * 0.05, yS, y)));
      }, 0.25),
    );
    // a rocky islet with a tower, out in the bay
    const ix = X(0.46);
    const isl = orient([[ix - U * 0.05, yS + U * 0.006], [ix - U * 0.03, yS - U * 0.012], [ix - U * 0.012, yS - U * 0.03], [ix + U * 0.012, yS - U * 0.026], [ix + U * 0.035, yS - U * 0.01], [ix + U * 0.06, yS + U * 0.006]]);
    const fort = [[ix - U * 0.008, yS - U * 0.026], [ix - U * 0.008, yS - U * 0.055], [ix, yS - U * 0.064], [ix + U * 0.008, yS - U * 0.055], [ix + U * 0.008, yS - U * 0.026]];
    put('paper', (c) => strokeAll(c, [isl, fort], sw * 1.5));
    put('dark', (c) => fillAll(c, [isl, fort]));
  }

  // the sea: bronze cut with lines of celadon, finer and lighter toward the horizon,
  // and the sun's path glittering across it
  const sea = [[-20, yS], [W + 20, yS], [W + 20, H + 10], [-20, H + 10]];
  put('dark', (c) => fillAll(c, [sea]));
  {
    const lines = [];
    const gaps = [];
    for (let y = yS + 1.5; y < H + 10; ) {
      const gap = g * lerp(0.42, 1.4, smooth(yS, hz + U * 0.1, y));
      const pts = [];
      const ph = r() * TAU;
      for (let x = -20 - r() * step; x <= W + 20; x += step) pts.push([x, y + gap * 0.16 * Math.sin(x / (U * 0.035) + ph)]);
      lines.push(pts);
      gaps.push(gap);
      y += gap;
    }
    const near = (y) => smooth(yS, hz, y);
    put.over(swelled(lines, (x, y, i) => gaps[i] * 0.44 * clamp(lerp(0.9, 0.3, near(y)) + 0.3 * nz(x / (U * 0.06), y / (U * 0.014), 2) + 0.3 * bell(x, sx, U * lerp(0.15, 0.4, near(y)))), 0.25),
    );
    put('paper', swelled(lines, (x, y, i) => {
        const w = U * lerp(0.025, 0.11, near(y));
        const k = bell(x, sx, w) * (nz(x / (U * 0.012), y / (U * 0.004), 1) > -0.05 ? 1 : 0);
        return gaps[i] * 0.42 * k;
      }, 0.3),
    );
  }

  // the ship, running before the wind for the open sea
  {
    const s = U * 0.33;
    const x0 = X(0.77);
    const y0 = Y(0.085);
    const sh = carrack(x0, y0, s);
    put('paper', (c) => {
      strokeAll(c, [sh.hull, ...sh.sails, ...sh.masts, sh.flag], sw * 2.6);
      strokeAll(c, [...sh.rigging, ...sh.yards], sw * 2.2, false);
      fillAll(c, sh.sails);
    });
    // the sails' turned-away sides, hatched
    const hat = rows(r, [x0 - s * 0.6, x0 + s * 0.6, y0 - s * 1.35, y0], 1.4, g * 0.7, step * 0.6);
    const shade = (x, y) => {
      for (const [mx, top, bot, w] of [[0.02, -1.1, -0.5, 0.21], [0.02, -1.29, -1.13, 0.13], [0.31, -0.86, -0.42, 0.17], [0.31, -1.0, -0.89, 0.1]]) {
        const lx = (x - x0) / s - mx;
        const ly = (y - y0) / s;
        if (ly > top - 0.01 && ly < bot + 0.06 && Math.abs(lx) < w * 1.4) return smooth(-w * 0.1, w * 0.9, lx) * 0.9 + 0.25 * smooth(top + (bot - top) * 0.6, bot, ly);
      }
      return smooth(-0.4, -0.2, (x - x0) / s) * 0.6;
    };
    put.plain(within(sh.sails, swelled(hat, (x, y) => g * 0.38 * clamp(shade(x, y)), 0.2)));
    put('dark', (c) => {
      fillAll(c, [sh.hull, ...sh.masts, sh.flag]);
      strokeAll(c, sh.sails, sw * 0.9);
      strokeAll(c, sh.yards, sw * 1.4, false);
      strokeAll(c, sh.rigging, sw * 0.55, false);
    });
    // the hull's planking and gunports, and its wake
    put('light', (c) => {
      c.beginPath();
      for (let k = 0; k < 3; k++) {
        const y = y0 - s * (0.06 + k * 0.065);
        ribbon(c, [[x0 - s * 0.4, y - s * 0.02 * k, 0], [x0, y, sw * 0.6], [x0 + s * 0.4, y - s * 0.015, 0]]);
      }
      c.fill();
      for (let k = 0; k < 6; k++) c.fillRect(x0 - s * 0.25 + k * s * 0.08, y0 - s * 0.17, s * 0.025, s * 0.025);
    });
    put('paper', (c) => {
      c.beginPath();
      for (let k = 0; k < 5; k++) {
        const y = y0 + U * 0.004 + k * U * 0.006;
        ribbon(c, [[x0 - s * (0.6 + k * 0.14), y, 0], [x0 - s * (0.4 + k * 0.08), y, sw * (1.1 - k * 0.15)], [x0 + s * 0.25, y, 0]]);
      }
      c.fill();
    });
  }

  // the headland: a ploughed field on its high back, falling in a cliff to the bay
  const xc = X(0.42);
  const top = table((x) => Y(0.31 - 0.11 * smooth(-0.05, 0.42, x / W)) + U * 0.006 * nz(x / (U * 0.07), 4.4), -40, W + 40);
  // the cliff comes down in steps to the water at xe
  const drop = top(xc) - Y(-0.01);
  const cliff = [
    [0.012, 0.1], [0.03, 0.16], [0.04, 0.32], [0.065, 0.38], [0.078, 0.55], [0.1, 0.6], [0.113, 0.76], [0.14, 0.82], [0.152, 0.95], [0.18, 1.0],
  ].map(([dx, t]) => [xc + dx * U, top(xc) - t * drop]);
  const xe = xc + 0.18 * U;
  const land = [];
  for (let x = -20; x <= xc; x += step) land.push([x, top(x)]);
  land.push(...cliff, [xe + U * 0.06, Y(-0.03)], [xe + U * 0.2, H + 10], [-20, H + 10]);
  put('paper', (c) => strokeAll(c, [land], sw * 2.8));
  put('dark', (c) => fillAll(c, [land]));
  {
    // furrows: celadon ridges swinging round the field, wider apart as they come near
    const offs = [];
    for (let o = U * 0.014; o < U * 0.75; ) {
      offs.push(o);
      o += g * (0.75 + o / (U * 0.1));
    }
    const fur = contours(top, -20, xc, step, offs, (x, k) => U * 0.05 * Math.sin(Math.PI * clamp(x / xc) * 0.9) * (k / offs.length) ** 0.7 - U * 0.03 * (k / offs.length));
    // the field's far edge, where the headland's shoulder turns down to the cliff
    const brow = [[xc - U * 0.04, top(xc - U * 0.04) + U * 0.025], [xc - U * 0.12, top(xc) + U * 0.2], [xc - U * 0.3, H]];
    const edgeX = (y) => {
      if (y <= brow[0][1]) return brow[0][0];
      const [a, b] = y <= brow[1][1] ? [brow[0], brow[1]] : [brow[1], brow[2]];
      return lerp(a[0], b[0], (y - a[1]) / (b[1] - a[1]));
    };
    put.over(
      swelled(fur, (x, y) => {
        if (y < top(x) + U * 0.008 || x > edgeX(y)) return 0;
        return g * (0.28 + 0.85 * ((y - top(x)) / U)) * clamp(0.75 + 0.4 * nz(x / (U * 0.12), y / (U * 0.06), 2));
      }, 0.3),
    );
    // the cliff's rock, cut in steps down its face
    // the cliff's faces catch the low sun: celadon cut down them, paper along the ledges
    const face = [[xc - U * 0.05, top(xc - U * 0.05)], [xc, top(xc)], ...cliff, [xe + U * 0.06, Y(-0.03)], [xe + U * 0.2, H], [xc - U * 0.1, H]];
    const edge = (y) => {
      for (let i = 1; i < cliff.length; i++) if (y <= cliff[i][1]) return lerp(cliff[i - 1][0], cliff[i][0], (y - cliff[i - 1][1]) / (cliff[i][1] - cliff[i - 1][1] || 1));
      return xe;
    };
    const vert = rows(r, [xc - U * 0.1, xe + U * 0.2, Y(0.3), H], 1.5, g * 0.8, step * 0.7, { wave: g * 0.15, freq: 14 / U });
    put.over(within([face], swelled(vert, (x, y) => g * 0.36 * smooth(-U * 0.1, -U * 0.01, x - edge(y)) * (0.55 + 0.45 * nz(x / (U * 0.015), y / (U * 0.06))), 0.25)));
    put('paper', (c) => {
      c.beginPath();
      for (let i = 0; i < cliff.length - 1; i += 2) {
        const [ax, ay] = cliff[i];
        const [bx, by] = cliff[i + 1];
        ribbon(c, [[ax - U * 0.05, ay + U * 0.004, 0], [ax - U * 0.01, ay + U * 0.002, sw * 0.9], [bx, by, 0]]);
      }
      c.fill();
    });
  }
  // a tree at the far end of the field
  {
    const rt = rng(31);
    const tr = bareTree(rt, X(0.035), top(X(0.035)) + U * 0.03, U * 0.26, U * 0.013, { depth: 3, kids: 6, spread: 0.7 });
    const leaves = [];
    const tx = X(0.035);
    const ty = top(tx) - U * 0.19;
    for (let i = 0; i < 150; i++) {
      const a = rt() * TAU;
      const d = Math.sqrt(rt());
      const lx = tx + Math.cos(a) * d * U * 0.1;
      const ly = ty + Math.sin(a) * d * U * 0.075;
      leaves.push(ell(lx, ly, U * (0.007 + rt() * 0.007), U * (0.004 + rt() * 0.004), 7, -0.4 + rt() * 0.8));
    }
    put('paper', (c) => {
      horns(c, tr, sw * 0.9);
      strokeAll(c, leaves, sw * 1.6);
    });
    put('dark', (c) => {
      horns(c, tr);
      fillAll(c, leaves);
    });
  }

  // the ploughman behind his horse; the shepherd gazing up at the sky with his flock
  {
    const s = U * 0.14;
    const px = X(0.24);
    const py = top(px) + U * 0.035;
    const hx = px - s * 1.3;
    const hy = top(hx) + U * 0.03;
    const hrs = horse(hx, hy, s * 1.0, 1, 0.7);
    const man = person(px, py, s, 1, { stride: 0.32, lean: 0.24, arm: 0.75, reach: -0.1, hat: 1 });
    const plough = [
      [[px - s * 0.42, py - s * 0.52], [px - s * 0.37, py - s * 0.55], [px - s * 0.55, py - s * 0.05], [px - s * 0.62, py - s * 0.04]],
      [[px - s * 0.62, py - s * 0.08], [hx + s * 0.42, hy - s * 0.45], [hx + s * 0.44, hy - s * 0.41], [px - s * 0.6, py - s * 0.02]],
      [[px - s * 0.7, py - s * 0.02], [px - s * 0.5, py - s * 0.08], [px - s * 0.45, py], [px - s * 0.7, py + s * 0.02]],
    ].map(orient);
    const shx = X(0.37);
    const shy = top(shx) + U * 0.06;
    const shep = person(shx, shy, s * 0.85, -1, { stride: 0.06, lean: -0.1, staff: 1.15, arm: 0.2, reach: 0.6 });
    const dog = [orient([[shx + s * 0.25, shy], [shx + s * 0.27, shy - s * 0.13], [shx + s * 0.45, shy - s * 0.15], [shx + s * 0.5, shy - s * 0.24], [shx + s * 0.55, shy - s * 0.15], [shx + s * 0.5, shy]])];
    const sheep = [];
    const rs = rng(77);
    for (let i = 0; i < 10; i++) {
      const x = shx - s * (0.4 + rs() * 1.5) + s * 0.2;
      const y = top(x) + U * (0.08 + rs() * 0.07);
      const d = rs() < 0.5 ? 1 : -1;
      const body = [];
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * TAU;
        const bump = 1 + 0.12 * (k % 2);
        body.push([x + Math.cos(a) * s * 0.12 * bump, y - s * 0.12 + Math.sin(a) * s * 0.07 * bump]);
      }
      const legs = [-0.06, 0.06].map((o) => orient([[x + o * s - s * 0.012, y - s * 0.08], [x + o * s + s * 0.012, y - s * 0.08], [x + o * s + s * 0.01, y], [x + o * s - s * 0.01, y]]));
      const head = orient([[x - d * s * 0.1, y - s * 0.15], [x - d * s * 0.17, y - s * 0.17], [x - d * s * 0.2, y - s * 0.1], [x - d * s * 0.13, y - s * 0.09]]);
      sheep.push({ body, legs, head });
    }
    const tunic = man[2];
    const manDark = man.filter((p) => p !== tunic);
    put('paper', (c) => strokeAll(c, [...hrs, ...plough, ...man, ...shep, ...dog], sw * 2.4));
    put('dark', (c) => fillAll(c, [...hrs, ...plough, ...manDark, ...shep, ...dog]));
    put('light', (c) => fillAll(c, [tunic]));
    put('dark', (c) => strokeAll(c, [tunic], sw * 0.8));
    put('paper', (c) => fillAll(c, sheep.map((q) => q.body)));
    put('dark', (c) => fillAll(c, sheep.flatMap((q) => [q.head, ...q.legs])));
    // the horse's collar, and the light along its back
    put('light', (c) => {
      fillAll(c, [orient([[hx - s * 0.33, hy - s * 0.92], [hx - s * 0.27, hy - s * 0.9], [hx - s * 0.36, hy - s * 0.52], [hx - s * 0.43, hy - s * 0.56]])]);
      c.beginPath();
      ribbon(c, [[hx + s * 0.45, hy - s * 0.72, 0], [hx + s * 0.05, hy - s * 0.7, s * 0.018], [hx - s * 0.22, hy - s * 0.76, 0]]);
      c.fill();
    });
  }

  // and in the water, hardly noticed, the legs of Icarus going under, and his feathers
  {
    const lx = X(0.565);
    const ly = Y(0.05);
    const s = U * 0.1;
    const legs = [
      orient([[lx - s * 0.14, ly], [lx - s * 0.16, ly - s * 0.45], [lx - s * 0.2, ly - s * 0.85], [lx - s * 0.3, ly - s * 0.93], [lx - s * 0.3, ly - s * 1.0], [lx - s * 0.12, ly - s * 0.96], [lx - s * 0.08, ly - s * 0.5], [lx + s * 0.0, ly]]),
      orient([[lx + s * 0.02, ly], [lx + s * 0.1, ly - s * 0.42], [lx + s * 0.3, ly - s * 0.62], [lx + s * 0.38, ly - s * 0.64], [lx + s * 0.44, ly - s * 0.72], [lx + s * 0.4, ly - s * 0.55], [lx + s * 0.24, ly - s * 0.36], [lx + s * 0.18, ly]]),
    ];
    put('paper', (c) => {
      c.beginPath();
      for (let k = 0; k < 3; k++) {
        const rx = s * (0.55 + k * 0.45);
        const ry = s * (0.1 + k * 0.07);
        ribbon(c, Array.from({ length: 25 }, (_, i) => {
          const a = Math.PI * (0.05 + (1.9 * i) / 24);
          return [lx + Math.cos(a) * rx, ly + s * 0.02 + Math.sin(a) * ry, sw * (1.1 - k * 0.25) * Math.sin(Math.PI * (i / 24)) ** 0.5];
        }));
      }
      c.fill();
      strokeAll(c, legs, sw * 2.4);
      fillAll(c, legs);
    });
    put('dark', (c) => strokeAll(c, legs, sw * 0.8));
    const rf = rng(3);
    const feathers = [];
    for (let i = 0; i < 8; i++) {
      const fx = lx + (rf() - 0.35) * s * 5;
      const fy = ly - s * (0.4 + rf() * 3.2);
      const a = rf() * TAU;
      const l = s * 0.22;
      feathers.push([[fx - Math.cos(a) * l, fy - Math.sin(a) * l, 0], [fx, fy, sw * 1.3], [fx + Math.cos(a) * l, fy + Math.sin(a) * l, 0]]);
    }
    put('paper', (c) => {
      c.beginPath();
      for (const f of feathers) ribbon(c, f);
      c.fill();
    });
    // the angler at the foot of the cliff, intent on his line
    const fx = X(0.5);
    const fy = Y(0.015);
    const rocks = [orient([[fx - U * 0.06, fy + U * 0.03], [fx - U * 0.04, fy - U * 0.005], [fx - U * 0.005, fy - U * 0.012], [fx + U * 0.03, fy + U * 0.002], [fx + U * 0.05, fy + U * 0.03]])];
    const man = person(fx - U * 0.01, fy - U * 0.01, U * 0.06, -1, { stride: 0.25, lean: 0.25, arm: 0.6, reach: 0.4, hat: 1 });
    const rod = [[fx + U * 0.012, fy - U * 0.04], [fx + U * 0.07, fy - U * 0.085]];
    const line = [[fx + U * 0.07, fy - U * 0.085], [fx + U * 0.085, fy + U * 0.01]];
    put('paper', (c) => {
      strokeAll(c, [...rocks, ...man], sw * 2.2);
      strokeAll(c, [rod], sw * 2, false);
    });
    put('dark', (c) => {
      fillAll(c, [...rocks, ...man]);
      strokeAll(c, [rod], sw * 0.9, false);
      strokeAll(c, [line], sw * 0.4, false);
    });
  }
}

// ---- The Tower of Babel (1563) -----------------------------------------------------------

// A heap of cumulus: lobes [x, y, rx, ry] piled highest in the middle over a flat base at y.
function heap(r, x, y, w, h, n = 6) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const bump = Math.sin(Math.PI * t) ** 0.8 * (0.4 + r() * 0.8);
    const ry = h * (0.25 + 0.75 * bump);
    const rx = (w / n) * (0.7 + r() * 0.6) + ry * 0.5;
    out.push([x + (t - 0.5) * w * 0.92 + (r() - 0.5) * (w / n) * 0.4, y - ry * 0.7, rx, ry]);
  }
  return out;
}

function towerOfBabel(P, W, H, { horizon = 0.62 } = {}) {
  const put = press(P, 'chestnut', 'smalt');
  const r = rng(1563);
  const nz = noise(63);
  const U = Math.min(H, W / 1.5);
  const hz = H * horizon;
  const X = (u) => u * W;
  const Y = (v) => hz - v * U;
  const g = Math.max(3.2, U * 0.0095);
  const step = Math.max(3, U * 0.0095);
  const sw = Math.max(1, U * 0.0024);
  const yH = Math.max(Y(0.33), hz * 0.45); // the far horizon

  // the tower's measure: it stands at cx, its foot centred at yb, and nearly fills the sky
  const cx = X(0.42);
  const yb = Y(0.075);
  const e = 0.24; // how far down we look on it
  let Ht = yb - H * 0.06;
  const Rb = Math.min(Ht * 0.66, W * 0.36);
  Ht = Math.min(Ht, Rb / 0.6);
  const N = 8;
  const pt = (th, z, R) => [cx + R * Math.sin(th), yb - z + R * e * Math.cos(th)];

  // sky: pale smalt, finely ruled darker toward the top
  put.both((c) => c.fillRect(-10, -10, W + 20, yH + 10));
  {
    const sky = rows(r, [-20, W + 20, -10, yH], 0, g, step, { wave: g * 0.15, freq: 4 / U });
    put.cut(swelled(sky, (x, y) => g * 0.34 * smooth(yH * 0.6, -yH * 0.1, y) * clamp(0.75 + 0.4 * nz(x / (U * 0.3), y / (U * 0.06))), 0.3));
  }
  // cumulus: paper, their bellies ruled in smalt, their outlines cut
  const clouds = (lobes) => {
    const polys = lobes.map(([x, y, rx, ry]) => ell(x, y, rx, ry, 26));
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const [x, y, rx, ry] of lobes) {
      x0 = Math.min(x0, x - rx);
      x1 = Math.max(x1, x + rx);
      y0 = Math.min(y0, y - ry);
      y1 = Math.max(y1, y + ry);
    }
    const top = (px) => {
      let t = Infinity;
      for (const [lx, ly, rx, ry] of lobes) {
        const d = (px - lx) / rx;
        if (d * d < 1) t = Math.min(t, ly - ry * Math.sqrt(1 - d * d));
      }
      return t;
    };
    put('paper', (c) => fillAll(c, polys));
    const ls = rows(r, [x0, x1, y0, y1], 0, g * 0.85, step, { wave: g * 0.2, freq: 8 / U });
    const inside = (x, y) => {
      for (const [lx, ly, rx, ry] of lobes) {
        const dx = (x - lx) / rx;
        const dy = (y - ly) / ry;
        if (dx * dx + dy * dy < 0.97) return true;
      }
      return false;
    };
    put.over(swelled(ls, (x, y) => (inside(x, y) ? g * 0.42 * smooth(0.25, 1, (y - top(x)) / (y1 - y0)) : 0), 0.3));
  };
  const rc0 = rng(5);
  clouds([
    ...heap(rc0, X(0.08), yH * 0.55, U * 0.5, U * 0.07, 9),
    ...heap(rc0, X(0.88), yH * 0.42, U * 0.6, U * 0.09, 10),
    ...heap(rc0, X(0.68), yH * 0.9, U * 0.45, U * 0.03, 8),
    ...heap(rc0, X(0.2), yH * 0.93, U * 0.3, U * 0.02, 6),
  ]);

  // the land running flat out to the horizon, and the sea opening on the right
  const coast = table((y) => lerp(X(0.6), cx + Rb * 0.8, smooth(yH, Y(0.08), y)) + (Math.max(0, y - Y(0.08)) ** 1.5 / U ** 0.5) * 3 + U * 0.025 * nz(y / (U * 0.05), 2.2) * smooth(yH, Y(0.15), y), -40, H + 40);
  {
    const fl = rows(r, [-20, W + 20, yH, hz + U * 0.12], 0, g * 0.8, step * 1.3);
    const field = (x, y) => {
      const depth = clamp((y - yH) / (hz - yH));
      const j = Math.floor(depth ** 0.6 * 10);
      const i = Math.floor((x + (y - hz) * 1.6) / (U * lerp(0.05, 0.12, depth)));
      const k = ((i * 73856093) ^ (j * 19349663)) >>> 0;
      return [0.04, 0.1, 0.14, 0.2][k % 4] * (0.7 + 0.3 * depth);
    };
    put.plain(swelled(fl, (x, y) => (x < coast(y) ? g * field(x, y) : 0), 0.25));
    // low hills along the horizon on the left
    const hills = (x) => yH - U * (0.012 + 0.02 * bell(x / W, 0.08, 0.08) + 0.012 * bell(x / W, 0.3, 0.06)) - U * 0.004 * nz(x / (U * 0.05), 7);
    const hp = under(hills, -20, X(0.6), yH + 1, step);
    put('light', (c) => fillAll(c, [hp]));
    put('dark', (c) => {
      c.lineWidth = sw * 0.8;
      strokeAll(c, [hp], sw * 0.8);
    });
    // the sea and the harbour water
    const sea = [];
    for (let y = yH; y <= H + 10; y += step) sea.push([coast(y), y]);
    sea.push([W + 20, H + 10], [W + 20, yH]);
    put('light', (c) => fillAll(c, [sea]));
    const sl = rows(r, [X(0.4), W + 20, yH, H + 10], 0, g * 0.9, step * 1.3);
    put.cut(swelled(sl, (x, y) => (x > coast(y) + U * 0.01 ? g * 0.3 * (0.55 + 0.45 * nz(x / (U * 0.04), y / (U * 0.008))) * lerp(1, 0.6, smooth(yH, hz, y)) : 0), 0.25));
    put('dark', (c) => strokeAll(c, [sea.slice(0, -2)], sw * 1.1, false));
    // the far shore across the water
    const farShore = (x) => yH - U * (0.004 + 0.012 * smooth(X(0.8), X(1.0), x) + 0.006 * bell(x / W, 0.9, 0.03)) - U * 0.003 * nz(x / (U * 0.03), 3);
    const fs = under(farShore, X(0.74), W + 20, yH + U * 0.004, step);
    put('paper', (c) => fillAll(c, [fs]));
    put('dark', (c) => strokeAll(c, [fs], sw * 0.8));
    const fsl = rows(r, [X(0.74), W + 20, yH - U * 0.03, yH], 0, g * 0.6, step);
    put('dark', within([fs], swelled(fsl, () => g * 0.15, 0.2)));
    // moles running out into the harbour
    const moles = [0.02, 0.1].map((v) => {
      const y = Y(v);
      const x0 = coast(y) - U * 0.01;
      return [[x0, y], [x0 + U * 0.2, y - U * 0.03], [x0 + U * 0.21, y - U * 0.022], [x0, y + U * 0.012]];
    });
    put('paper', (c) => strokeAll(c, moles, sw * 2));
    put('dark', (c) => fillAll(c, moles));
    // a far town and its spires
    const rc = rng(4);
    const far = [];
    for (let x = X(0.01); x < X(0.26); x += U * (0.007 + rc() * 0.009)) {
      const y = yH + U * 0.025 + rc() * U * 0.012;
      const w = U * 0.006;
      const h = U * (0.005 + rc() * 0.008) * (rc() < 0.1 ? 3 : 1);
      far.push([[x, y], [x, y - h], [x + w / 2, y - h - w], [x + w, y - h], [x + w, y]]);
    }
    put('dark', (c) => fillAll(c, far));
  }

  // the town: gabled houses crowding the tower's foot, small far off and larger nearer
  const town = [];
  {
    const rc = rng(41);
    const foot = (x) => (Math.abs(x - cx) < Rb ? yb + Rb * e * Math.sqrt(1 - ((x - cx) / Rb) ** 2) : -Infinity);
    for (let v = 0.24; v > -0.2; v -= lerp(0.012, 0.03, clamp((0.24 - v) / 0.4))) {
      const y0 = Y(v);
      const k = lerp(0.55, 1.6, clamp((0.24 - v) / 0.4));
      for (let x = -10 - rc() * 30; x < W; ) {
        const w = U * (0.014 + rc() * 0.012) * k;
        const near = Math.min(1, Math.abs(x - cx) / (Rb * 2.2));
        const street = Math.abs(Math.sin((x + (y0 - hz) * 0.8) / (U * 0.09))) < 0.12;
        const dense = street ? 0.05 : lerp(0.9, 0.3, near) * (v < 0.1 ? 1 : 0.8);
        const y = y0 + rc() * U * 0.006 * k;
        const ok = x + w < coast(y) - U * 0.005 && rc() < dense && !(y < foot(x + w / 2) && y > yb - Ht * 0.25);
        if (ok) {
          const h = U * (0.01 + rc() * 0.01) * k;
          const kind = rc();
          town.push({ x, y, w, h, roof: w * (0.45 + rc() * 0.4), win: rc() < 0.6, side: rc() < 0.5, tower: kind < 0.035, v });
        }
        x += w * (0.9 + rc() * 0.6);
      }
    }
  }
  // a house's wall and roof, `m` larger all round (for the paper cut that sets it off)
  const wallOf = ({ x, y, w, h, tower }, m = 0) => {
    const ww = tower ? w * 0.6 : w;
    const hh = tower ? h * 3 : h;
    return [[x - m, y + m], [x - m, y - hh - m], [x + ww + m, y - hh - m], [x + ww + m, y + m]];
  };
  const roofOf = ({ x, y, w, h, roof, tower }, m = 0) =>
    tower
      ? [[x - w * 0.05 - m * 2, y - h * 3 + m], [x + w * 0.3, y - h * 3 - w * 1.2 - m * 2], [x + w * 0.65 + m * 2, y - h * 3 + m]]
      : [[x - w * 0.06 - m * 2, y - h + m], [x + w / 2, y - h - roof - m * 2], [x + w * 1.06 + m * 2, y - h + m]];
  // printed a band at a time from the back, so each row of houses stands in front of the last;
  // white walls drawn round in the dark, the roofs solid, the shaded ends in smalt
  const printHouses = (all) => {
    if (!all.length) return;
    const sorted = [...all].sort((a, b) => a.y - b.y);
    const bandH = U * 0.03;
    for (let i = 0; i < sorted.length; ) {
      const y0 = sorted[i].y;
      let j = i;
      while (j < sorted.length && sorted[j].y < y0 + bandH) j++;
      const hs = sorted.slice(i, j);
      i = j;
      const walls = hs.map((q) => wallOf(q));
      const roofs = hs.map((q) => roofOf(q));
      put('paper', (c) => fillAll(c, hs.flatMap((q) => [wallOf(q, sw * 0.7), roofOf(q, sw * 0.7)])));
      put.plain((c) => {
        strokeAll(c, walls, sw * 0.7);
        fillAll(c, roofs);
        for (const { x, y, w, h, win, tower } of hs) if (win && !tower) c.fillRect(x + w * 0.25, y - h * 0.62, w * 0.16, h * 0.3);
      });
      put.over((c) => fillAll(c, hs.filter((q) => q.side && !q.tower).map(({ x, y, w, h }) => [[x + w * 0.62, y], [x + w * 0.62, y - h], [x + w, y - h], [x + w, y]])));
    }
  };
  // ships in the harbour, at anchor and under sail
  const fleet = [];
  {
    const rs = rng(8);
    for (let i = 0; i < 13; i++) {
      const v = 0.2 - rs() * 0.3;
      const y = Y(v);
      const x = coast(y) + U * (0.03 + rs() * 0.28) + (i % 3) * U * 0.04;
      if (x > W + 20) continue;
      const k = lerp(0.6, 1.6, clamp((0.2 - v) / 0.3));
      fleet.push({ x, y, s: U * 0.055 * k, sail: rs() < 0.35, v });
    }
  }
  const printShips = (list) => {
    if (!list.length) return;
    const hulls = [];
    const masts = [];
    const sails = [];
    for (const { x, y, s, sail } of list) {
      hulls.push(orient([[x - s * 0.5, y - s * 0.24], [x - s * 0.36, y - s * 0.17], [x + s * 0.3, y - s * 0.17], [x + s * 0.5, y - s * 0.27], [x + s * 0.38, y], [x - s * 0.38, y]]));
      masts.push([[x, y - s * 0.15], [x, y - s * 1.25]], [[x - s * 0.26, y - s * 0.15], [x - s * 0.26, y - s * 0.85]], [[x - s * 0.22, y - s * 1.0], [x + s * 0.22, y - s * 1.0]], [[x + s * 0.5, y - s * 0.26], [x + s * 0.75, y - s * 0.45]]);
      if (sail) sails.push(orient([[x - s * 0.24, y - s * 1.0], [x + s * 0.24, y - s * 1.0], [x + s * 0.3, y - s * 0.7], [x + s * 0.2, y - s * 0.42], [x - s * 0.2, y - s * 0.42], [x - s * 0.27, y - s * 0.7]]));
    }
    put('paper', (c) => {
      strokeAll(c, [...hulls, ...sails], sw * 2);
      strokeAll(c, masts, sw * 2, false);
      fillAll(c, sails);
    });
    put('dark', (c) => {
      fillAll(c, hulls);
      strokeAll(c, sails, sw * 0.7);
      strokeAll(c, masts, sw * 0.8, false);
    });
  };
  printShips(fleet.filter((q) => q.v > 0.08));
  printHouses(town.filter((q) => q.v > 0.1));

  // the tower: tier on tier of arcades round a core, each set back on the one below, ribbed
  // with buttresses and lit from the left; its top tiers unfinished, in scaffolding
  const tiers = [];
  {
    let z = 0;
    const hs = [];
    for (let k = 0; k < N; k++) hs.push(lerp(1.2, 0.72, k / (N - 1)));
    const sum = hs.reduce((a, b) => a + b, 0);
    for (let k = 0; k < N; k++) {
      const R = Rb * lerp(1, 0.3, k / (N - 1));
      const h = (Ht * 0.9 * hs[k]) / sum;
      tiers.push({ k, R, z0: z, z1: z + h, h });
      z += h;
    }
  }
  const band = (R, z0, z1, a0, a1, n = 40) => {
    const pts = [];
    for (let i = 0; i <= n; i++) pts.push(pt(lerp(a0, a1, i / n), z0, R));
    for (let i = n; i >= 0; i--) pts.push(pt(lerp(a0, a1, i / n), z1, R));
    return pts;
  };
  const disc = (R, z, n = 64) => {
    const pts = [];
    for (let i = 0; i < n; i++) pts.push(pt((i / n) * TAU, z, R));
    return pts;
  };
  const shadeAt = (x, R) => smooth(-0.2, 0.95, (x - cx) / R);
  const rockPts = [];
  {
    const rk = rng(13);
    rockPts.push(pt(-1.52, -Ht * 0.03, Rb * 1.02));
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const th = lerp(-1.5, -0.35, t);
      const z = Ht * (0.06 + 0.24 * Math.sin(Math.PI * t) ** 0.8) * (0.8 + rk() * 0.4);
      rockPts.push(pt(th, z, Rb * lerp(1.03, 0.98, Math.sin(Math.PI * t))));
    }
    rockPts.push(pt(-0.2, -Ht * 0.01, Rb * 1.03), pt(-1.0, -Ht * 0.04, Rb * 1.05));
  }
  const top = N - 1;
  for (const { k, R, z0, z1, h } of tiers) {
    const a1 = k === top ? 0.3 : k === top - 1 ? 1.0 : Math.PI / 2;
    const wall = band(R, z0, z1, -Math.PI / 2, a1);
    put('paper', (c) => {
      strokeAll(c, [wall], sw * 1.4);
      fillAll(c, k >= top - 1 ? [wall] : [wall, disc(R, z1)]);
    });
    // the terrace on top: its parapet, and the ramp's rising line
    if (k < top - 1) {
      const R2 = tiers[k + 1].R;
      const ringsT = [];
      for (let q = 0; q < 4; q++) {
        const rr = lerp(R * 0.97, R2 * 1.03, q / 3);
        const pts = [];
        for (let i = 0; i <= 48; i++) pts.push(pt(lerp(-Math.PI / 2, Math.PI / 2, i / 48), z1, rr));
        ringsT.push(pts);
      }
      put.plain(swelled(ringsT, (x, y, i) => (i === 0 ? sw * 0.5 : g * 0.2 * (0.35 + shadeAt(x, R))), 0.2));
    }
    // shade: the wall darkens round to the right
    const vert = rows(r, [cx - R, cx + R, yb - z1 - R * e, yb - z0 + R * e + 2], Math.PI / 2, g * 0.7, step * 0.8);
    put.plain(
      swelled(vert, (x, y) => {
        const sn = (x - cx) / R;
        if (sn < -1 || sn > Math.sin(a1)) return 0;
        const ce = R * e * Math.sqrt(1 - sn * sn);
        return y > yb - z1 + ce + 1 && y < yb - z0 + ce - 1 ? g * 0.42 * shadeAt(x, R) : 0;
      }, 0.2),
    );
    // arcades: a tall order, and a short one above it on the lower tiers
    const orders = k < 4 ? [[0.1, 0.52, 0.3], [0.64, 0.82, 0.2]] : [[0.12, 0.62, 0.32]];
    const n = Math.max(6, Math.round((Math.PI * R) / (Rb * 0.085)));
    const arches = [];
    const buttress = [];
    for (let j = 0; j < n; j++) {
      const th = -Math.PI / 2 + ((j + 0.5) / n) * Math.PI;
      if (th > a1 - 0.06 || Math.cos(th) < 0.1) continue;
      if (j % 4 === 2) {
        buttress.push(th);
        continue;
      }
      for (const [b, sp, wd] of orders) {
        const d = (wd * Math.PI) / n;
        const pts = [pt(th - d, z0 + h * b, R)];
        const zs = z0 + h * sp;
        const rad = Math.min(R * d, h * (0.94 - sp));
        for (let i = 0; i <= 8; i++) {
          const f = Math.PI - (i / 8) * Math.PI;
          pts.push(pt(th + d * Math.cos(f), zs + rad * Math.sin(f), R));
        }
        pts.push(pt(th + d, z0 + h * b, R));
        arches.push(orient(pts));
      }
    }
    put('dark', (c) => fillAll(c, arches));
    // the light falling into the arches on the left, on their right-hand jambs
    put('paper', (c) => {
      c.beginPath();
      for (const a of arches) {
        const xs = a.map((p) => p[0]);
        const mx = (Math.min(...xs) + Math.max(...xs)) / 2;
        if (mx > cx - R * 0.2) continue;
        const w = (Math.max(...xs) - Math.min(...xs)) * 0.28 * (1 - shadeAt(mx, R));
        const right = a.filter((p) => p[0] > mx);
        const yt = Math.min(...right.map((p) => p[1]));
        const ybot = Math.max(...a.map((p) => p[1]));
        const xr = Math.max(...xs);
        addPts(c, [[xr - w, yt + (ybot - yt) * 0.15], [xr, yt + (ybot - yt) * 0.05], [xr, ybot], [xr - w, ybot]]);
      }
      c.fill();
    });
    // buttresses standing out between the bays, lit on the left, dark on the right
    const bw = (Math.PI * 0.5) / n;
    put('paper', (c) => fillAll(c, buttress.map((th) => band(R * 1.02, z0, z1 + h * 0.02, th - bw, th + bw, 6))));
    put('dark', (c) => fillAll(c, buttress.map((th) => band(R * 1.02, z0, z1 + h * 0.02, th + bw * (shadeAt(cx + R * Math.sin(th), R) > 0.4 ? -1 : 0.1), th + bw, 6))));
    // the cornice's shadow under the lip
    put('dark', (c) => fillAll(c, [band(R, z1 - h * 0.1, z1 - h * 0.035, -Math.PI / 2, a1)]));
    if (k === 0) {
      // the rock it is built on, breaking out at its foot on the left
      put('paper', (c) => strokeAll(c, [rockPts], sw * 1.8));
      put('dark', (c) => fillAll(c, [rockPts]));
      const cuts = rows(r, [cx - Rb * 1.1, cx + Rb * 0.1, yb - Ht * 0.4, yb + Rb * e + 10], -0.95, g * 0.8, step);
      put('paper', within([rockPts], swelled(cuts, (x, y) => g * 0.32 * smooth(cx - Rb * 0.2, cx - Rb, x) * clamp(0.45 + nz(x / (U * 0.025), y / (U * 0.025))), 0.25)));
    }
    if (k >= top - 1) {
      // where the casing stops: the raw brick core and a ragged edge, in scaffolding
      const core = [pt(a1, z0, R), pt(a1, z1 + h * (k === top ? 0.0 : 0.15), R), pt(a1 + 0.25, z1 - h * 0.3, R * 0.82), pt(a1 + 0.45, z0 + h * 0.45, R * 0.75), pt(a1 + 0.5, z0, R * 0.78)];
      put('light', (c) => fillAll(c, [orient(core)]));
      const bricks = rows(r, [cx - R, cx + R * 1.5, yb - z1 - h, yb - z0 + R * e], 0, g * 0.6, step * 0.6);
      put('dark', within([core], swelled(bricks, (x, y, i) => g * 0.18 * (nz(x / (U * 0.006), i * 1.7, 1) > -0.2 ? 1 : 0), 0.2)));
      put('dark', (c) => {
        strokeAll(c, [orient(core)], sw * 0.8);
        c.lineWidth = sw * 0.6;
        c.beginPath();
        for (let i = 0; i < 6; i++) {
          const [x, y] = pt(a1 + 0.06 + i * 0.1, z0, R * 0.95);
          c.moveTo(x, y + h * 0.1);
          c.lineTo(x, y - h * 1.5);
        }
        for (let j = 1; j < 4; j++) {
          const [x0, y0] = pt(a1 + 0.06, z0 + h * j * 0.38, R * 0.95);
          const [x1, y1] = pt(a1 + 0.62, z0 + h * j * 0.38, R * 0.95);
          c.moveTo(x0, y0);
          c.lineTo(x1, y1);
        }
        c.stroke();
      });
    }
  }
  // treadwheel cranes on the summit, and the cloud drifting across it
  {
    const tt = tiers[top];
    const s = U * 0.045;
    put('dark', (c) => {
      c.lineWidth = sw * 0.9;
      c.beginPath();
      for (const th of [-0.45]) {
        const [kx, ky] = pt(th, tt.z1, tt.R * 0.7);
        c.moveTo(kx, ky);
        c.lineTo(kx + s * 0.2, ky - s * 1.3);
        c.lineTo(kx + s * 1.1, ky - s * 0.95);
        c.moveTo(kx + s * 0.2, ky - s * 1.3);
        c.lineTo(kx + s * 0.4, ky);
        c.moveTo(kx + s * 0.4, ky - s * 0.25);
        c.arc(kx + s * 0.15, ky - s * 0.25, s * 0.25, 0, TAU);
      }
      c.stroke();
    });
    const cy = yb - tiers[top - 1].z0 + tiers[top - 1].R * e * 0.6;
    clouds(heap(rng(77), cx + Rb * 0.45, cy, Rb * 1.2, U * 0.05, 9));
  }

  printShips(fleet.filter((q) => q.v <= 0.08));
  printHouses(town.filter((q) => q.v <= 0.1));
}

// ---- the room -----------------------------------------------------------------------------

export const BRUEGEL_B = {
  'return-of-the-herd': {
    title: 'The Return of the Herd',
    artist: 'Pieter Bruegel the Elder',
    year: 1565,
    note: 'At the end of autumn, herdsmen drive their cattle home down a hillside of bare trees, above a wide river valley and its crags, as a storm gathers over the hills.',
    inks: [
      ['bistre', '#5B4C52'],
      ['fawn', '#C9B79A'],
    ],
    draw: returnOfTheHerd,
  },
  'fall-of-icarus': {
    title: 'Landscape with the Fall of Icarus',
    artist: 'Pieter Bruegel the Elder',
    year: 'c. 1560',
    note: 'A ploughman turns his furrows on a headland and a ship sails on toward the low sun, while below them, barely noticed, the legs of Icarus vanish into the bay (the Brussels picture is generally thought to be an early copy of a lost Bruegel).',
    inks: [
      ['bronze', '#5C5B2C'],
      ['celadon', '#D2E0A8'],
    ],
    draw: fallOfIcarus,
  },
  'tower-of-babel': {
    title: 'The Tower of Babel',
    artist: 'Pieter Bruegel the Elder',
    year: 1563,
    note: 'The vast, unfinished Tower of Babel rises tier upon tier of arches from a rock above a crowded harbour town, its summit lost in the clouds.',
    inks: [
      ['chestnut', '#70472C'],
      ['smalt', '#A4B0D8'],
    ],
    draw: towerOfBabel,
  },
};
