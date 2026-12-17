// Room VI backdrops (B): woodcut homages to paintings by Johannes Vermeer (1632-1675), all in
// the public domain.  See vangogh.js for the conventions.
//
// Vermeer painted stillness: a room lit from a window on the left, cool daylight falling
// across a plaster wall, a figure bent over a small task.  These plates translate that into
// cut lines: the light is the paper itself, and the shade is fine parallel hatching that
// thins to a hair toward the window and swells as the light dies away from it.  The shapes
// are few and large (a window, a wall, a table under a heavy carpet, a figure), and the
// texture is kept quiet everywhere but on the tapestries.
//
// Every spot of the print is paper, the dark block, or the light block printed over it;
// put() makes a shape print as one of the three whatever was there before, so a picture is
// laid back to front like paint.  The dark block prints first, the light one over it.
//
// Three pictures: the astronomer reaching for his celestial globe (a dusk violet and a warm
// ochre), the girl with the pearl earring (a deep indigo and a lead-tin yellow), and the
// painter in his studio with Clio, the map and the chandelier (an ultramarine and a peach).
// Nothing is red, nothing near the key black.
//
// Shapes are laid out in units of U (the plate height on a wide plate, less on a narrow
// one) up from the ground line; positions across are fractions of W, or are measured in U
// from the window so that a room keeps its proportions on any plate.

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

// A room seen from inside, its back wall square to us, its left wall (with the window)
// running back to the corner.  Points on the left wall are given as (s, h): s is how far a
// point has shrunk toward the vanishing point (1 at the picture plane, sB at the back
// wall), h its height in U above the ground line at the picture plane.  The floor the same
// way, as (X0, s), X0 being where its line meets the picture plane.
function room({ U, Y, vx, vy, xc, sB }) {
  const xL0 = vx - (vx - xc) / sB;
  const L = (s, h) => [vx + (xL0 - vx) * s, vy + (Y(h) - vy) * s];
  const sAt = (x) => (x - vx) / (xL0 - vx);
  const F = (x0, s, yF0) => [vx + (x0 - vx) * s, vy + (yF0 - vy) * s];
  return { xL0, L, sAt, F, U };
}

// The checkered marble floor, its tiles set on the diagonal, from the back wall (y = yF)
// down past the bottom of the plate: rows of hatching ruled across it, each a hair over
// the white marble and heavier over the dark.  Where a row crosses a tile's edge it is cut
// on that edge, worked out exactly, so the tiles stay sharp without clipping to them.
function floorRules(r, { vx, vy, sB, yF, H, W, U, tile, gap, thin, thick }) {
  const yF0 = vy + (yF - vy) / sB; // the floor's line on the picture plane
  const D = 1.2 * U; // viewing distance: depth d shrinks a point by D / (D + d)
  const dB = D * (1 / sB - 1);
  // a row at y: its shrink, and b, how many tiles back from the wall it lies
  const at = (y) => {
    const s = (y - vy) / (yF0 - vy);
    return [s, (dB - (D / s - D)) / tile];
  };
  // the tiles' edges are the lines a + b = k and a - b = k, a counting tiles across from vx
  const xOn = ([k, sg], y) => {
    const [s, b] = at(y);
    return vx + (k - sg * b) * s * tile;
  };
  const x0 = -10;
  const x1 = W + 10;
  const path = new Path2D();
  for (let y = yF + gap * r() * 0.5; y < H + 10; y += gap * (1 + (r() - 0.5) * 0.2)) {
    const [s, b] = at(y);
    const a0 = (x0 - vx) / (s * tile);
    const a1 = (x1 - vx) / (s * tile);
    const cuts = [[a0, null], [a1, null]];
    for (let k = Math.ceil(a0 + b); k <= a1 + b; k++) cuts.push([k - b, [k, 1]]);
    for (let k = Math.ceil(a0 - b); k <= a1 - b; k++) cuts.push([k + b, [k, -1]]);
    cuts.sort((m, n) => m[0] - n[0]);
    path.rect(x0, y - thin, x1 - x0, thin * 2);
    const ya = y - thick;
    const yb = y + thick;
    for (let i = 0; i + 1 < cuts.length; i++) {
      const [ca, la] = cuts[i];
      const [cb, lb] = cuts[i + 1];
      const m = (ca + cb) / 2;
      if (cb - ca < 1e-6 || (Math.floor(m + b) + Math.floor(m - b)) % 2 === 0) continue;
      // a dark tile: the stretch of the row between its two edges, cut along them
      let la1 = la ? xOn(la, ya) : x0;
      let la2 = la ? xOn(la, yb) : x0;
      let lb1 = lb ? xOn(lb, ya) : x1;
      let lb2 = lb ? xOn(lb, yb) : x1;
      if (la1 > lb1 || la2 > lb2) {
        // the tile's corner falls inside the row: meet there
        const t = (lb1 - la1) / (lb1 - la1 - (lb2 - la2));
        const xm = la1 + (la2 - la1) * t;
        const ym = ya + (yb - ya) * t;
        if (la1 > lb1) {
          path.moveTo(xm, ym);
          path.lineTo(lb2, yb);
          path.lineTo(la2, yb);
        } else {
          path.moveTo(la1, ya);
          path.lineTo(lb1, ya);
          path.lineTo(xm, ym);
        }
      } else {
        path.moveTo(la1, ya);
        path.lineTo(lb1, ya);
        path.lineTo(lb2, yb);
        path.lineTo(la2, yb);
      }
      path.closePath();
    }
  }
  return (c) => c.fill(path);
}

// On a tall plate, the ceiling: its planks and beams running back to the wall overhead.
function ceiling(put, r, { R, vx, vy, sB, Y, W, U, g, sw, hC }) {
  const yC = vy + (Y(hC) - vy) * sB;
  if (yC <= 0) return;
  const C = (x0, s) => [vx + (x0 - vx) * s, vy + (Y(hC) - vy) * s];
  const ceil = orient([R.L(sB, hC), [W + 10, yC], [W + 10, -10], [-10, -10], R.L(1.4, hC)]);
  put('paper', (c) => fillAll(c, [ceil]));
  const planks = [];
  for (let x0 = R.xL0; x0 < vx + (W - vx) / sB + U; x0 += (g * 1.1) / sB) {
    const pts = [];
    for (let s = 1.4; s >= sB; s -= 0.04) pts.push(C(x0, s));
    planks.push(pts);
  }
  put('dark', within([ceil], swelled(planks, (x, y) => g * 0.5 * clamp(0.5 + 0.25 * smooth(yC, yC - U * 0.4, y)), 0.25)));
  const beams = [];
  for (let k = -6; k < 12; k++) {
    const x0 = vx + (k - 0.3) * U * 0.3;
    beams.push(orient([C(x0 - U * 0.025, 1.4), C(x0 + U * 0.025, 1.4), C(x0 + U * 0.025, sB), C(x0 - U * 0.025, sB)]));
  }
  put('dark', within([ceil], (c) => fillAll(c, beams)));
  put('paper', (c) => strokeAll(c, [[R.L(sB, hC), [W + 10, yC]]], sw * 1.2, false));
}

// ---- The Astronomer (1668) ------------------------------------------------------------

