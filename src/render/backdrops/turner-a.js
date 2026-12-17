// Room V backdrops (A): woodcut homages to J. M. W. Turner (1775-1851), four of his
// pictures of weather, all in the public domain.  See vangogh.js for the conventions.
//
// Turner painted air: wind, spray, smoke and light breaking through it.  None of that has an
// edge, and a woodcut is all edges, so these plates translate rather than imitate.  The
// movement of the air is carried by the cut lines themselves, which sweep along the wind,
// round the vortex, up with the smoke; the light is a block of paper or of the light ink
// standing in a field of those lines; the storm is the dark block left solid.  Each line is
// cut as a ribbon whose width follows the tone it crosses (swelled()), so one set of lines
// can carry the whole scale from paper through the light ink to the dark (tone()).
//
// Every spot of the print is paper, the dark block, or the light block printed over it;
// put() makes a shape print as one of the three whatever was there before, so the picture
// is laid back to front like paint.  The dark block prints first, the light one over it.
// Inks: a squall green and a sail buff for the Dutch boats; an umber and a spray blue for
// Calais pier; a slate and a pale sun yellow for Hannibal's storm; a night violet and a
// fire orange for Parliament burning.  Nothing is red, nothing near the key black.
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

// put(kind, fn): make whatever fn fills print as 'paper', 'dark' or 'light', whatever was
// under it.  fn may be called twice, so it must not draw random numbers itself.
// put.both() lays a flat of both inks (the light shows); put.cut() then cuts the light
// block only, so the dark shows through; put.over() prints light over whatever is there.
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

// The same for a field over a box, sampled on a grid d apart: tones are asked for at every
// point of every cut, so they are worked out once.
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

