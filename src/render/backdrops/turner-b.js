// Room V backdrops (B): woodcut homages to paintings by J. M. W. Turner (1775-1851), all in
// the public domain.  See vangogh.js for the conventions.
//
// Turner painted air: light, spray, steam and smoke, wound into vortices round a point of
// glare.  A woodcut has no glazes, so these plates translate him into cut lines that sweep
// with the wind (round the sun, round the eye of the storm, down the slant of the rain),
// swelling to darken and thinning to a hair where the light burns through, with the few
// hard things (a tug, a paddle steamer, a locomotive) set against it as dark blocks.
// Every spot of the print is paper, the dark block, or the light block printed over it;
// put() makes a shape print as one of the three whatever was there before, so a picture
// is laid back to front like paint.
//
// Three pictures: the old warship towed to the breakers at sunset (a dusk violet and an
// apricot), the steamboat lost in the snow storm (a sea umber and a pale spray green), and
// the train crossing the Maidenhead bridge in the rain (a rain slate and a pale gold).
// The dark block prints first, the light one over it.  Nothing is red, nothing near the
// key black.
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
// put.both() lays a flat of both inks, light over dark; put.cut() then cuts the light
// block only, so the dark shows through; put.over() prints light without cutting the dark
// under it; put.plain() inks dark without cutting the light (where there is none).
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

// A tapering stroke (mast, funnel, spar) added to the current path: w0 wide at its first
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

// A lens of cloud, spray or steam along a curve: n points from x0 to x1 on y = f(x),
// half-width w at the middle, pointed at both ends.
function streak(f, x0, x1, w, n = 12, pow = 0.7) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = lerp(x0, x1, t);
    out.push([x, f(x), w * Math.sin(Math.PI * t) ** pow]);
  }
  return out;
}

// A billow of smoke or steam: lumpy lobes along a path [[x, y, radius], ...].
function billow(r, path, lump = 0.35) {
  const out = [];
  for (const [x, y, rad] of path) {
    const n = 14;
    const pts = [];
    const ph = r() * TAU;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const k = 1 + lump * 0.5 * Math.sin(a * 3 + ph) + lump * 0.25 * Math.sin(a * 5 - ph);
      pts.push([x + Math.cos(a) * rad * k, y + Math.sin(a) * rad * k * 0.85]);
    }
    out.push(orient(pts));
  }
  return out;
}

// ---- The Fighting Temeraire (1839) ---------------------------------------------------------