function astronomer(P, W, H, { horizon = 0.62 } = {}) {
  const put = press(P, 'violet', 'ochre');
  const r = rng(1668);
  const nz = noise(68);
  const U = Math.min(H, W / 1.5);
  const hz = H * horizon;
  const X = (u) => u * W;
  const Y = (v) => hz - (v - 0.035) * U; // (all a little low, to clear the top of the screen)
  const g = Math.max(3.2, U * 0.0098);
  const step = Math.max(4, U * 0.014);
  const sw = Math.max(1, U * 0.0024);

  // the room: the window wall runs back on the left to a corner at xc
  const xc = clamp(X(0.13), U * 0.2, U * 0.4);
  const vx = xc + U * 0.42;
  const vy = Y(0.4);
  const sB = 0.62;
  const R = room({ U, Y, vx, vy, xc, sB });
  const yF = Y(0.085); // where the back wall meets the floor
  const yT = Y(0.25); // the table top
  const gx = xc + U * 0.4; // the globe
  const gy = Y(0.36);
  const gr = U * 0.074;
  const fx = gx + U * 0.255; // the astronomer
  const cx0 = fx + U * 0.12; // the cupboard behind him
  const cx1 = cx0 + U * 0.25;
  const px0 = Math.max(cx0 + U * 0.16, X(0.6)); // the picture on the wall
  const px1 = px0 + U * 0.36;

  // the back wall: plaster, its hatching a hair near the window, swelling away from it,
  // up into the shadow under the ceiling, down below the sill, and in the astronomer's
  // soft shadow thrown to the right of him
  const chx = Math.max(px1 + U * 0.15, X(0.82)); // a lion-headed chair against the wall
  const chair = chx + U * 0.08 < W;
  const wallT = grid((x, y) => {
    const d = (x - xc) / U;
    let t = 0.1 + 0.46 * smooth(0.0, 2.2, d) ** 0.75;
    t += 0.28 * smooth(Y(0.45), Y(1.4), y);
    t += 0.2 * smooth(Y(0.26), Y(0.06), y) * smooth(1.2, 0.0, d);
    t += 0.3 * Math.exp(-(((x - fx - U * 0.16) / (U * 0.13)) ** 2) - (((y - Y(0.32)) / (U * 0.16)) ** 2));
    if (chair) t += 0.2 * Math.exp(-(((x - chx - U * 0.05) / (U * 0.08)) ** 2) - (((y - Y(0.22)) / (U * 0.12)) ** 2));
    t += 0.04 * nz(x / (U * 0.3), y / (U * 0.3), 2);
    return clamp(t);
  }, [xc - 10, W + 10, -10, yF + 10], Math.max(6, U * 0.014));
  put('dark', swelled(rows(r, [xc, W + 20, -20, yF], 0, g, step * 1.5, { wave: g * 0.08, freq: 6 / U }), (x, y) => (x > xc + sw && y < yF - sw ? g * 0.5 * wallT(x, y) : 0), 0.25));
  // a skirting of dark tiles along the foot of the wall
  put('dark', (c) => c.fillRect(xc, yF - U * 0.018, W + 10 - xc, U * 0.018));
  put('paper', (c) => c.fillRect(xc, yF - U * 0.018, W + 10 - xc, sw * 0.8));

  // the window wall, in shadow against the light: lines running back to the corner
  {
    const lines = [];
    for (let h = -0.4; h < 2.4; h += (g * 1.15) / U) {
      const pts = [];
      for (let s = 1.25; s >= sB; s -= 0.02) pts.push(R.L(s, h));
      lines.push(pts);
    }
    const leftT = (x, y) => {
      const s = R.sAt(x);
      return clamp(0.55 + 0.25 * smooth(sB + 0.15, 1.1, s) + 0.12 * nz(x / (U * 0.2), y / (U * 0.2), 2));
    };
    put('dark', swelled(lines, (x, y) => (x < xc - sw && y < R.L(R.sAt(x), 0.05)[1] ? g * 0.55 * R.sAt(x) * leftT(x, y) : 0), 0.25));
  }

  ceiling(put, r, { R, vx, vy, sB, Y, W, U, g, sw, hC: 1.55 });

  // the floor: black and white marble, nearly all of it hidden under the ground
  {
    put('paper', (c) => c.fillRect(-10, yF, W + 20, H - yF + 10));
    put('dark', floorRules(r, { vx, vy, sB, yF, H, W, U, tile: U * 0.11, gap: g * 0.9, thin: g * 0.14, thick: g * 0.32 }));
  }

  // the window: tall leaded casements, nearly all light, a painted roundel in the glass
  {
    const s0 = 1.12;
    const s1 = sB + 0.07;
    const h0 = 0.3;
    const h1 = 1.5;
    const sm = lerp(s0, s1, 0.48);
    const hm = 0.82;
    const win = orient([R.L(s0, h0), R.L(s1, h0), R.L(s1, h1), R.L(s0, h1)]);
    put('paper', (c) => fillAll(c, [win]));
    // the leads: a lattice of lozenges, drawn in the wall's own plane
    const D = 1.0;
    const dOf = (s) => D * (1 / s - 1);
    const sOf = (d) => D / (D + d);
    const d0 = dOf(s0);
    const d1 = dOf(s1);
    const leads = [];
    const kq = 0.075;
    for (let c0 = -2; c0 < 3; c0 += kq) {
      for (const sgn of [1, -1]) {
        const pts = [];
        for (let d = d0 - 0.05; d <= d1 + 0.05; d += 0.02) pts.push(R.L(sOf(Math.max(d, -0.2)), c0 + sgn * d * 1.6));
        leads.push(pts);
      }
    }
    put('dark', within([win], (c) => strokeAll(c, leads, Math.max(0.7, sw * 0.4), false)));
    // the frame: the casements' edges, the mullion and the transom
    const frame = [
      [R.L(s0, h0), R.L(s1, h0)],
      [R.L(s1, h0), R.L(s1, h1)],
      [R.L(sm, h0), R.L(sm, h1)],
      [R.L(s0, hm), R.L(s1, hm)],
    ];
    put('dark', (c) => {
      strokeAll(c, frame, sw * 2.6, false);
      strokeAll(c, [[R.L(s0, h0 - 0.012), R.L(s1, h0 - 0.012)]], sw * 1.2, false);
    });
    // the sill catching the light
    put('paper', (c) => strokeAll(c, [[R.L(s0, h0 - 0.03), R.L(s1, h0 - 0.03)]], sw * 2.2, false));
    // the roundel: a little coat of arms in painted glass
    const [rx, ry] = R.L(lerp(s0, sm, 0.5), hm + 0.13);
    const sr = R.sAt(rx);
    const rr = U * 0.045 * sr;
    const disc = ell(rx, ry, rr * 0.55, rr, 18);
    put('light', (c) => fillAll(c, [disc]));
    put('dark', (c) => {
      strokeAll(c, [disc], sw * 1.1);
      fillAll(c, [orient([[rx - rr * 0.22, ry - rr * 0.45], [rx + rr * 0.22, ry - rr * 0.45], [rx + rr * 0.2, ry + rr * 0.1], [rx, ry + rr * 0.5], [rx - rr * 0.2, ry + rr * 0.1]])]);
    });
    put('light', (c) => fillAll(c, [orient([[rx - rr * 0.08, ry - rr * 0.3], [rx + rr * 0.08, ry - rr * 0.3], [rx + rr * 0.07, ry + rr * 0.1], [rx, ry + rr * 0.3], [rx - rr * 0.07, ry + rr * 0.1]])]));
  }
  // the corner of the room
  put('dark', (c) => strokeAll(c, [[[xc, -10], [xc, yF]]], sw * 0.8, false));

  // the picture on the wall: a dark frame round a dim scene of figures by water
  {
    const y0 = Y(0.7);
    const y1 = Y(0.42);
    const f = U * 0.022;
    const outer = rect(px0, y0, px1, y1);
    const inner = rect(px0 + f, y0 + f, px1 - f, y1 - f);
    put('dark', (c) => fillAll(c, [outer]));
    put('paper', (c) => strokeAll(c, [inner], sw * 0.8));
    put('light', (c) => fillAll(c, [rect(px0 + f + sw, y0 + f + sw, px1 - f - sw, y1 - f - sw)]));
    const ptT = (x, y) => {
      const u = (x - px0) / (px1 - px0);
      const v = (y - y0) / (y1 - y0);
      let t = 0.75 - 0.5 * bell(u, 0.3, 0.25) * bell(v, 0.35, 0.3) + 0.2 * smooth(0.6, 1, v);
      const figs = [[0.42, 0.62], [0.52, 0.6], [0.6, 0.64], [0.7, 0.62]];
      for (const [a, b] of figs) t -= 0.55 * bell(u, a, 0.03) * bell(v, b, 0.12);
      return clamp(t);
    };
    put('dark', within([inner], swelled(rows(r, bounds([inner]), 0.7, g * 0.8, step * 0.6), (x, y) => g * 0.45 * ptT(x, y), 0.25)));
  }

  // the cupboard behind him, books along its top and a chart hung on its front
  {
    const yTop = Y(0.5);
    const body = rect(cx0, yTop, cx1, yF);
    const cornice = orient([[cx0 - U * 0.012, yTop - U * 0.02], [cx1 + U * 0.012, yTop - U * 0.02], [cx1 + U * 0.008, yTop + U * 0.005], [cx0 - U * 0.008, yTop + U * 0.005]]);
    put('dark', (c) => fillAll(c, [body, cornice]));
    // panels: a lit edge on each moulding
    const panels = [];
    const pw = (cx1 - cx0 - U * 0.06) / 2;
    for (const k of [0, 1]) {
      const a = cx0 + U * 0.02 + k * (pw + U * 0.02);
      panels.push(rect(a, yTop + U * 0.04, a + pw, Y(0.3)));
      panels.push(rect(a, Y(0.26), a + pw, Y(0.08)));
    }
    put('paper', (c) => {
      strokeAll(c, [[[cx0 - U * 0.012, yTop - U * 0.02], [cx1 + U * 0.012, yTop - U * 0.02]]], sw * 1.2, false);
      c.beginPath();
      for (const p of panels) {
        c.moveTo(p[3][0], p[3][1]);
        c.lineTo(p[0][0], p[0][1]);
        c.lineTo(p[1][0], p[1][1]);
      }
      c.lineWidth = sw * 0.8;
      c.stroke();
    });
    // books lying and leaning along the top
    const rb = rng(9);
    const books = [];
    let x = cx0 + U * 0.01;
    const top = yTop - U * 0.02;
    while (x < cx1 - U * 0.03) {
      const w = U * (0.012 + rb() * 0.012);
      const h = U * (0.05 + rb() * 0.035);
      const lean = rb() < 0.25 ? U * 0.015 : 0;
      books.push(orient([[x, top], [x + w, top], [x + w + lean, top - h], [x + lean, top - h]]));
      x += w + U * 0.003;
    }
    put('light', (c) => fillAll(c, books));
    put('dark', (c) => strokeAll(c, books, sw * 0.7));
    // the chart: a sheet with the rings of the heavens
    const sx = cx0 + U * 0.04;
    const sy = yTop + U * 0.06;
    const sheet = rect(sx, sy, sx + U * 0.11, sy + U * 0.13);
    put('paper', (c) => fillAll(c, [sheet]));
    put('dark', (c) => {
      strokeAll(c, [ell(sx + U * 0.055, sy + U * 0.06, U * 0.04, U * 0.04, 24), ell(sx + U * 0.055, sy + U * 0.06, U * 0.025, U * 0.025, 20)], sw * 0.5);
      strokeAll(c, [[[sx + U * 0.015, sy + U * 0.06], [sx + U * 0.095, sy + U * 0.06]], [[sx + U * 0.055, sy + U * 0.02], [sx + U * 0.055, sy + U * 0.1]], [[sx + U * 0.015, sy + U * 0.115], [sx + U * 0.095, sy + U * 0.115]]], sw * 0.4, false);
    });
    put('dark', within([sheet], swelled(rows(r, bounds([sheet]), 0, g * 0.7, step * 0.4), (xx, yy) => g * 0.25 * smooth(sx, sx + U * 0.11, xx), 0.2)));
  }

  // the chair, its posts carved with lions' heads, its back of studded leather
  if (chair) {
    const w = U * 0.065;
    const yS = Y(0.18);
    const yB = Y(0.37);
    const posts = [-1, 1].map((k) => orient([[chx + k * w - U * 0.008, yF], [chx + k * w + U * 0.008, yF], [chx + k * w + U * 0.007, yB], [chx + k * w - U * 0.007, yB]]));
    const heads = [-1, 1].map((k) => orient(spline([[chx + k * w, yB - U * 0.034], [chx + k * w + U * 0.014, yB - U * 0.024], [chx + k * w + U * 0.012, yB - U * 0.004], [chx + k * w - U * 0.012, yB - U * 0.004], [chx + k * w - U * 0.014, yB - U * 0.024]], 4)));
    const back = rect(chx - w + U * 0.006, Y(0.35), chx + w - U * 0.006, Y(0.22));
    const seat = orient([[chx - w - U * 0.012, yS], [chx + w + U * 0.012, yS], [chx + w + U * 0.014, yS + U * 0.03], [chx - w - U * 0.014, yS + U * 0.03]]);
    put('paper', (c) => strokeAll(c, [...posts, ...heads, back, seat], sw * 2));
    put('light', (c) => fillAll(c, [back, seat]));
    put('dark', within([back], swelled(rows(r, bounds([back]), 0, g * 0.7, step * 0.4), (x) => g * 0.35 * smooth(chx - w, chx + w, x), 0.2)));
    put('dark', (c) => {
      fillAll(c, [...posts, ...heads]);
      strokeAll(c, [back, seat], sw * 0.6);
      c.fillRect(chx - w, yS + U * 0.03, w * 2, U * 0.012);
      const studs = [];
      for (let k = 0; k <= 8; k++) {
        const x = lerp(chx - w + U * 0.012, chx + w - U * 0.012, k / 8);
        studs.push(ell(x, Y(0.345), sw * 0.9, sw * 0.9, 6), ell(x, Y(0.225), sw * 0.9, sw * 0.9, 6));
      }
      fillAll(c, studs);
    });
    put('light', (c) => ribbons(c, heads.map((h) => lens([[h[0][0] - U * 0.008, h[0][1] + U * 0.012], [h[0][0] - U * 0.004, h[0][1] + U * 0.006], [h[0][0] + U * 0.004, h[0][1] + U * 0.004]], sw * 0.9))));
  }

  // the astronomer: seated behind the table, leaning to the globe, his hand on it; long
  // hair, a loose gown, the window's light on his face and along his sleeve
  const M = (lx, lv) => [fx + lx * U, yT - lv * U];
  const S = (list, n = 5) => orient(spline(list.map(([a, b]) => M(a, b)), n));
  // the head in its own frame: a forward (to the window, bowed a little), b up; chin at 0
  const tilt = 0.38;
  const hs = U * 0.088;
  const [hx, hy] = M(-0.03, 0.198);
  const Hd = (a, b) => [hx - a * hs * Math.cos(tilt) - b * hs * Math.sin(tilt), hy + a * hs * Math.sin(tilt) - b * hs * Math.cos(tilt)];
  const HS = (list, n = 5) => orient(spline(list.map(([a, b]) => Hd(a, b)), n));
  const face = HS([
    [0.05, 1.0], [0.36, 0.9], [0.45, 0.74], [0.47, 0.6], [0.43, 0.54], [0.53, 0.4], [0.45, 0.35], [0.45, 0.29],
    [0.41, 0.25], [0.43, 0.19], [0.36, 0.07], [0.27, 0.0], [0.05, 0.08], [-0.1, 0.2], [-0.4, 0.4], [-0.45, 0.65], [-0.3, 0.92],
  ], 4);
  const hair = HS([
    [0.3, 0.9], [0.05, 1.04], [-0.3, 0.97], [-0.5, 0.7], [-0.55, 0.3], [-0.6, -0.1], [-0.5, -0.38], [-0.25, -0.42],
    [-0.1, -0.2], [-0.05, 0.2], [0.05, 0.5], [0.18, 0.74],
  ], 4);
  const neck = HS([[0.22, 0.05], [0.1, -0.35], [-0.2, -0.4], [-0.15, 0.1]], 3);
  const gown = S([
    [0.155, -0.05], [0.15, 0.04], [0.135, 0.1], [0.105, 0.15], [0.07, 0.175], [0.035, 0.183], [0.0, 0.18],
    [-0.04, 0.17], [-0.075, 0.158], [-0.11, 0.146], [-0.142, 0.137], [-0.156, 0.136], [-0.16, 0.112], [-0.145, 0.108],
    [-0.115, 0.097], [-0.092, 0.08], [-0.078, 0.05], [-0.078, 0.0], [-0.078, -0.05],
  ]);
  const collar = S([[-0.042, 0.168], [-0.015, 0.183], [0.025, 0.186], [0.045, 0.176], [0.015, 0.166], [-0.02, 0.16]], 4);
  const hand = S([[-0.152, 0.136], [-0.172, 0.142], [-0.196, 0.137], [-0.207, 0.126], [-0.192, 0.117], [-0.168, 0.113], [-0.153, 0.114]], 4);
  const fist = S([[-0.05, 0.006], [-0.072, 0.016], [-0.088, 0.01], [-0.088, -0.006], [-0.055, -0.008]], 4);
  {
    put('paper', (c) => strokeAll(c, [gown, hair, face], sw * 2.4));
    put('light', (c) => fillAll(c, [gown]));
    // the gown's shade: deep round his back, a hair along the front where the light falls
    const gT = (x, y) => {
      const lx = (x - fx) / U;
      const lv = (yT - y) / U;
      return clamp(0.04 + 0.8 * smooth(0.01, 0.15, lx) + 0.35 * smooth(0.125, 0.085, lv) * smooth(-0.14, -0.04, lx) + 0.25 * smooth(0.03, 0.0, lv));
    };
    put('dark', within([gown], swelled(rows(r, bounds([gown], 4), -1.15, g * 0.8, step * 0.35), (x, y) => g * 0.5 * gT(x, y), 0.25)));
    // his near arm, resting on the table: its outline cut along the back, and the folds
    const creases = [
      [[0.045, 0.172], [0.075, 0.13], [0.072, 0.06], [0.05, 0.016], [-0.01, 0.006], [-0.045, 0.006]],
      [[0.02, 0.07], [0.0, 0.045], [-0.04, 0.032]],
      [[0.105, 0.14], [0.115, 0.09], [0.125, 0.02]],
      [[-0.065, 0.152], [-0.1, 0.136], [-0.135, 0.128]],
      [[-0.08, 0.118], [-0.105, 0.106], [-0.13, 0.11]],
    ].map((p) => lens(spline(p.map(([a, b]) => M(a, b)), 6, false), sw * 1.15, 0.5));
    put('dark', (c) => ribbons(c, creases));
    put('paper', (c) => ribbons(c, [lens(spline([[0.03, 0.16], [0.045, 0.12], [0.04, 0.07], [0.02, 0.04]].map(([a, b]) => M(a, b)), 6, false), sw * 0.8)]));
    put('light', (c) => fillAll(c, [neck, face]));
    put('paper', (c) => fillAll(c, [collar, fist, hand]));
    // the light on brow, nose and cheek; the far side of the face in shade
    put('paper', (c) => ribbons(c, [
      lens(spline([[0.33, 0.86], [0.41, 0.74], [0.43, 0.62]].map(([a, b]) => Hd(a, b)), 6, false), sw * 0.9),
      lens(spline([[0.44, 0.5], [0.48, 0.41]].map(([a, b]) => Hd(a, b)), 4, false), sw * 0.6),
      lens(spline([[0.27, 0.48], [0.3, 0.36], [0.27, 0.22]].map(([a, b]) => Hd(a, b)), 6, false), sw * 1.0),
    ]));
    put('dark', within([face, neck], swelled(rows(r, bounds([face, neck], 4), 1.25, g * 0.6, step * 0.3), (x, y) => {
      const [a] = [((hx - x) * Math.cos(tilt) + (y - hy) * Math.sin(tilt)) / hs];
      return g * 0.42 * smooth(0.12, -0.12, a);
    }, 0.2)));
    put('dark', (c) => {
      strokeAll(c, [face.slice(0, Math.round(face.length * 0.72))], sw * 0.55, false);
      strokeAll(c, [collar, fist, hand], sw * 0.5);
      fillAll(c, [hair]);
      // the eye, a single short cut under the brow
      ribbons(c, [lens([Hd(0.3, 0.58), Hd(0.36, 0.56), Hd(0.41, 0.555)], sw * 0.55)]);
    });
    // the light in his hair, and his fingers spread on the globe
    put('light', (c) => ribbons(c, [
      lens(spline([[0.22, 0.96], [-0.05, 1.0], [-0.3, 0.88]].map(([a, b]) => Hd(a, b)), 6, false), sw * 1.0),
      lens(spline([[-0.35, 0.8], [-0.47, 0.5], [-0.48, 0.1], [-0.42, -0.2]].map(([a, b]) => Hd(a, b)), 6, false), sw * 0.7),
    ]));
  }

  // the celestial globe on its stand, lit from the window
  {
    const ring = (rx, ry, w) => {
      const o = ell(gx, gy, rx + w, ry + w * 0.4, 40);
      const i = ell(gx, gy, rx - w, ry - w * 0.4, 40).reverse();
      return [o, i];
    };
    const legs = [[gx - gr * 1.0, gy + gr * 0.2], [gx + gr * 1.0, gy + gr * 0.2], [gx - gr * 0.3, gy + gr * 0.3]].map(([x, y]) => orient([[x - gr * 0.07, y], [x + gr * 0.07, y], [x + gr * 0.05 + (x - gx) * 0.25, yT + U * 0.01], [x - gr * 0.05 + (x - gx) * 0.25, yT + U * 0.01]]));
    put('dark', (c) => fillAll(c, legs));
    const ball = ell(gx, gy, gr, gr, 40);
    put('paper', (c) => fillAll(c, [ball]));
    // latitude lines cut round the ball, swelling into its shade
    const tilt = 0.35;
    const lats = [];
    for (let k = -8; k <= 8; k++) {
      const phi = (k / 9) * (Math.PI / 2);
      const pts = [];
      for (let th = -Math.PI / 2; th <= Math.PI / 2 + 1e-6; th += Math.PI / 24) {
        const x = Math.cos(phi) * Math.sin(th);
        const z = Math.cos(phi) * Math.cos(th);
        const y = Math.sin(phi);
        pts.push([gx + x * gr, gy - (y * Math.cos(tilt) - z * Math.sin(tilt)) * gr]);
      }
      lats.push(pts);
    }
    const lit = (x, y) => {
      const nx = (x - gx) / gr;
      const ny = (y - gy) / gr;
      const nzz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      return -0.62 * nx - 0.45 * ny + 0.64 * nzz;
    };
    put('dark', within([ball], swelled(lats, (x, y) => g * 0.55 * clamp(0.75 - lit(x, y)), 0.2)));
    put('dark', (c) => strokeAll(c, [ball], sw * 0.8));
    // the meridian ring, and the broad horizon ring round its middle, in brass
    put('light', (c) => {
      c.beginPath();
      for (const p of ring(gr * 1.1, gr * 1.1, gr * 0.035)) addPts(c, p);
      c.fill('evenodd');
    });
    const hor = ring(gr * 1.28, gr * 0.3, gr * 0.09);
    put('light', (c) => {
      c.beginPath();
      for (const p of hor) addPts(c, p);
      c.fill('evenodd');
    });
    put('dark', (c) => strokeAll(c, hor, sw * 0.7));
    put('dark', within([hor[0]], swelled(rows(r, [gx - gr * 1.5, gx + gr * 1.5, gy - gr * 0.5, gy + gr * 0.5], Math.PI / 2, g * 0.6, step * 0.3), (x) => g * 0.3 * smooth(gx - gr * 0.5, gx + gr * 1.3, x), 0.2)));
    // a few stars of the constellations painted on it
    const rs = rng(23);
    const stars = [];
    for (let i = 0; i < 9; i++) {
      const a = rs() * TAU;
      const d = Math.sqrt(rs()) * gr * 0.8;
      const x = gx + Math.cos(a) * d;
      const y = gy - gr * 0.2 + Math.sin(a) * d * 0.8;
      if (Math.abs(y - gy) < gr * 0.15) continue;
      stars.push(ell(x, y, sw * 0.9, sw * 0.9, 6));
    }
    put('light', (c) => fillAll(c, stars));
    // and his hand laid on it, over everything
    put('paper', (c) => fillAll(c, [hand]));
    put('dark', (c) => strokeAll(c, [hand], sw * 0.5));
  }

  // the table under its heavy carpet, heaped up in front of the window and falling over
  // the front in big folds.  The carpet is the dark block; its woven lozenges are the
  // light one, and they swell on the lit ridges of the folds and dwindle into the hollows,
  // so the pattern itself models the cloth.
  {
    const xa = xc - U * 0.1;
    const xb = fx + U * 0.11;
    const yFront = Y(0.2);
    const yLow = Math.max(H + 10, Y(-0.3));
    const yCut = Math.min(yLow, hz + U * 0.12); // nothing is cut much below the ground
    const top = orient([[xa, yT], [xb, yT], [xb + U * 0.015, yFront], [xa, yFront]]);
    const front = orient([[xa, yFront], [xb + U * 0.015, yFront], [xb + U * 0.03, yLow], [xa, yLow]]);
    const heap = orient(spline([
      [xa - U * 0.075, yLow], [xa - U * 0.07, Y(0.05)], [xa - U * 0.045, Y(0.16)], [xa + U * 0.0, Y(0.235)], [xa + U * 0.06, Y(0.258)],
      [xa + U * 0.11, Y(0.29)], [xa + U * 0.17, Y(0.296)], [xa + U * 0.22, Y(0.272)], [xa + U * 0.27, Y(0.282)], [xa + U * 0.32, Y(0.262)],
      [xa + U * 0.36, Y(0.228)], [xa + U * 0.37, Y(0.19)], [xa + U * 0.33, Y(0.12)], [xa + U * 0.3, Y(0.03)], [xa + U * 0.29, yLow],
    ], 6));
    const loz = (x, y, s) => orient([[x, y - s * 1.25], [x + s, y], [x, y + s * 1.25], [x - s, y]]);
    put('paper', (c) => strokeAll(c, [top, front, heap], sw * 2.2));
    put('dark', (c) => fillAll(c, [top, front]));
    // the falling front: a border of fixed lozenges along the table's edge, then the field
    const pitch = U * 0.105;
    const ridge = (x, y) => {
      const ph = ((x - xa) / pitch + 0.12 * nz(x / (U * 0.25), y / (U * 0.12), 1)) * TAU;
      return (0.5 + 0.5 * Math.cos(ph)) ** 1.5 * smooth(yFront + U * 0.01, yFront + U * 0.07, y) * (0.55 + 0.45 * smooth(xb, xa, x));
    };
    const field = [];
    const sp = U * 0.03;
    for (let j = 0, y = yFront + U * 0.075; y < yCut; j++, y += sp * 0.9) {
      for (let x = xa + (j % 2) * sp * 0.5; x < xb + U * 0.03; x += sp) {
        const s = U * 0.011 * ridge(x, y);
        if (s > U * 0.0015) field.push(loz(x, y, s));
      }
    }
    const edge = [];
    for (let x = xa + U * 0.012; x < xb; x += U * 0.026) edge.push(loz(x, yFront + U * 0.03, U * 0.008));
    // (and the pile glinting along each ridge)
    put('light', within([front], swelled(rows(r, [xa - 10, xb + U * 0.05, yFront + U * 0.06, yCut], Math.PI / 2, g * 0.85, step * 0.5), (x, y) => g * 0.3 * ridge(x, y), 0.25)));
    put('light', (c) => {
      fillAll(c, [...field, ...edge]);
      strokeAll(c, [[[xa, yFront + U * 0.012], [xb + U * 0.016, yFront + U * 0.012]], [[xa, yFront + U * 0.048], [xb + U * 0.018, yFront + U * 0.048]]], sw * 0.9, false);
    });
    // the edge of the table catching the light where the carpet turns over it
    put('paper', (c) => ribbons(c, [[[xa, yFront + sw * 0.6, 0], [lerp(xa, xb, 0.3), yFront + sw * 0.6, sw * 0.9], [xb + U * 0.015, yFront + sw * 0.6, sw * 0.3]]]));
    put('paper', (c) => strokeAll(c, [[[xa, yT], [xb, yT]]], sw * 0.7, false));
    // the heap: the carpet slumps off the table's end toward the window in long diagonal
    // folds, lit on the window side
    put('dark', (c) => fillAll(c, [heap]));
    const fa = 2.05; // the folds run down and to the left
    const fdx = Math.cos(fa);
    const fdy = Math.sin(fa);
    const hl = (x, y) => {
      const across = (x - xa) * -fdy + (y - Y(0.2)) * fdx;
      const ph = (across / (U * 0.075) + 0.35 * nz(x / (U * 0.2), y / (U * 0.2), 1)) * TAU;
      const fold = (0.5 + 0.5 * Math.cos(ph)) ** 1.4;
      return fold * (0.3 + 0.7 * smooth(xa + U * 0.36, xa - U * 0.04, x)) * (0.55 + 0.45 * smooth(Y(-0.02), Y(0.24), y));
    };
    const hf = [];
    for (let j = 0, y = Y(0.3); y < yCut; j++, y += sp * 0.85) {
      for (let x = xa - U * 0.08 + (j % 2) * sp * 0.5; x < xa + U * 0.4; x += sp) {
        const s = U * 0.011 * hl(x, y);
        if (s > U * 0.0015) hf.push(loz(x, y, s));
      }
    }
    const [hb0, hb1, hb2, hb3] = bounds([heap]);
    put('light', within([heap], swelled(rows(r, [hb0, hb1, hb2, Math.min(hb3, yCut)], fa, g * 0.85, step * 0.5, { wave: g * 0.6, freq: 9 / U }), (x, y) => (y < yCut ? g * 0.3 * hl(x, y) : 0), 0.25)));
    put('light', within([heap], (c) => fillAll(c, hf)));
    put('paper', (c) => strokeAll(c, [heap.filter(([, y]) => y < yCut)], sw * 1.1, false));
    // the carpet's border twisting over the top of the heap, and the light along its rim
    const band = spline([[xa - U * 0.07, Y(0.06)], [xa - U * 0.03, Y(0.17)], [xa + U * 0.04, Y(0.23)], [xa + U * 0.12, Y(0.262)], [xa + U * 0.2, Y(0.25)], [xa + U * 0.28, Y(0.25)], [xa + U * 0.35, Y(0.2)], [xa + U * 0.36, Y(0.12)]], 8, false);
    put('light', within([heap], swelled([band], (x, y, i, q) => U * 0.012 * Math.sin((Math.PI * band.indexOf(q)) / (band.length - 1)) ** 0.25, 0.3)));
    const dots = [];
    for (let i = 4; i < band.length - 4; i += 3) dots.push(loz(band[i][0], band[i][1], U * 0.005));
    put('dark', (c) => fillAll(c, dots));
    const rim = heap.filter(([x, y]) => y < Y(0.16) && x < xa + U * 0.33).map(([x, y]) => [x + U * 0.003, y + U * 0.005]).sort((a, b) => a[0] - b[0]);
    put('paper', swelled([rim], (x) => U * 0.0042 * smooth(xa + U * 0.4, xa, x), 0.3));
    // an open book on the table in front of the globe
    const bx = gx - U * 0.02;
    const by = yT + U * 0.012;
    const book = [
      orient([[bx - U * 0.09, by + U * 0.012], [bx - U * 0.005, by + U * 0.004], [bx, by - U * 0.012], [bx - U * 0.08, by - U * 0.006]]),
      orient([[bx + U * 0.085, by + U * 0.012], [bx + U * 0.005, by + U * 0.004], [bx, by - U * 0.012], [bx + U * 0.075, by - U * 0.004]]),
    ];
    put('dark', (c) => strokeAll(c, book, sw * 1.6));
    put('paper', (c) => fillAll(c, book));
    put('dark', swelled(book.flatMap((b) => [0.3, 0.55, 0.8].map((t) => [[lerp(b[0][0], b[1][0], 0.1), lerp(b[0][1], b[3][1], t)], [lerp(b[0][0], b[1][0], 0.9), lerp(b[1][1], b[2][1], t)]])), () => sw * 0.35, 0.1));
  }
}

