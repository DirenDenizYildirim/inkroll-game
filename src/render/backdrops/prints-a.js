// The Print Room backdrops (A): woodcut homages to two famous old prints, both in the
// public domain.  See vangogh.js for the conventions.
//
// These pictures were prints to begin with, printed in one ink, so the plates keep to
// their makers' own means: the line that swells and thins to make a tone, hatching laid
// along the forms, and the paper left bare for the light.  A second, lighter block
// carries the tone, as in the chiaroscuro woodcuts of the century after Dürer.  Every
// spot of the print is paper, the dark block, or the light block printed over it; put()
// makes a shape print as one of the three whatever was there before, so a picture is laid
// back to front like paint.  The dark block prints first, the light one over it.
//
// Two pictures: Dürer's armoured rhinoceros under its lettered tablet (a green-black key
// and a verdigris tone block, as in the Dutch chiaroscuro edition of about 1620), and
// Rembrandt's three trees on their dyke under a storm (a warm bistre and a cool slate
// grey).  Nothing is red, nothing near the key black.
//
// Shapes are laid out in units of U (the plate height on a wide plate, less on a narrow
// one) up from the ground line; positions across are fractions of W, or U from a point.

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
// put.over() prints light without cutting the dark under it; put.plain() inks dark
// without cutting the light.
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
  return out;
}