function fightingTemeraire(P, W, H, { horizon = 0.62 } = {}) {
  const put = press(P, 'dusk', 'apricot');
  const r = rng(1839);
  const nz = noise(39);
  const U = Math.min(H, W / 1.5);
  const hz = H * horizon;
  const X = (u) => u * W;
  const Y = (v) => hz - v * U;
  const g = Math.max(3.4, U * 0.0105);
  const step = Math.max(4, U * 0.016);
  const sw = Math.max(1, U * 0.0024);
  const yR = Y(0.2); // the river's far edge
  const sx = X(0.8);
  const sr = U * 0.032;
  const sy = yR - sr * 0.4; // the sun, sinking into the haze on the horizon
  const mx = X(0.075);
  const my = Math.max(Y(0.5), hz * 0.14);
  const mr = U * 0.024;
  const shx = Math.max(X(0.24), U * 0.33); // the warship, and the tug in front of her bow
  const shy = Y(0.1);
  const tx = shx + U * 0.37;
  const ty = Y(0.045);

  // the sky: ruled in bowls that cradle the low sun, so every line leans toward it, and
  // flatten out away from it.  Paper glare round the sun and apricot spreading from it;
  // over the left, where the moon is up, a cool dusk of paper and violet; darker overhead.
  const B = table((x) => U * 0.17 * (1 - Math.exp(-(((x - sx) / (U * 0.75)) ** 2))), -40, W + 40, 4);
  const bowled = (list) => list.map((pts) => pts.map(([x, y]) => [x, y - B(x)]));
  const dSun = (x, y) => Math.hypot((x - sx) / 1.9, (y - sy) * 1.15) / U;
  const cool = (x) => smooth(sx - U * 0.45, sx - U * 1.05, x);
  const box = [-30, W + 30, -20, yR + 10];
  const gd = Math.max(6, U * 0.014);
  const D = grid((x, y) => {
    const up = clamp((yR - y) / (U * 0.75));
    const ds = dSun(x, y);
    const moon = smooth(U * 0.13, U * 0.03, Math.hypot(x - mx, (y - my) * 1.2));
    const n = nz(x / (U * 0.35), y / (U * 0.07), 3);
    const d = lerp(0.06 + 0.8 * up ** 1.5, 0.3 + 0.35 * up, cool(x)) + 0.22 * n;
    return clamp(d * smooth(0.06, 0.2, ds) * (1 - 0.55 * smooth(0.4, 0.1, ds)) + 0.45 * moon);
  }, box, gd);
  const Pp = grid((x, y) => {
    const up = clamp((yR - y) / (U * 0.75));
    const ds = dSun(x, y);
    const n = nz(x / (U * 0.35), y / (U * 0.07), 3);
    const moon = smooth(U * 0.13, U * 0.03, Math.hypot(x - mx, (y - my) * 1.2));
    return clamp(Math.max(smooth(0.2, 0.04, ds), cool(x) * (1.05 - 0.55 * up) * (1 - 0.85 * moon), smooth(0.45, 0.2, ds) * 0.5 * (0.7 + 0.5 * n)));
  }, box, gd);
  put.both((c) => c.fillRect(-10, -10, W + 20, yR + 10));
  {
    const rbox = [-30, W + 30, -20, yR + U * 0.18];
    const opt = { wave: g * 0.2, freq: 5 / U };
    const paperRows = bowled(rows(r, rbox, 0, g, step, opt));
    const darkRows = bowled(rows(r, rbox, 0, g, step, opt));
    const sky = (y) => y < yR - sw;
    put('paper', swelled(paperRows, (x, y) => (sky(y) ? g * 0.6 * Pp(x, y) : 0), 0.3));
    put('dark', swelled(darkRows, (x, y) => (sky(y) ? g * 0.56 * D(x, y) : 0), 0.3));
  }
  // banks of cloud lying along the bowls, dark, their undersides caught by the sun
  {
    const rc = rng(7);
    const banks = [];
    const rims = [];
    for (let i = 0; i < 30; i++) {
      const right = i < 20;
      const cx = right ? sx + (rc() - 0.5) * U * 1.2 : X(rc() * 0.62);
      const cy = lerp(yR - U * 0.035, Math.max(-U * 0.05, yR - U * 0.62), rc() ** 1.2);
      const l = U * (0.07 + rc() * 0.3) * (right ? 1 : 0.8);
      const w = U * (0.003 + rc() * 0.008);
      if (dSun(cx, cy) < 0.08 || Math.hypot(cx - mx, cy - my) < U * 0.1) continue;
      const base = cy + B(cx);
      const ph = rc() * TAU;
      const f = (x) => base - B(x) + U * 0.004 * Math.sin(x / (U * 0.05) + ph);
      banks.push(streak(f, cx - l / 2, cx + l / 2, w, 14));
      const lit = dSun(cx, cy) < 0.4 ? 1 : 0;
      const sh = (cx < sx ? 1 : -1) * l * 0.12;
      rims.push([lit, streak((x) => f(x) + w * 0.9 + sw, cx - l * 0.38 + sh, cx + l * 0.38 + sh, w * 0.45, 10)]);
    }
    put('dark', (c) => ribbons(c, banks));
    put('paper', (c) => ribbons(c, rims.filter((q) => q[0]).map((q) => q[1])));
    put('light', (c) => ribbons(c, rims.filter((q) => !q[0]).map((q) => q[1])));
  }
  // the sun, and the new moon's crescent in the cool air
  put('paper', (c) => {
    c.beginPath();
    c.arc(sx, sy, sr * 1.5, 0, TAU);
    c.fill();
  });
  put('light', (c) => {
    c.beginPath();
    c.arc(sx, sy, sr, 0, TAU);
    c.fill();
  });
  {
    const cres = [];
    for (let i = 0; i <= 16; i++) {
      const a = -Math.PI * 0.62 + (i / 16) * Math.PI * 1.24;
      cres.push([mx + Math.cos(a) * mr, my + Math.sin(a) * mr]);
    }
    for (let i = 16; i >= 0; i--) {
      const a = -Math.PI * 0.55 + (i / 16) * Math.PI * 1.1;
      cres.push([mx - mr * 0.38 + Math.cos(a) * mr * 0.95, my + Math.sin(a) * mr * 0.92]);
    }
    put('paper', (c) => fillAll(c, [orient(cres)]));
  }

  // the far shore: a low dark line, broken by the glare, with a few far sails on the left
  {
    const shore = table((x) => yR - U * (0.004 + 0.005 * smooth(0.1, 0.6, nz(x / (U * 0.06), 2.2))), -40, W + 40);
    const keep = (x) => Math.abs(x - sx) > U * (0.14 + 0.03 * nz(x / U, 5));
    const strips = [];
    let run = [];
    for (let x = -20; x <= W + 20; x += step * 0.5) {
      if (keep(x)) run.push([x, shore(x)]);
      else if (run.length) {
        strips.push(run);
        run = [];
      }
    }
    if (run.length) strips.push(run);
    const land = strips.filter((s) => s.length > 1).map((s) => [...s, [s[s.length - 1][0], yR + 1], [s[0][0], yR + 1]]);
    const rs = rng(17);
    const sails = [];
    for (let i = 0; i < 4; i++) {
      const x = X(0.015 + i * 0.045 + rs() * 0.02);
      const h = U * (0.02 + rs() * 0.02);
      sails.push(orient([[x, yR], [x + h * 0.08, yR - h], [x + h * 0.38, yR - h * 0.15], [x + h * 0.3, yR]]));
    }
    put('dark', (c) => fillAll(c, [...land, ...sails]));
  }

  // the river: dusk, ruled with the sunset's apricot, finer toward the far edge, the sun's
  // road glittering down it and the old ship's pale reflection under her
  put('dark', (c) => c.fillRect(-10, yR, W + 20, H - yR + 10));
  {
    const lines = [];
    const gaps = [];
    for (let y = yR + 1.5; y < H + 10; ) {
      const gap = g * lerp(0.5, 1.6, smooth(yR, hz + U * 0.2, y));
      const pts = [];
      const ph = r() * TAU;
      for (let x = -20 - r() * step; x <= W + 20; x += step) pts.push([x, y + gap * 0.07 * Math.sin(x / (U * 0.06) + ph)]);
      lines.push(pts);
      gaps.push(gap);
      y += gap;
    }
    const near = (y) => smooth(yR, hz, y);
    const road = (x, y) => bell(x, sx, U * lerp(0.03, 0.14, near(y)));
    const ghost = (x, y) => smooth(U * 0.3, U * 0.2, Math.abs(x - shx)) * smooth(shy + U * 0.22, shy, y) * smooth(shy - U * 0.005, shy + U * 0.012, y);
    const shadow = (x, y) => bell(x, tx, U * 0.09) * smooth(ty + U * 0.1, ty, y) * smooth(ty - U * 0.005, ty + U * 0.008, y);
    const warm = (x, y) => clamp(0.6 + 0.3 * (1 - cool(x)) + 0.15 * near(y) + 0.3 * nz(x / (U * 0.15), y / (U * 0.015), 2) + road(x, y) - 1.2 * shadow(x, y) + 0.4 * ghost(x, y));
    const glint = (x, y) => Math.max(road(x, y) * (nz(x / (U * 0.012), y / (U * 0.004), 1) > 0 ? 1 : 0), ghost(x, y) * (nz(x / (U * 0.03), y / (U * 0.005), 1) > -0.3 ? 0.8 : 0.2));
    put.over(swelled(lines, (x, y, i) => gaps[i] * 0.5 * Math.min(0.86, warm(x, y)), 0.3));
    put('paper', swelled(lines, (x, y, i) => gaps[i] * 0.5 * glint(x, y), 0.3));
  }

  // the Temeraire: tall and pale as a ghost, her masts bare, her bow to the light
  {
    const k = 1.15; // her scale
    const S = (u, v) => [shx + u * U * k, shy - v * U * k];
    const sheer = (u) => 0.012 * (u / 0.24) ** 2;
    const hull = orient([
      [-0.232, 0.0], [0.17, 0.0], [0.2, 0.012], [0.222, 0.035], [0.238, 0.068], [0.25, 0.088], [0.236, 0.094], [0.215, 0.09],
      [0.12, 0.083], [0.0, 0.081], [-0.12, 0.086], [-0.18, 0.1], [-0.215, 0.122], [-0.245, 0.126], [-0.252, 0.104],
      [-0.25, 0.06], [-0.243, 0.025],
    ].map(([u, v]) => S(u, v)));
    const masts = [
      [0.125, 0.46, 0.85],
      [-0.005, 0.52, 1],
      [-0.135, 0.4, 0.75],
    ];
    const spars = [];
    const yards = [];
    const furls = [];
    const shrouds = [];
    const tops = [];
    for (const [u, top, m] of masts) {
      const base = 0.083;
      const h = top - base;
      spars.push([[S(u, base), S(u - 0.004, base + h * 0.5)], U * 0.0085 * m, U * 0.007 * m]);
      spars.push([[S(u - 0.004, base + h * 0.47), S(u - 0.007, base + h * 0.8)], U * 0.0055 * m, U * 0.0042 * m]);
      spars.push([[S(u - 0.007, base + h * 0.78), S(u - 0.009, top)], U * 0.0035 * m, U * 0.0014 * m]);
      for (const [t, half] of [[0.42, 0.085], [0.67, 0.065], [0.88, 0.042]]) {
        const v = base + h * t;
        const uu = u - 0.004 - t * 0.005;
        const a = S(uu - half * m * 0.8, v + 0.007);
        const b = S(uu + half * m * 0.8, v - 0.007);
        yards.push([a, b]);
        furls.push(orient([a, [lerp(a[0], b[0], 0.3), lerp(a[1], b[1], 0.3) + U * 0.011 * m], [lerp(a[0], b[0], 0.7), lerp(a[1], b[1], 0.7) + U * 0.011 * m], b]));
      }
      tops.push([S(u - 0.035 * m, base + h * 0.49), S(u + 0.03 * m, base + h * 0.49)]);
      for (const side of [-1, 1]) {
        for (let j = 0; j < 4; j++) shrouds.push([S(u + side * (0.012 + j * 0.011) * m, base + 0.004), S(u + side * 0.02 * m, base + h * 0.48)]);
      }
    }
    // stays forward to the bowsprit, backstays down to the stern
    const bowsprit = [[S(0.215, 0.088), S(0.3, 0.12), S(0.37, 0.148)], U * 0.007, U * 0.0022];
    const stays = [
      [S(0.125, 0.46), S(0.37, 0.148)],
      [S(0.125, 0.31), S(0.3, 0.12)],
      [S(-0.005, 0.52), S(0.125, 0.4)],
      [S(-0.005, 0.36), S(0.125, 0.23)],
      [S(-0.135, 0.4), S(-0.005, 0.31)],
      [S(-0.005, 0.47), S(-0.2, 0.11)],
      [S(-0.135, 0.37), S(-0.24, 0.124)],
    ];
    put('paper', (c) => {
      strokeAll(c, [hull], sw * 3);
      horns(c, [...spars, bowsprit], sw * 1.3);
      strokeAll(c, [...yards, ...tops], sw * 3.2, false);
      strokeAll(c, furls, sw * 2.4);
      fillAll(c, [hull, ...furls]);
    });
    // the light falls from the right: her quarter, and the masts' left sides, in shade
    const [hx0, hy0] = S(-0.26, 0.13);
    const [hx1, hy1] = S(0.26, -0.01);
    const hat = rows(r, [hx0, hx1, hy0, hy1], 0, g * 0.6, step * 0.4);
    const hullShade = (x, y) => {
      const u = (x - shx) / (U * k);
      const v = (shy - y) / (U * k) - sheer(u);
      return clamp(0.1 + 0.75 * smooth(0.1, -0.24, u) + 0.4 * smooth(0.02, 0.0, v)) * (0.8 + 0.3 * nz(x / (U * 0.02), y / (U * 0.01), 1));
    };
    put('dark', within([hull], swelled(hat, (x, y) => g * 0.3 * hullShade(x, y), 0.22)));
    put('light', within([hull], swelled(hat.map((p) => p.map(([x, y]) => [x, y + g * 0.3])), (x, y) => g * 0.32 * smooth(-0.05, 0.2, (x - shx) / (U * k)), 0.22)));
    // wales and the three tiers of gunports
    const wales = [];
    const ports = [];
    for (const [j, v] of [[0, 0.02], [1, 0.042], [2, 0.064]]) {
      const pts = [];
      for (let u = -0.24; u <= 0.215 - (2 - j) * 0.004; u += 0.01) pts.push(S(u, v + sheer(u) + 0.008));
      wales.push(pts.map(([x, y], i) => [x, y, sw * 0.5 * Math.sin((Math.PI * i) / (pts.length - 1)) ** 0.3]));
      for (let u = -0.2 + j * 0.008; u < 0.17; u += 0.026) {
        const [px, py] = S(u, v + sheer(u));
        const s = U * 0.006;
        ports.push([[px - s, py - s * 0.8], [px + s, py - s * 0.8], [px + s, py + s * 0.8], [px - s, py + s * 0.8]]);
      }
    }
    put('dark', (c) => {
      ribbons(c, wales);
      fillAll(c, ports);
      strokeAll(c, [hull], sw * 0.8);
      horns(c, spars.map(([p, w0, w1]) => [p.map(([x, y]) => [x - w0 * 0.3, y]), w0 * 0.45, w1 * 0.3]));
      horns(c, [[bowsprit[0], bowsprit[1] * 0.4, bowsprit[2] * 0.4]]);
      strokeAll(c, [...yards, ...tops], sw * 0.9, false);
      strokeAll(c, furls, sw * 0.6);
      strokeAll(c, [...shrouds, ...stays], sw * 0.4, false);
    });
    // the sunset on her bow and on the lit sides of her masts
    put('light', (c) => {
      c.beginPath();
      for (const [p, w0, w1] of spars) horn(c, p.map(([x, y]) => [x + w0 * 0.3, y]), w0 * 0.25, w1 * 0.18);
      c.fill();
    });
  }

  // the tug, small and black, towing her in; her smoke rolling back over the warship
  {
    const q = 1.3; // the tug's scale
    const T = (u, v) => [tx + u * U * q, ty - v * U * q];
    const hull = orient([[-0.1, 0], [0.075, 0], [0.1, 0.015], [0.116, 0.038], [0.06, 0.032], [-0.06, 0.032], [-0.105, 0.04], [-0.11, 0.02]].map(([u, v]) => T(u, v)));
    const [bx, by] = T(-0.008, 0.03);
    const box = orient(Array.from({ length: 13 }, (_, i) => [bx + Math.cos(Math.PI * (1 + i / 12)) * U * q * 0.038, by + Math.sin(Math.PI * (1 + i / 12)) * U * q * 0.036]));
    const house = orient([T(-0.08, 0.03), T(-0.08, 0.056), T(-0.042, 0.056), T(-0.042, 0.03)]);
    const funnel = [[T(0.03, 0.03), T(0.025, 0.165)], U * q * 0.019, U * q * 0.016];
    const mast = [[T(0.082, 0.03), T(0.076, 0.13)], U * q * 0.005, U * q * 0.002];
    const [fx, fy] = T(0.025, 0.165);
    const rope = [];
    {
      const [ax, ay] = T(-0.105, 0.03);
      const [ex, ey] = [shx + U * 0.25 * 1.15, shy - U * 0.085 * 1.15];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        rope.push([lerp(ax, ex, t), lerp(ay, ey, t) + U * 0.012 * Math.sin(Math.PI * t)]);
      }
    }
    // the smoke: rising hard from the funnel in heaped lobes, then torn back by the wind
    const rs = rng(29);
    const at = (t) => [fx - U * 0.62 * t ** 1.7 + U * 0.02 * Math.sin(t * 6), fy - U * 0.34 * (1 - (1 - t) ** 2), U * (0.016 + 0.1 * t ** 0.7)];
    const lobes = [];
    for (let i = 0; i < 60; i++) {
      const t = (i / 60) ** 1.1 * 0.74;
      const [x, y, rad] = at(t);
      const a = rs() * TAU;
      const d = rad * 0.6 * Math.sqrt(rs());
      lobes.push([x + Math.cos(a) * d, y + Math.sin(a) * d * 0.75, rad * (0.35 + rs() * 0.45) * (1 - 0.35 * smooth(0.5, 0.74, t))]);
    }
    const plume = lobes.map(([x, y, rad]) => ell(x, y, rad, rad * 0.88, 14));
    const shreds = [];
    for (let i = 0; i < 22; i++) {
      const [px, py, pr] = at(0.55 + rs() * 0.45);
      const y = py + (rs() - 0.5) * pr * 1.8;
      const l = U * (0.06 + rs() * 0.18);
      const x0 = px - l * (0.2 + rs() * 0.7);
      shreds.push(streak((x) => y - (x0 + l - x) * 0.05 + U * 0.004 * Math.sin(x / (U * 0.03)), x0, x0 + l, pr * (0.08 + rs() * 0.14), 12));
    }
    // the sunset caught on the tops of the lobes that face it, and the wind's lines
    const lit = [];
    // (a point of a lobe's rim is on the outline if no other lobe covers it)
    for (const [x, y, rad] of lobes) {
      let run = [];
      for (let k = 0; k <= 10; k++) {
        const a = -Math.PI * (0.95 - k * 0.075);
        const px = x + Math.cos(a) * rad;
        const py = y + Math.sin(a) * rad * 0.88;
        const out = !lobes.some(([ox, oy, orad]) => (ox !== x || oy !== y) && Math.hypot((px - ox) / orad, (py - oy) / (orad * 0.88)) < 1.02);
        if (out) run.push([px + Math.cos(a) * -rad * 0.12, py + Math.sin(a) * -rad * 0.1]);
        if ((!out || k === 10) && run.length) {
          if (run.length > 2) lit.push(run.map(([qx, qy], j) => [qx, qy, rad * 0.09 * Math.sin((Math.PI * j) / (run.length - 1)) ** 0.7]));
          run = [];
        }
      }
    }
    const flow = [];
    for (let j = 0; j < 9; j++) {
      const o = (rs() - 0.5) * 1.1;
      const t0 = 0.1 + rs() * 0.4;
      const pts = [];
      for (let t = t0; t < Math.min(0.85, t0 + 0.3 + rs() * 0.3); t += 0.02) {
        const [x, y, rad] = at(t);
        const [x2, y2] = at(t + 0.01);
        const l = Math.hypot(x2 - x, y2 - y) || 1;
        pts.push([x - ((y2 - y) / l) * rad * o, y + ((x2 - x) / l) * rad * o]);
      }
      flow.push(pts);
    }
    put('paper', (c) => {
      strokeAll(c, [hull, box, house], sw * 2.6);
      horns(c, [funnel, mast], sw * 1.3);
    });
    put('dark', (c) => {
      fillAll(c, [...plume, hull, box, house]);
      horns(c, [funnel, mast]);
      ribbons(c, shreds);
      strokeAll(c, [rope], sw * 0.8, false);
    });
    put('light', swelled(flow, (x, y, i) => sw * 0.75 * clamp(0.3 + 1.4 * nz(x / (U * 0.04), i * 3.1, 1)), 0.25));
    put('light', (c) => {
      ribbons(c, lit);
      // the glow at the funnel's mouth, and the sun along her rail and paddle box
      c.beginPath();
      c.ellipse(fx, fy - U * 0.006, U * 0.011, U * 0.012, 0, 0, TAU);
      c.fill();
      ribbons(c, [
        [T(-0.09, 0.032), T(0.0, 0.034), T(0.11, 0.036)].map(([x, y], i) => [x, y, i === 1 ? sw * 1.1 : 0]),
        Array.from({ length: 9 }, (_, i) => {
          const a = Math.PI * (1.45 + i * 0.06);
          return [bx + Math.cos(a) * U * q * 0.032, by + Math.sin(a) * U * q * 0.03, sw * 1.1 * Math.sin((Math.PI * i) / 8)];
        }),
      ]);
    });
    put('paper', (c) => {
      c.beginPath();
      c.ellipse(fx, fy - U * 0.003, U * 0.005, U * 0.006, 0, 0, TAU);
      c.fill();
    });
  }

  // a buoy riding the river on the right
  {
    const bx = X(0.93);
    const by = Y(0.07);
    const s = U * 0.024;
    const buoy = orient([[bx - s, by], [bx - s * 0.7, by - s * 0.7], [bx + s * 0.2, by - s * 0.9], [bx + s, by - s * 0.3], [bx + s * 1.1, by]]);
    put('paper', (c) => strokeAll(c, [buoy], sw * 2));
    put('dark', (c) => fillAll(c, [buoy]));
    put('light', (c) => ribbons(c, [[[bx - s * 0.2, by - s * 0.82, 0], [bx + s * 0.5, by - s * 0.65, sw], [bx + s, by - s * 0.25, 0]]]));
  }
}