// Rows across a box, `gap` apart, sampled every `step`, each bent by bend(x, y0) (y0 the
// row's height at the left): polylines for swelled().  A bend that changes slowly with y0
// keeps the rows from crossing, so they sweep together like wind.
function sweep(r, [x0, x1, y0, y1], gap, step, bend = () => 0, jit = 0.14) {
  const out = [];
  for (let t = y0 + gap * r() * 0.5; t <= y1; t += gap * (1 + (r() - 0.5) * jit)) {
    const pts = [];
    for (let x = x0 - r() * step; x <= x1 + step; x += step) pts.push([x, t + bend(x, t)]);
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

// The engraver's line: along each polyline, a cut whose half-width is hw(x, y, row), broken
// (and pointed) wherever that falls below `min`.  Returns a fill function for put(); the
// path is built once, on first use, however many blocks it is cut on.
function swelled(list, hw, min = 0.3) {
  let path = null;
  return (c) => {
    if (!path) {
      path = new Path2D();
      list.forEach((pts, i) => {
        let run = [];
        let prev = null;
        for (let j = 0; j < pts.length; j++) {
          const p = pts[j];
          const w = hw(p[0], p[1], i, j);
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

// Tone along lines `gap` apart: t(x, y, line, point) from 0 (paper) through 1 (the light ink) to 2 (the
// dark).  `region` (a fill function, or null if it is already inked in both) is laid in
// both inks; then the light block is cut along the lines where the tone is darker than the
// light ink, and both blocks where it is paler, the cuts swelling with the difference.
// `gap` is a number, one per line, or a function (line, x, y, point) where it varies.
// keep(fn) may wrap each fill (in a clip).
function tone(put, region, lines, gap, t, keep = (fn) => fn, min = 0.3) {
  if (region) put.both(keep(region));
  const tv = lines.map((pts, i) => Float32Array.from(pts, ([x, y], j) => t(x, y, i, j)));
  const gp = typeof gap === 'number' ? () => gap : typeof gap === 'function' ? gap : (i) => gap[i];
  put.cut(keep(swelled(lines, (x, y, i, j) => gp(i, x, y, j) * 0.5 * clamp(tv[i][j] - 1), min)));
  put('paper', keep(swelled(lines, (x, y, i, j) => gp(i, x, y, j) * 0.5 * clamp(1 - tv[i][j]), min)));
}

// A tapering stroke (mast, spar, limb) added to the current path: w0 wide at its first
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

// A jagged line through points: each segment broken by midpoint displacement `rough`.
function jagLine(r, pts, rough, depth = 4) {
  let cur = pts;
  for (let d = 0; d < depth; d++) {
    const next = [cur[0]];
    for (let i = 1; i < cur.length; i++) {
      const [ax, ay] = cur[i - 1];
      const [bx, by] = cur[i];
      const len = Math.hypot(bx - ax, by - ay);
      const o = (r() - 0.5) * rough * len;
      next.push([(ax + bx) / 2 - ((by - ay) / (len || 1)) * o, (ay + by) / 2 + ((bx - ax) / (len || 1)) * o]);
      next.push(cur[i]);
    }
    cur = next;
  }
  return cur;
}

// A swell's profile, period 1: a pointed crest at 0.5 leaning `lean` downwind, the flanks
// hollow and the troughs broad, as a wave is in a gale.
function swellWave(u, lean = 0.12) {
  let s = u - Math.floor(u);
  s += lean * Math.sin(TAU * s);
  return (1 - Math.abs(2 * s - 1)) ** 2;
}

// A little figure, standing or bent (a sailor, a fishwife, a soldier), as polygons: feet at
// (x, y), `s` tall, leaning `lean` (radians, + forward toward dir).
function figure(x, y, s, dir = 1, { lean = 0, arm = 0, hat = 0, skirt = false } = {}) {
  const T = (a, b) => [x + (a + b * Math.sin(lean)) * s * dir, y - b * Math.cos(lean) * s];
  const P = (pts) => orient(pts.map(([a, b]) => T(a, b)));
  const out = [];
  if (skirt) out.push(P([[-0.2, 0], [0.2, 0], [0.1, 0.5], [0.12, 0.78], [-0.1, 0.8], [-0.12, 0.5]]));
  else {
    out.push(P([[-0.13, 0], [-0.04, 0], [0.0, 0.42], [-0.12, 0.44]]));
    out.push(P([[0.03, 0], [0.13, 0], [0.1, 0.44], [-0.02, 0.42]]));
    out.push(P([[-0.13, 0.4], [0.12, 0.4], [0.12, 0.78], [-0.1, 0.8]]));
  }
  out.push(ell(...T(0.01, 0.89), s * 0.085, s * 0.095, 10));
  if (hat) out.push(P([[-0.14, 0.95], [0.15, 0.95], [0.08, 1.05], [-0.07, 1.05]]));
  if (arm) out.push(P([[0.02, 0.74], [0.1, 0.78], [0.1 + 0.3 * Math.cos(arm), 0.76 + 0.3 * Math.sin(arm)], [0.05 + 0.3 * Math.cos(arm), 0.7 + 0.3 * Math.sin(arm)]]));
  return out;
}

// A sea in a gale: swells marching in from the left, nearer ones higher and farther apart,
// laid back to front.  Each is its face in lines that follow the crest and flatten toward
// the trough, dark below and lit where the light falls (lit(x, y, k) gives [broad, near],
// each 0 to 1; k is the nearness 0..1), a ragged cap of foam, spindrift blown down its lee
// face and spray torn off its top.  vs: the bands' heights (in U up from the ground line),
// far to near.  after(i) runs once band i is down (to set a boat in the swell).  floor(i, x)
// is how high band i may reach at x (to keep the water below a pier's deck).
//
// Printing costs by how many scanlines each cut's edges cross, so the lines flatten soon
// below a crest, and the parts a nearer swell will cover are never cut at all.
function galeSea(put, r, nz, { W, H, U, Y, g, step, sw, kx, vs, amp = [0.004, 0.09], len = [0.08, 0.6], chop = 0.45, spacing = [0.55, 1.5], lit, dark = 0.6, after = () => {}, floor = () => -Infinity }) {
  vs = vs.slice();
  while (Y(vs[vs.length - 1]) < H) vs.push(vs[vs.length - 1] - 0.16);
  const bands = vs.map((v, i) => {
    const k = Math.min(1, i / 10);
    const a = U * lerp(amp[0], amp[1], k ** 1.1);
    const l = U * lerp(len[0], len[1], k) * Math.min(1.3, kx);
    const ph = r();
    const base = Y(v);
    const crest = table((x) => base - a * (swellWave(x / l + ph, 0.14) * (0.75 + 0.45 * nz(x / (U * 0.3), i * 3.1)) + chop * swellWave(x / (l * 0.43) + ph * 2.3, 0.1) * (0.5 + 0.5 * nz(x / (U * 0.2), i * 5.3)) + 0.08 * nz(x / (U * 0.04), i * 7.7)), -40, W + 40, 3);
    const top = table((x) => Math.max(crest(x), floor(i, x)), -40, W + 40, 3);
    return { base, amp: a, len: l, crest, top, k, i };
  });
  // cover[i](x): the highest crest in front of band i there
  const cover = [];
  for (let i = bands.length - 1; i >= 0; i--) {
    const nb = bands[i + 1];
    const behind = cover[i + 1];
    cover[i] = nb ? table((x) => Math.min(nb.top(x), behind(x)), -40, W + 40, 3) : () => H + 99;
  }
  const e = U * 0.01;
  bands.forEach((b, i) => {
    const next = bands[i + 1];
    const depth = (next ? next.base - b.base + next.amp * 0.5 : H - b.base) + U * 0.02;
    const bottom = b.base + depth + U * 0.01;
    const gap = g * lerp(spacing[0], spacing[1], b.k);
    const hid = cover[i];
    const lines = [];
    for (let o = gap * 0.6; o < depth; o += gap) {
      const f = smooth(0, depth * 0.8, o);
      let pts = [];
      for (let x = -20 - r() * step; x <= W + 20 + step; x += step) {
        const y = lerp(b.crest(x), b.base, f) + o;
        pts.push([x, y]);
        if (y > hid(x) + gap * 2 || y < b.top(x) - gap) {
          if (pts.length > 2) lines.push(pts);
          pts = [[x, y]];
        }
      }
      if (pts.length > 1) lines.push(pts);
    }
    const t = (x, y) => {
      const d = clamp((y - b.crest(x)) / depth);
      const s = (b.crest(x + e) - b.crest(x - e)) / (2 * e); // > 0: the face falling to leeward
      const [wide, near] = lit(x, y, b.k);
      const l = near * (0.5 + 0.5 * smooth(0.6, 0, Math.abs(s)));
      const n = 0.35 * nz(x / (U * 0.09), y / (U * 0.025), 2);
      const cap = smooth(0.04, 0.5, d + 0.15 * n);
      return clamp(0.85 + 1.2 * cap + n * 0.6 + lerp(dark, dark * 0.33, b.k) * (1 - wide) - 0.35 * clamp(s * 3) * (1 - d) - 1.5 * l * (1 - 0.5 * d), 0, 2);
    };
    const face = [];
    for (let x = -20; x <= W + 20 + step * 0.5; x += step * 0.5) face.push([x, b.top(x)]);
    face.push([W + 20, bottom], [-20, bottom]);
    tone(put, (c) => fillAll(c, [face]), lines, gap, t);
    // the crest's cap of foam, ragged, where the wave stands highest
    const foam = [];
    let run = [];
    for (let x = -20; x <= W + 20; x += step * 0.5) {
      const h = (b.base - b.crest(x)) / b.amp;
      const held = b.top(x) - b.crest(x); // > 0 where the floor holds the swell down: surf
      const w = sw * lerp(0.6, 4, b.k) * Math.max(smooth(0.5, 1, h), held > 0 ? 0.6 : 0) * (0.7 + 0.5 * nz(x / (U * 0.012), b.k * 9));
      if (w > 0.25 && b.top(x) < hid(x)) run.push([x, b.top(x) + w * 0.6, w]);
      else if (run.length) {
        run.push([x, b.crest(x), 0]);
        foam.push(run);
        run = [];
      }
    }
    if (run.length > 1) foam.push(run);
    const drift = [];
    const spray = [];
    for (let j = 0; j < 70 * (0.15 + b.k); j++) {
      const x = r() * (W + 40) - 20;
      const h = (b.base - b.crest(x)) / b.amp;
      const l = U * (0.015 + r() * 0.05) * (0.3 + b.k);
      const up = r() < 0.55;
      const q = r();
      if (h < 0.6 || b.crest(x) > hid(x) || b.crest(x) < b.top(x)) continue;
      if (up) {
        const y = b.crest(x) - q * b.amp * 0.3;
        spray.push([[x, y, 0], [x + l * 0.4, y - l * 0.1, sw * (0.3 + b.k * 1.2)], [x + l, y - l * 0.02, 0]]);
      } else {
        // spindrift down the lee face, leaning with the wind
        const y = b.crest(x) + b.amp * 0.1;
        const d = b.amp * (0.4 + q * 0.6);
        drift.push([[x, y, 0], [x + d * 0.25, y + d * 0.45, sw * (0.25 + b.k * 0.7)], [x + d * 0.55, y + d, 0]]);
      }
    }
    put('paper', (c) => {
      ribbons(c, foam);
      ribbons(c, spray);
      ribbons(c, drift);
    });
    after(i, b);
  });
}

// ---- Dutch Boats in a Gale (1801) ------------------------------------------------------

// A Dutch fishing boat, bows to +x, `s` long, heeled `heel` (radians; the mast leans to +x)
// on the waterline at (x, y).  A spritsail aft of the mast, a foresail, the leeboard over
// the side.  Returns polygons by part.
function smack(x, y, s, heel, { tall = 1, dir = 1, lug = false } = {}) {
  const ch = Math.cos(heel);
  const sh = Math.sin(heel);
  const T = (a, b) => [x + (a * dir * ch + b * sh) * s, y - (-a * dir * sh + b * ch) * s];
  const P = (pts) => orient(pts.map(([a, b]) => T(a, b)));
  const L = (pts) => pts.map(([a, b]) => T(a, b));
  const m = 0.1; // the mast's place along the hull
  const top = 1.15 * tall;
  // a bluff Dutch hull: round in the bow, a high stern, the sheer sweeping between
  const hull = P([[-0.45, 0.16], [-0.42, 0.06], [-0.32, -0.03], [-0.1, -0.07], [0.22, -0.07], [0.4, -0.03], [0.5, 0.05], [0.55, 0.14], [0.55, 0.21], [0.44, 0.17], [0.2, 0.13], [-0.1, 0.13], [-0.3, 0.15]]);
  const rudder = P([[-0.43, 0.15], [-0.48, 0.14], [-0.49, 0.0], [-0.42, 0.0]]);
  const board = P([[0.0, 0.13], [0.14, 0.13], [0.13, -0.04], [0.09, -0.08], [0.03, -0.05]]);
  const mast = P([[m - 0.012, 0.1], [m - 0.007, top], [m + 0.007, top], [m + 0.012, 0.1]]);
  // the spritsail: luff on the mast, peak held up by the sprit, the leech bellied out (or,
  // on a lugger, a lugsail slung from a yard across the mast)
  const peak = lug ? [-0.42, top * 0.98] : [-0.44, top * 0.93];
  const clew = lug ? [-0.44, 0.26] : [-0.36, 0.27];
  const luff = lug ? [[0.3, top * 0.68], [0.34, 0.27]] : [[m - 0.01, top * 0.86], [m - 0.01, 0.25]];
  const leech = [];
  for (let k = 0; k <= 8; k++) {
    const t = k / 8;
    leech.push([lerp(peak[0], clew[0], t) - 0.08 * Math.sin(Math.PI * t), lerp(peak[1], clew[1], t)]);
  }
  const main = P([luff[0], ...leech, luff[1]]);
  const fore = lug ? P([[m + 0.015, top * 0.6], [0.62, 0.24], [0.44, 0.24], [m + 0.03, 0.28]]) : P([[m + 0.015, top * 0.9], [0.66, 0.24], [0.48, 0.24], [m + 0.03, 0.28]]);
  const spars = [L(lug ? [luff[0], peak] : [[m, 0.28], peak]), L([[0.48, 0.19], [0.7, 0.23]])];
  const seams = [];
  for (let k = 1; k < 6; k++) {
    const t = k / 6;
    seams.push(L([[lerp(luff[0][0], peak[0], t * 0.92), lerp(luff[0][1], peak[1], t)], [lerp(luff[1][0], clew[0], t * 0.95), lerp(luff[1][1], clew[1], t) + 0.01]]));
  }
  const flag = P([[m, top], [m + 0.2, top - 0.02], [m + 0.13, top - 0.04], [m + 0.22, top - 0.07], [m, top - 0.06]]);
  const crew = [
    ...figure(...T(-0.3, 0.13), s * 0.11, dir, { lean: 0.3, arm: 0.6 }),
    ...figure(...T(-0.08, 0.12), s * 0.115, dir, { lean: -0.25, arm: 2.2, hat: 1 }),
    ...figure(...T(0.32, 0.12), s * 0.1, -dir, { lean: 0.5, arm: -0.4 }),
  ];
  return {
    hull, rudder, board, mast, main, fore, spars, seams, flag, crew, T,
    leech: L(leech),
    foot: L([clew, luff[1]]),
    wale: L([[-0.4, 0.1], [0.0, 0.05], [0.3, 0.06], [0.5, 0.13]]),
  };
}

function dutchBoats(P, W, H, { horizon = 0.62 } = {}) {
  const put = press(P, 'squall', 'sail');
  const r = rng(1801);
  const nz = noise(18);
  const U = Math.min(H, W / 2.05);
  const hz = H * horizon;
  const X = (u) => u * W;
  const Y = (v) => hz - v * U;
  const kx = Math.max(1, W / (U * 2.24));
  const g = Math.max(3.2, U * 0.0095);
  const step = Math.max(4, U * 0.016);
  const sw = Math.max(1, U * 0.0024);
  const yS = Y(0.27); // the sea's horizon
  const G = [X(0.77), Y(0.31)]; // the break in the storm, low over the sea on the right
  const top = -U * 0.02; // the top of the plate, a little over

  // ---- the sky: the gale's lines sweeping down to leeward; the storm cloud solid overhead
  // and torn open on the right, where the light falls through to the sea
  const bend = (x, y0) => (x - X(0.5)) * 0.07 + U * 0.03 * Math.sin(x / (U * 0.5) + y0 / (U * 0.2));
  const sky = grid(
    (x, y) => {
      const up = smooth(yS, yS - U * 0.42, y);
      const dx = (x - G[0]) / (U * 0.42 * kx);
      const dy = (y - G[1]) / (U * 0.13);
      const gl = Math.exp(-dx * dx - dy * dy);
      // the rift: broken sky from high on the right down to the glare
      const ty = clamp((y - top) / (G[1] - top));
      const rift = bell(x, lerp(X(0.95), G[0] - U * 0.05, ty ** 0.8), U * (0.06 + 0.16 * ty) * kx) * smooth(top - U * 0.2, G[1], y);
      const n = nz((x - y * 1.6) / (U * 0.3), y / (U * 0.08));
      const v = 1.0 + 0.8 * up + 0.6 * n - 1.7 * gl - 1.0 * rift * (0.6 + 0.6 * n) + 0.3 * bell(x, X(0.25), U * 0.3 * kx) * up;
      return clamp(1 + Math.tanh((v - 1) * 2.6) * 1.08, 0, 2);
    },
    [-20, W + 20, top - 20, yS + 10],
    Math.max(4, U * 0.01),
  );
  {
    const lines = sweep(r, [-20, W + 20, top - W * 0.035 - U * 0.04, yS + W * 0.035 + U * 0.04], g, step, bend);
    tone(put, (c) => c.fillRect(-10, -10, W + 20, yS + 10), lines, g, sky);
    // torn scud: long strokes along the wind, lit across the storm and dark across the light
    const scud = { dark: [], light: [], paper: [] };
    for (let i = 0; i < 46; i++) {
      const x0 = -U * 0.3 + r() * (W + U * 0.3);
      const y0 = top + r() * (yS - top - U * 0.05);
      const l = U * (0.2 + r() * 0.45);
      const w = U * (0.002 + r() * 0.004);
      const v = sky(x0 + l / 2, y0 + bend(x0 + l / 2, y0) - bend(x0, y0));
      const kind = v < 0.7 ? 'dark' : v > 1.5 ? 'light' : 'paper';
      const run = [];
      for (let k = 0; k <= 8; k++) {
        const x = x0 + (l * k) / 8;
        run.push([x, y0 + bend(x, y0) - bend(x0, y0), w * Math.sin((Math.PI * k) / 8) ** 0.8 * (kind === 'dark' ? 0.6 : 1)]);
      }
      scud[kind].push(run);
    }
    for (const kind of ['dark', 'light', 'paper']) put(kind, (c) => ribbons(c, scud[kind]));
  }

  // the boats: the big one beyond, dark against the glare; the fishing boat in front of it,
  // its sail lit against the storm
  const big = smack(X(0.62), Y(0.16), U * 0.29, 0.22, { tall: 1.05 });
  const near = smack(X(0.3), Y(0.11), U * 0.32, 0.28);
  const boat = (b, dark) => {
    const body = [b.hull, b.rudder, b.board, b.mast, b.flag, ...b.crew];
    put('paper', (c) => {
      strokeAll(c, [...body, b.main, b.fore], sw * 3);
      strokeAll(c, b.spars, sw * 4, false);
    });
    if (dark) {
      put('dark', (c) => {
        fillAll(c, [...body, b.main, b.fore]);
        strokeAll(c, b.spars, sw * 1.6, false);
      });
      // the glare catching the edge of the sails and the seams
      put('light', (c) => {
        strokeAll(c, b.seams, sw * 0.6, false);
        strokeAll(c, [b.leech, b.foot], sw * 1.1, false);
        strokeAll(c, [b.board], sw * 0.6);
      });
    } else {
      put('light', (c) => fillAll(c, [b.main, b.fore]));
      // the shadowed belly of the sail, hatched along the wind
      const xs = [b.main, b.fore].flat().map((p) => p[0]);
      const ys = [b.main, b.fore].flat().map((p) => p[1]);
      const box = [Math.min(...xs) - 10, Math.max(...xs) + 10, Math.min(...ys) - 10, Math.max(...ys) + 10];
      const hat = sweep(r, box, g * 0.75, step * 0.5, (x) => (x - box[0]) * 0.55);
      // darker toward the mast and the foot, where the sail bellies away from the light
      const [mx] = b.T(0.1, 0.6);
      const sail = (k) => (x, y) => g * 0.34 * k * clamp(0.05 + 0.6 * smooth(mx - U * 0.1, mx + U * 0.02, x) ** 2 + 0.4 * smooth(box[2] + (box[3] - box[2]) * 0.6, box[3], y));
      put('dark', within([b.main], swelled(hat, sail(1), 0.25)));
      put('dark', within([b.fore], swelled(hat, () => g * 0.24, 0.25)));
      put('dark', (c) => {
        strokeAll(c, b.seams, sw * 0.8, false);
        strokeAll(c, [b.main, b.fore], sw * 1.1);
        fillAll(c, body);
        strokeAll(c, b.spars, sw * 2, false);
      });
      put('light', (c) => {
        strokeAll(c, [b.wale], sw * 1.1, false);
        strokeAll(c, [b.board], sw * 0.7);
      });
    }
  };

  // far sails on the horizon: lit ones under the storm on the left, a dark one in the glare
  const far = [[0.06, 0.012, 1], [0.1, 0.009, 1], [0.42, 0.008, 1], [0.9, 0.012, 0], [0.95, 0.008, 0]].map(([u, k, lit]) => ({ x: X(u), s: U * k * 3, lit }));
  const hulls = far.map(({ x, s }) => orient([[x, yS - s * 0.12], [x + s * 0.55, yS - s * 0.12], [x + s * 0.45, yS + s * 0.08], [x + s * 0.05, yS + s * 0.08]]));
  const rig = (f) => orient([[f.x + f.s * 0.18, yS - f.s * 0.15], [f.x + f.s * 0.24, yS - f.s * 1.25], [f.x + f.s * 0.55, yS - f.s * 0.2]]);
  // ---- the sea, the light falling on it in a path from the break in the storm
  const glareX = (y) => G[0] - (y - yS) * 0.3;
  galeSea(put, r, nz, {
    W, H, U, Y, g, step, sw, kx,
    vs: [0.27, 0.255, 0.235, 0.21, 0.18, 0.14, 0.09, 0.03, -0.05, -0.16, -0.3],
    lit: (x, y, k) => [bell(x, glareX(y), U * lerp(0.3, 0.7, k) * kx), bell(x, glareX(y), U * lerp(0.08, 0.26, k) * kx)],
    after: (i) => {
      if (i === 1) {
        put('dark', (c) => fillAll(c, [...hulls, ...far.filter((f) => !f.lit).map(rig)]));
        put('light', (c) => fillAll(c, far.filter((f) => f.lit).map(rig)));
      }
      if (i === 4) boat(big, true);
      if (i === 6) boat(near, false);
    },
  });
}

// ---- Calais Pier (1803) ----------------------------------------------------------------

// The English packet, a brig: bows to +x, `s` long, heeled `heel` on the waterline at
// (x, y).  Square sails on the foremast, a gaff mainsail, a jib.  Polygons by part.
function packet(x, y, s, heel) {
  const ch = Math.cos(heel);
  const sh = Math.sin(heel);
  const T = (a, b) => [x + (a * ch + b * sh) * s, y - (-a * sh + b * ch) * s];
  const P = (pts) => orient(pts.map(([a, b]) => T(a, b)));
  const L = (pts) => pts.map(([a, b]) => T(a, b));
  const hull = P([[-0.56, 0.13], [-0.52, 0.0], [-0.3, -0.05], [0.3, -0.05], [0.52, 0.0], [0.64, 0.1], [0.66, 0.15], [0.3, 0.1], [-0.3, 0.1]]);
  const masts = [[-0.08, 1.3], [0.3, 1.12]].map(([a, h]) => P([[a - 0.01, 0.08], [a - 0.006, h], [a + 0.006, h], [a + 0.01, 0.08]]));
  // a square sail bellied forward: top yard, foot, the belly bulging toward the bows
  const square = (a, top, bot, w) => {
    const pts = [[a - w, top], [a + w, top]];
    for (let k = 1; k < 6; k++) pts.push([a + w + 0.06 * Math.sin((Math.PI * k) / 6), lerp(top, bot, k / 6)]);
    pts.push([a + w * 1.08, bot], [a - w * 0.9, bot]);
    for (let k = 5; k > 0; k--) pts.push([a - w + 0.05 * Math.sin((Math.PI * k) / 6), lerp(top, bot, k / 6)]);
    return P(pts);
  };
  const sails = [
    square(0.3, 1.08, 0.78, 0.17),
    square(0.3, 0.74, 0.3, 0.24),
    // the gaff mainsail, aft of the mainmast
    P([[-0.09, 1.0], [-0.5, 1.08], [-0.6, 0.62], [-0.62, 0.2], [-0.09, 0.18]]),
    square(-0.08, 1.27, 1.04, 0.14),
    // the jib, out to the bowsprit
    P([[0.31, 1.05], [0.86, 0.32], [0.62, 0.22]]),
  ];
  const yards = [[0.3, 1.08, 0.19], [0.3, 0.78, 0.2], [0.3, 0.74, 0.26], [-0.08, 1.27, 0.16]].map(([a, b, w]) => L([[a - w, b], [a + w, b]]));
  const rigging = [L([[0.62, 0.12], [0.9, 0.3]]), L([[0.31, 1.12], [0.9, 0.3]]), L([[-0.08, 1.3], [0.31, 1.12]]), L([[-0.08, 1.0], [-0.5, 1.08]]), L([[-0.62, 0.2], [-0.09, 0.18]]), L([[-0.08, 1.28], [-0.55, 0.12]])];
  const flag = P([[-0.08, 1.3], [-0.08 + 0.18, 1.29], [-0.08 + 0.12, 1.26], [-0.08 + 0.2, 1.23], [-0.08, 1.24]]);
  const crew = [];
  for (const [a, k] of [[-0.42, 1], [-0.3, 0.9], [-0.18, 1], [0.05, 0.95], [0.18, 0.9], [0.46, 1]]) crew.push(...figure(...T(a, 0.1), s * 0.075 * k, 1, { lean: 0.15 }));
  return { hull, masts, sails, yards, rigging, flag, crew, T, stripe: L([[-0.52, 0.06], [0.0, 0.02], [0.58, 0.08]]) };
}

function calaisPier(P, W, H, { horizon = 0.62 } = {}) {
  const put = press(P, 'umber', 'spray');
  const r = rng(1803);
  const nz = noise(21);
  const U = Math.min(H, W / 2.05);
  const hz = H * horizon;
  const X = (u) => u * W;
  const Y = (v) => hz - v * U;
  const kx = Math.max(1, W / (U * 2.24));
  const g = Math.max(3.2, U * 0.0095);
  const step = Math.max(4, U * 0.016);
  const sw = Math.max(1, U * 0.0024);
  const yS = Y(0.26); // the sea's horizon
  const O = [X(0.64), Y(0.57)]; // the opening in the storm, high over the pier head
  const top = -U * 0.02; // the top of the plate, a little over
  const land = [X(0.5), yS + U * 0.09]; // where the shafts of light come down on the sea

  // ---- the sky: storm cloud rolling in from the left and heaped overhead, torn open over
  // the pier; shafts of light slanting down from the opening onto the sea
  const sky = grid(
    (x, y) => {
      const up = smooth(yS, yS - U * 0.4, y);
      const n = nz((x + y * 0.8) / (U * 0.28), y / (U * 0.09));
      // the rent: long and tilted, torn into lobes at its edge
      const dx = (x - O[0]) / (U * 0.32 * kx);
      const dy = (y - O[1] + (x - O[0]) * 0.22) / (U * 0.1);
      const rag = nz(x / (U * 0.12), y / (U * 0.06) + 7) + 0.4 * nz(x / (U * 0.04), y / (U * 0.03) + 9);
      const open = smooth(1.05, 0.4, Math.hypot(dx, dy) * (1 + 0.55 * rag));
      const v = 1.35 + 0.65 * up + 0.5 * n - 2.6 * open - 0.7 * bell(y, yS - U * 0.02, U * 0.035) * smooth(X(0.55), X(0.1), x);
      return clamp(1 + Math.tanh((v - 1) * 2.4) * 1.08, 0, 2);
    },
    [-20, W + 20, top - 20, yS + 10],
    Math.max(4, U * 0.01),
  );
  const bend = (x, y0) => -U * 0.12 * bell(x, O[0], U * 0.55 * kx) * smooth(yS, O[1], y0) + (x - X(0.3)) * 0.05 * smooth(O[1], top, y0) + U * 0.025 * Math.sin(x / (U * 0.4) + y0 / (U * 0.18));
  {
    const lines = sweep(r, [-20, W + 20, top - W * 0.04 - U * 0.04, yS + U * 0.15], g, step, bend);
    tone(put, (c) => c.fillRect(-10, -10, W + 20, yS + 10), lines, g, sky);
    const scud = { dark: [], light: [], paper: [] };
    for (let i = 0; i < 40; i++) {
      const x0 = -U * 0.3 + r() * (W + U * 0.3);
      const y0 = top + r() * (yS - top - U * 0.05);
      const l = U * (0.15 + r() * 0.4);
      const w = U * (0.002 + r() * 0.004);
      const v = sky(x0 + l / 2, y0 + bend(x0 + l / 2, y0) - bend(x0, y0));
      const kind = v < 0.7 ? 'dark' : v > 1.5 ? 'light' : 'paper';
      const run = [];
      for (let k = 0; k <= 8; k++) {
        const x = x0 + (l * k) / 8;
        run.push([x, y0 + bend(x, y0) - bend(x0, y0), w * Math.sin((Math.PI * k) / 8) ** 0.8 * (kind === 'dark' ? 0.6 : 1)]);
      }
      scud[kind].push(run);
    }
    for (const kind of ['dark', 'light', 'paper']) put(kind, (c) => ribbons(c, scud[kind]));
    // the shafts: wedges of light fanning down from the opening to the sea, cut as blocks
    // of the light ink ruled finely in paper along the wind
    const shafts = [[1.9, 0.06], [2.08, 0.035], [2.25, 0.07], [2.48, 0.04], [1.72, 0.03]].map(([a, w]) => {
      const pts = [];
      const far = (yS - O[1]) / (U * Math.sin(a));
      for (const [d, s] of [[0.14, -1], [far, -1], [far, 1], [0.14, 1]]) {
        const ang = a + s * w * (0.5 + 0.5 * d / far);
        pts.push([O[0] + Math.cos(ang) * d * U * kx, O[1] + Math.sin(ang) * d * U]);
      }
      return orient(pts);
    });
    put('light', (c) => fillAll(c, shafts));
    // (only the stretch of each line that passes the shafts, so the clip has little to do)
    const sx = shafts.flat().map((p) => p[0]);
    const [sx0, sx1] = [Math.min(...sx) - step, Math.max(...sx) + step];
    const near = lines.map((pts) => pts.filter(([x]) => x > sx0 && x < sx1)).filter((pts) => pts.length > 1);
    put('paper', within(shafts, swelled(near, (x, y) => g * 0.22 * (0.4 + 0.6 * smooth(yS, O[1], y)), 0.3)));
  }

  // ---- the pier: a long timber jetty running out from the right, crowded with people
  // watching the packet come in; a signal mast at its head
  const pf = X(0.62); // its head
  const pn = W + 30; // its root, off the plate
  const deckT = (x) => lerp(Y(0.245), Y(0.15), (x - pf) / (pn - pf));
  const thick = (x) => U * lerp(0.008, 0.03, (x - pf) / (pn - pf));
  const water = (x) => lerp(Y(0.215), Y(0.02), (x - pf) / (pn - pf));
  const pier = (() => {
    const piles = [];
    const braces = [];
    const rails = [];
    const n = Math.max(8, Math.round((pn - pf) / (U * 0.06)));
    let prev = null;
    for (let k = 0; k <= n; k++) {
      const x = pf + (pn - pf) * (k / n) ** 1.35;
      const t = (x - pf) / (pn - pf);
      const w = U * lerp(0.004, 0.016, t);
      const y0 = deckT(x) + thick(x);
      const y1 = water(x) + U * 0.02;
      piles.push(orient([[x - w / 2, y0 - 1], [x + w / 2, y0 - 1], [x + w * 0.6, y1], [x - w * 0.6, y1]]));
      const rh = U * lerp(0.012, 0.045, t);
      rails.push([[x, deckT(x) + 1], [x, deckT(x) - rh]]);
      if (prev) {
        const [px, py0, py1] = prev;
        const mid = (a, b) => lerp(a, b, 0.55);
        braces.push([[px, py0], [x, mid(y0, y1)]], [[x, y0], [px, mid(py0, py1)]]);
      }
      prev = [x, y0, y1];
    }
    const deck = orient([[pf - U * 0.01, deckT(pf)], [pn, deckT(pn)], [pn, deckT(pn) + thick(pn)], [pf - U * 0.01, deckT(pf) + thick(pf)]]);
    const rail = [];
    for (let x = pf; x <= pn; x += U * 0.02) rail.push([x, deckT(x) - U * lerp(0.012, 0.045, (x - pf) / (pn - pf))]);
    // the signal mast at the head, a yard across it, a flag streaming downwind
    const mx = pf + U * 0.02;
    const mt = Y(0.5);
    const mast = orient([[mx - U * 0.004, deckT(mx)], [mx - U * 0.0025, mt], [mx + U * 0.0025, mt], [mx + U * 0.004, deckT(mx)]]);
    const yard = [[mx - U * 0.04, mt + U * 0.04], [mx + U * 0.04, mt + U * 0.03]];
    const flag = orient([[mx, mt], [mx + U * 0.07, mt + U * 0.008], [mx + U * 0.05, mt + U * 0.018], [mx + U * 0.075, mt + U * 0.03], [mx, mt + U * 0.026]]);
    const stays = [[[mx, mt], [mx - U * 0.06, deckT(mx)]], [[mx, mt], [mx + U * 0.08, deckT(mx + U * 0.08)]]];
    // the crowd along the deck, thickest toward the head; fishwives in skirts, a man waving
    const crowd = [];
    const lit = [];
    for (let i = 0; i < 46; i++) {
      const t = r() ** 1.6;
      const x = lerp(pf + U * 0.03, pn - U * 0.05, t);
      const hgt = U * lerp(0.03, 0.1, (x - pf) / (pn - pf)) * (0.85 + r() * 0.3);
      const fig = figure(x, deckT(x) + thick(x) * 0.3, hgt, r() < 0.5 ? -1 : 1, { lean: (r() - 0.5) * 0.3, skirt: r() < 0.35, hat: r() < 0.4 ? 1 : 0, arm: r() < 0.15 ? 1.2 + r() : 0 });
      crowd.push(...fig);
      if (r() < 0.3) lit.push(fig[fig.length - (fig.length > 4 ? 2 : 1)]);
    }
    return { piles, braces, rails, deck, rail, mast, yard, flag, stays, crowd, lit };
  })();
  const drawPier = () => {
    const solid = [pier.deck, pier.mast, pier.flag, ...pier.piles, ...pier.crowd];
    put('paper', (c) => {
      strokeAll(c, solid, sw * 2.6);
      strokeAll(c, [...pier.rails, pier.rail, pier.yard], sw * 3.2, false);
    });
    put('dark', (c) => {
      fillAll(c, solid);
      strokeAll(c, pier.braces, sw * 1.3, false);
      strokeAll(c, [...pier.rails, pier.rail], sw * 1.4, false);
      strokeAll(c, [pier.yard], sw * 1.6, false);
      strokeAll(c, pier.stays, sw * 0.6, false);
    });
    // planks along the deck's edge, catching the light; caps and shawls in the crowd
    put('light', (c) => {
      strokeAll(c, [[[pf, deckT(pf) + thick(pf) * 0.45], [pn, deckT(pn) + thick(pn) * 0.45]]], sw * 0.9, false);
      fillAll(c, pier.lit);
    });
  };
  // ---- the boats: the packet running in for the pier, its sails lit against the storm;
  // a French lugger putting out past the pier head, dark against the light
  const brig = packet(X(0.3), Y(0.17), U * 0.27, 0.16);
  const lugger = smack(X(0.5), Y(0.08), U * 0.26, 0.16, { dir: -1, lug: true });
  const drawBrig = () => {
    const b = brig;
    const all = [b.hull, ...b.masts, ...b.sails, b.flag, ...b.crew];
    put('paper', (c) => {
      strokeAll(c, all, sw * 3);
      strokeAll(c, [...b.yards, ...b.rigging], sw * 2.6, false);
    });
    put('light', (c) => fillAll(c, b.sails));
    const xs = b.sails.flat().map((p) => p[0]);
    const ys = b.sails.flat().map((p) => p[1]);
    const box = [Math.min(...xs) - 10, Math.max(...xs) + 10, Math.min(...ys) - 10, Math.max(...ys) + 10];
    const hat = sweep(r, box, g * 0.7, step * 0.5, (x) => (x - box[0]) * -0.5);
    const shade = (x, y) => g * 0.32 * clamp(0.1 + 0.8 * smooth(box[0] + (box[1] - box[0]) * 0.35, box[0], x) + 0.35 * smooth(box[2] + (box[3] - box[2]) * 0.6, box[3], y));
    put('dark', within(b.sails, swelled(hat, shade, 0.25)));
    put('dark', (c) => {
      fillAll(c, [b.hull, ...b.masts, b.flag, ...b.crew]);
      strokeAll(c, b.sails, sw * 0.9);
      strokeAll(c, b.yards, sw * 1.5, false);
      strokeAll(c, b.rigging, sw * 0.6, false);
    });
    put('light', (c) => strokeAll(c, [b.stripe], sw * 1.4, false));
  };
  const drawLugger = () => {
    const b = lugger;
    const body = [b.hull, b.rudder, b.board, b.mast, b.flag, ...b.crew];
    put('paper', (c) => {
      strokeAll(c, [...body, b.main, b.fore], sw * 3);
      strokeAll(c, b.spars, sw * 4, false);
    });
    put('dark', (c) => {
      fillAll(c, [...body, b.main, b.fore]);
      strokeAll(c, b.spars, sw * 1.8, false);
    });
    put('light', (c) => {
      strokeAll(c, b.seams, sw * 0.6, false);
      strokeAll(c, [b.leech], sw * 1.2, false);
      strokeAll(c, [b.wale], sw * 1, false);
    });
  };

  // a far sail on the horizon, and the French coast low on the left
  put('dark', (c) => {
    fillAll(c, [under((x) => yS - U * (0.006 + 0.008 * Math.max(0, nz(x / (U * 0.08), 5)) * smooth(X(0.25), 0, x)), -20, X(0.25), yS + 2, step)]);
    fillAll(c, [orient([[X(0.16), yS - U * 0.004], [X(0.16) + U * 0.02, yS - U * 0.004], [X(0.16) + U * 0.017, yS + U * 0.003], [X(0.16) + U * 0.003, yS + U * 0.003]]), orient([[X(0.16) + U * 0.007, yS - U * 0.005], [X(0.16) + U * 0.009, yS - U * 0.035], [X(0.16) + U * 0.018, yS - U * 0.006]])]);
  });

  // ---- the sea: short, steep and broken, lit where the shafts come down
  const litX = (y) => land[0] + (y - land[1]) * 0.25;
  const vs = [0.26, 0.245, 0.225, 0.2, 0.17, 0.13, 0.085, 0.03, -0.04, -0.14, -0.27];
  galeSea(put, r, nz, {
    W, H, U, Y, g, step, sw, kx, vs,
    amp: [0.005, 0.08],
    len: [0.06, 0.34],
    chop: 0.75,
    spacing: [0.62, 1.6],
    dark: 0.8,
    lit: (x, y, k) => [bell(x, litX(y), U * lerp(0.35, 0.8, k) * kx), bell(x, litX(y), U * lerp(0.1, 0.3, k) * kx)],
    floor: (i, x) => (i > 2 && x > pf - U * 0.01 ? water(x) - U * (0.012 + 0.008 * Math.sin(x / (U * 0.025) + i)) : -Infinity),
    after: (i) => {
      if (i === 2) drawPier();
      if (i === 4) drawBrig();
      if (i === 6) drawLugger();
    },
  });
  // spray thrown up where the swell breaks on the piles: a burst of paper torn downwind
  const blobs = [];
  const jets = [];
  for (const [t, k] of [[0.3, 0.9], [0.62, 1], [0.1, 0.6]]) {
    const x = lerp(pf, pn, t);
    const y = water(x) - U * 0.01;
    const sz = U * 0.12 * k * (0.6 + t);
    for (let j = 0; j < 9; j++) {
      const a = -Math.PI / 2 + (r() - 0.3) * 1.2;
      const d = sz * (0.2 + r() * 0.6);
      blobs.push(ell(x + Math.cos(a) * d * 0.8 + d * 0.3, y + Math.sin(a) * d, sz * (0.1 + r() * 0.12), sz * (0.08 + r() * 0.08), 10, r() * 3));
    }
    for (let j = 0; j < 16; j++) {
      const a = -Math.PI / 2 + (r() - 0.25) * 1.4;
      const l = sz * (0.6 + r() * 0.9);
      const x0 = x + (r() - 0.5) * sz * 0.3;
      jets.push([[x0, y, 0], [x0 + Math.cos(a) * l * 0.5 + l * 0.1, y + Math.sin(a) * l * 0.5, sw * (0.7 + r() * 1.3) * k], [x0 + Math.cos(a) * l + l * 0.35, y + Math.sin(a) * l * 0.9, 0]]);
    }
  }
  put('paper', (c) => {
    fillAll(c, blobs.map(orient));
    ribbons(c, jets);
  });
}

// ---- Snow Storm: Hannibal and his Army Crossing the Alps (1812) -------------------------

// An elephant, side on, facing +x, standing on (x, y), `s` tall.
function elephant(x, y, s, dir = 1) {
  const P = (pts) => orient(pts.map(([a, b]) => [x + a * s * dir, y - b * s]));
  return [
    P([[-0.55, 0.35], [-0.5, 0.75], [-0.3, 0.92], [0.1, 0.95], [0.35, 0.85], [0.5, 0.88], [0.62, 0.75], [0.66, 0.5], [0.72, 0.25], [0.78, 0.08], [0.7, 0.05], [0.62, 0.3], [0.52, 0.45], [0.42, 0.4], [0.4, 0.0], [0.26, 0.0], [0.26, 0.3], [-0.2, 0.3], [-0.22, 0.0], [-0.36, 0.0], [-0.38, 0.32]]),
    P([[0.44, 0.82], [0.32, 0.86], [0.3, 0.6], [0.4, 0.55]]),
    P([[-0.55, 0.62], [-0.68, 0.4], [-0.64, 0.38], [-0.54, 0.55]]),
  ];
}

function hannibal(P, W, H, { horizon = 0.62 } = {}) {
  const put = press(P, 'slate', 'sun');
  const r = rng(1812);
  const nz = noise(27);
  const U = Math.min(H, W / 2.05);
  const hz = H * horizon;
  const X = (u) => u * W;
  const Y = (v) => hz - v * U;
  const kx = Math.max(1, W / (U * 2.24));
  const g = Math.max(3.2, U * 0.0095);
  const step = Math.max(4, U * 0.014);
  const sw = Math.max(1, U * 0.0024);
  const floorY = Y(0.15); // the valley floor, far off, where the army goes

  // ---- the vortex: the storm wheels round a hollow of light where the sun hangs.  Its
  // rings are eccentric, packed tight on the left where the storm curls down by the crags
  // and flung wide to the right, so the dark arm sweeps over the valley like a breaking wave.
  // A ring q (q = 1 is the hollow's rim) is an ellipse with half-axes q*a, q*b about C + q*D.
  const C = [X(0.36), Y(0.42)];
  const a = U * 0.3 * kx;
  const b = U * 0.13;
  const D = [a * 0.42, -b * 0.25];
  const ring = (x, y) => {
    const dx = x - C[0];
    const dy = y - C[1];
    const A = b * b * D[0] * D[0] + a * a * D[1] * D[1] - a * a * b * b;
    const B = -2 * (b * b * dx * D[0] + a * a * dy * D[1]);
    const Cq = b * b * dx * dx + a * a * dy * dy;
    const q = (-B - Math.sqrt(Math.max(0, B * B - 4 * A * Cq))) / (2 * A);
    const th = Math.atan2((dy - D[1] * q) / b, (dx - D[0] * q) / a);
    return [q, th];
  };
  const at = (q, th) => [C[0] + D[0] * q + Math.cos(th) * a * q, C[1] + D[1] * q + Math.sin(th) * b * q];
  // the spacing between rings at a point, for the cut widths
  const pitch = (g * 1.05) / (a - D[0]);
  const spacing = (x, y) => {
    const [q, th] = ring(x, y);
    const nx = b * Math.cos(th);
    const ny = a * Math.sin(th);
    const nl = Math.hypot(nx, ny) || 1;
    return Math.max(g * 0.8, Math.abs((D[0] + a * Math.cos(th)) * nx + (D[1] + b * Math.sin(th)) * ny) / nl * pitch);
  };
  const S = [C[0] - U * 0.02 * kx, C[1] + U * 0.01]; // the sun
  const sr0 = U * 0.04;
  const sky = grid(
    (x, y) => {
      const [q, th] = ring(x, y);
      // the arm: dark over the top and down the right; thinning round the left
      const arm = smooth(-3.0, -2.2, th) * smooth(1.3, 0.5, th) + 0.45 * smooth(1.5, 2.6, th);
      const rim = smooth(0.75, 1.4, q + 0.18 * nz(th * 2.5, q * 3 + 11, 2));
      const swirl = nz(q * 2.6 + th * 0.2, th * 1.6 + 3, 3);
      const sun = Math.hypot((x - S[0]) / (U * 0.17 * kx), (y - S[1]) / (U * 0.09));
      // beyond the arm, low on the right, the light lies on the far valley
      const beyond = smooth(2.4, 3.6, q) * smooth(-0.6, 0.4, th) * smooth(1.4, 0.6, th);
      const v = 0.8 + 1.45 * rim * (0.35 + 0.65 * arm) + 0.6 * swirl * smooth(0.5, 1.3, q) + 0.25 * smooth(0.3, 0.9, q) - 1.25 * smooth(1.1, 0.15, sun) - 1.3 * beyond;
      return clamp(1 + Math.tanh((v - 1) * 2.2) * 1.08, 0, 2);
    },
    [-20, W + 20, -20, floorY + U * 0.05],
    Math.max(4, U * 0.013),
  );
  // the lines: one spiral wound out from the hollow, kept to the sky
  const lines = [];
  {
    const corners = [[-30, -30], [W + 30, -30], [-30, floorY + U * 0.06], [W + 30, floorY + U * 0.06]];
    const maxQ = Math.max(...corners.map(([x, y]) => ring(x, y)[0])) + 0.1;
    let pts = [];
    let last = null;
    let th = r() * TAU;
    let q = 0.06;
    while (q < maxQ) {
      const qq = q * (1 + 0.045 * Math.sin(th * 2 + q * 3) + 0.035 * nz(Math.cos(th) * 2 + q * 1.5, Math.sin(th) * 2, 2));
      const [x, y] = at(qq, th);
      if (x > -30 && x < W + 30 && y > -30 && y < floorY + U * 0.06) {
        if (!pts.length && last) pts.push(last);
        pts.push([x, y]);
      } else if (pts.length) {
        pts.push([x, y]);
        lines.push(pts);
        pts = [];
      }
      last = [x, y];
      const sa = a * Math.sin(th);
      const cb = b * Math.cos(th);
      // off the plate, stride on
      const dth = (step * Math.min(2.2, 1 + 0.3 * qq) * (pts.length ? 1 : 3)) / (qq * Math.sqrt(sa * sa + cb * cb) + step);
      th += dth;
      q += (pitch * dth) / TAU;
    }
    if (pts.length > 1) lines.push(pts);
  }
  const space = grid(spacing, [-20, W + 20, -20, floorY + U * 0.06], Math.max(4, U * 0.012));
  tone(put, (c) => c.fillRect(-10, -10, W + 20, floorY + U * 0.06), lines, (i, x, y) => space(x, y), sky);
  // the sun: a pale disc ringed with the light ink, low in the hollow, whose heart is clear
  // of the innermost turns
  put('paper', (c) => fillAll(c, [ell(C[0] + D[0] * 0.15, C[1] + D[1] * 0.15, a * 0.3, b * 0.3, 40)]));
  put('light', (c) => fillAll(c, [ell(S[0], S[1], sr0 * 2, sr0 * 1.8, 32)]));
  put('paper', (c) => fillAll(c, [ell(S[0], S[1], sr0, sr0 * 0.95, 32)]));
  // snow driven round the wheel: long gouges along the rings through the dark arm, and
  // flecks everywhere the storm is thick
  {
    const streaks = [];
    for (let i = 0; i < 70; i++) {
      const q = 1.2 + r() * 2.2;
      const th0 = -3.0 + r() * 3.9;
      const len = 0.25 + r() * 0.5;
      const w = sw * (0.8 + r() * 1.8);
      const run = [];
      const drift = (r() - 0.5) * 0.06;
      for (let k = 0; k <= 12; k++) {
        const th = th0 + (len * k) / 12;
        const [x, y] = at(q * (1 + drift * (k / 12)), th);
        run.push([x, y, w * Math.sin((Math.PI * k) / 12) ** 0.7]);
      }
      const [mx, my] = run[6];
      if (my < floorY && sky(mx, my) > 1.4) streaks.push(run);
    }
    const flecks = [];
    for (let i = 0; i < 450; i++) {
      const x = r() * (W + 40) - 20;
      const y = r() * (floorY + U * 0.04);
      const l = U * (0.006 + r() * 0.025);
      const w = sw * (0.4 + r() * 0.9);
      const t = sky(x, y);
      if (t < 1.3 || r() > (t - 1.2) * 1.3) continue;
      const [q, th] = ring(x, y);
      const [x1, y1] = at(q, th + l / (q * Math.hypot(a * Math.sin(th), b * Math.cos(th)) + 1));
      flecks.push([[x, y, 0], [(x + x1) / 2, (y + y1) / 2, w], [x1, y1, 0]]);
    }
    put('paper', (c) => {
      ribbons(c, streaks);
      ribbons(c, flecks);
    });
  }

  // ---- the far valley: snowfields and a pale range lit on the right under the storm
  const floor = table((x) => floorY + U * 0.01 * Math.sin(x / (U * 0.23)) + U * 0.006 * nz(x / (U * 0.06), 9), -40, W + 40, 3);
  {
    const farRidge = table((x) => floorY + U * 0.01 - U * (0.035 + 0.055 * bell(x, X(0.8), U * 0.22 * kx) + 0.04 * bell(x, X(0.97), U * 0.1 * kx)) * (1 + 0.3 * nz(x / (U * 0.025), 2.2)) * smooth(X(0.48), X(0.6), x), -40, W + 40, 3);
    const farPts = under(farRidge, X(0.48), W + 20, floorY + U * 0.03, step * 0.5);
    put('paper', (c) => fillAll(c, [farPts]));
    const fr = [];
    for (let y = floorY - U * 0.11; y < floorY + U * 0.03; y += g * 0.8) {
      const pts = [];
      for (let x = X(0.48); x <= W + 20; x += step) pts.push([x, y + (x - X(0.48)) * 0.03]);
      fr.push(pts);
    }
    put('light', within([farPts], swelled(fr, (x, y) => g * 0.4 * clamp(0.3 + 0.7 * smooth(farRidge(x), floorY + U * 0.02, y) + 0.25 * nz(x / (U * 0.02), y / (U * 0.02))), 0.3)));
  }
  // the column's road: from the rocks on the left, up the valley to the far pass
  const path = (t) => {
    const x = lerp(X(0.18), X(0.97), t);
    const y = lerp(Y(0.03), floor(x) + U * 0.006, smooth(0, 0.7, t)) + U * 0.012 * Math.sin(t * 9);
    return [x, y, lerp(0.05, 0.013, smooth(0, 0.8, t))];
  };
  const road = table((x) => path(clamp((x - X(0.18)) / (X(0.97) - X(0.18))))[1], -40, W + 40, 4);
  {
    // the valley floor in the storm's shadow; the snow catches the light in lines that
    // open out along the column's road and toward the lit pass on the right
    put('dark', (c) => fillAll(c, [under(floor, -20, W + 20, H + 10, step)]));
    const fg = table((x) => floorY + U * (0.15 + 0.09 * smooth(X(0.35), X(1), x) + 0.025 * Math.sin(x / (U * 0.19) + 2) + 0.012 * nz(x / (U * 0.05), 13)), -40, W + 40, 3);
    const fl = [];
    const gaps = [];
    for (let y = floorY - U * 0.03, k = 0; y < floorY + U * 0.3; k++) {
      const gp = g * (0.8 + Math.max(0, y - floorY) / (U * 0.08));
      let pts = [];
      for (let x = -20 - r() * step; x <= W + 20; x += step) {
        const yy = y + U * 0.005 * Math.sin(x / (U * 0.11) + k * 0.7);
        if (yy < fg(x) + g) pts.push([x, yy]);
        else if (pts.length) {
          if (pts.length > 1) fl.push(pts), gaps.push(gp);
          pts = [];
        }
      }
      if (pts.length > 1) fl.push(pts), gaps.push(gp);
      y += gp;
    }
    const lit = (x, y) => {
      const f = floor(x);
      const onRoad = x > X(0.16) ? bell((y - road(x)) / U, 0.025, 0.035) : 0;
      const pass = bell(x, X(0.82), U * 0.32 * kx) * smooth(f + U * 0.16, f, y);
      const far = smooth(f + U * 0.05, f, y);
      return 0.05 + 0.6 * onRoad + 0.55 * pass + 0.35 * far + 0.4 * nz(x / (U * 0.07), y / (U * 0.03) + 4);
    };
    put('light', swelled(fl, (x, y, i) => (y < floor(x) + 1 ? 0 : gaps[i] * 0.46 * clamp(lit(x, y))), 0.35));
    // the near ground: a rise of broken rock, snow along its edge, hatched down the slope
    const near = under(fg, X(0.3), W + 20, H + 10, step);
    const rim = [];
    for (let x = X(0.3); x <= W + 20; x += step) rim.push([x, fg(x) - sw, sw * (0.8 + 2.2 * clamp(0.5 + nz(x / (U * 0.04), 17)))]);
    put('paper', (c) => strokeAll(c, [near], sw * 2.5));
    put('dark', (c) => fillAll(c, [near]));
    put('light', (c) => ribbons(c, [rim]));
    const hat = [];
    for (let y0 = floorY; y0 < H + W * 0.22; y0 += g * 1.5) {
      let pts = [];
      for (let x = X(0.3); x <= W + 20; x += step) {
        const y = y0 - x * 0.2 + U * 0.004 * Math.sin(x / (U * 0.03) + y0);
        if (y > fg(x) + g && y < H + 10) pts.push([x, y]);
        else if (pts.length) {
          if (pts.length > 1) hat.push(pts);
          pts = [];
        }
      }
      if (pts.length > 1) hat.push(pts);
    }
    put('light', swelled(hat, (x, y) => g * 0.55 * clamp(-0.1 + 0.9 * nz(x / (U * 0.05), y / (U * 0.03) + 21) + 0.6 * smooth(fg(x) + U * 0.06, fg(x), y)), 0.35));
    // boulders on it, bigger toward us, their tops catching the light
    const rocks = [];
    for (let k = 0; k < 9; k++) {
      const x = lerp(X(0.46), W + U * 0.05, r());
      const y = lerp(fg(x) + U * 0.05, H + U * 0.04, r() ** 0.8);
      const s = U * (0.03 + 0.09 * clamp((y - fg(x)) / (H - fg(x) + 1))) * (0.7 + r() * 0.5);
      const pts = [];
      const ph = r() * 9;
      for (let j = 0; j < 14; j++) {
        const a2 = Math.PI + (j / 13) * Math.PI;
        const rr = s * (0.8 + 0.35 * nz(j * 0.6 + ph, k));
        pts.push([x + Math.cos(a2) * rr * 1.3, y + Math.min(0, Math.sin(a2) * rr * 0.85)]);
      }
      rocks.push({ y, s, pts });
    }
    rocks.sort((p, q) => p.y - q.y);
    for (const { pts, s } of rocks) {
      const poly = orient([...pts, [pts[pts.length - 1][0], pts[0][1] + s * 0.08], [pts[0][0], pts[0][1] + s * 0.08]]);
      const cap = pts.slice(2, 11).map(([x, y], j) => [x, y + sw, sw * (1 + 2.5 * Math.sin((Math.PI * j) / 8))]);
      put('paper', (c) => strokeAll(c, [pts], sw * 2.4, false));
      put('dark', (c) => fillAll(c, [poly]));
      put('light', (c) => ribbons(c, [cap]));
    }
  }

  // ---- the crags on the left: dark rock climbing into the cloud, snow driven across it
  const crag = table((x) => {
    const t = x / (U * kx);
    const env = 0.66 * Math.exp(-((t + 0.02) ** 2) / 0.07) + 0.26 * Math.exp(-((t - 0.3) ** 2) / 0.01) + 0.1 * Math.exp(-((t - 0.46) ** 2) / 0.008);
    // it sinks into the valley floor at its foot, so it has no end to show
    return floorY + U * 0.03 - U * (env * (1 + 0.1 * nz(x / (U * 0.05), 5.5)) + 0.012 * Math.abs(nz(x / (U * 0.014), 8)) * smooth(0.005, 0.06, env));
  }, -40, W + 40, 3);
  {
    const xEnd = U * 0.7 * kx;
    const rock = under(crag, -20, xEnd, floorY + U * 0.03, step * 0.5);
    const edge = rock.filter(([x, y]) => y < floorY + U * 0.02 && x < xEnd);
    put('paper', (c) => strokeAll(c, [edge], sw * 3, false));
    put('dark', (c) => fillAll(c, [rock]));
    // strata down the face, lit toward the flank where the snow blows off it
    const faces = [];
    for (let y0 = -U * 0.6; y0 < floorY; y0 += g * 1.6) {
      let pts = [];
      for (let x = -20; x <= xEnd; x += step) {
        const y = y0 + x * 0.55 + U * 0.006 * Math.sin(x / (U * 0.05) + y0 * 0.1);
        if (y > crag(x) + g && y < floorY + U * 0.03) pts.push([x, y]);
        else if (pts.length) {
          if (pts.length > 1) faces.push(pts);
          pts = [];
        }
      }
      if (pts.length > 1) faces.push(pts);
    }
    put('light', swelled(faces, (x, y) => g * 0.5 * clamp(-0.5 + 0.9 * nz(x / (U * 0.04), y / (U * 0.025) + 7) + 0.7 * smooth(crag(x) + U * 0.06, crag(x), y)), 0.35));

  }

  // ---- the army: a long column winding up the valley from the rocks on the left to the far
  // pass on the right, small and dark under the storm, spears up; the elephant beyond
  {
    const men = [];
    const spears = [];
    const band = [];
    for (let i = 0; i <= 60; i++) {
      const [x, y, k] = path(i / 60);
      band.push([x, y - U * k * 0.25, U * k * 0.22]);
    }
    for (let i = 0; i < 190; i++) {
      // in knots along the road, with gaps between
      const t0 = r();
      const t = clamp(Math.round(t0 * 26) / 26 + (r() - 0.5) * 0.03);
      const [x, y, k] = path(t);
      const s = U * k * (0.7 + r() * 0.45);
      const yy = y + (r() - 0.5) * s * 0.3;
      const wd = 0.08 + r() * 0.06;
      men.push(ell(x, yy - s * 0.88, s * 0.085, s * 0.1, 7));
      men.push(orient([[x - s * wd, yy], [x + s * wd, yy], [x + s * wd * 0.8, yy - s * 0.78], [x - s * wd * 0.9, yy - s * 0.78]]));
      if (r() < 0.3) {
        const lean = 0.15 + r() * 0.35;
        spears.push([[x + s * 0.1, yy - s * 0.2], [x + s * (0.1 + 1.4 * lean), yy - s * 1.6]]);
      }
    }
    for (const t of [0.12, 0.36, 0.6, 0.83]) {
      const [x, y, k] = path(t);
      const s = U * k * 1.9;
      spears.push([[x, y], [x + s * 0.12, y - s]]);
      men.push(orient([[x + s * 0.12, y - s], [x + s * 0.5, y - s * 0.95], [x + s * 0.42, y - s * 0.83], [x + s * 0.52, y - s * 0.7], [x + s * 0.1, y - s * 0.75]]));
    }
    const [ex, ey] = path(0.66);
    const ele = elephant(ex + U * 0.01, ey - U * 0.004, U * 0.065);
    put('paper', (c) => {
      fillAll(c, [...men, ...ele]);
      c.beginPath();
      ribbon(c, band.map(([x, y, w]) => [x, y, w + sw * 1.4]));
      c.fill();
      strokeAll(c, [...men, ...ele], sw * 1.5);
      strokeAll(c, spears, sw * 2, false);
    });
    put('dark', (c) => {
      fillAll(c, [...men, ...ele]);
      c.beginPath();
      ribbon(c, band);
      c.fill();
      strokeAll(c, spears, sw * 0.6, false);
    });
  }

  // ---- the foreground: a rocky shoulder on the left where the mountain tribesmen hurl
  // stones down on the column
  {
    const ridge = jagLine(r, [[-30, Y(0.2)], [X(0.06), Y(0.17)], [X(0.14), Y(0.1)], [X(0.22), Y(0.06)], [X(0.3), Y(-0.02)], [X(0.36), Y(-0.1)], [X(0.4), Y(-0.3)], [X(0.42), H + 10]], 0.25, 4);
    const shoulder = orient([...ridge, [-30, H + 10]]);
    // the ridge as y(x), for keeping the hatching on the rock
    const rx = [];
    for (const p of ridge) if (!rx.length || p[0] > rx[rx.length - 1][0]) rx.push(p);
    const ry = table((x) => {
      if (x <= rx[0][0]) return rx[0][1];
      for (let k = 1; k < rx.length; k++) if (rx[k][0] >= x) return lerp(rx[k - 1][1], rx[k][1], (x - rx[k - 1][0]) / (rx[k][0] - rx[k - 1][0]));
      return Infinity;
    }, -40, X(0.45), 2);
    put('paper', (c) => strokeAll(c, [shoulder], sw * 3));
    put('dark', (c) => fillAll(c, [shoulder]));
    // snow along the rock: lines down the slope, broken where the rock shows
    const hat = [];
    for (let y = Y(0.24); y < H + 10; y += g * 1.25) {
      let pts = [];
      for (let x = -30; x <= X(0.44); x += step) {
        const yy = y + (x - X(0.2)) * 0.42 + U * 0.004 * Math.sin(x / (U * 0.04) + y);
        if (yy > ry(x) + g * 0.8) pts.push([x, yy]);
        else if (pts.length) {
          if (pts.length > 1) hat.push(pts);
          pts = [];
        }
      }
      if (pts.length > 1) hat.push(pts);
    }
    put('light', swelled(hat, (x, y) => g * 0.5 * clamp(0.15 + 0.8 * nz(x / (U * 0.05), y / (U * 0.03) + 2) + 0.6 * smooth(ry(x) + U * 0.05, ry(x), y)), 0.3));
    // the snow lying along the crest
    const crest = [];
    for (let k = 0; k < ridge.length; k++) {
      const [x, y] = ridge[k];
      if (y > H) break;
      crest.push([x, y + sw, sw * (1.2 + 1.4 * Math.abs(nz(x / (U * 0.03), 3)))]);
    }
    put('light', (c) => ribbons(c, [crest]));
    const folk = [];
    const stones = [];
    for (const [u, k, d, arm] of [[0.04, 1.0, 1, 2.3], [0.1, 0.95, 1, 1.6], [0.165, 0.9, 1, 2.5], [0.25, 0.85, -1, 0.9]]) {
      const x = X(u);
      let y = Y(0.2);
      for (const [px, py] of ridge) if (px <= x) y = py;
      const s = U * 0.09 * k;
      folk.push(...figure(x, y + s * 0.05, s, d, { lean: 0.15, arm, hat: 0 }));
      if (arm > 2) stones.push(ell(x + d * s * (0.1 + 0.3 * Math.cos(arm)), y - s * (0.76 + 0.3 * Math.sin(arm)) - s * 0.08, s * 0.09, s * 0.08, 8));
    }
    put('paper', (c) => strokeAll(c, [...folk, ...stones], sw * 2.4));
    put('dark', (c) => fillAll(c, [...folk, ...stones]));
  }
}

// ---- The Burning of the Houses of Lords and Commons (1834-35) --------------------------
//
// After the version in Philadelphia (the other is in Cleveland): the blaze across the river,
// Westminster Bridge sweeping in from the right, crowds on the bridge and the bank.

// A tongue of flame standing on (x, y), `h` tall and `w` wide at its belly, its tip carried
// `lean` of its height downwind.
function tongue(x, y, h, w, lean, ph) {
  const L = [];
  const R = [];
  for (let k = 0; k <= 12; k++) {
    const t = k / 12;
    const cx = x + lean * h * t ** 1.6 + w * 0.35 * t * Math.sin(t * 5 + ph);
    const cy = y - h * t;
    const hw = w * (1 - t) ** 0.8 * smooth(-0.35, 0.3, t);
    L.push([cx - hw, cy]);
    R.push([cx + hw, cy]);
  }
  return orient([...L, ...R.reverse()]);
}

function parliament(P, W, H, { horizon = 0.62 } = {}) {
  const put = press(P, 'night', 'fire');
  const r = rng(1834);
  const nz = noise(34);
  const U = Math.min(H, W / 2.05);
  const hz = H * horizon;
  const X = (u) => u * W;
  const Y = (v) => hz - v * U;
  const kx = Math.max(1, W / (U * 2.24));
  const g = Math.max(3.2, U * 0.0095);
  const step = Math.max(4, U * 0.016);
  const sw = Math.max(1, U * 0.0024);
  const yB = Y(0.17); // the far bank, where Westminster burns
  const F = [X(0.34), Y(0.27)]; // the heart of the blaze
  const top = -U * 0.02;

  // ---- the night: lines arched over the fire as if its heat bowed the sky, lit all round
  // it and leaning away downwind with the smoke
  const glow = (x, y) => {
    const dx = (x - F[0] - (F[1] - y) * 0.45) / (U * 0.4 * kx);
    const dy = (y - F[1]) / (U * 0.45);
    return Math.exp(-dx * dx - dy * dy);
  };
  const sky = grid(
    (x, y) => {
      const n = nz(x / (U * 0.3), y / (U * 0.09) + 3);
      const haze = smooth(yB - U * 0.32, yB - U * 0.04, y) * (0.6 + 0.4 * bell(x, F[0] + U * 0.1, U * 0.7 * kx));
      const v = 1.8 - 1.1 * glow(x, y) - 0.6 * haze + 0.35 * n;
      return clamp(1 + Math.tanh((v - 1) * 2.2) * 1.06, 0, 2);
    },
    [-20, W + 20, top - 20, yB + 10],
    Math.max(4, U * 0.012),
  );
  {
    const bend = (x, y0) => -U * 0.08 * bell(x, F[0] + U * 0.12, U * 0.5 * kx) * smooth(top - U * 0.1, yB, y0);
    const lines = sweep(r, [-20, W + 20, top - U * 0.04, yB + U * 0.01], g * 1.1, step, bend, 0.1);
    tone(put, (c) => c.fillRect(-10, -10, W + 20, yB + U * 0.02 + 10), lines, g * 1.1, sky);
  }

  // ---- the blaze: a column of fire and smoke, torn off to the right by the wind and
  // billowing as it goes.  Its lines run up it, more of them starting as it widens.
  {
    const B = [F[0] - U * 0.01, yB - U * 0.05];
    const lean = U * kx * 0.5;
    const rise = U * 0.78;
    const wAt = (s) => U * (0.07 + 0.4 * s ** 1.2);
    // across the column the lines are spaced along one fixed direction, square to its
    // general run, so that however it bends they can never cross
    const nl = Math.hypot(lean * 0.84, rise * 0.9);
    const frame = (s) => {
      const dx = lean * 1.7 * Math.max(s, 0.001) ** 0.7;
      const dy = -rise;
      return [B[0] + lean * s ** 1.7, B[1] - rise * s, (rise * 0.9) / nl, (lean * 0.84) / nl, Math.sqrt(dx * dx + dy * dy)];
    };
    const at = (s, u) => {
      const [cx, cy, nx, ny] = frame(s);
      const w = wAt(s);
      return [cx + nx * u * w, cy + ny * u * w];
    };
    // the billows along each side
    const edge = (s, side) => 1 + 0.28 * Math.sqrt(Math.abs(Math.sin(Math.PI * (s * 4.5 + (side > 0 ? 0.3 : 0.8))))) + 0.1 * nz(s * 6, side * 3 + 40);
    const sMax = 1.3;
    const outline = [];
    for (let s = 0; s <= sMax; s += 0.008) outline.push(at(s, -edge(s, -1)));
    for (let s = sMax; s >= 0; s -= 0.008) outline.push(at(s, edge(s, 1)));
    const wTop = wAt(sMax);
    const du = (g * 1.2) / wTop;
    const K = Math.ceil(Math.log2(wTop / wAt(0)));
    const N = Math.ceil(1.3 / du);
    const lines = [];
    const tv = [];
    const gv = [];
    for (let j = -N; j <= N; j++) {
      let p = 0;
      while (p < K && ((Math.abs(j) >> p) & 1) === 0) p++;
      // a line of level p starts where the lines either side of it have spread to twice its gap
      const s0 = p >= K ? 0 : Math.max(0, (wTop / 2 ** p / U - 0.07) / 0.4) ** (1 / 1.2);
      const u = j * du;
      let pts = [];
      let ts = [];
      let gs = [];
      const flush = () => {
        if (pts.length > 1) lines.push(pts), tv.push(ts), gv.push(gs);
        pts = [];
        ts = [];
        gs = [];
      };
      for (let s = s0; s <= sMax; ) {
        const uu = u + 0.05 * Math.sin(s * 13 - u * 2);
        const side = uu < 0 ? -1 : 1;
        const e = Math.abs(uu) / edge(s, side);
        const [x, y] = at(s, uu);
        if (e < 0.98 && y > -40 && x < W + 40) {
          const hot = (1 - e) * (1 - smooth(0, 0.45, s));
          const lit = 0.32 * Math.sin(Math.PI * 2 * (s * 4.5 + (side > 0 ? 0.3 : 0.8)) + 1.2 + uu * 1.2) * (0.4 + 0.6 * smooth(0.3, 1, e));
          const t = 0.65 + 0.95 * smooth(0.15, 1.1, s) + 0.5 * e * e + 0.35 * nz(s * 7, uu * 2.2 + 5) - 0.3 * hot + lit;
          const ramp = smooth(s0, s0 + 0.08, s);
          pts.push([x, y]);
          ts.push(1 + (clamp(t, 0, 2) - 1) * ramp);
          gs.push(wAt(s) * du * 2 ** Math.max(0, Math.ceil(Math.log2(wTop / wAt(s)) - 1e-9)));
        } else flush();
        s += step / frame(s)[4] / (1 + Math.abs(u) * 0.4);
      }
      flush();
    }
    tone(put, (c) => fillAll(c, [orient(outline)]), lines, (i, x, y, j) => gv[i][j], (x, y, i, j) => tv[i][j]);
    // sparks blown off the column
    const sparks = [];
    for (let k = 0; k < 160; k++) {
      const s = r() * 1.1;
      const u = (r() - 0.3) * 2.4;
      const [x, y] = at(s, u);
      const l = U * (0.004 + r() * 0.012);
      const w = sw * (0.6 + r() * 1.2);
      sparks.push([[x, y, 0], [x + l * 0.5, y - l * 0.2, w], [x + l, y - l * 0.35, 0]]);
    }
    put('light', (c) => ribbons(c, sparks.slice(0, 90)));
    put('paper', (c) => ribbons(c, sparks.slice(90)));
  }
  // ---- Westminster: the Abbey's towers and the old palace black against the glare, its
  // windows lit from within; flames leaping up behind its walls
  const row = (x0, x1, h, rough, seed) => {
    const pts = [[x0, yB + U * 0.01]];
    for (let x = x0; x <= x1; x += U * 0.006) {
      const k = Math.floor((x - x0) / (U * 0.025));
      const roof = h + U * 0.012 * ((k * 7 + seed) % 3) + rough * U * 0.01 * nz(x / (U * 0.01), seed);
      pts.push([x, yB - roof]);
    }
    pts.push([x1, yB + U * 0.01]);
    return orient(pts);
  };
  const tower = (cx, w, h, pin = 0.04) => {
    const y0 = yB - h;
    const p = U * pin;
    const t = U * 0.004;
    return orient([[cx - w, yB + U * 0.01], [cx - w, y0], [cx - w - t, y0], [cx - w - t * 0.3, y0 - p], [cx - w + t, y0], [cx - t, y0], [cx, y0 - p * 0.5], [cx + t, y0], [cx + w - t, y0], [cx + w + t * 0.3, y0 - p], [cx + w + t, y0], [cx + w, y0], [cx + w, yB + U * 0.01]]);
  };
  const tw = U * 0.016;
  const abbey = [tower(X(0.15), tw, U * 0.25), tower(X(0.15) + U * 0.075, tw, U * 0.25), orient([[X(0.15), yB], [X(0.15), yB - U * 0.13], [X(0.15) + U * 0.0375, yB - U * 0.16], [X(0.15) + U * 0.075, yB - U * 0.13], [X(0.15) + U * 0.075, yB]])];
  const town = [row(-20, X(0.27), U * 0.035, 1, 3), row(X(0.44), W + 20, U * 0.02, 1, 5)];
  const hall = orient([[X(0.39), yB], [X(0.39), yB - U * 0.08], [X(0.415), yB - U * 0.12], [X(0.44), yB - U * 0.08], [X(0.44), yB]]);
  put('dark', (c) => fillAll(c, [...town, ...abbey, hall]));
  // the glare along their edges that face the fire
  {
    const rims = [];
    for (const cx of [X(0.15), X(0.15) + U * 0.075]) rims.push([[cx + tw, yB - U * 0.24, 0], [cx + tw, yB - U * 0.2, sw * 1.4], [cx + tw, yB - U * 0.06, sw * 1.4], [cx + tw, yB - U * 0.03, 0]]);
    rims.push([[X(0.39), yB - U * 0.075, 0], [X(0.39), yB - U * 0.06, sw * 1.2], [X(0.39), yB - U * 0.02, 0]]);
    const slits = [];
    for (const cx of [X(0.15), X(0.15) + U * 0.075]) for (const dy of [0.2, 0.13]) slits.push(orient([[cx - tw * 0.22, yB - U * dy], [cx - tw * 0.22, yB - U * (dy + 0.03)], [cx, yB - U * (dy + 0.038)], [cx + tw * 0.22, yB - U * (dy + 0.03)], [cx + tw * 0.22, yB - U * dy]]));
    put('light', (c) => {
      ribbons(c, rims);
      fillAll(c, slits);
    });
  }
  // the flames, leaning downwind, white at the heart
  {
    const fl = [];
    const core = [];
    for (let k = 0; k < 18; k++) {
      const x = lerp(X(0.26), X(0.44), (k + r() * 0.8) / 18);
      const h = U * (0.05 + 0.2 * bell(x, F[0] - U * 0.02, U * 0.09 * kx) * (0.6 + r() * 0.6));
      const w = U * (0.014 + r() * 0.012) * (0.7 + h / (U * 0.25));
      const ph = r() * 6;
      fl.push(tongue(x, yB - U * 0.03, h, w, 0.4, ph));
      core.push(tongue(x - w * 0.05, yB - U * 0.03, h * 0.62, w * 0.45, 0.35, ph));
    }
    put('light', (c) => fillAll(c, fl));
    put('paper', (c) => fillAll(c, core));
  }
  // the palace front: a long wall broken off at the top, St Stephen's gable and its turrets,
  // every window full of fire
  {
    const wall = [[X(0.24), yB + U * 0.01]];
    for (let x = X(0.24); x <= X(0.45); x += U * 0.005) {
      const ruin = U * 0.012 * Math.abs(nz(x / (U * 0.008), 31)) * bell(x, F[0], U * 0.1 * kx);
      wall.push([x, yB - U * 0.05 + ruin + (Math.floor(x / (U * 0.02)) % 4 === 0 ? -U * 0.01 : 0)]);
    }
    wall.push([X(0.45), yB + U * 0.01]);
    const gx = X(0.29);
    const gable = orient([[gx - U * 0.04, yB], [gx - U * 0.04, yB - U * 0.09], [gx, yB - U * 0.13], [gx + U * 0.04, yB - U * 0.09], [gx + U * 0.04, yB]]);
    const turrets = [tower(gx - U * 0.042, U * 0.006, U * 0.15, 0.03), tower(gx + U * 0.042, U * 0.006, U * 0.15, 0.03)];
    put('paper', (c) => strokeAll(c, [orient(wall), gable, ...turrets], sw * 2));
    put('dark', (c) => fillAll(c, [orient(wall), gable, ...turrets]));
    const win = [];
    const hot = [];
    for (let x = X(0.245); x < X(0.445); x += U * 0.011) {
      if (Math.abs(x - gx) < U * 0.045) continue;
      for (const y of [yB - U * 0.035, yB - U * 0.016]) {
        const p = orient([[x - U * 0.003, y + U * 0.008], [x - U * 0.003, y], [x, y - U * 0.004], [x + U * 0.003, y], [x + U * 0.003, y + U * 0.008]]);
        (r() < bell(x, F[0], U * 0.08 * kx) * 0.8 ? hot : win).push(p);
      }
    }
    const big = orient([[gx - U * 0.016, yB - U * 0.02], [gx - U * 0.016, yB - U * 0.075], [gx, yB - U * 0.1], [gx + U * 0.016, yB - U * 0.075], [gx + U * 0.016, yB - U * 0.02]]);
    put('light', (c) => fillAll(c, [...win, big]));
    put('paper', (c) => fillAll(c, hot));
    // the tracery across the great window
    put('dark', (c) => strokeAll(c, [[[gx, yB - U * 0.098], [gx, yB - U * 0.02]], [[gx - U * 0.016, yB - U * 0.055], [gx + U * 0.016, yB - U * 0.055]]], sw, false));
  }
  // the river wall
  put('dark', (c) => c.fillRect(-10, yB - U * 0.004, W + 20, U * 0.012));

  // ---- the Thames: dark water ruled across, the fire doubled in it in a broken column that
  // widens toward us
  {
    const lines = [];
    const gaps = [];
    for (let y = yB + U * 0.012, k = 0; y < H + 10; k++) {
      const gp = g * (0.75 + (y - yB) / (U * 0.16));
      const pts = [];
      for (let x = -20 - r() * step; x <= W + 20; x += step * 1.5) pts.push([x, y + U * 0.0015 * Math.sin(x / (U * 0.03) + k * 1.7)]);
      lines.push(pts);
      gaps.push(gp);
      y += gp;
    }
    const water = (x, y) => {
      const d = (y - yB) / U;
      const cx = F[0] + U * 0.03 + U * 0.02 * nz(y / (U * 0.02), 7);
      const col = bell(x, cx, U * (0.035 + 0.3 * d) * Math.sqrt(kx));
      const wide = bell(x, F[0] + U * 0.15, U * 0.6 * kx) * smooth(0.3, 0, d);
      const rip = nz(x / (U * 0.06), y / (U * 0.01) + 2);
      const v = 1.85 - 1.7 * col * (0.75 + 0.6 * rip) - 0.7 * wide * (0.7 + 0.6 * rip);
      return clamp(1 + Math.tanh((v - 1) * 1.8) * 1.05, 0, 2);
    };
    tone(put, (c) => c.fillRect(-10, yB + U * 0.008, W + 20, H), lines, gaps, water);
  }
  // ---- Westminster Bridge, sweeping out from the near bank toward the blaze: its arches
  // open on the lit water beyond, its parapet lined with people watching
  {
    const x0 = X(0.47);
    const x1 = W + U * 0.12;
    const rho = 7;
    const fz = (z) => z / (z + rho * (1 - z)); // where a point z of the way along it falls
    const bx = (f) => lerp(x0, x1, f);
    const yT = (f) => lerp(yB - U * 0.03, Y(0.24), f);
    const yW = (f) => lerp(yB + U * 0.004, Y(-0.16), f);
    const n = 11;
    const pw = 0.2;
    const openings = [];
    const soffits = [];
    const ripple = [];
    for (let k = 0; k < n; k++) {
      const za = (k + pw / 2) / n;
      const zb = (k + 1 - pw / 2) / n;
      const pts = [];
      const rim = [];
      const wl = yW(fz(za)) + 1;
      for (let q = 0; q <= 16; q++) {
        const th = Math.PI * (1 - q / 16);
        const f = fz(lerp(za, zb, (1 - Math.cos(th)) / 2));
        const h = yW(f) - yT(f);
        const y = Math.min(wl, yW(f) - h * (0.08 + 0.66 * Math.sin(th)));
        pts.push([bx(f), y]);
        rim.push([bx(f), y, q > 8 ? 0 : sw * 2 * Math.sin(th) * (0.4 + f)]);
      }
      const fa = fz(za);
      const fb = fz(zb);
      // down to the water at the far pier; the near pier's foot stands lower, nearer us
      pts.unshift([bx(fa), yW(fa) + 1]);
      pts.push([bx(fb), yW(fa) + 1]);
      openings.push(orient(pts));
      soffits.push(rim);
      // the water seen through it, ruled
      const ytop = Math.min(...pts.map((p) => p[1]));
      const ybot = yW(fa);
      const gp = Math.max(2.5, (ybot - ytop) / 9);
      for (let y = ytop + gp; y < ybot; y += gp) {
        let xa = Infinity;
        let xb = -Infinity;
        for (let i = 0; i < pts.length; i++) {
          const [ax, ay] = pts[i];
          const [cx, cy] = pts[(i + 1) % pts.length];
          if ((ay - y) * (cy - y) < 0) {
            const xx = ax + ((y - ay) / (cy - ay)) * (cx - ax);
            xa = Math.min(xa, xx);
            xb = Math.max(xb, xx);
          }
        }
        if (xb > xa) ripple.push([[xa, y, gp * 0.3 * (0.3 + fb)], [xb, y, gp * 0.3 * (0.3 + fb)]]);
      }
    }
    const face = orient([[x0, yT(0)], [x1, yT(1)], [x1, yW(1) + U * 0.02], [x0, yW(0) + U * 0.002]]);
    // the people along the parapet, bigger as the bridge comes toward us
    const folk = [];
    for (let k = 0; k < 70; k++) {
      const z = r() ** 0.7;
      const f = fz(z);
      const s = (yW(f) - yT(f)) * 0.28 * (0.8 + r() * 0.35);
      if (s < U * 0.008) continue;
      folk.push(...figure(bx(f) + (r() - 0.5) * U * 0.01, yT(f) + s * 0.35, s, r() < 0.7 ? -1 : 1, { hat: r() < 0.4 ? 1 : 0, arm: r() < 0.12 ? 2.4 : 0 }));
    }
    put('paper', (c) => {
      strokeAll(c, [[[x0, yW(0)], [x0, yT(0)], [x1, yT(1)]]], sw * 2.5, false);
      strokeAll(c, folk, sw * 1.4);
    });
    put('dark', (c) => fillAll(c, [face, ...folk]));
    put('light', (c) => fillAll(c, openings));
    put('dark', (c) => ribbons(c, ripple));
    // the parapet's top and the arch rings catching the glare
    const cope = [];
    for (let q = 0; q <= 40; q++) {
      const f = q / 40;
      cope.push([bx(f), yT(f) + sw, sw * (0.6 + 2.5 * f)]);
    }
    const string = [];
    for (let q = 0; q <= 40; q++) {
      const f = q / 40;
      string.push([bx(f), lerp(yT(f), yW(f), 0.16), sw * (0.3 + 1.5 * f)]);
    }
    put('light', (c) => ribbons(c, [cope, string, ...soffits]));
  }

  // ---- boats out on the river, black against the reflection, and the crowd packed along
  // the near bank
  {
    const boats = [];
    for (const [u, v, l, d] of [[0.37, 0.1, 0.06, 1], [0.28, 0.02, 0.09, -1], [0.43, -0.06, 0.12, 1]]) {
      const x = X(u);
      const y = Y(v);
      const L = U * l;
      const hull = [];
      for (let k = 0; k <= 10; k++) {
        const t = k / 10;
        hull.push([x + (t - 0.5) * L, y - L * 0.07 - L * 0.05 * (2 * t - 1) ** 2]);
      }
      for (let k = 10; k >= 0; k--) {
        const t = k / 10;
        hull.push([x + (t - 0.5) * L * 0.85, y + L * 0.01 - L * 0.06 * (2 * t - 1) ** 4]);
      }
      boats.push(orient(hull));
      for (let k = 0; k < 3; k++) boats.push(...figure(x + (k - 1) * L * 0.27 * d, y - L * 0.08, L * (0.3 + 0.05 * (k % 2)), d, { hat: k === 1 ? 1 : 0, lean: k === 0 ? 0.5 : 0 }));
      boats.push(orient([[x - L * 0.3 * d, y - L * 0.12], [x - L * 0.28 * d, y - L * 0.14], [x - L * 0.62 * d, y + L * 0.05], [x - L * 0.64 * d, y + L * 0.03]]));
    }
    put('paper', (c) => strokeAll(c, boats, sw * 1.4));
    put('dark', (c) => fillAll(c, boats));
    // the crowd on the near bank: rows of heads, hats and bonnets and shoulders, black
    // against the water, the fire catching an edge here and there
    for (const [k, base, sz, xr] of [[0, -0.12, 0.055, 0.36], [1, -0.2, 0.08, 0.3], [2, -0.3, 0.115, 0.23]]) {
      const s = U * sz;
      const y0 = Y(base);
      const busts = [];
      const rims = [];
      let x = -s * 0.3;
      let last = null;
      while (x < X(xr)) {
        const w = s * (0.26 + r() * 0.08);
        const hgt = s * (0.8 + r() * 0.35);
        const y = y0 - hgt;
        busts.push(orient([[x - w * 1.1, y + s * 1.3], [x - w * 1.05, y + s * 0.42], [x - w * 0.6, y + s * 0.28], [x + w * 0.6, y + s * 0.28], [x + w * 1.05, y + s * 0.42], [x + w * 1.1, y + s * 1.3]]));
        busts.push(ell(x, y + s * 0.13, s * 0.11, s * 0.13, 10));
        const hat = r();
        if (hat < 0.3) busts.push(orient([[x - s * 0.13, y + s * 0.04], [x + s * 0.13, y + s * 0.04], [x + s * 0.1, y - s * 0.02], [x + s * 0.11, y - s * 0.16], [x - s * 0.11, y - s * 0.16], [x - s * 0.1, y - s * 0.02]]));
        else if (hat < 0.5) busts.push(orient([[x - s * 0.17, y + s * 0.2], [x - s * 0.14, y + s * 0.02], [x, y - s * 0.04], [x + s * 0.16, y + s * 0.02], [x + s * 0.13, y + s * 0.12]]));
        // the fire catching the crown of a head, or a shoulder
        if (k > 0 && r() < 0.85) {
          const rim = [];
          for (let q = 0; q <= 6; q++) {
            const a = -1.9 + q * 0.32;
            const cy = hat < 0.3 ? y - s * 0.04 : y + s * 0.13;
            const rr = hat < 0.3 ? 0.13 : hat < 0.5 ? 0.16 : 0.11;
            rim.push([x + Math.cos(a) * s * rr, cy + Math.sin(a) * s * (rr + 0.01), sw * (0.6 + k * 0.6) * Math.sin((Math.PI * q) / 6)]);
          }
          rims.push(rim);
        }
        if (r() < 0.4) rims.push([[x + w * 0.55, y + s * 0.29, 0], [x + w * 0.95, y + s * 0.4, sw * (0.8 + k * 0.5)], [x + w * 1.06, y + s * 0.6, 0]]);
        last = [x + w * 1.05, y + s * 0.42];
        x += w * (1.1 + r() * 0.5);
      }
      // the rest of them, packed in below, thinning away to the right
      const mass = orient([[-20, y0 - s * 0.3], [last[0] - s * 0.2, y0 - s * 0.3], [last[0] + s * 0.3 + (H - y0) * 0.35, H + 10], [-20, H + 10]]);
      put('paper', (c) => strokeAll(c, busts, sw * (k ? 1.3 : 2.2)));
      put('dark', (c) => fillAll(c, [...busts, mass]));
      put('light', (c) => ribbons(c, rims));
    }
  }
}

// ---- the room ----------------------------------------------------------------------------

export const TURNER_A = {
  'dutch-boats-in-a-gale': {
    title: 'Dutch Boats in a Gale',
    artist: 'J. M. W. Turner',
    year: 1801,
    note: 'Two Dutch fishing boats heel in a rising swell as a black squall bears down, their sails caught by a shaft of light breaking through the storm.',
    inks: [
      ['squall', '#30443E'],
      ['sail', '#E0B088'],
    ],
    draw: dutchBoats,
  },
  'calais-pier': {
    title: 'Calais Pier',
    artist: 'J. M. W. Turner',
    year: 1803,
    note: 'Calais Pier, with French Poissards Preparing for Sea: an English Packet Arriving: the packet runs in on a heavy sea past a pier crowded with onlookers, as fishermen put out beneath a sky torn open by the light.',
    inks: [
      ['umber', '#48401E'],
      ['spray', '#C8D0E0'],
    ],
    draw: calaisPier,
  },
  'hannibal-crossing-the-alps': {
    title: 'Snow Storm: Hannibal and his Army Crossing the Alps',
    artist: 'J. M. W. Turner',
    year: 1812,
    note: 'A vast vortex of storm and snow wheels over an Alpine valley, the sun a pale disc in its hollow, while Hannibal\'s tiny army toils below and mountain tribesmen fall on its rear.',
    inks: [
      ['slate', '#3A4250'],
      ['sun', '#F4E47C'],
    ],
    draw: hannibal,
  },
  'burning-of-parliament': {
    title: 'The Burning of the Houses of Lords and Commons',
    artist: 'J. M. W. Turner',
    year: '1834–35',
    note: 'On the night of 16 October 1834 the old Palace of Westminster burns, its fire and smoke driven across the sky and doubled in the Thames, watched by crowds on Westminster Bridge and the bank (after the version in Philadelphia).',
    inks: [
      ['night', '#4A2E60'],
      ['fire', '#F8A84C'],
    ],
    draw: parliament,
  },
};