function rect(x0, y0, x1, y1) {
  return orient([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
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

// A function of x sampled every d from a to b and read back by linear interpolation.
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

// The same for a field over a box, sampled on a grid d apart: tone fields are asked for
// at every point of every cut, so they are worked out once.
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

// The engraver's line: along each polyline, a cut whose half-width is hw(x, y, row, point),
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
          const w = hw(p[0], p[1], i, p);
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

// A tapering stroke (horn, trunk, rod) added to the current path: w0 wide at its first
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

// Is (x, y) inside the polygon?
function inside(pts, x, y) {
  let k = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) k = !k;
  }
  return k;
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

// A shape given in local units: S(list of [u, v]) with u across and v up, scaled by s and
// set at (x, y).
function local(x, y, s) {
  return (pts) => orient(pts.map(([u, v]) => [x + u * s, y - v * s]));
}

// A mask of a set of polygons on a coarse grid, for asking "is this point inside?" fast.
// Filled a row at a time, from where each row crosses the polygons' edges.
function mask(shapes, [x0, x1, y0, y1], d) {
  const nx = Math.ceil((x1 - x0) / d) + 1;
  const ny = Math.ceil((y1 - y0) / d) + 1;
  const m = new Uint8Array(nx * ny);
  const xs = [];
  for (const s of shapes) {
    for (let j = 0; j < ny; j++) {
      const y = y0 + j * d;
      xs.length = 0;
      for (let i = 0, k = s.length - 1; i < s.length; k = i++) {
        const [ax, ay] = s[k];
        const [bx, by] = s[i];
        if (ay > y !== by > y) xs.push(ax + ((y - ay) * (bx - ax)) / (by - ay));
      }
      xs.sort((a, b) => a - b);
      for (let q = 0; q + 1 < xs.length; q += 2) {
        const i0 = Math.max(0, Math.ceil((xs[q] - x0) / d));
        const i1 = Math.min(nx - 1, Math.floor((xs[q + 1] - x0) / d));
        for (let i = i0; i <= i1; i++) m[j * nx + i] = 1;
      }
    }
  }
  return (x, y) => {
    const i = Math.round((x - x0) / d);
    const j = Math.round((y - y0) / d);
    return i >= 0 && j >= 0 && i < nx && j < ny && m[j * nx + i] === 1;
  };
}

// ---- The Rhinoceros (1515) ----------------------------------------------------------------

function rhinoceros(P, W, H, { horizon = 0.62 } = {}) {
  const put = press(P, 'olive', 'verdigris');
  const r = rng(1515);
  const nz = noise(15);
  const U = Math.min(H, W / 1.5);
  const hz = H * horizon;
  const Y = (v) => hz - v * U;
  const g = Math.max(4.2, U * 0.0088);
  const step = Math.max(4, U * 0.016);
  const sw = Math.max(1, U * 0.0022);

  // the beast, in units of its length k: u across from the tip of its nose, v up from the
  // ground under its feet (larger on a tall plate, where there is sky to spare)
  const k = Math.max(U * 0.72, Math.min(W * 0.62, H * 0.4));
  const yG = Y(-0.02);
  const bx = W * 0.5 - k * 0.5;
  const B = (u, v) => [bx + u * k, yG - v * k];
  const BP = (pts) => pts.map(([u, v]) => B(u, v));
  const BS = (pts, n = 5, closed = true) => {
    const o = spline(BP(pts), n, closed);
    return closed ? orient(o) : o;
  };

  // the head low and heavy, the neck rising in folds to the hump of the shoulder, a long
  // straight back and a round haunch
  const body = BS([
    [0.0, 0.262], [0.02, 0.292], [0.06, 0.312], [0.11, 0.33], [0.15, 0.365], [0.19, 0.4], [0.225, 0.424],
    [0.262, 0.44], [0.3, 0.475], [0.34, 0.522], [0.4, 0.553], [0.5, 0.57], [0.64, 0.572], [0.77, 0.556],
    [0.87, 0.515], [0.94, 0.45], [0.983, 0.36], [0.997, 0.27], [0.985, 0.205], [0.94, 0.176],
    [0.8, 0.19], [0.66, 0.166], [0.52, 0.164], [0.42, 0.178], [0.33, 0.196], [0.272, 0.205],
    [0.22, 0.196], [0.16, 0.18], [0.1, 0.18], [0.062, 0.196], [0.03, 0.222], [0.008, 0.24],
  ], 5);
  // a thick leg, swelling at the knee, sheathed in scales, the foot spread on three toes
  const leg = (u0, u1, top) => BS([
    [u0, top], [u0 - 0.008, top * 0.62], [u0 + 0.004, 0.1], [u0 - 0.004, 0.045], [u0 - 0.016, 0.012], [u0 - 0.014, 0.0],
    [u1 + 0.01, 0.0], [u1 + 0.008, 0.03], [u1 - 0.004, 0.075], [u1 + 0.004, top * 0.6], [u1, top],
  ], 4);
  const farLegs = [leg(0.4, 0.5, 0.24), leg(0.655, 0.765, 0.24)];
  const nearLegs = [leg(0.25, 0.392, 0.26), leg(0.79, 0.95, 0.3)];
  const legs = [...farLegs, ...nearLegs];
  const hornS = BS([[0.004, 0.27], [0.024, 0.34], [0.046, 0.41], [0.07, 0.47], [0.096, 0.512], [0.104, 0.5], [0.1, 0.45], [0.104, 0.39], [0.116, 0.345], [0.128, 0.33]], 4);
  const hornlet = [BP([[0.358, 0.536], [0.346, 0.564], [0.328, 0.586], [0.308, 0.598], [0.29, 0.6]]), k * 0.032, 0];
  const ear = BS([[0.19, 0.392], [0.194, 0.44], [0.206, 0.486], [0.222, 0.476], [0.23, 0.43], [0.228, 0.402]], 4);
  const tail = [BP([[0.986, 0.36], [1.006, 0.3], [1.014, 0.25], [1.01, 0.21]]), k * 0.018, k * 0.008];
  const box = bounds([body, ...legs, hornS, ear], k * 0.03);
  const inBody = mask([body], box, Math.max(3, k * 0.006));

  // the sky: the tone block ruled level, deepest at the top of the sheet and opening to bare
  // paper round the beast
  {
    const sbox = [-20, W + 20, -10, yG];
    const cx = bx + k * 0.5;
    const cy = B(0, 0.32)[1];
    const T = grid((x, y) => {
      const up = clamp((yG - y) / (yG + 10));
      const n = nz(x / (U * 0.4), y / (U * 0.06), 3);
      const halo = Math.exp(-(((x - cx) / (k * 0.85)) ** 2) - (((y - cy) / (k * 0.5)) ** 2));
      return 0.1 + 0.85 * smooth(0.3, 1.0, up) + 0.3 * n - 0.6 * halo;
    }, sbox, Math.max(6, U * 0.014));
    const lines = rows(r, sbox, 0, g * 1.05, step * 2, { wave: g * 0.08, freq: 3 / U, jit: 0.08 });
    put('light', swelled(lines, (x, y) => g * 0.5 * clamp(T(x, y)), 0.3));
  }

  // the ground: a strip of hatched earth, a few stones, the beast's shadow
  {
    const gbox = [-20, W + 20, yG - k * 0.02, H + 10];
    const lines = rows(r, gbox, 0, g * 1.2, step * 1.6, { wave: g * 0.15, freq: 7 / U, jit: 0.15 });
    const sh = (x, y) => bell(x, bx + k * 0.58, k * 0.42) * smooth(yG + k * 0.06, yG, y);
    put.plain(swelled(lines, (x, y) => (y < yG - k * 0.004 ? 0 : g * 0.4 * clamp(0.08 + 0.2 * nz(x / (U * 0.1), y / (U * 0.02), 2) + 0.9 * sh(x, y) + 0.25 * smooth(yG + k * 0.1, H, y))), 0.3));
    put('dark', (c) => strokeAll(c, [[[-20, yG], [W + 20, yG]]], sw * 0.9, false));
    // tufts of grass about its feet
    const rs = rng(5);
    const blades = [];
    for (const u of [-0.12, 0.08, 0.22, 0.53, 0.6, 0.985, 1.14]) {
      const [x, y] = B(u, -0.004);
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i - 2) * 0.32 + (rs() - 0.5) * 0.2;
        const l = k * (0.018 + rs() * 0.016);
        blades.push([[x + (i - 2) * k * 0.004, y], [x + (i - 2) * k * 0.004 + Math.cos(a) * l, y + Math.sin(a) * l]]);
      }
    }
    put('dark', (c) => horns(c, blades.map((b) => [b, sw * 1.8, sw * 0.2])));
  }

  // the legs: the far pair in shadow, the near pair lit from the left, all in scales
  const scales = (shape, wide) => {
    const [x0, x1, y0, y1] = bounds([shape]);
    const a = k * 0.026;
    const list = [];
    let row = 0;
    for (let y = y1 - k * 0.035; y > y0; y -= a * 0.6, row++) {
      for (let x = x0 + (row % 2 ? a / 2 : 0) - a; x < x1 + a; x += a) {
        const pts = [];
        for (let i = 0; i <= 6; i++) {
          const t = Math.PI * (i / 6);
          pts.push([x - Math.cos(t) * a * 0.5, y + Math.sin(t) * a * 0.45]);
        }
        list.push(pts);
      }
    }
    return within([shape], (c) => strokeAll(c, list, sw * wide, false));
  };
  {
    put('dark', (c) => strokeAll(c, legs, sw * 4.4));
    put('light', (c) => fillAll(c, legs));
    const lb = legs.map((L) => bounds([L]));
    const nails = [];
    const sc = [];
    for (const [x0, , y0, y1] of lb) {
      const a = k * 0.03;
      let row = 0;
      for (let y = y1 - k * 0.035; y > y0; y -= a * 0.6, row++) {
        for (let x = x0 + (row % 2 ? a / 2 : 0) - a * 0.5; x < x0 + k * 0.17; x += a) {
          // a scale: a crescent, thick at the bottom of its curve
          const pts = [];
          for (let i = 0; i <= 4; i++) {
            const t = Math.PI * (i / 4);
            pts.push([x - Math.cos(t) * a * 0.5, y + Math.sin(t) * a * 0.45]);
          }
          for (let i = 3; i >= 1; i--) {
            const t = Math.PI * (i / 4);
            pts.push([x - Math.cos(t) * a * 0.44, y + Math.sin(t) * a * 0.45 - sw * 1.6 * Math.sin(t)]);
          }
          sc.push(pts);
        }
      }
      // the toes: three nails along the front of the foot
      for (let i = 0; i < 3; i++) {
        const cx = lerp(x0 + k * 0.016, x0 + k * 0.075, i / 2);
        const pts = [];
        for (let j = 0; j <= 6; j++) {
          const t = Math.PI * (j / 6);
          pts.push([cx - Math.cos(t) * k * 0.013, y1 - k * 0.003 - Math.sin(t) * k * 0.016]);
        }
        nails.push(pts);
      }
    }
    // shade: the right side of each leg, and the whole of a far one
    const shade = (x, y) => {
      for (let i = 0; i < 4; i++) {
        const [x0, x1, y0, y1] = lb[i];
        if (x >= x0 - 2 && x <= x1 + 2 && y >= y0 && y <= y1) return clamp((i < 2 ? 0.5 : 0) + 1.1 * smooth(lerp(x0, x1, 0.4), x1, x));
      }
      return 0;
    };
    const [lx0, lx1, ly0, ly1] = bounds(legs);
    put('dark', within(legs, (c) => {
      fillAll(c, sc.map(orient));
      swelled(rows(r, [lx0, lx1, ly0, ly1], Math.PI / 2, g * 0.7, step * 0.5), (x, y) => g * 0.36 * shade(x, y), 0.25)(c);
    }));
    put('paper', (c) => fillAll(c, nails.map(orient)));
    put('dark', (c) => strokeAll(c, nails, sw * 1.0, false));
  }

  // the body: the tone block over all of it, outlined in the key block
  put('dark', (c) => strokeAll(c, [body, hornS, ear], sw * 4.6));
  put('light', (c) => fillAll(c, [body, hornS, ear]));

  // modelling: hatching bowed round the barrel, swelling into the shade of the belly,
  // the throat and behind each plate's edge; open along the back
  const seamU = [0.29, 0.53, 0.86];
  {
    const [x0, x1] = box;
    const top = table((x) => {
      for (let y = box[2]; y < box[3]; y += 2) if (inBody(x, y)) return y;
      return box[3];
    }, x0, x1, 4);
    const bot = table((x) => {
      for (let y = box[3]; y > box[2]; y -= 2) if (inBody(x, y)) return y;
      return box[2];
    }, x0, x1, 4);
    const T = grid((x, y) => {
      const v = (yG - y) / k;
      const u = (x - bx) / k;
      let behind = 0;
      for (const su of seamU) behind = Math.max(behind, bell(u, su + 0.03, 0.035) * smooth(0.5, 0.3, v));
      return 1.3 * smooth(0.36, 0.17, v) + 0.6 * behind + 0.25 * smooth(0.22, 0.12, u) * smooth(0.3, 0.2, v) + 0.12 * nz(x / (k * 0.08), y / (k * 0.08), 2) - 0.12;
    }, box, Math.max(5, U * 0.01));
    const lines = [];
    const gap = g * 0.8;
    for (let x = x0 + r() * gap; x < x1; x += gap * (1 + (r() - 0.5) * 0.08)) {
      const a = top(x);
      const b = bot(x);
      if (b <= a) continue;
      const pts = [];
      const bow = (b - a) * 0.09 * (x - (bx + k * 0.55)) / (k * 0.5);
      for (let y = a - step; y <= b + step; y += step * 0.75) {
        const t = clamp((y - a) / (b - a));
        pts.push([x + bow * Math.sin(Math.PI * t), y]);
      }
      lines.push(pts);
    }
    put('dark', within([body], swelled(lines, (x, y) => (inBody(x, y) ? g * 0.38 * clamp(T(x, y)) : 0), 0.25)));
  }

  // the armour: a ruff of folds behind the head, the shoulder plate, the girth seam and
  // the plate over the haunch, each skirt bordered with a scalloped edge
  const collar = BS([[0.268, 0.452], [0.286, 0.39], [0.292, 0.3], [0.286, 0.24], [0.272, 0.2]], 5, false);
  const girth = BS([[0.51, 0.572], [0.494, 0.47], [0.49, 0.35], [0.5, 0.24], [0.52, 0.166]], 5, false);
  const girth2 = BS([[0.565, 0.574], [0.55, 0.47], [0.546, 0.35], [0.556, 0.24], [0.576, 0.165]], 5, false);
  const rump = BS([[0.865, 0.512], [0.846, 0.44], [0.85, 0.35], [0.874, 0.28], [0.93, 0.25], [0.99, 0.252]], 5, false);
  const skirtA = BS([[0.272, 0.24], [0.33, 0.25], [0.41, 0.248], [0.47, 0.235], [0.505, 0.2]], 5, false);
  const skirtB = BS([[0.56, 0.19], [0.63, 0.205], [0.7, 0.235], [0.78, 0.266], [0.83, 0.28], [0.866, 0.29]], 5, false);
  // the scalloped borders: small arcs hung under each skirt
  const scallop = (f, a) => {
    const out = [];
    let acc = 0;
    for (let i = 1; i < f.length; i++) {
      acc += Math.hypot(f[i][0] - f[i - 1][0], f[i][1] - f[i - 1][1]);
      if (acc < a) continue;
      acc = 0;
      const [x, y] = f[i];
      const pts = [];
      for (let j = 0; j <= 6; j++) {
        const t = Math.PI * (j / 6);
        pts.push([x - Math.cos(t) * a * 0.5, y + Math.sin(t) * a * 0.55]);
      }
      out.push(pts);
    }
    return out;
  };
  {
    const lace = [...scallop(skirtA, k * 0.022), ...scallop(skirtB, k * 0.022)];
    put('paper', within([body], (c) => strokeAll(c, lace, sw * 1.3, false)));
  }
  // the hide pebbled with small bosses on the shoulder and the haunch
  {
    const rings = [];
    const rr = rng(77);
    const zones = [[0.31, 0.48, 0.27, 0.5], [0.59, 0.84, 0.3, 0.52], [0.88, 0.975, 0.28, 0.46]];
    for (const [u0, u1, v0, v1] of zones) {
      const a = 0.03;
      let row = 0;
      for (let v = v0; v < v1; v += a * 0.86, row++) {
        for (let u = u0 + (row % 2 ? a / 2 : 0); u < u1; u += a) {
          const p = B(u + (rr() - 0.5) * 0.01, v + (rr() - 0.5) * 0.008);
          const edge = Math.min(u - u0, u1 - u, v - v0, v1 - v) / 0.04;
          if (!inBody(p[0], p[1] - k * 0.04) || rr() > clamp(edge) * 0.85) continue;
          rings.push(orient(ell(p[0], p[1], k * 0.0068, k * 0.006, 8)));
        }
      }
    }
    put('dark', (c) => strokeAll(c, rings, sw * 0.95));
  }
  // the neck: deep folds, each a paper ridge over a dark crease
  {
    const folds = [];
    for (let i = 0; i < 4; i++) {
      const u = 0.2 + i * 0.02;
      folds.push(BS([[u + 0.014, 0.41 + i * 0.012], [u, 0.34], [u - 0.006, 0.27], [u + 0.006, 0.2]], 5, false));
    }
    put('dark', (c) => ribbons(c, folds.map((f) => lens(f, sw * 2.4))));
    put('paper', (c) => ribbons(c, folds.map((f) => lens(f.map(([x, y]) => [x - sw * 2.6, y]), sw * 1.0))));
  }
  // seams and skirts: a heavy cut, a paper hairline on the lit side, and the rivets
  {
    const seams = [collar, girth, girth2, rump, skirtA, skirtB];
    put('dark', (c) => ribbons(c, seams.map((f) => lens(f, sw * 2.6, 0.3))));
    put('paper', (c) => ribbons(c, seams.map((f) => lens(f.map(([x, y]) => [x - sw * 2.8, y - sw * 1.8]), sw * 0.9, 0.5))));
    const dots = [];
    const mid = girth.map(([x, y], i) => [(x + girth2[i][0]) / 2, (y + girth2[i][1]) / 2]);
    for (const f of [mid, collar.map(([x, y]) => [x + k * 0.014, y])]) {
      let acc = 0;
      for (let i = 1; i < f.length; i++) {
        acc += Math.hypot(f[i][0] - f[i - 1][0], f[i][1] - f[i - 1][1]);
        if (acc > k * 0.026) {
          acc = 0;
          const [x, y] = f[i];
          if (inBody(x, y) && inBody(x, y - k * 0.02)) dots.push(orient(ell(x, y, k * 0.0062, k * 0.0062, 8)));
        }
      }
    }
    put('paper', (c) => strokeAll(c, dots, sw * 1.6));
    put('dark', (c) => fillAll(c, dots));
  }
  // the light along the back: level cuts through the tone block, widest on the spine
  {
    const lines = rows(r, box, -0.03, g * 0.85, step * 0.5, { jit: 0.05 });
    const lit = (x, y) => {
      const v = (yG - y) / k;
      const u = (x - bx) / k;
      return smooth(0.42, 0.56, v) * (1 - smooth(0.9, 1.0, u)) * smooth(0.3, 0.38, u);
    };
    put('paper', within([body], swelled(lines, (x, y) => (inBody(x, y) ? g * 0.34 * lit(x, y) : 0), 0.3)));
  }
  // the head: the eye in its wrinkled socket, the lip and nostril, a glint in the eye
  {
    const [ex, ey] = B(0.152, 0.318);
    put('dark', (c) => {
      strokeAll(c, [ell(ex, ey, k * 0.022, k * 0.016, 14), ell(ex + k * 0.004, ey, k * 0.036, k * 0.028, 16)], sw * 1.1);
      fillAll(c, [orient(ell(ex, ey, k * 0.011, k * 0.009, 10))]);
      ribbons(c, [lens(BS([[0.006, 0.245], [0.04, 0.232], [0.09, 0.226], [0.13, 0.236]], 5, false), sw * 2)]);
      fillAll(c, [orient(ell(...B(0.026, 0.272), k * 0.009, k * 0.005, 8, -0.5))]);
    });
    put('paper', (c) => fillAll(c, [orient(ell(ex - k * 0.004, ey - k * 0.004, k * 0.0045, k * 0.0035, 8))]));
    // the ear: a cupped leaf, its hollow dark
    put('dark', (c) => fillAll(c, [BS([[0.2, 0.405], [0.204, 0.44], [0.211, 0.472], [0.219, 0.442], [0.219, 0.408]], 4)]));
  }
  // the great horn on the nose, ringed with growth lines and shaded on its far side; the
  // little twisted horn on the shoulder; the tail
  {
    const rings = [];
    for (let i = 1; i < 10; i++) {
      const t = i / 10;
      const a = B(lerp(0.008, 0.098, t), lerp(0.28, 0.51, t));
      const b = B(lerp(0.128, 0.104, t), lerp(0.33, 0.5, t));
      rings.push([a, [lerp(a[0], b[0], 0.5), lerp(a[1], b[1], 0.5) + k * 0.006], b]);
    }
    put('dark', within([hornS], (c) => strokeAll(c, rings, sw * 0.8, false)));
    put('dark', within([hornS], swelled(rows(r, bounds([hornS]), Math.PI / 2 - 0.35, g * 0.6, step * 0.3), (x, y) => {
      const [hx] = B(lerp(0.004, 0.1, clamp((yG - y) / k / 0.51)), 0);
      return g * 0.3 * smooth(hx + k * 0.012, hx + k * 0.06, x);
    }, 0.2)));
    put('dark', (c) => horns(c, [hornlet], sw * 1.3));
    put('light', (c) => horns(c, [hornlet]));
    const tw = [];
    const hp = hornlet[0];
    for (let i = 1; i < 7; i++) {
      const t = i / 7;
      const j = Math.min(hp.length - 2, Math.floor(t * (hp.length - 1)));
      const f = t * (hp.length - 1) - j;
      const x = lerp(hp[j][0], hp[j + 1][0], f);
      const y = lerp(hp[j][1], hp[j + 1][1], f);
      const w = lerp(hornlet[1], hornlet[2], t) * 0.55;
      tw.push([[x - w, y - w * 0.6], [x + w * 0.2, y], [x + w, y + w * 0.3]]);
    }
    put('dark', (c) => strokeAll(c, tw, sw * 1.0, false));
    put('dark', (c) => horns(c, [tail]));
    put('dark', (c) => strokeAll(c, [BP([[1.01, 0.21], [1.0, 0.18]]), BP([[1.01, 0.21], [1.02, 0.18]]), BP([[1.01, 0.21], [1.01, 0.175]])], sw * 1.3, false));
  }

  // the tablet over its back, lettered: a title in capitals and lines of text in a
  // ruled frame, suggested by cut letter-strokes rather than any words
  {
    const tw = Math.min(W - U * 0.1, k * 1.0);
    const tx0 = W * 0.5 - tw / 2;
    const ty1 = B(0, 0.635)[1];
    const th = Math.min(U * 0.074, ty1 * 0.5);
    const ty0 = ty1 - th;
    const frame = rect(tx0, ty0, tx0 + tw, ty1);
    put('paper', (c) => fillAll(c, [rect(tx0 - sw * 4, ty0 - sw * 4, tx0 + tw + sw * 4, ty1 + sw * 4)]));
    put('dark', (c) => strokeAll(c, [frame], sw * 1.4));
    put('dark', (c) => strokeAll(c, [rect(tx0 + sw * 3, ty0 + sw * 3, tx0 + tw - sw * 3, ty1 - sw * 3)], sw * 0.7));
    const rl = rng(1515);
    const marks = [];
    const line = (y, h, x0, x1, cap) => {
      let x = x0;
      if (h < 0.5) return; // (a line too small to letter: a zero height would never end)
      while (x < x1 - h * 0.6) {
        const n = cap ? 10 : 2 + Math.floor(rl() * 7);
        for (let i = 0; i < n && x < x1 - h * 0.6; i++) {
          const w = h * (cap ? 0.66 : 0.42 + rl() * 0.25);
          const kind = rl();
          const st = h * (cap ? 0.17 : 0.15);
          marks.push(rect(x, y - h, x + st, y));
          if (kind < 0.35) marks.push(rect(x + w - st, y - h, x + w, y));
          if (kind > 0.2 && kind < 0.55) marks.push(rect(x, y - h, x + w, y - h + st * 0.8));
          if (kind > 0.45 && kind < 0.8) marks.push(rect(x, y - st * 0.8, x + w * 0.9, y));
          if (kind >= 0.8) marks.push(orient([[x, y - h], [x + st, y - h], [x + w, y], [x + w - st, y]]));
          x += w + h * (cap ? 0.3 : 0.22);
        }
        x += h * 0.7;
        if (cap) break;
      }
    };
    // the lettering kept clear of the inner rule, by less on a small plate
    const pad = Math.min(sw * 3 + Math.max(sw * 2.5, th * 0.07), th * 0.16);
    const capH = th * 0.22;
    const cy = ty0 + pad + capH;
    line(cy, capH, W * 0.5 - capH * 0.96 * 5, W * 0.5 + capH * 0.96 * 5, true);
    const lh = (ty1 - pad - cy) / 3.2;
    const px = pad * 1.4;
    for (let i = 1; i <= 3; i++) line(cy + lh * i, lh * 0.52, tx0 + px, tx0 + tw - px - (i === 3 ? tw * 0.4 : 0), false);
    put.plain((c) => fillAll(c, marks));
  }
}