// ---- Snow Storm: Steam-Boat off a Harbour's Mouth (1842) --------------------------------

function snowStorm(P, W, H, { horizon = 0.62 } = {}) {
  const put = press(P, 'umber', 'spray');
  const nz = noise(42);
  const U = Math.min(H, W / 1.5);
  const hz = H * horizon;
  const X = (u) => u * W;
  const Y = (v) => hz - v * U;
  const g = Math.max(3.8, U * 0.0125);
  const step = Math.max(5, U * 0.021);
  const sw = Math.max(1, U * 0.0024);
  // the steamboat, low in the sea, and the eye of the storm opening above her
  const bx = X(0.42);
  const by = Y(0.13);
  const cx = bx + U * 0.07; // the vortex's centre
  const cy = Y(0.37);
  const rot = -0.3; // its long axis rises to the right
  const ratio = 0.6;
  const frame = (x, y) => {
    const dx = x - cx;
    const dy = y - cy;
    return [dx * Math.cos(rot) + dy * Math.sin(rot), (-dx * Math.sin(rot) + dy * Math.cos(rot)) / ratio];
  };
  const warp = (x, y) => [x + U * 0.09 * nz(x / (U * 0.9), y / (U * 0.9) + 3.1, 2), y + U * 0.06 * nz(x / (U * 0.9) + 7.7, y / (U * 0.9), 2)];
  // the sea: a trough under the boat between two great swells
  const sea = table((x) => by + U * (0.012 - 0.07 * bell(x, bx - U * 0.32, U * 0.2) - 0.035 * bell(x, bx + U * 0.5, U * 0.28) + 0.008 * nz(x / (U * 0.05), 4.4) + 0.16 * smooth(bx + U * 0.65, bx + U * 1.4, x) + 0.12 * smooth(bx - U * 0.6, bx - U * 1.2, x)), -40, W + 40, 4);

  // the cut lines: one long spiral wound out from the eye, its turns further apart as it
  // widens, twisting as it goes, laid in the tilted ellipse and pushed about by the wind
  const spiral = [];
  {
    // far enough out to cover the corners, whichever way the frame has turned by then
    const reach = Math.max(...[[0, 0], [W, 0], [0, H], [W, H]].map(([x, y]) => Math.hypot(x - cx, y - cy))) / (ratio * 0.8) + U * 0.15;
    let rho = U * 0.012;
    let th = 0;
    let pts = [];
    const m = U * 0.1 + 40; // the warp moves a point less than this
    const inside = (x, y) => x > -40 && x < W + 40 && y > -40 && y < H + 40;
    while (rho < reach) {
      const s = g * (0.85 + 0.8 * smooth(0, U, rho));
      const a = rot + 0.45 * smooth(0, U * 1.2, rho);
      const q = ratio * (1 - 0.2 * smooth(U * 0.3, U * 1.2, rho));
      const fx = rho * Math.cos(th);
      const fy = rho * Math.sin(th) * q;
      const x0 = cx + fx * Math.cos(a) - fy * Math.sin(a);
      const y0 = cy + fx * Math.sin(a) + fy * Math.cos(a);
      const near = x0 > -m && x0 < W + m && y0 > -m && y0 < H + m;
      const [x, y] = near ? warp(x0, y0) : [x0, y0];
      if (near && inside(x, y)) pts.push([x, y]);
      else if (pts.length) {
        if (pts.length > 1) spiral.push(pts);
        pts = [];
      }
      const dth = Math.min(0.45, step / Math.max(rho, 1));
      th += dth;
      rho += (s * dth) / TAU;
    }
    if (pts.length > 1) spiral.push(pts);
  }

  // the tone: two dark arms of snow cloud and two pale ones of light and spray wound into
  // the eye, the paper glare in the eye itself, darkening to the corners
  const ex = bx + U * 0.05;
  const ey = Y(0.4);
  const tone = grid((x, y) => {
    const [fx, fy] = frame(x, y);
    const rho = Math.hypot(fx, fy);
    const th = Math.atan2(fy, fx);
    const arm = Math.sin(2 * (th - 1.9 * Math.log(rho / U + 0.06)) + 0.4);
    let t = 0.18 + 0.7 * arm * smooth(U * 0.07, U * 0.32, rho);
    t -= 1.6 * smooth(U * 0.26, U * 0.05, Math.hypot(x - ex, (y - ey) * 1.25));
    t += 0.35 * smooth(U * 0.6, U * 1.3, rho);
    t += 0.3 * nz(x / (U * 0.16), y / (U * 0.1), 3) + 0.2 * nz(x / (U * 0.05) + 9, y / (U * 0.05), 2);
    t += 0.9 * smooth(sea(x) - U * 0.22, sea(x) - U * 0.01, y) * (0.65 + 0.35 * nz(x / (U * 0.1), 2.7, 2));
    return clamp(t, -1, 1);
  }, [-40, W + 40, -40, H + 40], Math.max(7, U * 0.016));
  const brk = (x, y) => (nz(x / (U * 0.05), y / (U * 0.05), 2) > -0.42 ? 1 : 0) * (0.6 + 0.4 * nz(x / (U * 0.25), y / (U * 0.012), 2));
  const air = (x, y) => y < sea(x) - sw;
  put.both((c) => c.fillRect(-10, -10, W + 20, H + 20));
  put.cut(swelled(spiral, (x, y) => (air(x, y) ? g * 0.56 * clamp(tone(x, y) * 1.15) * (0.55 + 0.45 * brk(x, y)) : 0), 0.3));
  put('paper', swelled(spiral, (x, y) => (air(x, y) ? g * 0.56 * clamp(-tone(x, y) * 1.25) : 0), 0.3));

  // the sea: dark, the same turning lines cut into it only where they crest, and spray
  {
    const surf = [];
    for (let x = -20; x <= W + 20; x += step * 0.5) surf.push([x, sea(x)]);
    put('dark', (c) => fillAll(c, [[...surf, [W + 20, H + 10], [-20, H + 10]]]));
    const crest = (x, y) => {
      const d = y - sea(x);
      if (d < sw || y > hz + U * 0.3) return 0;
      const n = nz(x / (U * 0.09), y / (U * 0.025), 2);
      return smooth(0.05, 0.45, n) * (0.4 + 0.6 * smooth(U * 0.15, 0, d)) * smooth(hz + U * 0.3, hz, y);
    };
    put.over(swelled(spiral, (x, y) => g * 0.5 * crest(x, y), 0.3));
    put('paper', swelled(spiral, (x, y) => g * 0.4 * smooth(0.25, 0.8, crest(x, y)), 0.3));
    // the lip of the swell, and spray torn off it
    const rs = rng(11);
    const lip = [];
    const spray = [];
    for (let x = -20; x <= W + 20; x += step * 0.5) lip.push([x, sea(x) + sw * 0.6, sw * 1.8 * Math.max(bell(x, bx - U * 0.32, U * 0.16), bell(x, bx + U * 0.5, U * 0.2)) * smooth(-0.3, 0.3, nz(x / (U * 0.04), 9.9))]);
    for (let i = 0; i < 70; i++) {
      const x = i < 40 ? X(rs()) : lerp(bx + U * 0.3, W, rs());
      const y = sea(x);
      const a = -Math.PI * (0.62 + rs() * 0.3);
      const l = U * (0.03 + rs() * 0.08) * (1 + 1.5 * bell(x, bx - U * 0.32, U * 0.15));
      spray.push([[x, y, 0], [x + Math.cos(a) * l * 0.5, y + Math.sin(a) * l * 0.45, U * (0.0015 + rs() * 0.003)], [x + Math.cos(a) * l - l * 0.35, y + Math.sin(a) * l * 0.7, 0]]);
    }
    put('paper', swelled([lip], (x, y, i, q) => q[2], 0.3));
    put('paper', (c) => ribbons(c, spray));
  }

  // the snow: flakes and flurries driven along the spiral, paper in the dark and umber in
  // the pale
  {
    const rf = rng(5);
    const lines = [];
    const segs = [];
    for (const p of spiral) {
      for (let k = 0; k < p.length - 1; k++) {
        lines.push(p);
        segs.push(k);
      }
    }
    const lightF = [];
    const darkF = [];
    const n = Math.round(((W * H) / (U * U)) * 330);
    for (let i = 0; i < n; i++) {
      const j = Math.floor(rf() * segs.length);
      const p = lines[j];
      const k = segs[j];
      const [x0, y0] = p[k];
      const [x1, y1] = p[k + 1];
      const t = rf();
      const x = lerp(x0, x1, t) + (rf() - 0.5) * g;
      const y = lerp(y0, y1, t) + (rf() - 0.5) * g;
      const l = Math.hypot(x1 - x0, y1 - y0) || 1;
      const len = U * (0.003 + rf() * rf() * 0.02);
      const ux = (x1 - x0) / l;
      const uy = (y1 - y0) / l;
      const w = U * (0.0012 + rf() * 0.0016);
      const v = tone(x, y);
      const flake = [[x - ux * len, y - uy * len], [x - uy * w, y + ux * w], [x + ux * len, y + uy * len], [x + uy * w, y - ux * w]];
      if (v > 0.2 || !air(x, y)) lightF.push(flake);
      else if (v < -0.15 && rf() < 0.4) darkF.push(flake);
    }
    // and long flurries, the brush of the wind across the turning lines
    const lightL = [];
    const darkL = [];
    for (let i = 0; i < Math.round(((W * H) / (U * U)) * 70); i++) {
      const j = Math.floor(rf() * segs.length);
      const p = lines[j];
      const k0 = segs[j];
      const len = 3 + Math.floor(rf() * 9);
      const run = [];
      const w = U * (0.002 + rf() * 0.004);
      const o = (rf() - 0.5) * g;
      for (let k = k0; k < Math.min(p.length, k0 + len); k++) run.push([p[k][0], p[k][1] + o, 0]);
      if (run.length < 3) continue;
      run.forEach((q, i) => (q[2] = w * Math.sin((Math.PI * i) / (run.length - 1)) ** 0.8));
      const [x, y] = run[run.length >> 1];
      const v = tone(x, y);
      if (v > 0.35 && air(x, y)) lightL.push(run);
      else if (v < 0.05 && v > -0.6 && air(x, y)) darkL.push(run);
    }
    put('paper', (c) => {
      fillAll(c, lightF.map(orient));
      ribbons(c, lightL);
    });
    put('dark', (c) => {
      fillAll(c, darkF.map(orient));
      ribbons(c, darkL);
    });
  }

  // the steamboat, heeled over in the trough, her mast leaning, smoke torn away
  {
    const heel = -0.08;
    const ch = Math.cos(heel);
    const shh = Math.sin(heel);
    const S = (u, v) => [bx + (u * ch + v * shh) * U, by + (u * shh - v * ch) * U];
    const hull = orient([[-0.12, -0.02], [0.095, -0.02], [0.125, 0.016], [0.145, 0.042], [0.06, 0.036], [-0.07, 0.036], [-0.125, 0.044], [-0.135, 0.02]].map(([u, v]) => S(u, v)));
    const [px, py] = S(0.0, 0.034);
    const box = orient(Array.from({ length: 13 }, (_, i) => {
      const a = Math.PI * (1 + i / 12) + heel;
      return [px + Math.cos(a) * U * 0.042, py + Math.sin(a) * U * 0.04];
    }));
    const funnel = [[S(0.045, 0.034), S(0.042, 0.13)], U * 0.017, U * 0.015];
    const mast = [[S(-0.03, 0.034), S(-0.06, 0.25), S(-0.085, 0.4)], U * 0.0075, U * 0.0025];
    const [mx, my] = S(-0.085, 0.4);
    const yard = [S(-0.12, 0.3), S(-0.03, 0.312)];
    const rigging = [[S(-0.085, 0.4), S(0.14, 0.04)], [S(-0.085, 0.4), S(-0.13, 0.04)], [S(-0.075, 0.33), S(0.1, 0.035)]];
    const flag = orient([[mx, my], [mx - U * 0.03, my - U * 0.004], [mx - U * 0.022, my + U * 0.006], [mx - U * 0.034, my + U * 0.013], [mx, my + U * 0.011]]);
    // smoke from the funnel, drawn off round the eye and out along the turn of the storm
    const [fx, fy] = S(0.042, 0.13);
    const core = [];
    for (let k = 0; k <= 36; k++) {
      const t = k / 36;
      core.push([fx - U * 0.62 * t + U * 0.01 * Math.sin(t * 11), fy - U * (0.03 * Math.sin(Math.PI * Math.min(1, t * 2)) + 0.12 * t ** 1.6)]);
    }
    const smokeLines = [];
    for (let j = 0; j < 11; j++) {
      const o = (j - 5) / 5;
      smokeLines.push(core.map(([x, y], i) => {
        const a = core[Math.max(0, i - 1)];
        const b = core[Math.min(core.length - 1, i + 1)];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const t = i / core.length;
        const spread = U * (0.006 + 0.075 * t ** 0.8) * (1 + 0.25 * Math.sin(j * 2.1 + t * 5));
        return [x - ((b[1] - a[1]) / l) * spread * o, y + ((b[0] - a[0]) / l) * spread * o, t];
      }));
    }
    const smoke = swelled(smokeLines, (x, y, j, q) => {
      const t = q[2];
      const torn = smooth(-0.1, 0.25, nz(x / (U * 0.035), j * 2.3, 1) + 0.35 - t * 0.6);
      return U * 0.0075 * (1 - Math.abs(j - 5) / 7) * (1 - t) ** 0.8 * smooth(0, 0.06, t) * torn;
    }, 0.3);
    put('paper', (c) => {
      strokeAll(c, [hull, box, flag], sw * 2.6);
      horns(c, [funnel, mast], sw * 1.4);
      strokeAll(c, [yard], sw * 3, false);
    });
    put('dark', smoke);
    put('dark', (c) => {
      fillAll(c, [hull, box, flag]);
      horns(c, [funnel, mast]);
      strokeAll(c, [yard], sw * 1.2, false);
      strokeAll(c, rigging, sw * 0.5, false);
    });
    // the sea breaking over her bow and stern
    const wash = [];
    const rs = rng(13);
    for (let i = 0; i < 14; i++) {
      const side = i % 2 ? 1 : -1;
      const [x, y] = S(side * (0.13 + rs() * 0.06), 0.0);
      const a = -Math.PI * (0.5 - side * (0.15 + rs() * 0.3));
      const l = U * (0.02 + rs() * 0.05);
      wash.push([[x, y, 0], [x + Math.cos(a) * l * 0.5, y + Math.sin(a) * l * 0.5, U * 0.003], [x + Math.cos(a) * l, y + Math.sin(a) * l, 0]]);
    }
    put('paper', (c) => ribbons(c, wash));
  }
}