// ---- Girl with a Pearl Earring (c. 1665) ------------------------------------------------

function pearlEarring(P, W, H, { horizon = 0.62 } = {}) {
  const put = press(P, 'indigo', 'leadtin');
  const r = rng(1665);
  const nz = noise(65);
  const U = Math.min(H, W / 1.5);
  const hz = H * horizon;
  const X = (u) => u * W;
  // the head is sized by the room above the ground, so a tall plate gets a larger one
  const V = Math.min(hz / 0.62, W / 1.1, U * 1.4);
  const g = Math.max(3.2, V * 0.0095);
  const step = Math.max(4, V * 0.014);
  const sw = Math.max(1, V * 0.0024);
  const k = V * 0.4; // chin to crown
  const hx = X(0.42);
  const hy = hz - V * 0.1; // the chin
  const F = (u, v) => [hx + u * k, hy - v * k];
  const FS = (list, n = 5) => orient(spline(list.map(([u, v]) => F(u, v)), n));
  const loc = (x, y) => [(x - hx) / k, (hy - y) / k];
  const ln = (list, n = 6) => spline(list.map(([u, v]) => F(u, v)), n, false);

  // the dark ground: its grain cut away in fine level lines, opening a little toward the
  // light up on the left, closing to nothing behind her
  put('dark', (c) => c.fillRect(-10, -10, W + 20, H + 20));
  {
    const gT = grid((x, y) => {
      const [u, v] = loc(x, y);
      const left = smooth(hx + k * 0.4, hx - k * 2.6, x) * smooth(hz, hz - V * 0.9, y);
      return clamp(0.1 + 0.22 * left + 0.03 * nz(x / (V * 0.5), y / (V * 0.5), 2));
    }, [-10, W + 10, -10, H + 10], Math.max(8, V * 0.02));
    put('paper', swelled(rows(r, [-10, W + 10, -10, H + 10], 0, g * 1.2, step, { wave: g * 0.08, freq: 5 / V }), (x, y) => g * 0.42 * gT(x, y), 0.22));
  }

  const cloth = FS([
    [0.08, 0.88], [0.25, 0.97], [0.42, 0.9], [0.55, 0.72], [0.6, 0.45], [0.6, 0.15], [0.55, -0.08], [0.47, -0.2],
    [0.4, -0.08], [0.36, 0.12], [0.37, 0.4], [0.33, 0.62],
  ], 5);
  const vLow = -(H + 20 - hy) / k;
  const jacket = FS([
    [-0.16, -0.16], [-0.4, -0.25], [-0.56, -0.4], [-0.66, -0.7], [-0.7, vLow], [0.66, vLow], [0.62, -0.6], [0.55, -0.32],
    [0.43, -0.19], [0.15, -0.13],
  ], 5);
  const neck = FS([[-0.02, 0.03], [-0.05, -0.1], [-0.11, -0.22], [0.38, -0.2], [0.3, -0.06], [0.26, 0.14]], 4);
  const face = FS([
    [0.0, 0.0], [-0.085, 0.03], [-0.125, 0.09], [-0.14, 0.125], [-0.145, 0.155], [-0.165, 0.195], [-0.205, 0.24],
    [-0.18, 0.285], [-0.168, 0.33], [-0.172, 0.37], [-0.185, 0.42], [-0.18, 0.52], [-0.14, 0.64], [0.1, 0.72], [0.34, 0.56],
    [0.335, 0.44], [0.31, 0.31], [0.26, 0.19], [0.17, 0.08], [0.07, 0.015],
  ], 5);
  const collar = FS([[-0.17, -0.15], [0.05, -0.115], [0.4, -0.15], [0.45, -0.2], [0.2, -0.205], [-0.06, -0.2], [-0.2, -0.19]], 4);
  const band = FS([
    [-0.215, 0.515], [-0.05, 0.565], [0.14, 0.585], [0.3, 0.51], [0.37, 0.4], [0.42, 0.5], [0.42, 0.66], [0.32, 0.82],
    [0.12, 0.9], [-0.08, 0.86], [-0.2, 0.74], [-0.23, 0.62],
  ], 5);
  const cap = FS([[-0.06, 0.85], [0.06, 0.94], [0.22, 0.99], [0.38, 0.94], [0.45, 0.82], [0.32, 0.84], [0.12, 0.88]], 5);
  const pearl = [F(0.315, 0.05), k * 0.056];

  // a hair of paper round the whole figure, to part it from the ground
  put('paper', (c) => strokeAll(c, [cloth, jacket, neck, face, band, cap], sw * 2.2));

  // the yellow cloth hanging behind her head in long folds
  put('light', (c) => fillAll(c, [cloth]));
  {
    const fT = (x, y) => {
      const [u, v] = loc(x, y);
      return clamp(0.05 + 0.55 * smooth(0.42, 0.62, u) + 0.3 * smooth(0.25, -0.15, v) + 0.35 * smooth(0.3, 0.8, Math.sin(u * 22 + v * 2 + 1)) * smooth(0.75, 0.5, v));
    };
    const lines = [];
    for (let i = 0; i < 15; i++) {
      const t = i / 14;
      lines.push(ln([[0.1 + t * 0.3, 0.96], [0.33 + t * 0.15, 0.82], [0.37 + t * 0.2, 0.5], [0.37 + t * 0.21, 0.15], [0.42 + t * 0.12, -0.2]], 8));
    }
    put('dark', within([cloth], swelled(lines, (x, y) => g * 0.55 * fT(x, y), 0.25)));
  }

  // the jacket, her shoulder toward us, lit along its top
  put('light', (c) => fillAll(c, [jacket]));
  {
    const jT = (x, y) => {
      const [u, v] = loc(x, y);
      return clamp(0.08 + 0.55 * smooth(-0.15, 0.6, u) + 0.2 * smooth(-0.3, -0.7, v) - 0.25 * bell(v, -0.3, 0.08) * smooth(0.2, -0.4, u));
    };
    const jb = bounds([jacket]);
    put('dark', within([jacket], swelled(rows(r, [jb[0], jb[1], jb[2], Math.min(jb[3], hz + V * 0.15)], -0.5, g * 0.85, step * 0.5, { wave: g * 0.25, freq: 8 / V }), (x, y) => g * 0.5 * jT(x, y), 0.25)));
    const seams = [
      [[-0.22, -0.28], [-0.42, -0.4], [-0.56, -0.6]],
      [[0.44, -0.26], [0.52, -0.42], [0.56, -0.66]],
    ].map((p) => lens(ln(p), sw * 1.4));
    put('dark', (c) => ribbons(c, seams));
  }

  // the neck and face: paper in the light, cut with fine lines curving round the form into
  // the shade, which takes the far cheek and the jaw and the shadow under the turban
  put('paper', (c) => fillAll(c, [neck, face]));
  {
    const sT = (x, y) => {
      const [u, v] = loc(x, y);
      let t = smooth(0.02, 0.24, u - 0.12 * (v - 0.35));
      t = Math.max(t, 0.85 * smooth(0.08, -0.1, v) * smooth(-0.2, 0.05, u)); // under the jaw
      t = Math.max(t, 0.75 * smooth(0.5, 0.58, v)); // under the band
      t = Math.max(t, 0.45 * bell(u, -0.1, 0.025) * bell(v, 0.25, 0.04)); // beside the nose
      t = Math.max(t, 0.4 * bell(u, -0.12, 0.05) * bell(v, 0.385, 0.03)); // the brow's shade
      return clamp(t * 0.68);
    };
    const hatch = [];
    for (let v0 = -0.3; v0 <= 0.75; v0 += (g * 0.62) / k) {
      const pts = [];
      for (let u = -0.25; u <= 0.45; u += 0.015) pts.push(F(u, v0 - 0.22 * (u - 0.0) ** 2 + 0.06 * u));
      hatch.push(pts);
    }
    put('dark', within([neck, face], swelled(hatch, (x, y) => g * 0.46 * sT(x, y), 0.2)));
    // eyes, nose and lips said in a few soft cuts, and no more
    put('dark', (c) => ribbons(c, [
      lens([F(-0.152, 0.37), F(-0.128, 0.384), F(-0.1, 0.376)], k * 0.017, 0.9),
      lens([F(-0.01, 0.37), F(0.04, 0.388), F(0.09, 0.374)], k * 0.021, 0.9),
      lens([F(-0.17, 0.198), F(-0.135, 0.2), F(-0.1, 0.208)], k * 0.007),
      lens([F(-0.135, 0.128), F(-0.09, 0.133), F(-0.04, 0.128)], k * 0.008),
    ]));
    // and the window caught in each eye
    put('paper', (c) => fillAll(c, [ell(...F(-0.122, 0.386), k * 0.006, k * 0.006, 8), ell(...F(0.048, 0.39), k * 0.007, k * 0.007, 8)]));
  }
  put('paper', (c) => fillAll(c, [collar]));
  put('dark', within([collar], swelled(rows(r, bounds([collar], 4), 0.25, g * 0.7, step * 0.4), (x, y) => g * 0.45 * smooth(0.05, 0.42, loc(x, y)[0]), 0.22)));

  // the blue turban: cut cleanly from the forehead, its wrappings running up and round
  {
    const bT = (x, y) => {
      const [u, v] = loc(x, y);
      return clamp(0.22 + 0.36 * smooth(-0.15, 0.4, u) + 0.18 * Math.sin((v - 0.35 * u) * 30) - 0.15 * smooth(0.7, 0.86, v) * smooth(0.2, -0.1, u));
    };
    const wraps = [];
    for (let v0 = 0.45; v0 < 1.0; v0 += (g * 0.62) / k) wraps.push(ln([[-0.26, v0 + 0.06], [-0.05, v0 + 0.06], [0.15, v0 + 0.0], [0.32, v0 - 0.12], [0.46, v0 - 0.24]], 8));
    put('paper', (c) => fillAll(c, [band]));
    put('dark', within([band], swelled(wraps, (x, y) => g * 0.5 * bT(x, y), 0.22)));
    const folds = [
      [[-0.2, 0.66], [0.0, 0.7], [0.2, 0.64], [0.36, 0.5]],
      [[-0.15, 0.78], [0.05, 0.8], [0.25, 0.74], [0.4, 0.6]],
    ].map((p) => lens(ln(p), sw * 1.6));
    put('dark', (c) => {
      ribbons(c, folds);
      strokeAll(c, [band], sw * 0.9);
    });
  }
  // the yellow cap of the turban on top
  put('light', (c) => fillAll(c, [cap]));
  put('dark', within([cap], swelled([0, 1, 2, 3, 4, 5].map((i) => ln([[-0.08, 0.84 + i * 0.03], [0.14, 0.9 + i * 0.025], [0.46, 0.8 + i * 0.03]])), (x) => g * 0.4 * smooth(hx, hx + k * 0.4, x), 0.22)));
  put('dark', (c) => strokeAll(c, [cap], sw * 0.7));

  // the pearl: grey in the shade under her ear, one spot of the window in it, and the
  // white collar's glow along its underside
  {
    const [[px, py], pr] = pearl;
    const body = ell(px, py, pr, pr * 1.08, 24);
    put('paper', (c) => strokeAll(c, [body], sw * 1.1));
    put('dark', (c) => fillAll(c, [body]));
    put('paper', within([ell(px, py, pr * 0.92, pr, 24)], swelled(rows(r, [px - pr, px + pr, py - pr * 1.1, py + pr * 1.1], 0, Math.max(2.2, g * 0.45), step * 0.2), (x, y) => g * 0.22 * clamp(0.6 - ((x - px) / pr) * 0.5 + ((y - py) / pr) * 0.3), 0.15)));
    put('paper', (c) => {
      fillAll(c, [ell(px - pr * 0.3, py - pr * 0.4, pr * 0.24, pr * 0.22, 12)]);
      ribbons(c, [lens(Array.from({ length: 9 }, (_, i) => {
        const a = Math.PI * (0.25 + i * 0.06);
        return [px + Math.cos(a) * pr * 0.75, py + Math.sin(a) * pr * 0.8];
      }), pr * 0.09)]);
    });
  }
}