// ---- The Three Trees (1643) -------------------------------------------------------------

function threeTrees(P, W, H, { horizon = 0.62 } = {}) {
  const put = press(P, 'bistre', 'leadgrey');
  const r = rng(1643);
  const nz = noise(43);
  const U = Math.min(H, W / 1.5);
  const hz = H * horizon;
  const X = (u) => u * W;
  const Y = (v) => hz - v * U;
  const g = Math.max(4.2, U * 0.0085);
  const step = Math.max(4, U * 0.016);
  const sw = Math.max(1, U * 0.0022);
  const gd = Math.max(6, U * 0.013);
  const yF = Y(0.13); // the far horizon, low under the huge sky
  // the trees stand on the dyke toward the right; the bank runs down from them to the
  // water at the lower left, and the storm goes off to the left
  const Ut = Math.max(U, Math.min(H * 0.48, W * 0.8)); // the trees' unit: bigger on a tall plate
  const tx = Math.max(X(0.66), W - Ut * 0.85);
  const footX = tx - U * 0.78;
  const crest = (() => {
    const pts = spline([
      [footX - U * 0.9, H + U * 0.3], [footX - U * 0.32, Y(-0.1)], [footX, Y(0.04)], [footX + U * 0.2, Y(0.1)],
      [tx - U * 0.36, Y(0.16)], [tx - U * 0.15, Y(0.19)], [tx + U * 0.25, Y(0.187)], [W + U * 0.4, Y(0.17)],
    ], 10, false);
    let j = 0;
    return table((x) => {
      if (x <= pts[0][0]) return H + U * 0.3;
      while (j < pts.length - 2 && pts[j + 1][0] < x) j++;
      const [ax, ay] = pts[j];
      const [bx, by] = pts[j + 1];
      return lerp(ay, by, clamp((x - ax) / (bx - ax || 1))) + U * 0.003 * nz(x / (U * 0.04), 1.7, 2);
    }, -20, W + 20, 3);
  })();
  const yWa = Y(0.065); // the far edge of the water at the foot of the bank

  // ---- the sky ----
  {
    const sbox = [-20, W + 20, -10, yF + 2];
    const sx = Math.min(X(0.06), U * 0.12);
    const sy = Math.min(Y(0.66), H * 0.06);
    const reach = Math.max(U * 0.8, X(0.38));
    // the storm: how deep in it a point is (> 0 inside), from the top left corner
    const storm = grid((x, y) => {
      const n = nz(x / (U * 0.3), y / (U * 0.12), 3);
      return 1 - Math.hypot((x - sx) / reach, (y - sy) / (U * 0.32)) + 0.3 * n;
    }, sbox, gd);
    // banks of cloud: heaped billows over a flat grey base, their tops lit
    const rc = rng(5);
    const bank = (x, y, w, h, n) => {
      const lobes = [[x, y - h * 0.2, w * 0.5, h * 0.3]];
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const rise = Math.sin(Math.PI * t) ** 0.7;
        const rad = h * (0.3 + 0.32 * rise) * (0.8 + rc() * 0.4);
        lobes.push([x + (t - 0.5) * w * 0.85, y - h * 0.25 - rise * h * 0.45, rad * 1.3, rad]);
      }
      const box = [Infinity, -Infinity, Infinity, -Infinity];
      for (const [cx, cy, rx, ry] of lobes) {
        box[0] = Math.min(box[0], cx - rx * 1.2);
        box[1] = Math.max(box[1], cx + rx * 1.2);
        box[2] = Math.min(box[2], cy - ry * 1.2);
        box[3] = Math.max(box[3], cy + ry * 1.2);
      }
      return { y, h, lobes, box };
    };
    const banks = [
      bank(Math.min(tx + U * 0.6, W - U * 0.14), Y(0.36), U * 0.6, U * 0.15, 7),
      bank(tx - U * 0.6, Y(0.44), U * 0.42, U * 0.11, 6),
      bank(Math.min(tx + U * 0.62, W - U * 0.1), Y(0.215), U * 0.6, U * 0.04, 5),
    ];
    if (H > U * 1.2) banks.push(bank(W * 0.72, Y(0.78), W * 0.6, U * 0.16, 7));
    const cloud = grid((x, y) => {
      let m = -1;
      let belly = 0;
      for (const b of banks) {
        if (x < b.box[0] || x > b.box[1] || y < b.box[2] || y > b.box[3]) continue;
        let k = -1;
        for (const [cx, cy, rx, ry] of b.lobes) k = Math.max(k, 1 - ((x - cx) / rx) ** 2 - ((y - cy) / ry) ** 2);
        if (k > m) {
          m = k;
          belly = smooth(b.y - b.h * 0.9, b.y + b.h * 0.05, y);
        }
      }
      m += 0.1 * nz(x / (U * 0.03), y / (U * 0.03), 2);
      // inside: a paper top, the grey deepening into the belly; outside, nothing
      return m > 0 ? smooth(0.02, 0.3, m) * smooth(0.25, 0.8, belly) * 0.85 : -1;
    }, sbox, gd);
    const ox = tx - U * 0.02;
    const oy = Y(0.28);
    const grey = grid((x, y) => {
      const n = nz(x / (U * 0.25), y / (U * 0.06), 3);
      const c = cloud(x, y);
      if (c > -0.5) return c;
      const open = Math.exp(-(((x - ox) / (U * 0.42)) ** 2) - (((y - oy) / (U * 0.2)) ** 2));
      return 0.8 * clamp(storm(x, y) * 1.6 + 0.4) + 0.12 + 0.35 * smooth(Y(0.3), Y(0.6), y) + 0.25 * n - 1.0 * open;
    }, sbox, gd);
    const lines = rows(r, sbox, 0, g, step * 2, { wave: g * 0.08, freq: 4 / U, jit: 0.08 });
    put('light', swelled(lines, (x, y) => (y < yF ? g * 0.46 * clamp(grey(x, y)) : 0), 0.3));
    // the rain, ruled straight from the top of the sheet: heavy in the storm, where the
    // lines all but close up, then long single strokes falling to the plain, thinning to
    // a hair as they drift off toward the light
    const ang = -1.2; // the lines run up to the right
    const rbox = [-U * 0.4, reach + sx + U * 0.3, -10, yF];
    const rain = rows(r, rbox, ang, g * 1.1, step * 3, { jit: 0.3 });
    const R = grid((x, y) => {
      const s = storm(x, y);
      const fall = smooth(-0.4, 0.15, storm(x + (y - sy) * 0.42, sy)) * smooth(yF + U * 0.02, Y(0.4), y + U * 0.15 * nz(x / (U * 0.07), 7.7, 1)) * smooth(sy, sy + U * 0.2, y);
      const streak = 0.5 + 0.6 * nz(x / (U * 0.025), y / (U * 0.6), 2);
      return Math.max(1.3 * smooth(-0.05, 0.45, s), 0.5 * fall * streak);
    }, [rbox[0], rbox[1], rbox[2], rbox[3]], gd);
    put('dark', swelled(rain, (x, y) => (y < yF ? g * 0.48 * clamp(R(x, y)) : 0), 0.34));
    // the tops of the clouds drawn in, a fine line round each billow where it shows
    const tops = [];
    for (const b of banks) {
      // a low streak goes unlined, and so does a bank rising into the top strip of the
      // sheet, which the game crops: its line would show only as stray hooks
      if (b.h < U * 0.06 || b.lobes.some(([, cy, , ry]) => cy - ry < H * 0.1)) continue;
      for (const [cx, cy, rx, ry] of b.lobes) {
        let run = [];
        for (let i = 0; i <= 24; i++) {
          const a = Math.PI + (i / 24) * Math.PI;
          const x = cx + Math.cos(a) * rx;
          const y = cy + Math.sin(a) * ry;
          const hidden = y > b.y - b.h * 0.15 || b.lobes.some((l) => l[2] !== rx && ((x - l[0]) / l[2]) ** 2 + ((y - l[1]) / l[3]) ** 2 < 0.97) || storm(x, y) > -0.1;
          if (!hidden) run.push([x, y]);
          else if (run.length) {
            if (run.length > 2) tops.push(run);
            run = [];
          }
        }
        if (run.length > 2) tops.push(run);
      }
    }
    put('dark', (c) => ribbons(c, tops.map((t) => lens(t, sw * 0.75, 0.5))));
  }

  // ---- the far town, the plain and the water ----
  {
    // Amsterdam on the horizon at the left: roofs, towers and the long church, tiny
    const rt = rng(7);
    const roofs = [];
    const t0 = Math.min(X(0.04), U * 0.06);
    const t1 = Math.max(t0 + U * 0.3, Math.min(X(0.3), footX - U * 0.15));
    for (let x = t0; x < t1; ) {
      const w = U * (0.01 + rt() * 0.018);
      const h = U * (0.004 + rt() * 0.009) * (0.6 + 0.6 * Math.sin(Math.PI * (x - t0) / (t1 - t0)));
      roofs.push(orient([[x, yF + 1], [x, yF - h], [x + w * 0.5, yF - h - w * 0.4], [x + w, yF - h], [x + w, yF + 1]]));
      x += w * (0.85 + rt() * 0.4) + (rt() < 0.15 ? U * 0.015 : 0);
    }
    for (const [f, hh] of [[0.18, 0.03], [0.4, 0.045], [0.47, 0.028], [0.72, 0.036], [0.9, 0.022]]) {
      const x = lerp(t0, t1, f);
      const h = U * hh;
      const w = U * 0.005;
      roofs.push(orient([[x - w, yF + 1], [x - w, yF - h * 0.62], [x - w * 0.5, yF - h * 0.7], [x, yF - h], [x + w * 0.5, yF - h * 0.7], [x + w, yF - h * 0.62], [x + w, yF + 1]]));
    }
    roofs.push(rect(lerp(t0, t1, 0.36), yF - U * 0.016, lerp(t0, t1, 0.36) + U * 0.05, yF + 1));
    put('dark', (c) => fillAll(c, roofs));
  }
  {
    // the fields: ruled level, the lines crowding toward the horizon; the shadows of the
    // clouds lying across them in broad bands, and the sun on others
    const pbox = [-20, W + 20, yF, H + 10];
    const T = grid((x, y) => {
      const d = Math.sqrt(clamp((y - yF) / (hz - yF)));
      const band = Math.sin(d * 9 + 1.3 + 0.8 * nz(x / (U * 0.5), 2.2, 2));
      const shadow = smooth(0.2, 0.7, band) * (0.6 + 0.4 * smooth(tx, footX - U * 0.4, x));
      return 0.2 + 0.55 * shadow + 0.12 * nz(x / (U * 0.12), y / (U * 0.02), 2) + 0.3 * smooth(yF + U * 0.02, yF, y);
    }, pbox, Math.max(5, U * 0.009));
    const gap = (y) => lerp(g * 0.55, g * 1.0, smooth(yF, hz + U * 0.1, y));
    const lines = [];
    for (let y = yF + g * 0.3; y < H + 10; y += gap(y)) {
      const pts = [];
      for (let x = -20 - r() * step; x <= W + 20; x += step * 1.6) pts.push([x, y]);
      lines.push(pts);
    }
    const land = (x, y) => y > yF + 1 && y < crest(x) && y < yWa;
    put.plain(swelled(lines, (x, y) => (land(x, y) ? gap(y) * 0.32 * clamp(T(x, y)) : 0), 0.22));
    put.over(swelled(lines.map((pts) => pts.map(([x, y]) => [x, y + gap(y) * 0.5])), (x, y) => (land(x, y) ? gap(y) * 0.4 * clamp(T(x, y) * 1.6 - 0.45) : 0), 0.25));
    // hedgerows, little trees and farms dotted over the plain, smaller toward the horizon
    const rh = rng(11);
    const crowns = [];
    const stems = [];
    const farms = [];
    for (let i = 0; i < 40; i++) {
      const d = rh() ** 1.4;
      const y = lerp(yF + U * 0.004, yWa - U * 0.006, d);
      const x = -U * 0.05 + rh() * (W + U * 0.1);
      if (y > crest(x) - U * 0.01) continue;
      const s = U * lerp(0.004, 0.012, d);
      const kind = rh();
      if (kind < 0.18) {
        const w = s * 3;
        farms.push(orient([[x, y], [x, y - s * 1.2], [x + w * 0.5, y - s * 2.2], [x + w, y - s * 1.2], [x + w, y]]));
      } else {
        const n = kind < 0.6 ? 1 + Math.floor(rh() * 2) : 4 + Math.floor(rh() * 6);
        for (let j = 0; j < n; j++) {
          const cx = x + j * s * 1.5;
          const h = s * (1.2 + rh() * 0.8) * (n > 3 ? 0.7 : 1);
          crowns.push(orient(ell(cx, y - h, s * (0.8 + rh() * 0.4), h * 0.75, 9)));
          stems.push([[cx, y], [cx, y - h * 0.5]]);
        }
      }
    }
    put('dark', (c) => {
      fillAll(c, [...crowns, ...farms]);
      strokeAll(c, stems, sw * 0.8, false);
    });
    // the water: bare paper with the grey of the sky lying in it, ruled level
    const wl = [];
    for (let y = yWa + g * 0.4; y < H + 10; y += g * 0.8) {
      const pts = [];
      for (let x = -20 - r() * step; x <= footX + U * 0.1; x += step * 1.2) pts.push([x, y]);
      wl.push(pts);
    }
    const shore = (x, y) => y > crest(x) - sw;
    put('light', swelled(wl, (x, y) => (shore(x, y) ? 0 : g * 0.32 * clamp(0.15 + 0.6 * nz(x / (U * 0.12), y / (U * 0.01), 2) + 0.5 * smooth(yWa + U * 0.03, yWa + U * 0.004, y) * (0.5 + 0.5 * nz(x / (U * 0.03), 1.1, 1)))), 0.25));
    const edge = [];
    for (let x = -20; x < footX; x += step) {
      if (crest(x) < yWa) break;
      edge.push([x, yWa]);
    }
    put('dark', (c) => strokeAll(c, [edge], sw * 1.1, false));
  }

  // leafy masses: dark, their lit sides broken by little cups of grey and of paper
  const foliage = (blobs, seed, { light = [0.25, -0.97], a = U * 0.0095, grey = 0.2, bright = 0.62, feather = 0 } = {}) => {
    const rf = rng(seed);
    const shapes = blobs.map(([x, y, rx, ry]) => {
      const pts = [];
      const ph = rf() * TAU;
      const n = Math.max(12, Math.min(30, Math.round((rx + ry) / (U * 0.006))));
      for (let i = 0; i < n; i++) {
        const t = (i / n) * TAU;
        const bump = 1 + 0.1 * Math.sin(t * 7 + ph) + 0.07 * Math.sin(t * 13 + ph * 2) + 0.14 * (rf() - 0.5);
        pts.push([x + Math.cos(t) * rx * bump, y + Math.sin(t) * ry * bump]);
      }
      return orient(pts);
    });
    // how lit a point is: (-1, 1) by the side of its lobe that faces the light; below -1
    // outside every lobe
    const [x0, x1, y0, y1] = bounds(shapes);
    const cell = U * 0.03;
    const ncx = Math.ceil((x1 - x0) / cell) + 1;
    const ncy = Math.ceil((y1 - y0) / cell) + 1;
    const buckets = Array.from({ length: ncx * ncy }, () => []);
    for (const b of blobs) {
      const [bx, by, rx, ry] = b;
      for (let j = Math.max(0, Math.floor((by - ry - y0) / cell)); j <= Math.min(ncy - 1, Math.floor((by + ry - y0) / cell)); j++) {
        for (let i = Math.max(0, Math.floor((bx - rx - x0) / cell)); i <= Math.min(ncx - 1, Math.floor((bx + rx - x0) / cell)); i++) buckets[j * ncx + i].push(b);
      }
    }
    const lit = (x, y) => {
      let m = -2;
      const i = Math.floor((x - x0) / cell);
      const j = Math.floor((y - y0) / cell);
      if (i < 0 || j < 0 || i >= ncx || j >= ncy) return m;
      for (const [bx, by, rx, ry] of buckets[j * ncx + i]) {
        const dx = (x - bx) / rx;
        const dy = (y - by) / ry;
        const d = dx * dx + dy * dy;
        if (d < 0.8) m = Math.max(m, (dx * light[0] + dy * light[1]) * smooth(0.05, 0.8, d));
      }
      return m;
    };
    const cups = [];
    const specks = [];
    for (let y = y0; y < y1; y += a * 0.72) {
      for (let x = x0 + rf() * a; x < x1; x += a * (0.85 + rf() * 0.4)) {
        const px = x + (rf() - 0.5) * a * 0.6;
        const py = y + (rf() - 0.5) * a * 0.5;
        const l0 = lit(px, py);
        if (l0 < -1) continue;
        const l = l0 + (rf() - 0.5) * 0.45;
        if (l < grey) continue;
        const s = a * (0.4 + rf() * 0.22);
        const tilt = (rf() - 0.5) * 0.8;
        const pts = [];
        for (let i = 0; i <= 4; i++) {
          const t = Math.PI * (i / 4) + tilt;
          pts.push([px - Math.cos(t) * s, py + Math.sin(t) * s * 0.65]);
        }
        (l > bright ? specks : cups).push(pts);
      }
    }
    // a fringe of leaves round the edge where it shows against the sky
    const fringe = [];
    if (feather) {
      blobs.forEach(([bx, by, rx, ry], k) => {
        for (const [px, py] of shapes[k]) {
          const nx = (px - bx) / rx;
          const ny = (py - by) / ry;
          if (ny > 0.3 || rf() > feather || lit(bx + nx * rx * 1.06, by + ny * ry * 1.06) > -1) continue;
          const s = a * (0.45 + rf() * 0.4);
          const t = Math.atan2(ny, nx) + Math.PI / 2 + (rf() - 0.5) * 0.9;
          fringe.push(orient(ell(px + nx * s * 0.4, py + ny * s * 0.4, s, s * 0.5, 6, t)));
        }
      });
    }
    return { shapes: shapes.concat(fringe), cups, specks };
  };
  const leafy = (f, rim = 0) => {
    if (rim) put('paper', (c) => strokeAll(c, f.shapes, rim));
    put('dark', (c) => fillAll(c, f.shapes));
    put.over((c) => strokeAll(c, f.cups, sw * 1.25, false));
    put('paper', (c) => strokeAll(c, f.specks, sw * 1.05, false));
  };

  // ---- the dyke ----
  // the bank, its face toward us ruled along its length, darkening down the slope, the
  // crest lit; tufts of grass along the top and bushes down its face
  {
    const face = orient([
      ...Array.from({ length: 100 }, (_, i) => {
        const x = lerp(footX - U * 0.9, W + 20, i / 99);
        return [x, Math.min(H + 20, crest(x))];
      }),
      [W + 20, H + 20],
      [footX - U * 0.9, H + 20],
    ]);
    put('paper', (c) => fillAll(c, [face]));
    // the rules follow the crest just under it and lie level further down
    const lines = [];
    const top = Y(0.19);
    for (let d = U * 0.006; d < H - top + U * 0.05; d += g * lerp(0.8, 1.5, smooth(U * 0.05, U * 0.3, d))) {
      const pts = [];
      const relax = smooth(0, U * 0.16, d);
      const dx = step * (d < U * 0.15 ? 1.4 : 2.4);
      // run one sample past the edge, so the rules always reach right off the sheet
      for (let x = footX - U * 0.9 - r() * step; x < W + 20 + dx; x += dx) {
        const y = lerp(crest(x), top, relax) + d;
        if (y < H + 10 && y > crest(x) + U * 0.002) pts.push([x, y]);
      }
      if (pts.length > 1) lines.push(pts);
    }
    const T = grid((x, y) => {
      const dep = (y - crest(x)) / U;
      return 0.2 + 0.5 * smooth(0.0, 0.12, dep) + 0.2 * nz(x / (U * 0.06), y / (U * 0.03), 2);
    }, [footX - U * 0.95, W + 20, Y(0.25), H + 10], gd);
    put.plain(swelled(lines, (x, y) => g * 0.3 * clamp(T(x, y)), 0.25));
    put.over(swelled(lines.map((p) => p.map(([x, y]) => [x, y + g * 0.45])), (x, y) => g * 0.3 * clamp(T(x, y) * 1.5 - 0.45), 0.25));
    // grass along the crest, in soft tufts
    const rg = rng(31);
    const blades = [];
    for (let x = footX - U * 0.05; x < W + 10; x += U * (0.03 + rg() * 0.05)) {
      const y = crest(x) + U * 0.003;
      const n = 3 + Math.floor(rg() * 4);
      for (let i = 0; i < n; i++) {
        const l = U * (0.006 + rg() * 0.01);
        const a = -Math.PI / 2 + (i - n / 2) * 0.28 + (rg() - 0.5) * 0.3;
        const bx = x + (i - n / 2) * U * 0.002;
        blades.push([[[bx, y], [bx + Math.cos(a) * l * 0.5 + U * 0.002, y + Math.sin(a) * l * 0.5], [bx + Math.cos(a) * l + U * 0.004, y + Math.sin(a) * l]], sw * 1.3, 0]);
      }
    }
    put('dark', (c) => horns(c, blades));
    put('dark', (c) => strokeAll(c, [face.slice(0, 100).filter(([, y]) => y < H)], sw * 1.0, false));
  }
  // bushes down the bank, where the lovers are hidden, and by the water
  {
    const blobs = [];
    const rb = rng(23);
    for (const [u, dep, size, n] of [[0.18, 0.03, 0.8, 5], [0.4, 0.04, 1.1, 9], [0.66, 0.05, 0.9, 6], [1.0, 0.055, 1.0, 8], [1.3, 0.05, 0.9, 6]]) {
      const x0 = footX + u * U;
      if (x0 > W + U * 0.1) continue;
      for (let i = 0; i < n; i++) {
        const x = x0 + (i - n / 2) * U * 0.016 * size + (rb() - 0.5) * U * 0.015;
        const y = crest(x) + U * (dep + (rb() - 0.5) * 0.03) * size;
        const s = U * (0.01 + rb() * 0.012) * size;
        blobs.push([x, y, s * 1.3, s]);
      }
    }
    leafy(foliage(blobs, 29, { grey: 0.05 }));
  }

  // ---- the three trees ----
  // close together on the crest, the middle one tallest, their crowns heaped up into one
  // dark mass against the bright sky; short trunks and boughs showing through below
  {
    const specs = [
      [tx - Ut * 0.15, 0.27, 0.17, -0.015, 3],
      [tx - Ut * 0.01, 0.35, 0.2, 0.0, 5],
      [tx + Ut * 0.13, 0.31, 0.18, 0.02, 9],
    ];
    const trunks = [];
    const blobs = [];
    const holes = [];
    for (const [x, h, w, lean, seed] of specs) {
      const base = crest(x);
      const top = base - h * Ut;
      const rt = rng(seed);
      const cx = x + lean * Ut;
      const cy = top + h * Ut * 0.42;
      const W2 = w * Ut;
      const H2 = h * Ut;
      trunks.push([[[x, base + U * 0.004], [lerp(x, cx, 0.5), base - H2 * 0.2], [cx, cy]], Ut * 0.016, Ut * 0.007]);
      for (const s of [-1, 1]) trunks.push([[[lerp(x, cx, 0.4), base - H2 * 0.18], [x + s * W2 * 0.12, base - H2 * 0.3], [x + s * W2 * 0.26, base - H2 * 0.36]], Ut * 0.007, Ut * 0.002]);
      // the crown: a heart of big lobes, and smaller ones heaped round its edge
      blobs.push([cx, cy, W2 * 0.32, H2 * 0.3]);
      blobs.push([cx, cy - H2 * 0.14, W2 * 0.26, H2 * 0.2]);
      for (let i = 0; i < 22; i++) {
        const a = -Math.PI * 1.08 + (i / 21) * Math.PI * 1.16 + (rt() - 0.5) * 0.2;
        const d = 0.78 + rt() * 0.3;
        const rx = W2 * (0.07 + rt() * 0.09);
        blobs.push([cx + Math.cos(a) * W2 * 0.38 * d, cy + Math.sin(a) * H2 * 0.4 * d, rx, rx * (0.7 + rt() * 0.3)]);
      }
      for (let i = 0; i < 5; i++) {
        const rx = W2 * (0.06 + rt() * 0.06);
        blobs.push([cx + (rt() - 0.5) * W2 * 0.5, cy + H2 * (0.14 + rt() * 0.08), rx, rx * 0.7]);
      }
      // the sky through the leaves, near the edge
      for (let i = 0; i < 3; i++) {
        const a = -Math.PI * 0.9 + rt() * Math.PI * 0.8;
        holes.push(orient(ell(cx + Math.cos(a) * W2 * 0.3, cy + Math.sin(a) * H2 * 0.3, W2 * (0.015 + rt() * 0.02), H2 * (0.012 + rt() * 0.012), 8, rt())));
      }
    }
    put('dark', (c) => horns(c, trunks));
    put('paper', (c) => horns(c, trunks.map(([pts, a]) => [pts.map(([x, y]) => [x + a * 0.3, y]), a * 0.16, 0])));
    leafy(foliage(blobs, 17, { a: U * 0.0095, grey: 0.38, bright: 0.74, feather: 0.55 }));
    put('paper', (c) => fillAll(c, holes));
  }

  // ---- the figures, tiny ----
  // a cart on the dyke road with its horse and passengers; the fisherman and his wife on
  // the bank of the water; the lovers half hidden in the bushes
  const fig = [];
  const sticks = [];
  {
    const cx = Math.min(tx + Ut * 0.36, W - U * 0.08);
    const cy = crest(cx) + U * 0.002;
    const z = U * 0.034;
    const S = local(cx, cy, z);
    fig.push(S([[-0.9, 0.45], [0.4, 0.45], [0.45, 0.9], [-0.95, 0.9]])); // the cart's body
    fig.push(orient(ell(...S([[-0.3, 0.3]])[0], z * 0.3, z * 0.3, 12)));
    fig.push(S([[0.55, 0.32], [1.3, 0.32], [1.45, 0.66], [1.66, 0.78], [1.62, 0.56], [1.3, 0.88], [0.6, 0.88]])); // the horse
    for (const u of [0.62, 0.8, 1.15, 1.3]) sticks.push([S([[u, 0.4]])[0], S([[u + 0.03, 0.0]])[0]]);
    for (const [u, h] of [[-0.7, 1.45], [-0.36, 1.55], [0.08, 1.4]]) {
      fig.push(S([[u - 0.14, 0.9], [u - 0.1, h - 0.2], [u + 0.1, h - 0.2], [u + 0.14, 0.9]]));
      fig.push(orient(ell(...S([[u, h - 0.06]])[0], z * 0.1, z * 0.11, 8)));
    }
  }
  {
    const fx = footX - U * 0.03;
    const fy = crest(fx) + U * 0.004;
    const z = U * 0.03;
    const S = local(fx, fy, z);
    // the fisherman seated, leaning over his rod; his wife beside him
    fig.push(S([[-0.35, 0], [-0.28, 0.5], [-0.08, 0.72], [0.12, 0.62], [0.28, 0.3], [0.4, 0]]));
    fig.push(orient(ell(...S([[-0.12, 0.84]])[0], z * 0.13, z * 0.14, 8)));
    sticks.push([S([[-0.2, 0.5]])[0], S([[-2.6, 1.6]])[0]], [S([[-2.6, 1.6]])[0], S([[-2.7, -0.9]])[0]]);
    fig.push(S([[0.55, 0], [0.6, 0.5], [0.76, 0.82], [0.98, 0.82], [1.08, 0.4], [1.3, 0]]));
    fig.push(orient(ell(...S([[0.87, 0.95]])[0], z * 0.12, z * 0.13, 8)));
  }
  {
    // the lovers, two heads close together among the leaves
    const lx = footX + U * 0.4;
    const ly = crest(lx) + U * 0.03;
    const z = U * 0.026;
    const S = local(lx, ly, z);
    fig.push(S([[-0.5, 0], [-0.45, 0.55], [-0.2, 0.7], [0.2, 0.7], [0.45, 0.55], [0.5, 0]]));
    fig.push(orient(ell(...S([[-0.15, 0.85]])[0], z * 0.14, z * 0.15, 8)));
    fig.push(orient(ell(...S([[0.12, 0.88]])[0], z * 0.14, z * 0.15, 8)));
  }
  put('paper', (c) => {
    strokeAll(c, fig, sw * 1.8);
    strokeAll(c, sticks, sw * 1.6, false);
  });
  put('dark', (c) => {
    fillAll(c, fig);
    strokeAll(c, sticks, sw * 0.7, false);
  });
}

// ---- the room -----------------------------------------------------------------------------

export const PRINTS_A = {
  'the-rhinoceros': {
    title: 'The Rhinoceros',
    artist: 'Albrecht Dürer',
    year: '1515',
    after: 'print',
    note: 'An Indian rhinoceros, drawn from a sketch and a letter by an artist who never saw it, stands in profile under its lettered tablet, armoured in riveted plates and scales, with a small twisted horn on its shoulder.',
    inks: [
      ['olive', '#2D4215'],
      ['verdigris', '#6EA086'],
    ],
    draw: rhinoceros,
  },
  'the-three-trees': {
    title: 'The Three Trees',
    artist: 'Rembrandt van Rijn',
    year: '1643',
    after: 'print',
    note: 'Three trees stand on a dyke against a huge sky as a storm sweeps away to the left in slanting rain, over a wide flat Dutch landscape with a town on the horizon and a few tiny figures at their work and leisure.',
    inks: [
      ['bistre', '#846232'],
      ['leadgrey', '#7C9EBC'],
    ],
    draw: threeTrees,
  },
};