// ---- Rain, Steam and Speed: The Great Western Railway (1844) ----------------------------

function rainSteamSpeed(P, W, H, { horizon = 0.62 } = {}) {
  const put = press(P, 'rain', 'gold');
  const r = rng(1844);
  const nz = noise(44);
  const U = Math.min(H, W / 1.5);
  const hz = H * horizon;
  const X = (u) => u * W;
  const Y = (v) => hz - v * U;
  const g = Math.max(3.6, U * 0.0115);
  const step = Math.max(5, U * 0.02);
  const sw = Math.max(1, U * 0.0024);
  const yF = Y(0.235); // the far bank
  const rain = Math.PI / 2 + 0.28; // the rain drives down from the right
  // the viaduct runs from the mist at V to the plate's right edge, rising toward us
  const xV = X(0.26);
  const yV = Y(0.29);
  const xR = W + U * 0.05;
  const along = (x) => clamp((x - xV) / (xR - xV), 0, 1.2);
  const top = (x) => lerp(yV, Y(0.02), along(x)); // the parapet's top edge
  const th = (x) => U * (0.004 + 0.12 * along(x)); // the deck's depth there
  const gx = X(0.3); // the glow breaking through
  const gy = Math.max(Y(0.52), hz * 0.18);

  // the sky and the river: a golden haze ruled with driving rain, dark where the storm
  // cloud is heaviest (over on the left, and up on the right), cut through to paper where
  // the light breaks in, and over the bright water under it
  const tone = grid((x, y) => {
    const up = clamp((yF - y) / (U * 0.6));
    const glow = smooth(U * 0.42, U * 0.05, Math.hypot((x - gx) * 0.75, (y - gy) * 1.1));
    const n = nz(x / (U * 0.22), y / (U * 0.1), 3);
    let t = 0.05 + 0.55 * up * smooth(X(0.45), X(-0.05), x) + 0.5 * up ** 1.5 * smooth(X(0.6), X(1.05), x) + 0.35 * n;
    t -= 1.5 * glow;
    // mist low over the far bank
    t -= 0.55 * bell(y, yF - U * 0.03, U * 0.05) * smooth(X(0.65), X(0.3), x);
    // the river below the far bank: bright under the glow, greyer to the sides and near
    if (y > yF) t = -0.1 - 0.75 * smooth(U * 0.45, 0, Math.abs(x - gx)) * smooth(hz, yF, y) + 0.35 * smooth(yF, hz + U * 0.1, y) + 0.3 * n;
    return clamp(t, -1, 1);
  }, [-30, W + 30, -20, H + 20], Math.max(7, U * 0.016));
  put.both((c) => c.fillRect(-10, -10, W + 20, H + 20));
  {
    const hatch = rows(r, [-30, W + 30, -20, yF], rain, g, step, { wave: g * 0.15, freq: 3 / U });
    const sky = (y) => y < yF - sw;
    put.cut(swelled(hatch, (x, y) => (sky(y) ? g * 0.55 * clamp(tone(x, y)) : 0), 0.3));
    put('paper', swelled(hatch, (x, y) => (sky(y) ? g * 0.55 * clamp(-tone(x, y) * 1.2) : 0), 0.3));
    // the river ruled level, the rules opening out as they come nearer
    const level = [];
    const gaps = [];
    for (let y = yF + sw * 1.5; y < H + 10; ) {
      const gap = g * lerp(0.55, 1.7, smooth(yF, hz + U * 0.2, y));
      const pts = [];
      const ph = r() * TAU;
      for (let x = -20 - r() * step; x <= W + 20; x += step) pts.push([x, y + gap * 0.1 * Math.sin(x / (U * 0.05) + ph)]);
      level.push(pts);
      gaps.push(gap);
      y += gap;
    }
    put.cut(swelled(level, (x, y, i) => gaps[i] * 0.5 * clamp(tone(x, y)), 0.3));
    put('paper', swelled(level, (x, y, i) => gaps[i] * 0.5 * clamp(-tone(x, y) * 1.3) * (nz(x / (U * 0.05), y / (U * 0.01), 1) > -0.4 ? 1 : 0), 0.3));
  }
  // drifts of mist and steam lying across the valley, and low wet clouds
  {
    const rm = rng(3);
    const mist = [];
    for (let i = 0; i < 22; i++) {
      const x = X(rm() * 1.1 - 0.05);
      const y = lerp(yF - U * 0.02, Math.max(-U * 0.05, yF - U * 0.55), rm() ** 1.4);
      const l = U * (0.08 + rm() * 0.3);
      const w = U * (0.002 + rm() * 0.006);
      const tilt = (rm() - 0.5) * 0.06;
      const run = streak((xx) => y + (xx - x) * tilt + U * 0.003 * Math.sin(xx / (U * 0.04) + i), x - l / 2, x + l / 2, w, 12);
      if (y > yF - U * 0.2 || tone(x, y) > 0.2) mist.push(run);
    }
    put('paper', (c) => ribbons(c, mist));
  }

  // the far bank: a dark line of trees in the rain, and Taylor's old stone bridge low
  // across the river on the left, pale, its arches dark
  {
    const bank = table((x) => yF - U * (0.006 + 0.012 * smooth(-0.2, 0.6, nz(x / (U * 0.05), 1.7, 2))), -40, W + 40, 4);
    const land = [];
    for (let x = -20; x <= xV + U * 0.1; x += step * 0.4) land.push([x, bank(x)]);
    land.push([xV + U * 0.1, yF + 2], [-20, yF + 2]);
    // beyond the line on the right, the far bank again, and a ploughman in his field
    const right = [];
    const r0 = xV + U * 0.3;
    for (let x = r0; x <= W + 20; x += step * 0.4) right.push([x, bank(x) + U * 0.004]);
    right.push([W + 20, yF + 2], [r0, yF + 2]);
    const px = lerp(xV, W, 0.86);
    const py = yF + U * 0.03;
    const k = U * 0.022;
    const plough = [
      orient([[px - k * 1.6, py], [px - k * 1.55, py - k * 0.55], [px - k * 0.6, py - k * 0.65], [px - k * 0.2, py - k * 0.95], [px - k * 0.05, py - k * 0.85], [px - k * 0.5, py - k * 0.4], [px - k * 0.6, py]]),
      orient([[px + k * 0.3, py], [px + k * 0.35, py - k * 0.6], [px + k * 0.45, py - k * 0.95], [px + k * 0.6, py - k * 0.95], [px + k * 0.62, py - k * 0.6], [px + k * 0.58, py]]),
      orient([[px - k * 0.1, py - k * 0.5], [px + k * 0.35, py - k * 0.4], [px + k * 0.35, py - k * 0.3], [px - k * 0.1, py - k * 0.4]]),
    ];
    put('dark', (c) => fillAll(c, [orient(land), orient(right), ...plough]));
    put('dark', swelled(rows(r, [r0, W + 20, yF + 2, yF + U * 0.06], 0.05, g * 0.8, step * 0.5), (x, y) => (y > yF + 2 ? g * 0.18 * smooth(yF + U * 0.06, yF, y) : 0), 0.25));
    const y0 = Y(0.2);
    const deck = Y(0.225);
    const b0 = X(0.02);
    const b1 = Math.min(X(0.3), xV + U * 0.02);
    const n = Math.max(5, Math.round((b1 - b0) / (U * 0.045)));
    const span = (b1 - b0) / n;
    const arches = [];
    for (let i = 0; i < n; i++) {
      const a = b0 + i * span + span * 0.16;
      const b = b0 + (i + 1) * span - span * 0.16;
      const pts = [[a, y0 + 2]];
      for (let k = 0; k <= 8; k++) {
        const t = k / 8;
        pts.push([lerp(a, b, t), y0 - (y0 - deck) * 0.75 * Math.sin(Math.PI * t) ** 0.6]);
      }
      pts.push([b, y0 + 2]);
      arches.push(orient(pts));
    }
    const body = orient([[b0 - span * 0.3, y0 + 2], [b0 - span * 0.2, deck - U * 0.004], [b1 + span * 0.2, deck - U * 0.004], [b1 + span * 0.3, y0 + 2]]);
    put('paper', (c) => fillAll(c, [body]));
    put('dark', (c) => {
      strokeAll(c, arches, sw * 0.7);
      strokeAll(c, [[[b0 - span * 0.2, deck - U * 0.002], [b1 + span * 0.2, deck - U * 0.002]]], sw * 0.7, false);
    });
    put('light', (c) => fillAll(c, arches));
    // and their reflections in the river
    put('dark', swelled(rows(r, [b0 - span, b1 + span, y0 + 3, y0 + U * 0.04], 0, g * 0.55, step * 0.3), (x, y) => {
      const i = Math.floor((x - b0) / span);
      const f = (x - b0) / span - i;
      return i >= 0 && i < n && f > 0.2 && f < 0.8 ? g * 0.22 * smooth(y0 + U * 0.04, y0, y) : 0;
    }, 0.25));
  }

  // a boat on the river, and the men in it
  {
    const bx = X(0.13);
    const by = Y(0.13);
    const s = U * 0.06;
    const hull = orient([[bx - s, by - s * 0.12], [bx + s * 0.9, by - s * 0.16], [bx + s * 0.75, by + s * 0.05], [bx - s * 0.8, by + s * 0.06]]);
    const men = [
      orient([[bx - s * 0.45, by - s * 0.1], [bx - s * 0.42, by - s * 0.42], [bx - s * 0.3, by - s * 0.5], [bx - s * 0.22, by - s * 0.4], [bx - s * 0.2, by - s * 0.1]]),
      orient([[bx + s * 0.15, by - s * 0.12], [bx + s * 0.2, by - s * 0.38], [bx + s * 0.3, by - s * 0.44], [bx + s * 0.38, by - s * 0.34], [bx + s * 0.4, by - s * 0.12]]),
    ];
    const oar = [[bx - s * 0.3, by - s * 0.3], [bx - s * 1.3, by + s * 0.2]];
    put('paper', (c) => {
      strokeAll(c, [hull, ...men], sw * 2);
      ribbons(c, [[[bx - s * 1.4, by + s * 0.12, 0], [bx, by + s * 0.12, sw * 1.2], [bx + s * 1.2, by + s * 0.12, 0]]]);
    });
    put('dark', (c) => {
      fillAll(c, [hull, ...men]);
      strokeAll(c, [oar], sw * 0.9, false);
    });
  }

  // the railway bridge: Brunel's brick viaduct, dark, its arches over the river, its courses
  // running away into the rain
  {
    const piers = [];
    for (let k = 0; k < 14; k++) piers.push(xV + (xR - xV) / (1 + 0.42 * k));
    const deckB = (x) => top(x) + th(x);
    const water = (x) => top(x) + th(x) * 3.0;
    const face = [];
    for (let x = xV; x <= xR + 1; x += step * 0.5) face.push([x, top(x)]);
    for (let x = xR; x >= xV; x -= step * 0.5) face.push([x, water(x)]);
    const holes = [];
    const spans = [];
    for (let k = 0; k < piers.length - 1; k++) {
      const a0 = piers[k + 1];
      const a1 = piers[k];
      const w = a1 - a0;
      const p0 = a0 + w * 0.07;
      const p1 = a1 - w * 0.07;
      if (p1 - p0 < 2 || along(a1) > 0.66) continue;
      const pts = [];
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        const x = lerp(p0, p1, t);
        pts.push([x, lerp(deckB(x) + th(x) * 0.2, deckB(x) + th(x) * 1.15, 1 - Math.sin(Math.PI * t) ** 0.6)]);
      }
      pts.push([p1, water(p1) + 2], [p0, water(p0) + 2]);
      holes.push(orient(pts));
      spans.push([p0, p1, pts[5][1]]);
    }
    put('paper', (c) => strokeAll(c, [face], sw * 2.2));
    put('dark', (c) => fillAll(c, [orient(face)]));
    // through the arches: the river, bright under the glow
    put('light', (c) => fillAll(c, holes));
    // (the dark of the bridge mirrored in it, broken by the rain)
    put.cut(swelled(rows(r, [xV, lerp(xV, xR, 0.7), yV, hz + U * 0.05], 0, g * 0.75, step * 0.5), (x, y) => {
      const inArch = spans.some(([p0, p1, crown]) => x > p0 && x < p1 && y > crown + 1);
      return inArch ? g * 0.3 * clamp(0.55 + 0.7 * nz(x / (U * 0.03), y / (U * 0.012), 1)) : 0;
    }, 0.3));
    // the courses of brick along the face, converging on the mist, and the cornice
    const courses = [];
    for (let j = 1; j <= 7; j++) {
      const f = j / 8;
      const pts = [];
      for (let x = xV; x <= xR; x += step * 0.6) pts.push([x, top(x) + th(x) * f * 1.1]);
      courses.push(pts);
    }
    put.over(swelled(courses, (x, y, j) => sw * 0.5 * smooth(xV, xV + U * 0.5, x) * (j === 0 ? 1.4 : 0.6 + 0.4 * nz(x / (U * 0.05), j * 3, 1)), 0.25));
    // the rain sweeping over it all, dimming the far end into the mist
    const veil = rows(r, [xV - 10, lerp(xV, xR, 0.75), yV - U * 0.02, hz + U * 0.05], rain, g * 1.05, step * 0.6);
    put.over(within([face], swelled(veil, (x, y) => g * 0.5 * clamp(0.1 + 0.8 * smooth(xV + (xR - xV) * 0.5, xV, x) + 0.25 * nz(x / (U * 0.1), y / (U * 0.05), 2)) * smooth(hz + U * 0.05, hz - U * 0.05, y), 0.3)));
  }

  // the train: carriages streaming back into the mist, the engine's black face coming at
  // us down the line, steam torn off its chimney, and a hare running for its life ahead
  {
    const xE = lerp(xV, xR, 0.62);
    const hE = th(xE) * 1.2;
    const rail = (x) => top(x) - th(x) * 0.12;
    const yr = rail(xE);
    const F = (a, b) => [xE + a * hE, yr - b * hE];
    // carriages: open boxes on the deck behind the tender, smaller and greyer as they go
    const cars = [];
    let x1 = xE - hE * 2.35;
    for (let k = 0; k < 10 && x1 > xV + U * 0.03; k++) {
      const hh = th(x1);
      const x0 = x1 - hh * (k === 0 ? 0.9 : 2.1);
      const box = [];
      for (let i = 0; i <= 4; i++) {
        const x = lerp(x0, x1, i / 4);
        box.push([x, rail(x) - th(x) * (k === 0 ? 1.05 : 0.9)]);
      }
      box.push([x1, rail(x1) - th(x1) * 0.1], [x0, rail(x0) - th(x0) * 0.1]);
      cars.push(orient(box));
      x1 = x0 - hh * 0.22;
    }
    // the engine: its front square on to us, the boiler's side running back to the cab
    const back = xE - hE * 1.35;
    const side = orient([F(-0.3, 1.72), [back, rail(back) - th(back) * 1.55], [back, rail(back) - th(back) * 0.3], F(-0.6, 0.3)]);
    const cab = orient([[back + hE * 0.2, rail(back) - th(back) * 0.2], [back + hE * 0.15, rail(back) - th(back) * 2.05], [back - hE * 0.4, rail(back) - th(back) * 2.08], [back - hE * 0.4, rail(back) - th(back) * 0.15]]);
    const dome = ell(...F(-0.75, 1.72), hE * 0.17, hE * 0.15, 10);
    const front = orient([F(-0.5, 0), F(0.5, 0), F(0.55, 0.32), F(0.9, 0.32), F(0.9, 0.55), F(-0.9, 0.55), F(-0.9, 0.32), F(-0.55, 0.32)]);
    const box = ell(...F(0, 1.18), hE * 0.7, hE * 0.68, 24);
    const chimney = orient([F(-0.15, 1.75), F(-0.18, 2.3), F(-0.34, 2.58), F(0.34, 2.58), F(0.18, 2.3), F(0.15, 1.75)]);
    const buffers = [F(-0.68, 0.44), F(0.68, 0.44)].map(([x, y]) => ell(x, y, hE * 0.13, hE * 0.13, 10));
    // steam: puffs from the chimney thrown back over the train and into the rain
    const rs = rng(7);
    const path = [];
    const [cx0, cy0] = F(0, 2.65);
    for (let i = 0; i < 22; i++) {
      const t = i / 21;
      const x = lerp(cx0, xV + (xE - xV) * 0.25, t ** 0.8);
      const y = lerp(cy0, rail(x) - th(x) * 2.2 - U * 0.16 * Math.sin(Math.PI * t * 0.8), t ** 0.6);
      const rad = hE * (0.4 + 0.9 * Math.sin(Math.PI * Math.min(1, t * 1.4)) ** 0.6) * (1 - 0.5 * t);
      path.push([x + (rs() - 0.5) * hE * 0.5, y + (rs() - 0.5) * hE * 0.4, rad * (0.8 + rs() * 0.4)]);
    }
    const steam = billow(rs, path, 0.3);
    // the hare, stretched out at full tilt
    const hx = lerp(xE, xR, 0.45);
    const hh = th(hx) * 0.45;
    const hy = rail(hx);
    const Q = (a, b) => [hx + a * hh, hy - b * hh];
    const hare = [
      orient([Q(-0.9, 0.35), Q(-0.6, 0.75), Q(0.0, 0.85), Q(0.5, 0.7), Q(0.75, 0.55), Q(0.6, 0.35), Q(0.0, 0.3), Q(-0.5, 0.25)]),
      orient([Q(0.55, 0.7), Q(0.85, 0.85), Q(1.05, 0.72), Q(0.95, 0.55), Q(0.65, 0.5)]),
      orient([Q(0.75, 0.82), Q(0.55, 1.35), Q(0.62, 1.38), Q(0.88, 0.86)]),
      orient([Q(0.7, 0.8), Q(0.4, 1.25), Q(0.47, 1.3), Q(0.82, 0.86)]),
      orient([Q(0.55, 0.45), Q(1.25, 0.12), Q(1.28, 0.2), Q(0.6, 0.55)]),
      orient([Q(-0.7, 0.35), Q(-1.45, 0.05), Q(-1.4, 0.0), Q(-0.55, 0.28)]),
    ];
    // the rails, bright in the wet, running on past the engine to the hare
    const rails = [0.0, 0.3].map((f) => {
      const pts = [];
      for (let x = xV + U * 0.02; x <= xR; x += step * 0.5) pts.push([x, rail(x) + th(x) * f * 0.25, sw * 0.8 * smooth(xV, xV + U * 0.4, x)]);
      return pts;
    });
    put('light', (c) => ribbons(c, rails));
    const near = cars.slice(0, 5);
    const far = cars.slice(5);
    put('paper', (c) => strokeAll(c, [...near, side, cab, front, box, chimney, ...buffers, ...hare], sw * 2.2));
    put('dark', (c) => fillAll(c, [...near, side, cab, dome, front, box, chimney, ...buffers, ...hare]));
    // the far carriages go grey in the rain: only their outlines show
    put('dark', (c) => strokeAll(c, far, sw * 0.8));
    // the light on the wet roofs, the boiler's rim, the smokebox door, and the firebox glow
    put('light', (c) => {
      c.beginPath();
      for (const car of near) {
        const ys = car.map((q) => q[1]);
        const xs = car.map((q) => q[0]);
        const a = Math.min(...xs);
        const b = Math.max(...xs);
        const yt = Math.min(...ys);
        ribbon(c, [[a, yt + sw * 1.5, 0], [(a + b) / 2, yt + sw * 1.5, sw * 1.1], [b, yt + sw * 1.5, 0]]);
      }
      ribbon(c, [F(-0.2, 1.52), [(xE + back) / 2, rail((xE + back) / 2) - th((xE + back) / 2) * 1.47], [back, rail(back) - th(back) * 1.43]].map(([x, y], i) => [x, y, i === 1 ? sw * 1.2 : 0]));
      c.fill();
      // the smokebox door: its rim and hinge-straps, catching the light
      c.lineWidth = sw * 1.2;
      c.beginPath();
      c.arc(...F(0, 1.18), hE * 0.52, 0, TAU);
      c.stroke();
      c.lineWidth = sw * 0.8;
      c.beginPath();
      for (const b of [0.98, 1.38]) {
        const [ax, ay] = F(-0.4, b);
        c.moveTo(ax, ay);
        c.lineTo(...F(0.15, b));
      }
      c.stroke();
      ribbons(c, buffers.map((q) => q.slice(9, 15).map(([x, y], i) => [x, y, sw * 0.8 * Math.sin((Math.PI * i) / 5)])));
      ribbons(c, [[[back - hE * 0.1, rail(back) - th(back) * 0.22, 0], [back + hE * 0.4, rail(back + hE * 0.4) - th(back) * 0.26, hE * 0.09], [xE - hE * 0.55, yr - hE * 0.28, 0]]]);
    });
    put('paper', (c) => {
      ribbons(c, [[[back + hE * 0.1, rail(back) - th(back) * 0.24, 0], [back + hE * 0.4, rail(back + hE * 0.4) - th(back) * 0.26, hE * 0.035], [xE - hE * 0.7, yr - hE * 0.28, 0]]]);
      fillAll(c, [ell(...F(0, 1.18), hE * 0.07, hE * 0.07, 8)]);
      fillAll(c, steam);
    });
    // the rain driving through the steam
    const sb = [Math.min(...path.map((q) => q[0] - q[2])), Math.max(...path.map((q) => q[0] + q[2])), Math.min(...path.map((q) => q[1] - q[2])), Math.max(...path.map((q) => q[1] + q[2]))];
    put.over(within(steam, swelled(rows(r, sb, rain, g * 1.2, step * 0.5), (x, y) => g * 0.16 * clamp(0.3 + nz(x / (U * 0.04), y / (U * 0.04), 1)), 0.25)));
  }
}