// ---- The Art of Painting (c. 1666-68) ---------------------------------------------------

function artOfPainting(P, W, H, { horizon = 0.62 } = {}) {
  const put = press(P, 'ultramarine', 'peach');
  const r = rng(1667);
  const nz = noise(67);
  const U = Math.min(H, W / 1.5);
  const hz = H * horizon;
  const X = (u) => u * W;
  const Y = (v) => hz - v * U;
  const g = Math.max(3.2, U * 0.0098);
  const step = Math.max(4, U * 0.014);
  const sw = Math.max(1, U * 0.0024);

  // the studio: a back wall square to us, the window off to the left behind the curtain
  const cw = U * 0.27; // the curtain's reach at the top
  const mx0 = Math.max(X(0.19), U * 0.36); // the map
  const px = Math.max(mx0 + U * 0.6, X(0.5)); // the painter
  const mx1 = mx0 + clamp(px + U * 0.22 - mx0, U * 0.82, U * 1.05);
  const my0 = Y(0.64);
  const my1 = Y(0.22);
  const qx = mx0 + U * 0.16; // Clio
  const ex = px + U * 0.1; // his canvas
  const lx0 = mx0 + U * 0.43; // the chandelier
  const vx = px - U * 0.1;
  const vy = Y(0.36);
  const sB = 0.62;
  const R = room({ U, Y, vx, vy, xc: U * 0.04, sB });
  const yF = Y(0.03);

  // the wall: a hair of hatching by the window, deepening to the right, up toward the
  // beams, and in the soft shadows the map and Clio throw on it
  const wallT = grid((x, y) => {
    const d = x / U;
    let t = 0.08 + 0.48 * smooth(0.1, 2.4, d) ** 0.8;
    t += 0.25 * smooth(Y(0.5), Y(1.3), y);
    t += 0.12 * smooth(Y(0.2), Y(0.03), y);
    t += 0.3 * smooth(mx1 + U * 0.05, mx1, x) * smooth(mx1 - U * 0.02, mx1 + U * 0.005, x) * smooth(my0 + U * 0.02, my0 + U * 0.06, y) * smooth(my1 + U * 0.04, my1, y);
    t += 0.3 * smooth(my1 + U * 0.04, my1, y) * smooth(my1, my1 + U * 0.008, y) * smooth(mx0, mx0 + U * 0.04, x) * smooth(mx1 + U * 0.04, mx1, x);
    t += 0.04 * nz(x / (U * 0.3), y / (U * 0.3), 2);
    return clamp(t);
  }, [-10, W + 10, -10, yF + 10], Math.max(6, U * 0.014));
  // (none of it cut where the map and the curtain will cover it)
  const hidden = (x, y) => x < cw * 0.6 || (x > mx0 + g && x < mx1 - g && y > my0 + g && y < my1 - g);
  put('dark', swelled(rows(r, [-20, W + 20, -20, yF], 0, g, step * 1.5, { wave: g * 0.08, freq: 6 / U }), (x, y) => (y < yF - sw && !hidden(x, y) ? g * 0.5 * wallT(x, y) : 0), 0.25));
  put('dark', (c) => c.fillRect(-10, yF - U * 0.016, W + 20, U * 0.016));
  put('paper', (c) => c.fillRect(-10, yF - U * 0.016, W + 20, sw * 0.8));
  ceiling(put, r, { R, vx, vy, sB, Y, W, U, g, sw, hC: 1.3 });

  // the floor: the marble checker running back, almost all of it under the ground
  {
    put('dark', floorRules(r, { vx, vy, sB, yF, H, W, U, tile: U * 0.12, gap: g * 0.9, thin: g * 0.13, thick: g * 0.32 }));
  }

  // the map of the Netherlands: sea above, land below, city views down both margins, a
  // title along the top, hung on rods and folded down the middle
  {
    const sheet = rect(mx0, my0, mx1, my1);
    put('light', (c) => fillAll(c, [sheet]));
    const mw = U * 0.07;
    const top = my0 + U * 0.05;
    const ix0 = mx0 + mw + U * 0.012;
    const ix1 = mx1 - mw - U * 0.012;
    const panels = [];
    const n = 9;
    const ph = (my1 - top - U * 0.01) / n;
    for (const x0 of [mx0 + U * 0.006, mx1 - mw - U * 0.006]) {
      for (let i = 0; i < n; i++) panels.push(rect(x0, top + i * ph + U * 0.003, x0 + mw, top + (i + 1) * ph - U * 0.003));
    }
    // the coast, wandering across the map; the sea ruled in fine level lines
    const coast = table((x) => lerp(top + U * 0.1, top + U * 0.2, (x - ix0) / (ix1 - ix0)) + U * 0.035 * nz(x / (U * 0.12), 3.3, 3), ix0 - 4, ix1 + 4, 3);
    const sea = (x, y) => y < coast(x);
    put('dark', within([rect(ix0, top, ix1, my1 - U * 0.008)], swelled(rows(r, [ix0, ix1, top, my1], 0, g * 0.55, step * 0.4), (x, y) => (sea(x, y) ? g * 0.24 : 0), 0.2)));
    const shore = [];
    for (let x = ix0; x <= ix1; x += step * 0.3) shore.push([x, coast(x)]);
    // the islands off the coast
    const ri = rng(5);
    const isles = [];
    for (let i = 0; i < 6; i++) {
      const x = lerp(ix0 + U * 0.05, ix1 - U * 0.1, i / 5) + ri() * U * 0.02;
      isles.push(ell(x, coast(x) - U * (0.03 + ri() * 0.02), U * (0.018 + ri() * 0.02), U * 0.006, 10, -0.1));
    }
    put('light', (c) => fillAll(c, isles));
    // rivers and towns on the land
    const rivers = [];
    for (let i = 0; i < 4; i++) {
      const x0 = lerp(ix0 + U * 0.08, ix1 - U * 0.05, i / 3);
      const pts = [];
      for (let t = 0; t <= 1; t += 0.05) pts.push([x0 + U * 0.08 * t + U * 0.02 * nz(i * 5, t * 4, 1), lerp(my1 - U * 0.01, coast(x0) + U * 0.01, t)]);
      rivers.push(pts);
    }
    const towns = [];
    for (let i = 0; i < 26; i++) {
      const x = lerp(ix0, ix1, ri());
      const y = lerp(coast(x) + U * 0.015, my1 - U * 0.015, ri());
      towns.push(ell(x, y, sw * 0.9, sw * 0.9, 6));
    }
    put('dark', (c) => {
      strokeAll(c, [shore], sw * 0.9, false);
      strokeAll(c, isles, sw * 0.5);
      strokeAll(c, rivers, sw * 0.5, false);
      fillAll(c, towns);
      strokeAll(c, [sheet, rect(ix0, top, ix1, my1 - U * 0.008)], sw * 0.7);
    });
    // the city views: each a little skyline under a ruled sky
    put('dark', within(panels, (c) => {
      c.beginPath();
      for (let y = top + g * 0.25; y < my1; y += g * 0.5) c.rect(mx0, y - g * 0.18, mx1 - mx0, g * 0.36);
      c.fill();
    }));
    const skylines = [];
    for (const p of panels) {
      const [x0, y0] = p[0];
      const [x1, y1] = p[2];
      const xa = Math.min(x0, x1);
      const xb = Math.max(x0, x1);
      const ya = Math.min(y0, y1);
      const yb = Math.max(y0, y1);
      const pts = [[xa, yb]];
      const rs = rng(Math.round(xa + yb));
      for (let x = xa; x < xb; x += (xb - xa) / 7) {
        const h = (yb - ya) * (0.25 + rs() * 0.35) * (rs() < 0.15 ? 1.6 : 1);
        pts.push([x, yb - h], [x + (xb - xa) / 7, yb - h]);
      }
      pts.push([xb, yb]);
      skylines.push(orient(pts));
    }
    put('dark', (c) => {
      fillAll(c, skylines);
      strokeAll(c, panels, sw * 0.5);
    });
    // the title: a band of lettering along the top
    const letters = [];
    for (let x = mx0 + U * 0.12; x < mx1 - U * 0.12; x += U * 0.018) {
      if (Math.abs(x - (mx0 + mx1) / 2) < U * 0.02) continue;
      letters.push(rect(x, my0 + U * 0.018, x + U * 0.009, my0 + U * 0.034));
    }
    put('dark', (c) => fillAll(c, letters));
    // the old paper toned with age away from the window, the light falling on its left
    put('dark', within([rect(ix0, top, ix1, my1)], swelled(rows(r, [Math.max(ix0, mx0 + U * 0.24), ix1, top, my1], -0.4, g * 0.7, step * 0.4), (x, y) => (sea(x, y) ? 0 : g * 0.3 * smooth(mx0 + U * 0.25, mx1, x)), 0.22)));
    put('paper', within([sheet], swelled(rows(r, [mx0, Math.min(mx1, mx0 + U * 0.36), my0, my1], 0.9, g * 0.8, step * 0.7), (x, y) => g * 0.36 * smooth(mx0 + U * 0.35, mx0, x) * (0.7 + 0.3 * nz(x / (U * 0.1), y / (U * 0.1), 1)), 0.25)));
    const cx = (mx0 + mx1) / 2;
    put('dark', (c) => strokeAll(c, [[[cx + sw, my0], [cx + sw, my1]], [[mx0, lerp(my0, my1, 0.5)], [mx1, lerp(my0, my1, 0.5) + U * 0.004]]], sw * 0.9, false));
    put('paper', (c) => strokeAll(c, [[[cx - sw * 0.5, my0], [cx - sw * 0.5, my1]]], sw * 0.9, false));
    // the rods
    const rods = [rect(mx0 - U * 0.012, my0 - U * 0.012, mx1 + U * 0.012, my0 + U * 0.004), rect(mx0 - U * 0.014, my1 - U * 0.004, mx1 + U * 0.014, my1 + U * 0.012)];
    const knobs = [[mx0 - U * 0.02, my0 - U * 0.004], [mx1 + U * 0.02, my0 - U * 0.004], [mx0 - U * 0.022, my1 + U * 0.004], [mx1 + U * 0.022, my1 + U * 0.004]].map(([x, y]) => ell(x, y, U * 0.011, U * 0.011, 12));
    put('dark', (c) => fillAll(c, [...rods, ...knobs]));
    put('light', (c) => strokeAll(c, [[[mx0 - U * 0.01, my0 - U * 0.007], [mx1 + U * 0.01, my0 - U * 0.007]], [[mx0 - U * 0.012, my1 + U * 0.001], [mx1 + U * 0.012, my1 + U * 0.001]]], sw * 0.9, false));
  }

  // on a wide plate, a door standing open on the right into a further room, its own
  // window bright on the left and its floor checkered like ours
  {
    const dw = U * 0.2;
    const dx0 = X(0.84) - dw / 2;
    const dTop = Y(0.5);
    if (dx0 > ex + U * 0.32 && dx0 + dw < W - U * 0.04) {
      const dx1 = dx0 + dw;
      const open = rect(dx0, dTop, dx1, yF);
      put('paper', (c) => fillAll(c, [open]));
      // the room beyond: its back wall lit, a window in its left wall, a checkered floor
      const by = lerp(dTop, yF, 0.78); // where its floor meets its wall
      const fw = U * 0.008;
      put('dark', within([open], swelled(rows(r, [dx0, dx1, dTop, by], 0, g * 0.8, step * 0.4), (x, y) => g * 0.4 * (0.15 + 0.5 * smooth(dx0, dx1, x)), 0.2)));
      const win = orient([[dx0, dTop + U * 0.05], [dx0 + dw * 0.22, dTop + U * 0.08], [dx0 + dw * 0.22, by - U * 0.1], [dx0, by - U * 0.08]]);
      put('paper', (c) => fillAll(c, [win]));
      put('dark', (c) => strokeAll(c, [win, [[dx0 + dw * 0.11, dTop + U * 0.065], [dx0 + dw * 0.11, by - U * 0.09]]], sw * 0.8));
      const ft = [];
      const n = 6;
      for (let j = 0; j < 4; j++) {
        for (let i = -1; i < n + 1; i++) {
          if ((i + j) % 2) continue;
          const y0 = lerp(by, yF, (j / 4) ** 1.3);
          const y1 = lerp(by, yF, ((j + 1) / 4) ** 1.3);
          const k0 = 1 + j * 0.25;
          const k1 = 1 + (j + 1) * 0.25;
          const cx = (dx0 + dx1) / 2;
          const w = dw / n;
          ft.push(orient([[cx + (i * w - dw / 2) * k0, y0], [cx + ((i + 1) * w - dw / 2) * k0, y0], [cx + ((i + 1) * w - dw / 2) * k1, y1], [cx + (i * w - dw / 2) * k1, y1]]));
        }
      }
      put('dark', within([rect(dx0, by, dx1, yF)], (c) => fillAll(c, ft)));
      put('light', within([open], swelled(rows(r, [dx0, dx1, dTop, by], 0.9, g * 1.4, step * 0.4), (x, y) => g * 0.3 * smooth(dx0 + dw * 0.8, dx0 + dw * 0.2, x) * smooth(dTop, by, y), 0.25)));
      // the frame, and the door leaf swung back against our wall
      const frame = [rect(dx0 - fw * 2, dTop - fw * 2, dx0, yF), rect(dx1, dTop - fw * 2, dx1 + fw * 2, yF), rect(dx0 - fw * 2, dTop - fw * 2, dx1 + fw * 2, dTop)];
      const leaf = orient([[dx1 + fw * 2, dTop - fw], [dx1 + fw * 2 + dw * 0.45, dTop - U * 0.035], [dx1 + fw * 2 + dw * 0.45, yF + U * 0.03], [dx1 + fw * 2, yF]]);
      put('paper', (c) => strokeAll(c, [leaf], sw * 2));
      put('dark', (c) => fillAll(c, [...frame, leaf]));
      const [lx, ly] = [dx1 + fw * 2, dTop];
      const pan = (t0, t1, v0, v1) => {
        const P = (t, v) => [lx + dw * 0.45 * t, lerp(ly - fw + (-U * 0.035 + fw) * t, yF + U * 0.03 * t, v)];
        return orient([P(t0, v0), P(t1, v0), P(t1, v1), P(t0, v1)]);
      };
      put('paper', (c) => strokeAll(c, [pan(0.2, 0.8, 0.08, 0.45), pan(0.2, 0.8, 0.55, 0.92)], sw * 0.8));
      put('light', (c) => fillAll(c, [ell(lx + dw * 0.4, lerp(ly, yF, 0.5), U * 0.006, U * 0.008, 8)]));
    }
  }

  // the brass chandelier hanging in front of the map, its eagle on top
  {
    const cy = Y(0.41);
    const S = (a, b) => [lx0 + a * U, cy - b * U];
    const stem = rect(lx0 - U * 0.004, -10, lx0 + U * 0.004, cy - U * 0.05);
    const body = [ell(...S(0, 0.0), U * 0.024, U * 0.028, 18), ell(...S(0, 0.045), U * 0.012, U * 0.014, 12), ell(...S(0, -0.04), U * 0.01, U * 0.012, 10)];
    const eagle = orient([S(-0.035, 0.085), S(-0.012, 0.07), S(-0.008, 0.09), S(0, 0.075), S(0.008, 0.09), S(0.012, 0.07), S(0.035, 0.085), S(0.02, 0.06), S(0.008, 0.05), S(-0.008, 0.05), S(-0.02, 0.06)]);
    const arms = [];
    const cups = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.3;
      const ox = Math.cos(a) * U * 0.12;
      const oy = Math.sin(a) * U * 0.022;
      const tip = [lx0 + ox, cy - U * 0.035 + oy];
      arms.push(spline([S(0, -0.005), [lx0 + ox * 0.35, cy + U * 0.012 + oy * 0.4], [lx0 + ox * 0.8, cy + U * 0.006 + oy], tip], 6, false));
      cups.push(Math.sin(a) > -0.2 ? 1 : 0);
      cups[i] = [tip, Math.sin(a)];
    }
    const front = (s) => s > -0.2;
    const cupShapes = (sel) => cups.filter(([, s]) => sel(s)).map(([[x, y]]) => orient([[x - U * 0.012, y - U * 0.004], [x + U * 0.012, y - U * 0.004], [x + U * 0.006, y + U * 0.01], [x - U * 0.006, y + U * 0.01]]));
    const backArms = arms.filter((_, i) => !front(cups[i][1]));
    const frontArms = arms.filter((_, i) => front(cups[i][1]));
    put('paper', (c) => strokeAll(c, [...backArms, ...frontArms], sw * 3.2, false));
    put('light', (c) => strokeAll(c, backArms, sw * 1.6, false));
    put('light', (c) => fillAll(c, cupShapes((s) => !front(s))));
    put('dark', (c) => fillAll(c, [stem]));
    put('paper', (c) => strokeAll(c, [...body, eagle], sw * 2));
    put('light', (c) => fillAll(c, [...body, eagle]));
    put('dark', within(body, swelled(rows(r, [lx0 - U * 0.03, lx0 + U * 0.03, cy - U * 0.07, cy + U * 0.06], 1.3, g * 0.55, step * 0.3), (x) => g * 0.4 * smooth(lx0 - U * 0.01, lx0 + U * 0.02, x), 0.2)));
    put('dark', (c) => strokeAll(c, [...body, eagle], sw * 0.6));
    put('light', (c) => strokeAll(c, frontArms, sw * 1.8, false));
    put('light', (c) => fillAll(c, cupShapes(front)));
    put('dark', (c) => strokeAll(c, cupShapes(front), sw * 0.5));
    put('paper', (c) => fillAll(c, [ell(lx0 - U * 0.009, cy - U * 0.01, U * 0.005, U * 0.008, 8)]));
  }

  // Clio: by the window in her blue drape, a laurel wreath on her bowed head, the trumpet
  // raised in one hand and the great book held to her in the other
  {
    const Q = (a, b) => [qx + a * U, Y(b)];
    const QS = (list, n = 5) => orient(spline(list.map(([a, b]) => Q(a, b)), n));
    const skirt = QS([[-0.115, -0.08], [-0.1, 0.05], [-0.075, 0.16], [-0.055, 0.25], [0.055, 0.25], [0.09, 0.15], [0.12, 0.04], [0.14, -0.08]]);
    const drape = QS([
      [-0.058, 0.245], [-0.062, 0.31], [-0.052, 0.36], [-0.025, 0.383], [0.02, 0.385], [0.058, 0.37], [0.08, 0.33], [0.095, 0.26],
      [0.112, 0.17], [0.13, 0.08], [0.09, 0.12], [0.05, 0.2], [0.0, 0.23],
    ]);
    // her head, bowed toward the window, in its own frame (a forward, b up, chin at 0)
    const tilt = 0.5;
    const hs = U * 0.07;
    const [hx, hy] = Q(-0.018, 0.4);
    const Hd = (a, b) => [hx - a * hs * Math.cos(tilt) - b * hs * Math.sin(tilt), hy + a * hs * Math.sin(tilt) - b * hs * Math.cos(tilt)];
    const HS = (list, n = 4) => orient(spline(list.map(([a, b]) => Hd(a, b)), n));
    const face = HS([[0.05, 1.0], [0.36, 0.88], [0.42, 0.72], [0.43, 0.6], [0.4, 0.55], [0.47, 0.42], [0.4, 0.36], [0.4, 0.29], [0.36, 0.24], [0.37, 0.17], [0.3, 0.06], [0.2, 0.0], [0.0, 0.08], [-0.15, 0.25], [-0.42, 0.45], [-0.42, 0.75], [-0.25, 0.95]]);
    const hair = HS([[0.3, 0.9], [0.0, 1.02], [-0.32, 0.95], [-0.5, 0.7], [-0.52, 0.45], [-0.4, 0.3], [-0.2, 0.35], [-0.05, 0.55], [0.15, 0.75]]);
    const neck = HS([[0.2, 0.05], [0.12, -0.4], [-0.25, -0.4], [-0.18, 0.15]], 3);
    const leaves = [];
    for (let i = 0; i < 11; i++) {
      const t = i / 10;
      const a = lerp(0.42, -0.4, t);
      const b = 0.8 + 0.22 * Math.sin(Math.PI * t);
      const [x, y] = Hd(a, b);
      const ang = -tilt - Math.PI * (0.15 + 0.7 * t) + (i % 2 ? 0.5 : -0.5);
      const l = hs * 0.2;
      leaves.push(orient([[x, y], [x + Math.cos(ang) * l * 0.5 - Math.sin(ang) * l * 0.18, y + Math.sin(ang) * l * 0.5 + Math.cos(ang) * l * 0.18], [x + Math.cos(ang) * l, y + Math.sin(ang) * l], [x + Math.cos(ang) * l * 0.5 + Math.sin(ang) * l * 0.18, y + Math.sin(ang) * l * 0.5 - Math.cos(ang) * l * 0.18]]));
    }
    const book = QS([[0.012, 0.335], [0.09, 0.345], [0.1, 0.245], [0.022, 0.232]], 1);
    const hand = QS([[-0.075, 0.282], [-0.055, 0.3], [-0.04, 0.29], [-0.05, 0.27], [-0.07, 0.266]], 3);
    // the trumpet: a long brass tube raised from her hand, its bell up beside her head
    const t0 = Q(-0.058, 0.28);
    const t1 = Q(-0.2, 0.5);
    const dx = t1[0] - t0[0];
    const dy = t1[1] - t0[1];
    const l = Math.hypot(dx, dy);
    const ux = dx / l;
    const uy = dy / l;
    const tw = (w, t) => [t0[0] + dx * t - uy * w, t0[1] + dy * t + ux * w];
    const tube = orient([tw(-U * 0.004, -0.08), tw(-U * 0.005, 0.85), tw(-U * 0.022, 1.0), tw(U * 0.022, 1.0), tw(U * 0.005, 0.85), tw(U * 0.004, -0.08)]);
    const flare = ell(...tw(0, 1.0), U * 0.008, U * 0.023, 12, Math.atan2(uy, ux));
    put('paper', (c) => strokeAll(c, [skirt, drape, face, hair, tube, book], sw * 2.2));
    // the skirt: the light block, its folds falling in long dark lines
    put('light', (c) => fillAll(c, [skirt]));
    const sk = [];
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      sk.push(spline([Q(lerp(-0.05, 0.05, t), 0.24), Q(lerp(-0.08, 0.1, t), 0.12), Q(lerp(-0.11, 0.14, t), -0.08)], 6, false));
    }
    put('dark', within([skirt], swelled(sk, (x, y) => U * 0.006 * (0.4 + 0.6 * smooth(qx - U * 0.05, qx + U * 0.12, x)) * smooth(Y(0.25), Y(0.15), y), 0.3)));
    put('dark', within([skirt], swelled(rows(r, bounds([skirt], 4), 1.2, g * 0.8, step * 0.7), (x) => g * 0.45 * smooth(qx, qx + U * 0.14, x), 0.25)));
    // the blue drape: the dark block hatched, light on her shoulder, deep down her back
    put('paper', (c) => fillAll(c, [drape]));
    const dT = (x, y) => clamp(0.2 + 0.65 * smooth(qx - U * 0.04, qx + U * 0.11, x) + 0.12 * Math.sin(((x - qx) / U) * 60 + ((y - hz) / U) * 10) - 0.25 * bell(x, qx - U * 0.02, U * 0.03) * bell(y, Y(0.36), U * 0.03));
    put('dark', within([drape], swelled(rows(r, bounds([drape], 4), 0.95, g * 0.7, step * 0.6, { wave: g * 0.5, freq: 14 / U }), (x, y) => g * 0.55 * dT(x, y), 0.22)));
    put('dark', (c) => ribbons(c, [lens(spline([Q(0.06, 0.36), Q(0.085, 0.25), Q(0.11, 0.12)], 6, false), sw * 1.4), lens(spline([Q(-0.04, 0.37), Q(-0.05, 0.3), Q(-0.045, 0.25)], 6, false), sw * 1.0)]));
    // the book
    put('light', (c) => fillAll(c, [book]));
    put('dark', (c) => {
      strokeAll(c, [book], sw * 0.8);
      ribbons(c, [lens([Q(0.02, 0.33), Q(0.016, 0.285), Q(0.026, 0.238)], sw * 1.2)]);
    });
    put('dark', within([book], swelled(rows(r, bounds([book], 2), 1.62, g * 0.5, step * 0.3), (x) => g * 0.3 * smooth(qx + U * 0.04, qx + U * 0.1, x), 0.2)));
    // head and neck: lit from the window, the far side shaded
    put('paper', (c) => fillAll(c, [neck, face]));
    put('dark', within([face, neck], swelled(rows(r, bounds([face, neck], 4), 1.2, g * 0.55, step * 0.3), (x, y) => {
      const a = ((hx - x) * Math.cos(tilt) + (y - hy) * Math.sin(tilt)) / hs;
      return g * 0.42 * smooth(0.12, -0.15, a);
    }, 0.2)));
    put('dark', (c) => {
      fillAll(c, [hair]);
      strokeAll(c, [face.slice(0, Math.round(face.length * 0.7))], sw * 0.5, false);
      ribbons(c, [lens([Hd(0.24, 0.53), Hd(0.31, 0.5), Hd(0.37, 0.505)], sw * 0.7)]);
    });
    put('light', (c) => fillAll(c, leaves));
    put('dark', (c) => strokeAll(c, leaves, sw * 0.4));
    // the trumpet, and her hand round it
    put('light', (c) => fillAll(c, [tube, flare]));
    put('dark', (c) => {
      strokeAll(c, [tube], sw * 0.6);
      fillAll(c, [ell(...tw(0, 1.0), U * 0.005, U * 0.016, 10, Math.atan2(uy, ux))]);
    });
    put('paper', (c) => ribbons(c, [[[...tw(-U * 0.002, 0.0), 0], [...tw(-U * 0.002, 0.5), sw * 0.6], [...tw(-U * 0.002, 0.85), 0]]]));
    put('paper', (c) => fillAll(c, [hand]));
    put('dark', (c) => strokeAll(c, [hand], sw * 0.5));
  }

  // the canvas on its easel, the laurel wreath just begun on it in blue
  {
    const top = Y(0.42);
    const cv = orient([[ex, top], [ex + U * 0.19, top + U * 0.012], [ex + U * 0.19, Y(0.13)], [ex, Y(0.115)]]);
    const legs = [
      [[ex + U * 0.02, Y(0.47)], [ex - U * 0.005, Y(-0.1)]],
      [[ex + U * 0.17, Y(0.47)], [ex + U * 0.2, Y(-0.1)]],
      [[ex + U * 0.09, Y(0.46)], [ex + U * 0.12, Y(-0.1)]],
    ];
    put('dark', (c) => strokeAll(c, legs, sw * 2.4, false));
    put('paper', (c) => strokeAll(c, [cv], sw * 2.6));
    put('light', (c) => fillAll(c, [cv]));
    put('paper', within([cv], swelled(rows(r, bounds([cv]), 0.02, g * 0.7, step * 0.4), (x) => g * 0.36 * smooth(ex + U * 0.15, ex, x), 0.22)));
    put('dark', (c) => {
      strokeAll(c, [cv], sw * 0.9);
      c.fillRect(ex - U * 0.01, Y(0.125), U * 0.21, U * 0.012);
      const wl = [];
      for (let i = 0; i < 9; i++) {
        const a = Math.PI * (1.05 + i * 0.09);
        const x = ex + U * 0.085 + Math.cos(a) * U * 0.055;
        const y = Y(0.36) + Math.sin(a) * U * 0.03;
        wl.push(ell(x, y, U * 0.008, U * 0.0035, 8, a + Math.PI / 2 + (i % 2 ? 0.6 : -0.6)));
      }
      fillAll(c, wl);
    });
  }

  // the painter, seen from behind on his stool: slashed doublet, beret, a maulstick
  {
    const T = (a, b) => [px + a * U, Y(b)];
    const TS = (list, n = 5) => orient(spline(list.map(([a, b]) => T(a, b)), n));
    const stool = [TS([[-0.075, 0.125], [0.075, 0.125], [0.075, 0.105], [-0.075, 0.105]], 1), ...[-0.015, 0.02].map((a) => TS([[a - 0.007, 0.11], [a + 0.007, 0.11], [a * 1.5 + 0.006, -0.06], [a * 1.5 - 0.006, -0.06]], 1))];
    const legs = [TS([[-0.062, 0.115], [-0.032, 0.115], [-0.036, 0.06], [-0.046, 0.0], [-0.05, -0.04], [-0.068, -0.04], [-0.066, 0.02], [-0.07, 0.07]], 3), TS([[0.034, 0.115], [0.066, 0.115], [0.07, 0.07], [0.082, 0.02], [0.088, -0.04], [0.07, -0.04], [0.062, 0.02], [0.044, 0.06]], 3)];
    const shoes = [TS([[-0.072, -0.03], [-0.045, -0.03], [-0.042, -0.06], [-0.075, -0.06]], 1), TS([[0.066, -0.03], [0.092, -0.03], [0.095, -0.06], [0.064, -0.06]], 1)];
    const breeches = TS([[-0.085, 0.2], [-0.095, 0.15], [-0.075, 0.11], [0.0, 0.1], [0.08, 0.11], [0.095, 0.15], [0.085, 0.2], [0.0, 0.21]]);
    const doublet = TS([[-0.06, 0.2], [-0.072, 0.26], [-0.08, 0.31], [-0.06, 0.34], [-0.02, 0.352], [0.03, 0.352], [0.07, 0.338], [0.085, 0.31], [0.075, 0.25], [0.06, 0.2], [0.0, 0.19]]);
    const arm = TS([[0.06, 0.335], [0.095, 0.3], [0.125, 0.27], [0.135, 0.3], [0.128, 0.33], [0.115, 0.335], [0.105, 0.31], [0.085, 0.33]]);
    const hand = TS([[0.122, 0.328], [0.135, 0.338], [0.142, 0.33], [0.132, 0.318]], 3);
    const hair = TS([[-0.035, 0.345], [-0.04, 0.38], [-0.025, 0.4], [0.02, 0.403], [0.04, 0.385], [0.04, 0.35], [0.0, 0.34]]);
    const beret = TS([[-0.07, 0.392], [-0.03, 0.418], [0.03, 0.428], [0.08, 0.41], [0.07, 0.395], [0.02, 0.39], [-0.03, 0.385]]);
    const collar = TS([[-0.04, 0.345], [0.0, 0.352], [0.045, 0.345], [0.04, 0.335], [0.0, 0.34], [-0.035, 0.335]], 3);
    const all = [...stool, ...legs, breeches, doublet, arm, hair, beret];
    put('paper', (c) => strokeAll(c, all, sw * 2.4));
    put('dark', (c) => fillAll(c, stool));
    // his stockings: the light block, shaded on the far side
    put('light', (c) => fillAll(c, legs));
    put('dark', within(legs, swelled(rows(r, bounds(legs, 2), 0, g * 0.6, step * 0.3), (x) => g * 0.4 * smooth(px - U * 0.02, px + U * 0.09, x) * 0.8 + g * 0.08, 0.2)));
    put('dark', (c) => fillAll(c, [breeches, doublet, arm, hair, beret, ...shoes]));
    // the slashes of the doublet, cut to paper, curving round his back
    const slashes = [];
    for (let a = -0.07; a <= 0.075; a += 0.0115) {
      slashes.push(spline([T(a * 0.9, 0.205), T(a * 1.08, 0.27), T(a * 0.92, 0.338)], 6, false));
    }
    for (let k = 0; k < 4; k++) slashes.push(spline([T(0.07 + k * 0.016, 0.33 - k * 0.016), T(0.075 + k * 0.016, 0.31 - k * 0.016)], 2, false));
    put('paper', within([doublet, arm], swelled(slashes, (x, y, i, q) => U * 0.0028 * (0.4 + 0.6 * smooth(px + U * 0.08, px - U * 0.06, x)) * Math.sin(Math.PI * (slashes[i].indexOf(q) / (slashes[i].length - 1))) ** 0.5, 0.3)));
    // the puff of his breeches: a few lit pleats
    const pleats = [];
    for (let a = -0.07; a <= 0.07; a += 0.028) pleats.push(spline([T(a * 1.05, 0.195), T(a * 1.25, 0.155), T(a * 1.0, 0.112)], 6, false));
    put('paper', within([breeches], swelled(pleats, (x) => U * 0.003 * smooth(px + U * 0.09, px - U * 0.09, x), 0.3)));
    put('paper', (c) => fillAll(c, [collar, hand]));
    put('light', (c) => ribbons(c, [lens(spline([T(-0.06, 0.398), T(-0.02, 0.416), T(0.03, 0.423)], 5, false), sw * 0.9)]));
    // the maulstick resting on the canvas, and the brush
    put('dark', (c) => strokeAll(c, [[T(0.165, 0.39), T(-0.02, 0.26)], [T(0.135, 0.33), T(0.16, 0.345)]], sw * 0.8, false));
  }

  // the tapestry curtain drawn aside in front: dark, gathered into its tie-back in a few
  // broad folds, each lit on one flank; its woven flowers in the light ink swell where the
  // light falls and are lost in the hollows
  {
    const ty = Y(0.22);
    const edge = spline([[cw, -20], [cw * 0.97, Y(0.5)], [cw * 0.64, ty], [cw * 0.78, Y(0.05)], [cw * 1.02, H + 20]], 10, false);
    const curtain = orient([[-20, -20], ...edge, [-20, H + 20]]);
    const edgeX = table((yy) => {
      for (let i = 1; i < edge.length; i++) {
        const [x0, y0] = edge[i - 1];
        const [x1, y1] = edge[i];
        if (yy >= y0 && yy <= y1) return lerp(x0, x1, (yy - y0) / (y1 - y0 || 1));
      }
      return edge[edge.length - 1][0];
    }, -20, H + 20, 4);
    const nF = 3.6;
    const fold = (x, y) => {
      const f = x / Math.max(edgeX(y), 1);
      return f * nF + 0.12 * nz(f * 3, y / (U * 0.3), 1) + 0.25;
    };
    const lit = (x, y) => {
      const p = fold(x, y) - Math.floor(fold(x, y));
      return smooth(0.0, 0.4, p) * smooth(1.0, 0.55, p) * (0.6 + 0.4 * smooth(-U * 0.05, cw, x)) * (0.75 + 0.25 * bell(y, ty, U * 0.25));
    };
    const yCut = Math.min(H + 10, hz + U * 0.15);
    const rg = grid(lit, [-20, cw * 1.1, -20, yCut + 10], Math.max(4, U * 0.006));
    put('paper', (c) => strokeAll(c, [curtain], sw * 2.4));
    put('dark', (c) => fillAll(c, [curtain]));
    const vlines = [];
    for (let f = -0.05; f < 1.05; f += (g * 0.85) / cw) {
      const pts = [];
      for (let y = -20; y < yCut; y += step * 0.8) pts.push([f * edgeX(y), y]);
      vlines.push(pts);
    }
    put('light', within([curtain], swelled(vlines, (x, y) => g * 0.34 * rg(x, y), 0.25)));
    const flowers = [];
    const sp = U * 0.05;
    for (let j = 0, y = -sp * 0.5; y < yCut; j++, y += sp * 0.8) {
      for (let f = ((j % 2) * 0.5 * sp) / cw; f < 1.05; f += sp / cw) {
        const x = f * edgeX(y);
        const s = U * 0.012 * rg(x, y);
        if (s < U * 0.002) continue;
        for (let a = 0; a < 4; a++) {
          const an = (a * TAU) / 4 + Math.PI / 4;
          flowers.push(ell(x + Math.cos(an) * s * 0.8, y + Math.sin(an) * s * 0.8, s * 0.62, s * 0.36, 8, an));
        }
      }
    }
    put('dark', within([curtain], (c) => fillAll(c, flowers.map((q) => q.map(([x, y]) => [x + sw * 0.4, y + sw * 0.4])))));
    put('light', within([curtain], (c) => fillAll(c, flowers)));
    // a fringe of light along the drawn edge, and the tie-back cord
    put('paper', swelled([edge.map(([x, y]) => [x - U * 0.004, y])], (x, y) => (y < yCut ? U * 0.0035 : 0), 0.3));
    const tie = orient(spline([[-10, ty - U * 0.012], [cw * 0.35, ty - U * 0.02], [cw * 0.66, ty - U * 0.006], [cw * 0.66, ty + U * 0.016], [cw * 0.35, ty + U * 0.01], [-10, ty + U * 0.014]], 4));
    put('light', within([curtain], (c) => fillAll(c, [tie])));
    put('dark', within([curtain], (c) => strokeAll(c, [tie], sw * 0.7)));
  }
}

// ---- the room -----------------------------------------------------------------------------

export const VERMEER_B = {
  'the-astronomer': {
    title: 'The Astronomer',
    artist: 'Johannes Vermeer',
    year: '1668',
    note: 'A scholar in a loose gown leans from his table toward a celestial globe, one hand spread on the heavens, in the light from a leaded window.',
    inks: [
      ['violet', '#70588E'],
      ['ochre', '#C28E60'],
    ],
    draw: astronomer,
  },
  'girl-with-a-pearl-earring': {
    title: 'Girl with a Pearl Earring',
    artist: 'Johannes Vermeer',
    year: 'c. 1665',
    note: 'A girl in a blue and yellow turban turns over her shoulder toward us out of a dark ground, a large pearl catching the light at her ear.',
    inks: [
      ['indigo', '#223262'],
      ['leadtin', '#FEDC5E'],
    ],
    draw: pearlEarring,
  },
  'the-art-of-painting': {
    title: 'The Art of Painting',
    artist: 'Johannes Vermeer',
    year: 'c. 1666–68',
    note: 'A painter, seen from behind at his easel, paints a model posed as Clio, the muse of history, in blue with a trumpet and a book, under a great map of the Netherlands and a brass chandelier, a tapestry curtain drawn aside.',
    inks: [
      ['ultramarine', '#2E6CB2'],
      ['peach', '#FEB298'],
    ],
    draw: artOfPainting,
  },
};