// ---- the room -----------------------------------------------------------------------------

export const TURNER_B = {
  'fighting-temeraire': {
    title: 'The Fighting Temeraire',
    artist: 'J. M. W. Turner',
    year: 1839,
    note: 'A small black steam tug tows the ghostly old warship Temeraire, a hero of Trafalgar, up the Thames to be broken up, while the sun goes down in a blaze across the river and a pale new moon rises.',
    inks: [
      ['dusk', '#5E5470'],
      ['apricot', '#F2B27A'],
    ],
    draw: fightingTemeraire,
  },
  'snow-storm-steam-boat': {
    title: "Snow Storm – Steam-Boat off a Harbour's Mouth",
    artist: 'J. M. W. Turner',
    year: 1842,
    note: 'A paddle steamer, making signals in shallow water, is all but swallowed by a whirling vortex of snow, spray and smoke; Turner claimed he had himself lashed to a mast to watch the storm.',
    inks: [
      ['umber', '#605D45'],
      ['spray', '#C3D2B4'],
    ],
    draw: snowStorm,
  },
  'rain-steam-and-speed': {
    title: 'Rain, Steam and Speed – The Great Western Railway',
    artist: 'J. M. W. Turner',
    year: 1844,
    note: "A locomotive of Brunel's Great Western Railway charges out of the rain across the Maidenhead bridge over the Thames, with a hare racing ahead of it on the track and a boat on the river below.",
    inks: [
      ['rain', '#57606C'],
      ['gold', '#F6D58A'],
    ],
    draw: rainSteamSpeed,
  },
};
