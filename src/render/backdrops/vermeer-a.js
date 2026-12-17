// Room VI backdrops (A): woodcut homages to paintings by Johannes Vermeer (1632-1675), all
// in the public domain.  See vangogh.js for the conventions.
//
// Vermeer painted stillness: a window on the left, cool daylight crossing a plaster wall,
// a map or a picture hung on it, a figure bent over a small task.  A woodcut has no
// glazes, so these plates keep his few big shapes and translate the light into cut lines:
// fine parallel hatching that thins to a hair toward the window and swells into shadow,
// with the paper itself left for the light.  Every spot of the print is paper, the dark
// block, or the light block printed over it; put() makes a shape print as one of the
// three whatever was there before, so a picture is laid back to front like paint.
//
// Four pictures: the town of Delft across its harbour (a canal slate and a sunlit shell),
// the little street of brick house fronts (a brick and a pale stone), the kitchen maid
// pouring milk (a green-grey and a straw), and the woman testing an empty balance by a
// curtained window (an umber and a pewter blue-grey).  The dark block prints first, the
// light one over it.  Nothing is red, nothing near the key black.
//
// Shapes are laid out in units of U (the plate height on a wide plate, less on a narrow
// one) up from the ground line; positions across are fractions of W, or U from an edge.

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

function rect(x0, y0, x1, y1) {
  return orient([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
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
function rows(r, [x0, x1, y0, y1], ang, gap, step, { wave = 0, freq = 0, jit = 0.2, phase = null } = {}) {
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
  for (let t = t0 + gap * (phase === null ? r() * 0.5 : phase); t <= t1; t += gap * (1 + (r() - 0.5) * jit)) {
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

// A tapering stroke (mast, pole, arm) added to the current path: w0 wide at its first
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

// A lens of cloud or haze along a curve: n points from x0 to x1 on y = f(x), half-width w
// at the middle, pointed at both ends.
function streak(f, x0, x1, w, n = 12, pow = 0.7) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = lerp(x0, x1, t);
    out.push([x, f(x), w * Math.sin(Math.PI * t) ** pow]);
  }
  return out;
}

// A shape given in local units: S(list of [u, v]) with u across and v up, scaled by s and
// set at (x, y).
function local(x, y, s) {
  return (pts) => orient(pts.map(([u, v]) => [x + u * s, y - v * s]));
}

// The top edge of a set of polygons, sampled every d across [x0, x1] (base where none).
function skylineOf(shapes, x0, x1, d, base) {
  const n = Math.ceil((x1 - x0) / d) + 2;
  const v = new Float32Array(n).fill(base);
  for (const s of shapes) {
    for (let i = 0; i < s.length; i++) {
      const [ax, ay] = s[i];
      const [bx, by] = s[(i + 1) % s.length];
      if (ax === bx) continue;
      const lo = Math.max(0, Math.ceil((Math.min(ax, bx) - x0) / d));
      const hi = Math.min(n - 1, Math.floor((Math.max(ax, bx) - x0) / d));
      for (let k = lo; k <= hi; k++) {
        const y = ay + ((by - ay) * (x0 + k * d - ax)) / (bx - ax);
        if (y < v[k]) v[k] = y;
      }
    }
  }
  return (x) => {
    const t = clamp((x - x0) / d, 0, n - 1.0001);
    const i = Math.floor(t);
    return v[i] + (v[i + 1] - v[i]) * (t - i);
  };
}

// ---- rooms ----------------------------------------------------------------------------------

// A room seen from inside: the window wall on the left running back to the corner, a back
// wall across the plate, a tiled floor and, on a tall plate, the beams of the ceiling.
// The back wall is a flat of the light ink ruled at the slant of the light: the cuts open
// to paper toward the window and swell into the dark away from it.  tone(x, y) gives the
// wall's darkness, from -1 (paper) through 0 (the light ink) to 1 (the dark).
function room(put, r, m, { tone, glow = null, glowReach = 1.2, tileTone = 0, ang = 0.42, ceiling = 1.0, winTop = 0.8, winSill = 0.34, cols = 2, tile = 0.075 }) {
  const { W, H, U, X, Y, g, step, sw } = m;
  const xc = Math.max(X(0.085), U * 0.16); // the corner
  const yF = Y(0.07); // the foot of the back wall
  const yC = Y(ceiling); // its top
  const vx = Math.max(X(0.42), U * 0.66); // the eye: everything recedes toward here
  const vy = Y(0.3);
  // a height on the corner, carried forward along the window wall to x
  const side = (x, y) => vy + ((y - vy) * (vx - x)) / (vx - xc);
  const xa = xc * 0.14;
  const xb = xc * 0.86;
  const at = (s, h) => {
    const x = lerp(xa, xb, s);
    return [x, lerp(side(x, Y(winSill)), side(x, Y(winTop)), h)];
  };
  const win = orient([at(0, 0), at(1, 0), at(1, 1), at(0, 1)]);
  const wall = orient([[xc, yF], [xc, yC], [W + 20, yC], [W + 20, yF]]);
  const sideWall = orient([[-20, side(-20, yF)], [xc, yF], [xc, yC], [-20, side(-20, yC)]]);
  const floor = orient([[-20, side(-20, yF)], [xc, yF], [W + 20, yF], [W + 20, H + 20], [-20, H + 20]]);

  // the back wall: with glow(x, y), paper ruled dark, the light ink only in a warm glow
  // laid between the cuts; without, a flat of the light ink ruled both ways
  {
    const box = [xc - 4, W + 20, Math.max(-10, yC) - 4, yF + 4];
    const gd = Math.max(6, U * 0.012);
    const T = grid(tone, box, gd);
    const gw = g * 1.15;
    const lines = rows(r, box, ang, gw, step * 2.5, { jit: 0.08 });
    const on = (x, y) => x > xc && y > yC && y < yF;
    if (glow) {
      const G = grid(glow, box, gd);
      const half = rows(r, [box[0], Math.min(box[1], xc + U * glowReach), box[2], box[3]], ang, gw, step * 2, { jit: 0.08 });
      // (laid on bare paper, so the dark goes down first and nothing need be cut)
      put.plain(swelled(lines, (x, y) => (on(x, y) ? gw * 0.5 * clamp(T(x, y)) : 0), 0.3));
      put('light', swelled(half, (x, y) => (on(x, y) ? gw * 0.5 * clamp(G(x, y)) : 0), 0.3));
    } else {
      put.both((c) => fillAll(c, [wall]));
      put.cut(swelled(lines, (x, y) => (on(x, y) ? gw * 0.5 * clamp(T(x, y)) : 0), 0.3));
      put('paper', swelled(lines, (x, y) => (on(x, y) ? gw * 0.5 * clamp(-T(x, y)) : 0), 0.3));
    }
  }
  // the ceiling, if the plate is tall enough to show it: dark, its beams running back
  if (yC > 0) {
    const ceil = orient([[-20, side(-20, yC)], [xc, yC], [W + 20, yC], [W + 20, -20], [-20, -20]]);
    put.both((c) => fillAll(c, [ceil]));
    put.cut(within([ceil], swelled(rows(r, [-20, W + 20, -20, yC], 0, g, step), (x, y) => g * 0.5 * clamp(0.35 + 0.4 * smooth(yC, yC - U * 0.3, y)), 0.3)));
    const beams = [];
    for (let k = -8; k < 30; k++) {
      const x = xc + k * U * 0.11;
      if (x > W + U) break;
      const far = (y) => [vx + ((x - vx) * (y - vy)) / (yC - vy), y];
      beams.push([far(yC), far(-20)]);
    }
    put('dark', within([ceil], (c) => strokeAll(c, beams, sw * 3, false)));
    put('paper', within([ceil], (c) => strokeAll(c, beams.map(([a, b]) => [[a[0] - sw * 2, a[1]], [b[0] - sw * 2, b[1]]]), sw * 0.8, false)));
    put('paper', (c) => strokeAll(c, [[[xc, yC], [W + 20, yC]]], sw * 1.2, false));
  }
  // the window wall, in its own shade; the window's deep reveal and sill catching the day
  {
    const lines = rows(r, [-20, xc, Math.max(-20, side(-20, yC)), side(-20, yF)], Math.PI / 2, g * 0.9, step, { jit: 0.05 });
    put.both((c) => fillAll(c, [sideWall]));
    put.cut(swelled(lines, (x, y) => (inside(win, x, y) ? 0 : g * 0.45 * clamp(0.45 + 0.25 * smooth(xc, 0, x) + 0.3 * smooth(Y(winSill), yF, y))), 0.3));
  }
  // the window: paper daylight, leaded in small panes, in a heavy frame
  const leads = [];
  const frames = [];
  {
    const ns = cols * 4;
    const nh = 10;
    for (let i = 1; i < ns; i++) leads.push([at(i / ns, 0), at(i / ns, 1)]);
    for (let j = 1; j < nh; j++) leads.push([at(0, j / nh), at(1, j / nh)]);
    for (let i = 1; i < cols; i++) frames.push([at(i / cols, 0), at(i / cols, 1)]);
    frames.push([at(0, 0.62), at(1, 0.62)]);
  }
  put('paper', (c) => fillAll(c, [win]));
  put('dark', (c) => {
    strokeAll(c, leads, sw * 0.5, false);
    strokeAll(c, frames, sw * 2.4, false);
    strokeAll(c, [win], sw * 2.6);
  });
  // the reveal: the sill and the jamb toward the corner, lit
  {
    const [x0, y0] = at(0, 0);
    const [x1, y1] = at(1, 0);
    const [x2, y2] = at(1, 1);
    const d = U * 0.022;
    put('light', (c) => fillAll(c, [orient([[x0, y0 + sw], [x1, y1 + sw], [x1 + d * 0.5, y1 + d], [x0 + d * 0.2, y0 + d * 1.2]]), orient([[x1 + sw, y1], [x2 + sw, y2], [x2 + d * 0.8, y2 + d * 0.3], [x1 + d * 0.8, y1 + d * 0.6]])]));
    put('paper', (c) => strokeAll(c, [[[x0, y0 + sw * 2], [x1, y1 + sw * 2]]], sw * 1.4, false));
  }
  // the corner, a seam of shadow
  put('dark', (c) => strokeAll(c, [[[xc, yC], [xc, yF]]], sw * 1.2, false));

  // the floor: square tiles, light and paper by turns, their courses running back to the
  // eye, ruled darker away from the window; a row of glazed tiles along the wall's foot
  {
    const tw = U * tile;
    const ys = [];
    for (let j = 0; j < 40; j++) {
      const y = vy + (yF - vy) / (1 - j * 0.1);
      if (y > H + 40 || y < vy) break;
      ys.push(y);
    }
    const xsAt = (x0, y) => vx + ((x0 - vx) * (y - vy)) / (yF - vy);
    const lightT = [];
    const cells = [];
    const joints = [];
    for (let i = -80; i < 120; i++) {
      const xk = xc + i * tw;
      if (xsAt(xk, H + 40) > W + 40 && xk > vx) break;
      if (xsAt(xk, yF) > -tw) joints.push([[xsAt(xk, yF), yF], [xsAt(xk, H + 40), H + 40]]);
      for (let j = 0; j < ys.length - 1; j++) {
        if ((i + j) % 2) continue;
        const a = ys[j];
        const b = ys[j + 1];
        const q = orient([[xsAt(xk, a), a], [xsAt(xk + tw, a), a], [xsAt(xk + tw, b), b], [xsAt(xk, b), b]]);
        if (q.every(([x]) => x < -20) || q.every(([x]) => x > W + 20)) continue;
        lightT.push(q);
        cells.push([xk, a, b]);
      }
    }
    for (const y of ys) joints.push([[-20, y], [W + 20, y]]);
    // (a mid-tone ink rules its tiles, so the floor stays a quiet half-tone)
    put('paper', (c) => fillAll(c, [floor]));
    if (tileTone) {
      // level cuts across each tile, worked out here rather than clipped: thinner toward the
      // window, and stopped where the floor meets the window wall
      const yA = side(-20, yF);
      const edge = (y) => (y >= yA ? -20 : xc + ((y - yF) * (-20 - xc)) / (yA - yF));
      const bars = [];
      for (const [xk, a, b] of cells) {
        for (let y = yF + g * (0.5 + Math.floor((a - yF) / g)); y < b; y += g) {
          if (y <= a) continue;
          const x0 = Math.max(xsAt(xk, y), edge(y));
          const x1 = xsAt(xk + tw, y);
          if (x1 <= x0 || x1 < -20 || x0 > W + 20) continue;
          const hw = g * 0.42 * clamp(tileTone - 0.25 * smooth(xc + U * 1.5, xc, (x0 + x1) / 2));
          if (hw < 0.3) continue;
          bars.push([[x0, y - hw], [x1, y - hw], [x1, y + hw], [x0, y + hw]]);
        }
      }
      put.over((c) => fillAll(c, bars));
    }
    else put.over(within([floor], (c) => fillAll(c, lightT)));
    put('dark', within([floor], (c) => strokeAll(c, joints, sw * 0.6, false)));
    // the glazed tiles of the skirting
    const ty = U * 0.026;
    const sk = [];
    for (let x = xc + U * 0.003; x < W + 20; x += ty) sk.push(rect(x, yF - ty, x + ty, yF));
    put('light', (c) => fillAll(c, sk));
    put('dark', (c) => strokeAll(c, sk, sw * 0.6));
  }
  return { xc, yF, yC, vx, vy, side, win, at };
}

// ---- View of Delft (c. 1660-61) -----------------------------------------------------------

function viewOfDelft(P, W, H, { horizon = 0.62 } = {}) {
  const put = press(P, 'slate', 'shell');
  const r = rng(1660);
  const nz = noise(61);
  const U = Math.min(H, W / 1.5);
  const hz = H * horizon;
  const X = (u) => u * W;
  const Y = (v) => hz - v * U;
  const g = Math.max(4.2, U * 0.0088);
  const step = Math.max(4, U * 0.016);
  const sw = Math.max(1, U * 0.0022);
  const yW = Y(0.19); // the far shore, where the town stands in the water
  // the two city gates, the bridge between them, and the new church's tower behind, where
  // the sun breaks through onto the roofs
  const gA = Math.max(X(0.3), U * 0.42);
  const gB = Math.max(X(0.58), gA + U * 0.42);
  const kx = lerp(gA, gB, 0.56);
  const sun = (x) => bell(x, kx - U * 0.05, U * 0.5);

  // the town, built first so that the sky, the water and the reflections all know it
  const front = []; // walls and roofs in shadow
  const lit = []; // roofs in the sun
  const eaves = []; // lines cut along the eaves and ridges
  const holes = []; // arches and the clock, where the light shows through
  const rh = rng(17);
  {
    const zones = [[gA - U * 0.1, gA + U * 0.21], [gB - U * 0.13, gB + U * 0.12], [kx - U * 0.03, kx + U * 0.03]];
    const free = (a, b) => zones.every(([z0, z1]) => b < z0 || a > z1);
    // behind: long roofs in the sun, in the middle of the town
    for (let x = kx - U * 0.9; x < kx + U * 0.9; ) {
      const w = U * (0.07 + rh() * 0.1);
      const h = U * (0.06 + rh() * 0.035) * (0.75 + 0.35 * sun(x + w / 2));
      const rH = U * (0.02 + rh() * 0.015);
      if (sun(x + w / 2) > 0.2) lit.push(orient([[x, yW], [x, yW - h], [x + rH, yW - h - rH], [x + w - rH, yW - h - rH], [x + w, yW - h], [x + w, yW]]));
      x += w * (0.75 + rh() * 0.2);
    }
    // the front: long roofs side on, and gable ends, pointed or stepped; chimneys
    for (let x = -U * 0.03; x < W + U * 0.03; ) {
      const w = U * (0.045 + rh() * 0.065);
      if (!free(x, x + w)) {
        x += U * 0.012;
        continue;
      }
      const h = U * (0.03 + rh() * 0.028);
      const y = yW - h;
      const kind = rh();
      let ytop = y;
      if (kind < 0.6) {
        const rH = U * (0.018 + rh() * 0.02);
        front.push(rect(x, yW + 1, x + w, y));
        const roof = orient([[x - sw, y + sw], [x + rH * 0.7, y - rH], [x + w - rH * 0.7, y - rH], [x + w + sw, y + sw]]);
        (sun(x + w / 2) > 0.35 && rh() < 0.8 ? lit : front).push(roof);
        eaves.push([[x, y], [x + w, y]]);
        ytop = y - rH;
      } else {
        const peak = y - w * (0.5 + rh() * 0.3);
        const pts = [[x, yW + 1], [x, y]];
        if (kind < 0.72) {
          for (let i = 1; i <= 3; i++) {
            const yy = lerp(y, peak, i / 3);
            pts.push([x + w * (i - 1) / 6, yy], [x + (w * i) / 6, yy]);
          }
          pts.push([x + w * 0.5, peak - U * 0.006]);
          for (let i = 3; i >= 1; i--) {
            const yy = lerp(y, peak, i / 3);
            pts.push([x + w - (w * i) / 6, yy], [x + w - (w * (i - 1)) / 6, yy]);
          }
        } else pts.push([x + w / 2, peak]);
        pts.push([x + w, y], [x + w, yW + 1]);
        front.push(orient(pts));
        ytop = peak;
      }
      if (rh() < 0.35) {
        const cx = x + w * (0.2 + rh() * 0.6);
        front.push(rect(cx, Math.max(ytop, y - U * 0.02) - U * 0.012, cx + U * 0.007, y));
      }
      x += w * (0.96 + rh() * 0.08);
    }
  }
  // the Schiedam gate: a broad gatehouse under a hipped roof, its clock tower and lantern,
  // and the low arches of the bridge running on to the right
  const G = (u, v) => [gA + u * U, yW - v * U];
  front.push(orient([G(-0.08, -0.01), G(-0.08, 0.085), G(-0.06, 0.12), G(0.06, 0.12), G(0.08, 0.085), G(0.08, -0.01)]));
  front.push(orient([G(-0.016, 0.1), G(-0.016, 0.165), G(-0.02, 0.165), G(-0.012, 0.18), G(-0.006, 0.18), G(-0.006, 0.195), G(0, 0.215), G(0.006, 0.195), G(0.006, 0.18), G(0.012, 0.18), G(0.02, 0.165), G(0.016, 0.165), G(0.016, 0.1)]));
  front.push(orient([G(0.075, -0.01), G(0.075, 0.05), G(0.09, 0.07), G(0.19, 0.07), G(0.21, 0.04), G(0.21, -0.01)]));
  holes.push(ell(...G(0, 0.142), U * 0.008, U * 0.008, 12));
  const arch = (x0, x1, y0, h) => {
    const pts = [[x0, y0 + 2]];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      pts.push([lerp(x0, x1, t), y0 - h * Math.sin(Math.PI * t) ** 0.5]);
    }
    pts.push([x1, y0 + 2]);
    return orient(pts);
  };
  holes.push(arch(gA - U * 0.02, gA + U * 0.02, yW, U * 0.05));
  for (let k = 0; k < 3; k++) holes.push(arch(gA + U * (0.105 + k * 0.034), gA + U * (0.127 + k * 0.034), yW, U * 0.02));
  eaves.push([G(-0.08, 0.085), G(0.08, 0.085)], [G(0.075, 0.05), G(0.21, 0.04)]);
  // the Rotterdam gate: a gabled block between two slim towers with pointed caps
  const R = (u, v) => [gB + u * U, yW - v * U];
  front.push(orient([R(-0.07, -0.01), R(-0.07, 0.08), R(-0.035, 0.08), R(-0.035, 0.1), R(0, 0.135), R(0.035, 0.1), R(0.035, 0.08), R(0.07, 0.08), R(0.07, -0.01)]));
  for (const s of [-1, 1]) {
    const u = s * 0.088;
    front.push(orient([R(u - 0.022, -0.01), R(u - 0.022, 0.13), R(u - 0.027, 0.13), R(u, 0.205), R(u + 0.027, 0.13), R(u + 0.022, 0.13), R(u + 0.022, -0.01)]));
    eaves.push([R(u - 0.024, 0.13), R(u + 0.024, 0.13)]);
  }
  holes.push(arch(gB - U * 0.018, gB + U * 0.018, yW, U * 0.045));
  // the old church's spire away on the left
  {
    const sx = Math.max(X(0.11), U * 0.16);
    front.push(orient([[sx - U * 0.012, yW], [sx - U * 0.012, yW - U * 0.15], [sx - U * 0.006, yW - U * 0.165], [sx, yW - U * 0.225], [sx + U * 0.006, yW - U * 0.165], [sx + U * 0.012, yW - U * 0.15], [sx + U * 0.012, yW]]));
  }
  // the new church's tower, lit by the sun: square stages, a lantern and a slim spire
  const K = (u, v) => [kx + u * U, yW - v * U];
  const kerk = orient([
    K(-0.03, 0.04), K(-0.03, 0.15), K(-0.024, 0.155), K(-0.024, 0.205), K(-0.017, 0.21), K(-0.017, 0.24), K(-0.011, 0.245),
    K(-0.011, 0.262), K(-0.004, 0.268), K(0, 0.32), K(0.004, 0.268), K(0.011, 0.262), K(0.011, 0.245), K(0.017, 0.24),
    K(0.017, 0.21), K(0.024, 0.205), K(0.024, 0.155), K(0.03, 0.15), K(0.03, 0.04),
  ]);
  const skyline = skylineOf([...front, ...lit, kerk], -20, W + 20, 3, yW);
  const frontTop = skylineOf(front, -20, W + 20, 3, yW);
  const litTop = skylineOf([...lit, kerk], -20, W + 20, 3, yW);

  // the sky: a big quiet sky ruled level, heavy with cloud overhead and clearing low down,
  // opening above the sunlit church; two great banks of cumulus, crisp along their tops
  // and ruled dark in their bellies, and long low streaks over the roofs
  // (a bank of cumulus: billows heaped along an arc over a flat base, at fraction f of
  // the sky's height, w wide and h high)
  const skyH = yW + 10;
  const rc = rng(23);
  const bank = (x, f, w, h, n = 7) => {
    const y = yW - f * skyH;
    const lobes = [[x, y - h * 0.15, w * 0.5, h * 0.28]];
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const lx = x + (t - 0.5) * w * 0.85;
      const rise = Math.sin(Math.PI * t) ** 0.7;
      const rad = h * (0.28 + 0.32 * rise) * (0.8 + rc() * 0.4);
      lobes.push([lx, y - h * 0.2 - rise * h * 0.45, rad * 1.25, rad]);
    }
    return { y, lobes };
  };
  const ch = Math.min(U * 0.16, skyH * 0.3);
  const banks = [
    bank(Math.max(X(0.2), U * 0.3), 0.5, ch * 4, ch, 8),
    bank(Math.min(kx + U * 0.62, W - U * 0.15), 0.56, ch * 4.4, ch * 0.9, 8),
    bank(X(0.06), 0.25, U * 0.5, U * 0.03, 3),
    bank(kx + U * 0.25, 0.27, U * 0.6, U * 0.028, 4),
  ];
  if (W > U * 2.4) banks.push(bank(W - U * 0.2, 0.36, U * 0.5, U * 0.05, 4));
  const sbox = [-20, W + 20, -10, yW + 2];
  const gd = Math.max(6, U * 0.012);
  // how far inside a cloud (m > 0), and how far down into its belly
  const cloudAt = (x, y) => {
    let m = -1;
    let belly = 0;
    for (const b of banks) {
      let k = -1;
      for (const [cx, cy, rx, ry] of b.lobes) k = Math.max(k, 1 - ((x - cx) / rx) ** 2 - ((y - cy) / ry) ** 2);
      if (k > m) {
        m = k;
        belly = smooth(b.y - U * 0.035, b.y + U * 0.005, y);
      }
    }
    return [m + 0.08 * nz(x / (U * 0.03), y / (U * 0.03), 2), belly];
  };
  const M = grid((x, y) => cloudAt(x, y)[0], sbox, gd);
  const Bl = grid((x, y) => cloudAt(x, y)[1], sbox, gd);
  const D = grid((x, y) => {
    const up = clamp((yW - y) / skyH);
    const n = nz(x / (U * 0.3), y / (U * 0.12), 3);
    const open = bell(x, kx - U * 0.1, U * 0.4) * bell(y, lerp(yW, 0, 0.42), U * 0.14);
    // clear and pale low down, a ruled blue overhead, heavy cloud along the top
    const t = 0.08 + 0.2 * smooth(0, 0.4, up) + 0.6 * smooth(0.72, 1.0, up + 0.12 * n) - 0.2 * open + 0.04 * n;
    const m = M(x, y);
    return clamp(m > 0 ? 0.55 * Bl(x, y) * smooth(0, 0.15, m) : t);
  }, sbox, gd);
  const Lt = grid((x, y) => {
    const m = M(x, y);
    const rim = m > 0 ? smooth(0.0, 0.04, m) * smooth(0.22, 0.08, m) * (1 - Bl(x, y)) * (0.5 + 0.5 * sun(x)) : 0;
    return 0.6 * smooth(Y(0.34), Y(0.2), y) * (0.4 + 0.6 * sun(x)) + 0.1 * nz(x / (U * 0.2), y / (U * 0.03), 2) + 1.1 * rim;
  }, sbox, gd);
  {
    const lines = rows(r, sbox, 0, g, step, { wave: g * 0.08, freq: 4 / U, phase: 0, jit: 0.1 });
    const half = lines.map((pts) => pts.map(([x, y]) => [x, y + g / 2]));
    const sky = (x, y) => y < skyline(x) - sw;
    put.plain(swelled(lines, (x, y) => (sky(x, y) ? g * 0.5 * D(x, y) : 0), 0.3));
    put('light', swelled(half, (x, y) => (sky(x, y) ? g * 0.45 * clamp(Lt(x, y)) : 0), 0.3));
  }

  // the town: the sunlit roofs, the dark front over them with its eaves cut, the light
  // through the arches, and the tower in the sun, its shadow side ruled
  put('light', (c) => fillAll(c, [...lit, kerk]));
  put('dark', swelled(rows(r, [kx - U, kx + U, yW - U * 0.15, yW], 0, g * 0.75, step * 0.5), (x, y) => (y > litTop(x) + sw * 1.5 ? g * 0.2 * clamp(0.35 + 0.6 * nz(x / (U * 0.03), y / (U * 0.015), 1) + 0.6 * (1 - sun(x))) : 0), 0.25));
  put('dark', (c) => fillAll(c, front));
  put('paper', (c) => strokeAll(c, eaves, sw * 0.6, false));
  put('light', (c) => fillAll(c, holes));
  // the tower: its sunny face paper, the cornices cut, the shadow side ruled, the openings
  put('paper', within([kerk], (c) => c.fillRect(kx - U * 0.04, yW - U * 0.33, U * 0.032, U * 0.3)));
  put('dark', within([kerk], swelled(rows(r, [kx - U * 0.04, kx + U * 0.04, yW - U * 0.33, yW], 0, g * 0.55, step * 0.25), (x) => (x > kx + U * 0.006 ? g * 0.3 : 0), 0.2)));
  put('dark', (c) => {
    strokeAll(c, [0.15, 0.205, 0.24].map((v) => [K(-0.03, v), K(0.03, v)]), sw * 0.8, false);
    fillAll(c, [[-0.014, 0.08, 0.05], [0.006, 0.08, 0.05], [-0.012, 0.165, 0.03], [0.004, 0.165, 0.03], [-0.004, 0.215, 0.018]].map(([u, v, h]) => rect(...K(u, v + h), ...K(u + 0.008, v))));
  });

  // the water: still, ruled level, pale where it mirrors the sky and dark under the town,
  // the reflections drawn straight down and broken by the faintest swell
  const yB = Y(0.035); // the near bank
  const boats = [];
  {
    const boat = (x, y, s, mast) => {
      const S = local(x, y, s * U);
      return {
        x,
        y,
        w: s * U * 0.6,
        hull: S([[-0.55, 0.0], [0.45, 0.0], [0.62, 0.2], [0.4, 0.14], [-0.4, 0.14], [-0.6, 0.22]]),
        cabin: S([[-0.48, 0.13], [-0.48, 0.3], [-0.22, 0.3], [-0.22, 0.13]]),
        mast: mast ? [[S([[0.05, 0.14]])[0], S([[0.03, mast]])[0]], s * U * 0.035, s * U * 0.015] : null,
      };
    };
    boats.push(boat(gB + U * 0.2, yW + U * 0.022, 0.15, 1.05), boat(gB + U * 0.37, yW + U * 0.03, 0.13, 1.2), boat(gA - U * 0.24, yW + U * 0.04, 0.09, 0));
  }
  {
    const lines = [];
    for (let y = yW + sw; y < H + 10; y += g * lerp(0.85, 1.25, smooth(yW, hz, y))) {
      const pts = [];
      const ph = r() * TAU;
      for (let x = -20 - r() * step; x <= W + 20; x += step) pts.push([x, y + g * 0.05 * Math.sin(x / (U * 0.05) + ph)]);
      lines.push(pts);
    }
    const half = lines.map((pts) => pts.map(([x, y]) => [x, y + g * 0.45]));
    const boatShade = (x, y) => {
      let m = 0;
      for (const b of boats) m = Math.max(m, bell(x, b.x, b.w) * smooth(b.y + U * 0.035, b.y, y) * smooth(b.y - U * 0.004, b.y + U * 0.002, y));
      return m;
    };
    const dark = (x, y) => {
      const d = y - yW;
      const n = nz(x / (U * 0.015), y / (U * 0.004), 1);
      let t = Math.max(0.75 / g, 0.1 + 0.06 * nz(x / (U * 0.25), y / (U * 0.02), 2));
      if (d < (yW - frontTop(x)) * 1.05) t = 0.78 + 0.35 * n;
      else if (d < (yW - litTop(x)) * 1.02) t = 0.05;
      t = Math.max(t, boatShade(x, y) * (0.8 + 0.3 * n));
      return clamp(t) * smooth(yW, yW + sw * 2, y);
    };
    const light = (x, y) => {
      const d = y - yW;
      if (d > (yW - frontTop(x)) * 1.05 && d < (yW - litTop(x)) * 1.02) return 0.75 + 0.3 * nz(x / (U * 0.02), y / (U * 0.005), 1);
      return 0.4 * sun(x) * smooth(yW + U * 0.16, yW + U * 0.03, y) * (0.6 + 0.5 * nz(x / (U * 0.1), y / (U * 0.01), 2));
    };
    put.plain(swelled(lines, (x, y) => g * 0.5 * dark(x, y), 0.3));
    put('light', swelled(half, (x, y) => g * 0.45 * clamp(light(x, y)), 0.3));
    put('paper', (c) => strokeAll(c, [[[-20, yW + sw * 0.5], [W + 20, yW + sw * 0.5]]], sw * 0.7, false));
  }

  // the boats moored under the gates, outlined in paper against the water
  put('paper', (c) => {
    strokeAll(c, boats.flatMap((b) => [b.hull, b.cabin]), sw * 1.6);
    horns(c, boats.filter((b) => b.mast).map((b) => b.mast), sw * 0.8);
  });
  put('dark', (c) => {
    fillAll(c, boats.flatMap((b) => [b.hull, b.cabin]));
    horns(c, boats.filter((b) => b.mast).map((b) => b.mast));
  });

  // the near bank: a spit of sand on the left, and townsfolk talking at the water's edge
  {
    const e = Math.max(X(0.3), U * 0.5);
    const top = [];
    const bot = [];
    for (let x = -20; x <= e; x += step) {
      const t = smooth(e * 0.55, e, x);
      top.push([x, yB + U * 0.003 * nz(x / (U * 0.06), 3.3) + U * 0.022 * t]);
      bot.push([x, yB + U * (0.07 - 0.045 * t)]);
    }
    const land = orient([...top, ...bot.reverse()]);
    put('light', (c) => fillAll(c, [land]));
    put('dark', within([land], swelled(rows(r, [-20, e, yB - U * 0.02, yB + U * 0.08], 0.03, g, step * 0.5), (x, y) => g * 0.3 * clamp(0.1 + 0.5 * smooth(yB + U * 0.01, yB + U * 0.07, y) + 0.3 * nz(x / (U * 0.05), y / (U * 0.02), 2)), 0.25)));
    put('dark', (c) => strokeAll(c, [top], sw * 0.8, false));
    const people = [];
    const caps = [];
    const fx = Math.max(X(0.07), U * 0.11);
    for (const [u, k, cap, wide] of [[0, 1, 1, 1], [0.03, 0.96, 1, 1], [0.075, 1.06, 0, 0], [0.24, 0.9, 1, 1]]) {
      const x = fx + u * U;
      const y = yB + U * 0.002;
      const h = U * 0.05 * k;
      const w = h * (wide ? 0.27 : 0.17);
      const S = local(x, y, h);
      people.push(S([[-w / h, 0], [-0.13, 0.55], [-0.11, 0.74], [0.11, 0.74], [0.13, 0.55], [w / h, 0]]));
      people.push(ell(x, y - h * 0.83, h * 0.085, h * 0.095, 10));
      if (cap) caps.push(ell(x - h * 0.01, y - h * 0.86, h * 0.095, h * 0.075, 10));
      else people.push(ell(x, y - h * 0.9, h * 0.15, h * 0.03, 10));
    }
    put('paper', (c) => strokeAll(c, people, sw * 1.4));
    put('dark', (c) => fillAll(c, people));
    put('paper', (c) => fillAll(c, caps));
  }
}

// ---- The Little Street (c. 1658) --------------------------------------------------------

function littleStreet(P, W, H, { horizon = 0.62 } = {}) {
  const put = press(P, 'brick', 'stone');
  const r = rng(1657);
  const nz = noise(57);
  const U = Math.min(H, W / 1.5);
  const hz = H * horizon;
  const X = (u) => u * W;
  const Y = (v) => hz - v * U;
  const g = Math.max(4.2, U * 0.0085);
  const step = Math.max(4, U * 0.014);
  const sw = Math.max(1, U * 0.0022);
  const yS = Y(0.03); // the foot of the house fronts, where the pavement begins
  const mx = Math.max(X(0.42) - U * 0.23, U * 0.52); // the big house's left edge
  const mw = U * 0.46;

  // the houses, left to right: [x, width, eaves height, gable kind, gable height, plinth]
  const houses = [];
  {
    // to the left of the passage: the low house with the whitewashed wall and the vine
    const lw = U * 0.4;
    houses.push({ x: mx - lw, w: lw, h: 0.25, gable: 'roof', gh: 0.09, plinth: 0.13, kind: 'low' });
    let x = mx - lw;
    const rh = rng(5);
    let i = 0;
    while (x > -U * 0.05) {
      const w = U * (0.3 + rh() * 0.06);
      x -= w;
      houses.unshift({ x, w, h: 0.23 + rh() * 0.05, gable: ['plain', 'bell'][i % 2], gh: 0.11 + rh() * 0.04, plinth: 0.06, kind: 'side', white: i++ % 2 === 1 });
    }
    houses.push({ x: mx, w: mw, h: 0.33, gable: 'step', gh: 0.2, plinth: 0.085, kind: 'main' });
    x = mx + mw;
    i = 0;
    while (x < W + U * 0.05) {
      const w = U * (0.3 + rh() * 0.07);
      houses.push({ x, w, h: 0.24 + rh() * 0.05, gable: ['bell', 'roof', 'step', 'plain'][i % 4], gh: 0.1 + rh() * 0.05, plinth: 0.065, kind: 'side', white: i++ % 3 === 1 });
      x += w;
    }
  }
  const front = (h) => {
    const x0 = h.x;
    const x1 = h.x + h.w;
    const ye = Y(0.03 + h.h);
    const yg = ye - h.gh * U;
    const cx = (x0 + x1) / 2;
    const pts = [[x0, yS], [x0, ye]];
    if (h.gable === 'step') {
      const n = 4;
      for (let i = 0; i < n; i++) {
        const a = lerp(x0 + h.w * 0.04, cx - h.w * 0.08, i / n);
        const yy = lerp(ye, yg, (i + 1) / (n + 0.6));
        pts.push([a, yy + U * 0.0], [a, yy], [lerp(x0 + h.w * 0.04, cx - h.w * 0.08, (i + 1) / n), yy]);
      }
      pts.push([cx - h.w * 0.08, yg], [cx + h.w * 0.08, yg]);
      for (let i = n - 1; i >= 0; i--) {
        const yy = lerp(ye, yg, (i + 1) / (n + 0.6));
        pts.push([lerp(x1 - h.w * 0.04, cx + h.w * 0.08, (i + 1) / n), yy], [lerp(x1 - h.w * 0.04, cx + h.w * 0.08, i / n), yy]);
      }
    } else if (h.gable === 'bell') {
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        const a = Math.PI * t;
        const ww = h.w * (0.5 - 0.3 * Math.sin(a) ** 0.5);
        pts.push([cx - Math.cos(a) * ww, lerp(ye, yg, Math.sin(a) ** 0.8)]);
      }
    } else if (h.gable === 'plain') {
      pts.push([cx, yg]);
    } else {
      // a roof seen from the front: the tiles slope back from the eaves
      pts.push([x0 + h.w * 0.02, ye], [x0 + h.w * 0.12, yg], [x1 - h.w * 0.12, yg], [x1 - h.w * 0.02, ye]);
    }
    pts.push([x1, ye], [x1, yS]);
    return orient(pts);
  };
  const shapes = houses.map(front);
  const skyline = skylineOf(shapes, -20, W + 20, 3, yS);

  // the sky: a pale grey overcast of the light ink, opening to paper in long soft clouds
  {
    const box = [-20, W + 20, -10, Y(0.3)];
    const T = grid((x, y) => {
      const n = nz(x / (U * 0.5), y / (U * 0.12), 3);
      return clamp(0.55 + 0.9 * n + 0.25 * smooth(Y(0.5), Y(0.95), y) - 0.25 * smooth(Y(0.42), Y(0.3), y));
    }, box, Math.max(6, U * 0.014));
    const lines = rows(r, box, 0, g * 1.1, step * 2, { wave: g * 0.1, freq: 3 / U, jit: 0.1 });
    const sky = (x, y) => y < skyline(x) - sw;
    put('light', swelled(lines, (x, y) => (sky(x, y) ? g * 0.6 * T(x, y) : 0), 0.3));
  }

  // the house fronts: brick, ruled in courses with fine cut lines, the plinths and the low
  // house's walls whitewashed, the gables' copings cut clean
  const whites = [];
  const copings = [];
  for (let i = 0; i < houses.length; i++) {
    const h = houses[i];
    const ye = Y(0.03 + h.h);
    if (h.white) whites.push(shapes[i]);
    else if (h.kind === 'low') whites.push(rect(h.x, Y(0.03 + h.plinth + 0.02), h.x + h.w, yS));
    else whites.push(rect(h.x, Y(0.03 + h.plinth), h.x + h.w, yS));
    if (h.gable !== 'roof') copings.push(shapes[i].filter(([, y]) => y < ye + 1));
  }
  put('dark', (c) => fillAll(c, shapes));
  {
    // brick: faint courses of the light ink, finer low down, gone in the shade of the eaves
    const lines = rows(r, [-20, W + 20, Y(0.62), yS], 0, g * 0.75, step * 2.5, { jit: 0.05 });
    put('light', swelled(lines, (x, y) => (y > skyline(x) + U * 0.02 ? g * 0.16 * clamp(0.7 + 0.5 * nz(x / (U * 0.08), y / (U * 0.05), 2) - 0.4 * smooth(Y(0.2), Y(0.5), y)) : 0), 0.25));
  }
  // the low house's roof: tiles ruled down the slope
  {
    const low = houses.find((h) => h.kind === 'low');
    const roof = orient([[low.x, Y(0.03 + low.h)], [low.x + low.w * 0.12, Y(0.03 + low.h + low.gh)], [low.x + low.w * 0.88, Y(0.03 + low.h + low.gh)], [low.x + low.w, Y(0.03 + low.h)]]);
    put('light', within([roof], swelled(rows(r, [low.x, low.x + low.w, Y(0.5), Y(0.2)], Math.PI / 2, g * 0.9, step), () => g * 0.2, 0.2)));
    put('paper', (c) => strokeAll(c, [[[low.x, Y(0.03 + low.h) + sw], [low.x + low.w, Y(0.03 + low.h) + sw]]], sw * 2, false));
  }
  put('paper', (c) => fillAll(c, whites));
  put('dark', (c) => strokeAll(c, shapes.filter((_, i) => houses[i].white).map((q) => q.filter(([, y]) => y < yS - 1)), sw * 1.2, false));
  put('paper', (c) => strokeAll(c, copings, sw * 2.2, false));

  // windows: whitewashed frames, small leaded panes of pale glass, some shutters open
  const wins = [];
  const darkWin = [];
  const wv = (h, u, v, w, hh, kind) => {
    const x0 = h.x + u * h.w;
    const y1 = Y(0.03 + v);
    wins.push([x0, y1 - hh * U, w * U, hh * U, kind]);
  };
  const doors = [];
  for (const h of houses) {
    if (h.kind === 'main') {
      wv(h, 0.5, 0.035, 0.085, 0.13, 'glass');
      wv(h, 0.72, 0.035, 0.085, 0.13, 'glass');
      wv(h, 0.14, 0.19, 0.085, 0.12, 'glass');
      wv(h, 0.5, 0.19, 0.085, 0.12, 'glass');
      wv(h, 0.72, 0.19, 0.085, 0.12, 'glass');
      wv(h, 0.43, 0.36, 0.07, 0.09, 'dark');
    } else if (h.kind === 'low') {
      wv(h, 0.64, 0.155, 0.12, 0.075, 'glass');
    } else {
      const n = h.w > U * 0.33 ? 3 : 2;
      for (let j = 0; j < n; j++) wv(h, 0.14 + (j * 0.72) / (n - 0.5), 0.15, 0.075, 0.105, 'glass');
      wv(h, 0.62, 0.02, 0.075, 0.1, 'glass');
      wv(h, 0.44, 0.27, 0.06, 0.07, 'dark');
      doors.push(rect(h.x + h.w * 0.16, Y(0.03 + 0.14), h.x + h.w * 0.16 + U * 0.075, yS));
    }
  }
  {
    const frames = [];
    const glass = [];
    const leads = [];
    for (const [x, y, w, h, kind] of wins) {
      const f = U * 0.008;
      frames.push(rect(x - f, y - f, x + w + f, y + h + f));
      if (kind === 'dark') {
        darkWin.push(rect(x, y, x + w, y + h));
        continue;
      }
      glass.push(rect(x, y, x + w, y + h));
      // the upper lights leaded, the lower dark behind the glass, a mullion and transom cut
      const yl = y + h * 0.42;
      for (let i = 1; i < 3; i++) leads.push([[x + (w * i) / 3, y], [x + (w * i) / 3, yl]]);
      for (let j = 1; j < 3; j++) leads.push([[x, y + (yl - y) * (j / 3)], [x + w, y + (yl - y) * (j / 3)]]);
      darkWin.push(rect(x, yl, x + w, y + h));
    }
    for (const d of doors) {
      const [x0, y0] = d[0];
      const [x1] = d[2];
      frames.push(rect(x0 - U * 0.008, y0 - U * 0.008, x1 + U * 0.008, yS));
      darkWin.push(d);
    }
    put('paper', (c) => fillAll(c, frames));
    put('light', (c) => fillAll(c, glass));
    put('dark', (c) => {
      fillAll(c, darkWin);
      strokeAll(c, leads, sw * 0.6, false);
    });
    // the doors' panels, and a glint down each window's dark lower light
    put('light', (c) => {
      strokeAll(c, doors.flatMap((d) => {
        const [x0, y0] = d[0];
        const [x1, y1] = d[2];
        const m = U * 0.012;
        return [rect(x0 + m, y0 + m, x1 - m, lerp(y0, y1, 0.45)), rect(x0 + m, lerp(y0, y1, 0.55), x1 - m, y1 - m)];
      }), sw * 0.9);
      c.beginPath();
      for (const [x, y, w, h, kind] of wins) if (kind === 'glass') c.rect(x + w * 0.2, y + h * 0.5, w * 0.08, h * 0.42);
      c.fill();
    });
  }

  // the vine climbing the low house's white wall, in leaves of brick
  const low = houses.find((h) => h.kind === 'low');
  const main = houses.find((h) => h.kind === 'main');
  {
    const rv = rng(13);
    const leaves = [];
    const vx = low.x + low.w * 0.08;
    for (let i = 0; i < 70; i++) {
      const t = rv();
      const x = vx + (rv() - 0.3) * U * 0.09 * (0.4 + t);
      const y = lerp(yS - U * 0.01, Y(0.03 + low.plinth + 0.13), t ** 0.8);
      const s = U * (0.006 + rv() * 0.006);
      const a = rv() * TAU;
      leaves.push(orient(ell(x, y, s, s * 0.6, 6, a)));
    }
    put('dark', (c) => {
      fillAll(c, leaves);
      strokeAll(c, [[[vx, yS], [vx + U * 0.006, lerp(yS, Y(0.2), 0.5)], [vx + U * 0.02, Y(0.24)]]], sw, false);
    });
  }
  // the passage through the low house: an open way to the yard behind, whitewashed and
  // bright at the far end, where the maid stoops over a water butt
  {
    const px0 = low.x + low.w * 0.3;
    const px1 = px0 + U * 0.085;
    const py = Y(0.03 + 0.2);
    const open = rect(px0, py, px1, yS);
    put('light', (c) => fillAll(c, [open]));
    put('dark', within([open], swelled(rows(r, [px0, px1, py, yS], Math.PI / 2, g * 0.7, step * 0.5), (x, y) => g * 0.35 * clamp(0.9 - 1.6 * smooth(py + U * 0.04, yS - U * 0.03, y) * smooth(px0 + U * 0.012, px0 + U * 0.03, x)), 0.2)));
    put('paper', (c) => fillAll(c, [rect(px0 + U * 0.025, py + U * 0.05, px1 - U * 0.008, yS - U * 0.035)]));
    // the maid, bent over the butt
    const M = local(px0 + U * 0.05, yS - U * 0.035, U * 0.07);
    const butt = M([[-0.32, 0], [-0.36, 0.3], [-0.32, 0.55], [0.0, 0.55], [0.04, 0.3], [0.0, 0]]);
    const maid = M([[0.05, 0], [0.08, 0.45], [0.1, 0.7], [0.0, 0.82], [-0.12, 0.85], [-0.2, 0.78], [-0.12, 0.7], [0.0, 0.62], [-0.02, 0.4], [0.0, 0.0]]);
    put('dark', (c) => fillAll(c, [butt, maid]));
    put('paper', (c) => fillAll(c, [M([[-0.22, 0.8], [-0.17, 0.9], [-0.1, 0.89], [-0.12, 0.8]])]));
    put('light', (c) => strokeAll(c, [M([[-0.34, 0.2], [0.02, 0.2]]), M([[-0.34, 0.42], [0.02, 0.42]])], sw * 0.7, false));
    // the lintel over it, and the shadow it casts
    put('dark', (c) => fillAll(c, [rect(px0 - U * 0.012, py - U * 0.014, px1 + U * 0.012, py + U * 0.004)]));
  }
  // the big house's door, open: the dark hall, and the woman sewing on the threshold
  {
    const dx0 = main.x + main.w * 0.12;
    const dx1 = dx0 + U * 0.11;
    const dy = Y(0.03 + 0.17);
    const door = rect(dx0, dy, dx1, yS);
    const fr = U * 0.01;
    put('paper', (c) => fillAll(c, [rect(dx0 - fr, dy - fr, dx1 + fr, yS)]));
    put('dark', (c) => fillAll(c, [door]));
    // the lower half-door swung in, its edge catching the light
    put('light', (c) => fillAll(c, [orient([[dx1 - U * 0.002, dy + U * 0.06], [dx1 - U * 0.03, dy + U * 0.07], [dx1 - U * 0.03, yS - U * 0.004], [dx1 - U * 0.002, yS]])]));
    put('dark', (c) => strokeAll(c, [[[dx1 - U * 0.016, dy + U * 0.07], [dx1 - U * 0.016, yS]]], sw * 0.6, false));
    const S = local(dx0 + U * 0.045, yS - U * 0.004, U * 0.15);
    const body = S([[-0.28, 0], [-0.3, 0.2], [-0.15, 0.32], [-0.1, 0.55], [-0.02, 0.62], [0.12, 0.6], [0.16, 0.45], [0.12, 0.3], [0.22, 0.2], [0.25, 0]]);
    const jacket = S([[-0.1, 0.32], [-0.08, 0.56], [-0.02, 0.62], [0.12, 0.6], [0.16, 0.45], [0.13, 0.32]]);
    const head = S([[-0.06, 0.62], [-0.1, 0.7], [-0.06, 0.79], [0.04, 0.8], [0.08, 0.72], [0.04, 0.63]]);
    const collar = S([[-0.07, 0.6], [0.0, 0.66], [0.1, 0.61], [0.04, 0.56], [-0.04, 0.56]]);
    const work = S([[-0.2, 0.32], [-0.05, 0.36], [0.02, 0.3], [-0.12, 0.27]]);
    put('paper', (c) => strokeAll(c, [body, head], sw * 1.6));
    put('dark', (c) => fillAll(c, [body]));
    put('light', (c) => fillAll(c, [jacket]));
    put('paper', (c) => fillAll(c, [head, collar, work]));
    put('dark', (c) => strokeAll(c, [head, collar], sw * 0.5));
    put('dark', within([head], (c) => fillAll(c, [S([[-0.11, 0.64], [-0.06, 0.73], [-0.03, 0.64]])])));
  }
  // a bench along the house front, and the two children kneeling at play on the pavement
  {
    const bx0 = main.x + main.w * 0.45;
    const bench = rect(bx0, Y(0.03 + 0.03), bx0 + main.w * 0.4, Y(0.03 + 0.022));
    const legs = [rect(bx0 + U * 0.01, Y(0.052), bx0 + U * 0.018, yS), rect(bx0 + main.w * 0.4 - U * 0.018, Y(0.052), bx0 + main.w * 0.4 - U * 0.01, yS)];
    put('dark', (c) => fillAll(c, [bench, ...legs]));
    const kids = [];
    const caps = [];
    for (const [u, s] of [[0.3, 1], [0.38, -1]]) {
      const K = local(main.x + main.w * u, yS + U * 0.012, U * 0.07);
      kids.push(K([[-0.25 * s, 0], [-0.3 * s, 0.25], [-0.15 * s, 0.55], [0.05 * s, 0.6], [0.15 * s, 0.4], [0.3 * s, 0.1], [0.32 * s, 0]]));
      kids.push(orient(ell(...K([[0.0, 0.7]])[0], U * 0.012, U * 0.013, 10)));
      caps.push(orient(ell(...K([[-0.03 * s, 0.73]])[0], U * 0.012, U * 0.009, 10)));
    }
    put('paper', (c) => strokeAll(c, kids, sw * 1.6));
    put('dark', (c) => fillAll(c, kids));
    put('paper', (c) => fillAll(c, caps));
  }

  // the pavement: stone, its slabs and cobbles cut; the gutter running along it
  {
    const pave = rect(-20, yS, W + 20, H + 20);
    put('light', (c) => fillAll(c, [pave]));
    // big flagstones along the house fronts, a kerb, and the cobbled street beyond
    const joints = [];
    const rp = rng(3);
    const yk = yS + U * 0.07;
    joints.push([[-20, yk], [W + 20, yk]]);
    for (let x = -20 + rp() * U * 0.1; x < W + 20; x += U * (0.1 + rp() * 0.08)) joints.push([[x, yS], [x - U * 0.01, yk]]);
    for (let y = yk + U * 0.03, j = 0; y < Math.min(H + 20, yk + U * 0.3); y += U * 0.028 * (1 + j * 0.2), j++) joints.push([[-20, y], [W + 20, y]]);
    put('paper', within([pave], (c) => strokeAll(c, joints, sw * 1.1, false)));
    put('dark', (c) => strokeAll(c, [[[-20, yk + sw * 1.5], [W + 20, yk + sw * 1.5]]], sw * 0.8, false));
    put('dark', (c) => strokeAll(c, [[[-20, yS + sw], [W + 20, yS + sw]]], sw * 1.2, false));
  }
}

// ---- The Milkmaid (c. 1658) -------------------------------------------------------------

function milkmaid(P, W, H, { horizon = 0.62 } = {}) {
  const put = press(P, 'sage', 'straw');
  const r = rng(1658);
  const nz = noise(58);
  const U = Math.min(H, W / 1.5);
  const hz = H * horizon;
  const X = (u) => u * W;
  const Y = (v) => hz - v * U;
  const g = Math.max(4.2, U * 0.0085);
  const step = Math.max(4, U * 0.014);
  const sw = Math.max(1, U * 0.0022);
  const m = { W, H, U, X, Y, hz, g, step, sw };
  const xc0 = Math.max(X(0.085), U * 0.16);
  const k = U * 1.12; // the maid's scale
  const fx = xc0 + U * 0.46;
  const fy = Y(0.0);
  const F = (u, v) => [fx + u * k, fy - v * k];
  const FL = (pts) => orient(pts.map(([u, v]) => F(u, v)));
  const yT = Y(0.16); // the table top's front edge, and its back
  const yTb = Y(0.195);
  const tx0 = xc0 + U * 0.06;
  const tx1 = fx;
  // the door at the back on the right, open on a lit passage (where there's room)
  const dw = U * 0.19;
  const dx = Math.max(fx + U * 0.75, X(0.74));
  const door = dx + dw < W - U * 0.06;
  const dy1 = Y(0.6);

  // the wall: hairlines by the window, swelling to the right and down toward the floor;
  // her shadow cast to the right, the table's under it, a warmth by the window
  const shade = (x, y) => {
    // her shadow, low and soft beside her skirt; the table's under it
    const [sx, sy] = F(0.13, 0.2);
    let s = 0.6 * Math.exp(-(((x - sx) / (k * 0.08)) ** 2)) * smooth(sy - k * 0.12, sy, y);
    s = Math.max(s, 0.8 * smooth(tx0, tx0 + U * 0.05, x) * smooth(tx1 + U * 0.1, tx1, x) * smooth(yTb - U * 0.01, yTb + U * 0.03, y));
    return s;
  };
  const tone = (x, y) => {
    const lx = x - xc0;
    const lit = Math.exp(-((lx / (U * 0.35)) ** 2)) * bell(y, Y(0.48), U * 0.3);
    let t = 0.1 + 0.4 * smooth(U * 0.15, U * 1.9, lx) + 0.16 * smooth(Y(0.3), Y(0.07), y) + 0.12 * smooth(Y(0.7), Y(1.2), y) - 0.16 * lit;
    return t + 0.45 * shade(x, y) + 0.03 * nz(x / (U * 0.2), y / (U * 0.2), 2);
  };
  const glow = (x, y) => 0.75 * Math.exp(-(((x - xc0) / (U * 0.45)) ** 2)) * bell(y, Y(0.5), U * 0.28) * (1 - shade(x, y));
  const R = room(put, r, m, { tone, glow, glowReach: 0.9, ang: 0.42 });

  // a wicker basket and a brass pail hung on nails by the window, and their shadows
  {
    const bx = R.xc + U * 0.08;
    const by = Y(0.6);
    const basket = orient([[bx - U * 0.05, by - U * 0.006], [bx + U * 0.05, by - U * 0.006], [bx + U * 0.04, by + U * 0.04], [bx - U * 0.04, by + U * 0.04]]);
    const handle = [];
    for (let i = 0; i <= 12; i++) {
      const a = Math.PI * (1 + i / 12);
      handle.push([bx + Math.cos(a) * U * 0.045, by - U * 0.006 + Math.sin(a) * U * 0.055]);
    }
    const px = R.xc + U * 0.19;
    const py = Y(0.52);
    const pail = orient([[px - U * 0.028, py], [px + U * 0.028, py], [px + U * 0.023, py + U * 0.048], [px - U * 0.023, py + U * 0.048]]);
    const bail = [];
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * (1 + i / 10);
      bail.push([px + Math.cos(a) * U * 0.028, py + Math.sin(a) * U * 0.03]);
    }
    put('dark', (c) => fillAll(c, [basket, pail].map((q) => q.map(([x, y]) => [x + U * 0.02, y + U * 0.012]))));
    put('paper', (c) => strokeAll(c, [basket, pail], sw * 2));
    put('light', (c) => fillAll(c, [basket, pail]));
    put('dark', within([basket], swelled(rows(r, [bx - U * 0.06, bx + U * 0.06, by - U * 0.02, by + U * 0.05], 0, g * 0.6, step * 0.3), (x) => g * 0.3 * (0.35 + 0.35 * Math.sin(x / (U * 0.005)) + 0.5 * smooth(bx - U * 0.01, bx + U * 0.05, x)), 0.2)));
    put('dark', within([pail], swelled(rows(r, [px - U * 0.04, px + U * 0.04, py - U * 0.01, py + U * 0.06], Math.PI / 2, g * 0.5, step * 0.3), (x) => g * 0.35 * smooth(px - U * 0.01, px + U * 0.03, x), 0.2)));
    put('dark', (c) => {
      strokeAll(c, [handle, bail], sw * 1.1, false);
      strokeAll(c, [basket, pail], sw * 0.7);
      strokeAll(c, [[[px - U * 0.026, py + U * 0.012], [px + U * 0.026, py + U * 0.012]]], sw * 0.6, false);
    });
  }

  // the door, open on a lit passage: the frame dark, the far wall paper, the leaf swung
  // back against the passage wall
  if (door) {
    const y0 = R.yF;
    const fr = U * 0.016;
    const open = rect(dx, dy1, dx + dw, y0);
    const frame = rect(dx - fr, dy1 - fr, dx + dw + fr, y0);
    const fy0 = lerp(dy1, y0, 0.78);
    put('paper', (c) => strokeAll(c, [frame], sw * 2));
    put('dark', (c) => fillAll(c, [frame]));
    put('paper', (c) => fillAll(c, [open]));
    put('light', (c) => fillAll(c, [rect(dx, fy0, dx + dw, y0)]));
    put('dark', within([open], swelled(rows(r, [dx, dx + dw, dy1, y0], 0.42, g * 0.8, step * 0.4), (x, y) => g * 0.32 * clamp(0.15 + 0.7 * smooth(dx + dw * 0.45, dx, x) + 0.3 * smooth(fy0, y0, y)), 0.25)));
    put('dark', (c) => {
      strokeAll(c, [[[dx, fy0], [dx + dw, fy0]]], sw * 0.8, false);
      fillAll(c, [rect(dx + dw * 0.52, dy1 + U * 0.07, dx + dw * 0.82, dy1 + U * 0.2)]);
    });
    put('paper', (c) => strokeAll(c, [[[dx + dw * 0.67, dy1 + U * 0.07], [dx + dw * 0.67, dy1 + U * 0.2]], [[dx + dw * 0.52, dy1 + U * 0.13], [dx + dw * 0.82, dy1 + U * 0.13]]], sw * 1.4, false));
    const leaf = orient([[dx, dy1], [dx + dw * 0.28, dy1 + U * 0.035], [dx + dw * 0.28, y0 - U * 0.012], [dx, y0]]);
    put('dark', (c) => fillAll(c, [leaf]));
    put('light', (c) => strokeAll(c, [[[dx + dw * 0.07, dy1 + U * 0.04], [dx + dw * 0.22, dy1 + U * 0.055], [dx + dw * 0.22, lerp(dy1, y0, 0.46)], [dx + dw * 0.07, lerp(dy1, y0, 0.46)]], [[dx + dw * 0.07, lerp(dy1, y0, 0.54)], [dx + dw * 0.22, lerp(dy1, y0, 0.54)], [dx + dw * 0.22, y0 - U * 0.03], [dx + dw * 0.07, y0 - U * 0.03]]].map(orient), sw));
  }

  // the maid: a broad calm block of a figure, bent a little over her work; straw bodice,
  // dark apron and skirt, bare forearms, white linen cap.  No face, only the light on it.
  const skirt = FL([[-0.1, -0.05], [-0.088, 0.1], [-0.07, 0.21], [-0.058, 0.262], [0.056, 0.268], [0.075, 0.21], [0.1, 0.1], [0.122, -0.05]]);
  const apron = FL([[-0.098, -0.04], [-0.086, 0.1], [-0.068, 0.215], [-0.05, 0.255], [0.0, 0.262], [0.02, 0.255], [0.028, 0.1], [0.024, -0.04]]);
  const bodice = FL([[-0.057, 0.258], [-0.066, 0.3], [-0.064, 0.33], [-0.05, 0.352], [-0.028, 0.366], [0.0, 0.372], [0.03, 0.368], [0.05, 0.352], [0.058, 0.32], [0.06, 0.262]]);
  const kerchief = FL([[-0.045, 0.35], [-0.03, 0.368], [0.0, 0.375], [0.026, 0.367], [0.012, 0.352], [-0.02, 0.344]]);
  const head = orient(ell(...F(-0.03, 0.397), k * 0.023, k * 0.029, 18, -0.4));
  // the linen cap: over the crown and down behind, its edge folded back at the brow
  const cap = FL([[-0.047, 0.408], [-0.042, 0.42], [-0.028, 0.43], [-0.01, 0.431], [0.004, 0.423], [0.01, 0.405], [0.006, 0.384], [-0.004, 0.374], [-0.012, 0.381], [-0.022, 0.398], [-0.036, 0.409]]);
  const upper = [[F(-0.038, 0.35), F(-0.046, 0.318), F(-0.052, 0.287)], k * 0.036, k * 0.03];
  const fore = [[F(-0.052, 0.287), F(-0.075, 0.276), F(-0.102, 0.272)], k * 0.024, k * 0.018];
  const farFore = [[F(-0.04, 0.322), F(-0.064, 0.312), F(-0.088, 0.31)], k * 0.02, k * 0.016];
  // the jug, tipped toward the bowl: drawn upright about its middle, then turned
  const jt = 0.75;
  const J = ([u, v]) => F(-0.098 + u * Math.cos(jt) - v * Math.sin(jt), 0.293 + u * Math.sin(jt) + v * Math.cos(jt));
  const jug = orient([[-0.011, 0.03], [-0.013, 0.022], [-0.02, 0.01], [-0.023, -0.005], [-0.02, -0.02], [-0.014, -0.03], [0.014, -0.03], [0.02, -0.02], [0.023, -0.005], [0.02, 0.01], [0.013, 0.022], [0.011, 0.03], [-0.004, 0.032], [-0.016, 0.036]].map(J));
  const jugHandle = [[0.02, 0.016], [0.03, 0.008], [0.031, -0.006], [0.021, -0.014]].map(J);
  const lip = J([-0.017, 0.037]);
  const bowl = FL([[-0.2, 0.188], [-0.115, 0.188], [-0.12, 0.175], [-0.135, 0.166], [-0.18, 0.166], [-0.195, 0.175]]);
  const milk = [[lip[0], lip[1], sw * 0.3], [lip[0] - k * 0.002, lerp(lip[1], F(0, 0.188)[1], 0.5), sw * 0.7], [lip[0] - k * 0.004, F(0, 0.188)[1], sw * 0.5]];
  put('paper', (c) => {
    strokeAll(c, [skirt, bodice, kerchief, jug], sw * 2.6);
    horns(c, [upper, fore, farFore], sw * 1.3);
  });
  put('dark', (c) => fillAll(c, [skirt]));
  put('light', within([skirt], swelled(rows(r, [fx - k * 0.12, fx + k * 0.14, fy - k * 0.28, fy + k * 0.06], Math.PI / 2 - 0.08, g * 0.7, step * 0.4), (x) => g * 0.3 * clamp(0.9 - 1.2 * smooth(fx - k * 0.11, fx + k * 0.02, x)), 0.25)));
  put('dark', (c) => fillAll(c, [apron]));
  put('paper', within([apron], swelled(rows(r, [fx - k * 0.11, fx + k * 0.04, fy - k * 0.27, fy + k * 0.06], Math.PI / 2 - 0.1, g * 1.3, step * 0.4), (x) => g * 0.18 * clamp(0.8 - smooth(fx - k * 0.09, fx + k * 0.02, x)), 0.2)));
  put('light', (c) => fillAll(c, [bodice]));
  put('dark', within([bodice], swelled(rows(r, [fx - k * 0.07, fx + k * 0.07, fy - k * 0.38, fy - k * 0.25], Math.PI / 2 + 0.25, g * 0.6, step * 0.3), (x) => g * 0.32 * clamp(1.3 * smooth(fx - k * 0.025, fx + k * 0.05, x)), 0.2)));
  put('dark', (c) => horns(c, [upper]));
  put('light', (c) => {
    fillAll(c, [head]);
    horns(c, [fore, farFore]);
  });
  put('dark', within([head], swelled(rows(r, [fx - k * 0.06, fx, fy - k * 0.44, fy - k * 0.36], 0.5, g * 0.45, step * 0.25), (x, y) => g * 0.3 * clamp(smooth(fx - k * 0.04, fx - k * 0.018, x) + smooth(fy - k * 0.385, fy - k * 0.37, y)), 0.2)));
  put('paper', (c) => fillAll(c, [cap, kerchief]));
  put('dark', (c) => {
    strokeAll(c, [cap, kerchief], sw * 0.6);
    strokeAll(c, [head], sw * 0.5);
    strokeAll(c, [[F(-0.036, 0.409), F(-0.02, 0.416), F(-0.004, 0.41)]], sw * 0.6, false);
    strokeAll(c, [jugHandle], sw * 1.4, false);
  });
  put('light', (c) => fillAll(c, [jug]));
  put('dark', within([jug], swelled(rows(r, [fx - k * 0.15, fx - k * 0.05, fy - k * 0.34, fy - k * 0.25], Math.PI / 2 + 0.75, g * 0.5, step * 0.25), (x, y) => g * 0.32 * smooth(fx - k * 0.11, fx - k * 0.08, x), 0.2)));
  put('dark', (c) => {
    strokeAll(c, [jug], sw * 0.8);
    ribbons(c, [milk.map(([x, y, w]) => [x + sw * 0.5, y, w + sw * 0.7])]);
  });

  // the table at her side, a dark cloth over it, the bread and its basket, the bowl
  {
    const top = orient([[tx0, yT], [tx1, yT], [tx1 - U * 0.012, yTb], [tx0 + U * 0.03, yTb]]);
    const cloth = orient([[tx0 - U * 0.008, yT], [tx1 + U * 0.008, yT], [tx1 + U * 0.012, Y(-0.06)], [tx0 - U * 0.012, Y(-0.06)]]);
    put('paper', (c) => strokeAll(c, [top, cloth], sw * 2.4));
    put('light', (c) => fillAll(c, [top]));
    put('dark', within([top], swelled(rows(r, [tx0, tx1, yTb, yT], 0, g * 0.55, step * 0.4), (x) => g * 0.28 * clamp(0.1 + 0.8 * smooth(tx0 + U * 0.1, tx1, x)), 0.2)));
    put('light', (c) => fillAll(c, [cloth]));
    put('dark', within([cloth], swelled(rows(r, [tx0 - U * 0.02, tx1 + U * 0.02, yT, Y(-0.06)], Math.PI / 2 + 0.03, g * 0.8, step * 0.6), (x, y) => g * 0.4 * clamp(0.3 + 0.55 * smooth(tx0, tx1, x) + 0.35 * Math.sin((x - tx0) / (U * 0.022)) ** 2 * smooth(yT + U * 0.02, yT + U * 0.08, y) + 0.3 * smooth(yT + U * 0.006, yT, y)), 0.25)));
    // the bread: a basket of rolls, a broken loaf, and the stone jug behind
    const bx = lerp(tx0, tx1, 0.3);
    const by = yTb + U * 0.014;
    const basket = orient([[bx - U * 0.065, by - U * 0.022], [bx + U * 0.065, by - U * 0.022], [bx + U * 0.055, by + U * 0.012], [bx - U * 0.055, by + U * 0.012]]);
    const rolls = [ell(bx - U * 0.033, by - U * 0.03, U * 0.026, U * 0.017, 12), ell(bx + U * 0.012, by - U * 0.036, U * 0.028, U * 0.019, 12), ell(bx + U * 0.047, by - U * 0.026, U * 0.019, U * 0.014, 12)].map(orient);
    const loaf = orient(ell(lerp(tx0, tx1, 0.58), yT - U * 0.012, U * 0.042, U * 0.017, 14));
    put('paper', (c) => strokeAll(c, [basket, ...rolls, loaf, bowl], sw * 2));
    put('dark', (c) => fillAll(c, [basket]));
    put('light', within([basket], swelled(rows(r, [bx - U * 0.07, bx + U * 0.07, by - U * 0.03, by + U * 0.02], 0, g * 0.6, step * 0.3), (x) => g * 0.25 * clamp(0.9 - smooth(bx - U * 0.04, bx + U * 0.06, x)), 0.2)));
    put('light', (c) => fillAll(c, [...rolls, loaf, bowl]));
    put('dark', (c) => {
      strokeAll(c, [...rolls, loaf, bowl], sw * 0.7);
      c.beginPath();
      for (const q of [...rolls, loaf]) {
        const cx = q.reduce((a, p) => a + p[0], 0) / q.length;
        const cy = q.reduce((a, p) => a + p[1], 0) / q.length;
        c.moveTo(cx - U * 0.008, cy + U * 0.004);
        c.quadraticCurveTo(cx, cy - U * 0.004, cx + U * 0.01, cy + U * 0.004);
      }
      c.lineWidth = sw * 0.7;
      c.stroke();
    });
    put('light', (c) => ribbons(c, [milk]));
  }
}

// ---- Woman Holding a Balance (c. 1664) ----------------------------------------------------

function womanHoldingABalance(P, W, H, { horizon = 0.62 } = {}) {
  const put = press(P, 'umber', 'pewter');
  const r = rng(1664);
  const nz = noise(64);
  const U = Math.min(H, W / 1.5);
  const hz = H * horizon;
  const X = (u) => u * W;
  const Y = (v) => hz - v * U;
  const g = Math.max(4.2, U * 0.0085);
  const step = Math.max(4, U * 0.014);
  const sw = Math.max(1, U * 0.0022);
  const m = { W, H, U, X, Y, hz, g, step, sw };
  const xc0 = Math.max(X(0.085), U * 0.16);
  const k = U * 1.1; // the woman's scale
  const fx = xc0 + U * 0.5;
  const fy = Y(0.0);
  const F = (u, v) => [fx + u * k, fy - v * k];
  const FL = (pts) => orient(pts.map(([u, v]) => F(u, v)));
  const yT = Y(0.165);
  const yTb = Y(0.2);
  const tx0 = xc0 + U * 0.04;
  const tx1 = fx + U * 0.005;
  // the dark picture on the wall behind her
  const px0 = fx - U * 0.11;
  const px1 = Math.min(fx + U * 0.4, W - U * 0.04);
  const py0 = Y(0.56);
  const py1 = Y(0.2);
  // a high-backed chair against the wall on the right, where there's room
  const cx = Math.max(px1 + U * 0.3, X(0.78));
  const chair = cx + U * 0.12 < W;

  // the wall: a dim room, the light let in past the curtain falling on the wall beside the
  // window and on her; the rest of the wall sinking into the dark
  const tone = (x, y) => {
    const lx = x - xc0;
    const light = Math.exp(-((lx / (U * 0.55)) ** 2)) * bell(y, Y(0.38), U * 0.3);
    let t = 0.06 + 0.24 * smooth(U * 0.2, U * 1.7, lx) + 0.2 * smooth(Y(0.3), Y(0.07), y) + 0.2 * smooth(Y(0.6), Y(1.1), y) - 0.85 * light;
    const [sx, sy] = F(0.16, 0.3);
    t += 0.35 * Math.exp(-(((x - sx) / (k * 0.1)) ** 2) - (((y - sy) / (k * 0.14)) ** 2));
    return t + 0.04 * nz(x / (U * 0.2), y / (U * 0.2), 2);
  };
  const R = room(put, r, m, { tone, tileTone: 0.7, ang: 0.42, winTop: 0.82, winSill: 0.3, cols: 2 });

  // the curtain drawn across the top of the window, its folds hanging down the wall
  {
    const [a0x, a0y] = R.at(0, 1);
    const [a1x, a1y] = R.at(1, 1);
    const drop = (s) => lerp(0.28, 0.62, s); // how far down the window each fold hangs
    const top = [];
    const hem = [];
    for (let i = 0; i <= 16; i++) {
      const s = i / 16;
      const [x, y] = R.at(s, 1);
      top.push([x, y - U * 0.06]);
      const [hx, hy] = R.at(s, 1 - drop(s));
      hem.push([hx, hy + U * 0.012 * Math.sin(s * 9)]);
    }
    const curtain = orient([...top, [R.xc + U * 0.012, a1y - U * 0.06], [R.xc + U * 0.012, hem[16][1] + U * 0.05], ...hem.slice().reverse()]);
    const folds = [];
    for (let i = 0; i < 9; i++) {
      const s = (i + 0.5) / 9;
      const [x0, y0] = R.at(s, 1);
      const [x1, y1] = R.at(s, 1 - drop(s));
      folds.push([[x0, y0 - U * 0.06], [x1 + U * 0.004, y1]]);
    }
    put('paper', (c) => strokeAll(c, [curtain], sw * 2.2));
    put('light', (c) => fillAll(c, [curtain]));
    put('dark', within([curtain], (c) => strokeAll(c, folds, U * 0.008, false)));
    put('paper', within([curtain], (c) => strokeAll(c, folds.map((f) => f.map(([x, y]) => [x - U * 0.009, y])), U * 0.003, false)));
    put('dark', (c) => strokeAll(c, [hem], sw * 0.8, false));
  }
  // a small mirror on the wall by the window, catching the light
  {
    const mx0 = R.xc + U * 0.06;
    const mx1 = mx0 + U * 0.1;
    const my0 = Y(0.5);
    const my1 = Y(0.36);
    const frame = rect(mx0, my0, mx1, my1);
    const glass = rect(mx0 + U * 0.014, my0 + U * 0.014, mx1 - U * 0.014, my1 - U * 0.014);
    put('dark', (c) => fillAll(c, [frame.map(([x, y]) => [x + U * 0.012, y + U * 0.01])]));
    put('paper', (c) => strokeAll(c, [frame], sw * 2));
    put('dark', (c) => fillAll(c, [frame]));
    put('light', (c) => fillAll(c, [glass]));
    put('paper', within([glass], (c) => strokeAll(c, [[[mx0, my1 - U * 0.02], [mx0 + U * 0.07, my0]], [[mx0 + U * 0.02, my1], [mx0 + U * 0.09, my0]]], U * 0.006, false)));
  }
  // the picture behind her, a dark Last Judgement in a heavy frame: a pale glory high in
  // the middle, a bank of cloud, and below it the small pale shapes of the risen
  {
    const fr = U * 0.026;
    const frame = rect(px0 - fr, py0 - fr, px1 + fr, py1 + fr);
    const canvas = rect(px0, py0, px1, py1);
    const cxm = lerp(px0, px1, 0.5);
    put('dark', (c) => fillAll(c, [frame.map(([x, y]) => [x + U * 0.016, y + U * 0.014])]));
    put('paper', (c) => strokeAll(c, [frame], sw * 2));
    put('dark', (c) => fillAll(c, [frame]));
    put('light', (c) => strokeAll(c, [rect(px0 - fr * 0.45, py0 - fr * 0.45, px1 + fr * 0.45, py1 + fr * 0.45)], sw * 0.9));
    put.both((c) => fillAll(c, [canvas]));
    const glory = orient(ell(cxm, lerp(py0, py1, 0.2), (px1 - px0) * 0.09, (py1 - py0) * 0.14, 20));
    const cloud = lerp(py0, py1, 0.42);
    const T = grid((x, y) => {
      const gl = Math.exp(-(((x - cxm) / ((px1 - px0) * 0.16)) ** 2) - (((y - lerp(py0, py1, 0.2)) / ((py1 - py0) * 0.2)) ** 2));
      const band = bell(y, cloud, (py1 - py0) * 0.05) * (0.6 + 0.4 * nz(x / (U * 0.05), 3.1, 2));
      return 0.85 - 1.3 * gl - 0.6 * band + 0.12 * nz(x / (U * 0.06), y / (U * 0.06), 2) + 0.15 * smooth(px0 + U * 0.15, px0, x);
    }, [px0, px1, py0, py1], Math.max(5, U * 0.01));
    const lines = rows(r, [px0, px1, py0, py1], 0, g * 0.8, step * 0.6, { jit: 0.1 });
    put.cut(within([canvas], swelled(lines, (x, y) => g * 0.4 * clamp(T(x, y)), 0.3)));
    put('paper', within([canvas], swelled(lines, (x, y) => g * 0.4 * clamp(-T(x, y)), 0.3)));
    // the judge seated in the glory, arms raised; below the cloud, the small pale figures of
    // the risen lifting their arms
    const gy = lerp(py0, py1, 0.22);
    const q = (py1 - py0) * 0.1;
    put('dark', (c) => {
      fillAll(c, [orient([[cxm - q * 0.35, gy + q * 0.6], [cxm - q * 0.15, gy - q * 0.15], [cxm + q * 0.15, gy - q * 0.15], [cxm + q * 0.35, gy + q * 0.6]]), orient(ell(cxm, gy - q * 0.32, q * 0.14, q * 0.16, 10))]);
      strokeAll(c, [[[cxm - q * 0.55, gy - q * 0.45], [cxm - q * 0.12, gy - q * 0.05]], [[cxm + q * 0.55, gy - q * 0.45], [cxm + q * 0.12, gy - q * 0.05]]], q * 0.08, false);
    });
    const rr = rng(9);
    const risen = [];
    const heads = [];
    for (let i = 0; i < 7; i++) {
      const x = lerp(px0 + U * 0.04, px1 - U * 0.04, (i + 0.2 + rr() * 0.6) / 7);
      const y = lerp(cloud + U * 0.05, py1 - U * 0.015, rr());
      const h = U * (0.016 + rr() * 0.008);
      risen.push([[x, y], [x, y - h * 0.65]], [[x - h * 0.3, y - h * 1.05], [x, y - h * 0.6], [x + h * 0.3, y - h * 1.05]]);
      heads.push(orient(ell(x, y - h * 0.8, h * 0.1, h * 0.11, 8)));
    }
    put('paper', (c) => {
      strokeAll(c, risen, sw * 0.9, false);
      fillAll(c, heads);
    });
  }
  // the chair against the far wall
  if (chair) {
    const C = (u, v) => [cx + u * U, Y(v)];
    const posts = [rect(...C(-0.065, 0.42), ...C(-0.043, -0.06)), rect(...C(0.043, 0.42), ...C(0.065, -0.06))];
    const back = rect(...C(-0.043, 0.39), ...C(0.043, 0.21));
    const seat = orient([C(-0.08, 0.205), C(0.08, 0.205), C(0.09, 0.175), C(-0.09, 0.175)]);
    const knobs = [ell(...C(-0.054, 0.44), U * 0.015, U * 0.02, 10), ell(...C(0.054, 0.44), U * 0.015, U * 0.02, 10)].map(orient);
    const legs = [rect(...C(-0.088, 0.175), ...C(-0.07, -0.06)), rect(...C(0.07, 0.175), ...C(0.088, -0.06))];
    const all = [...posts, back, seat, ...knobs, ...legs];
    put('dark', (c) => fillAll(c, [orient([C(-0.065, 0.44), C(0.065, 0.44), C(0.12, 0.4), C(0.12, 0.19), C(0.09, 0.175), C(0.065, 0.2)])]));
    put('paper', (c) => strokeAll(c, all, sw * 2));
    put('dark', (c) => fillAll(c, all));
    put('light', (c) => {
      fillAll(c, [rect(...C(-0.035, 0.38), ...C(0.035, 0.21))]);
      ribbons(c, posts.map((q) => [[q[0][0] + U * 0.004, q[0][1], 0], [q[0][0] + U * 0.004, (q[0][1] + q[2][1]) / 2, sw], [q[0][0] + U * 0.004, q[2][1], 0]]));
    });
    put('dark', (c) => {
      c.beginPath();
      for (const [u, v] of [[-0.02, 0.36], [0.02, 0.36], [-0.02, 0.23], [0.02, 0.23]]) {
        const [x, y] = C(u, v);
        c.moveTo(x + U * 0.005, y);
        c.arc(x, y, U * 0.005, 0, TAU);
      }
      c.fill();
    });
  }

  // the woman: a short pewter jacket trimmed with white fur, a dark skirt, a white scarf
  // over her head and shoulders; her right hand lifts the balance into the light
  const skirt = FL([[-0.088, -0.05], [-0.078, 0.1], [-0.06, 0.205], [0.07, 0.205], [0.092, 0.1], [0.112, -0.05]]);
  const jacket = FL([[-0.078, 0.19], [-0.086, 0.23], [-0.078, 0.28], [-0.062, 0.33], [-0.042, 0.358], [0.0, 0.37], [0.036, 0.36], [0.056, 0.33], [0.07, 0.27], [0.084, 0.19]]);
  const trim = [F(-0.078, 0.192), F(0.0, 0.186), F(0.084, 0.192)].map(([x, y], i) => [x, y, i === 1 ? k * 0.009 : k * 0.006]);
  const front = [F(-0.08, 0.2), F(-0.075, 0.27), F(-0.058, 0.33), F(-0.044, 0.355)].map(([x, y], i) => [x, y, k * (i === 3 ? 0.002 : 0.006)]);
  // her head bowed toward the balance: the face in the light, a soft white kerchief over
  // the crown and back of the head, falling to the shoulders
  const face = orient(ell(...F(-0.039, 0.39), k * 0.017, k * 0.023, 16, -0.45));
  const scarf = FL([[-0.052, 0.402], [-0.046, 0.424], [-0.03, 0.437], [-0.008, 0.44], [0.012, 0.43], [0.022, 0.41], [0.026, 0.385], [0.036, 0.362], [0.046, 0.348], [0.02, 0.343], [-0.01, 0.35], [-0.028, 0.366]]);
  const upper = [[F(-0.035, 0.345), F(-0.058, 0.31), F(-0.066, 0.282)], k * 0.032, k * 0.026];
  const fore = [[F(-0.066, 0.284), F(-0.08, 0.3), F(-0.092, 0.318)], k * 0.022, k * 0.016];
  const cuff = [[F(-0.084, 0.307), F(-0.089, 0.314)], k * 0.026, k * 0.024];
  const hand = orient(ell(...F(-0.097, 0.324), k * 0.008, k * 0.011, 10, 0.5));
  const farArm = [[F(0.02, 0.33), F(-0.01, 0.25), F(-0.052, 0.19)], k * 0.03, k * 0.022];
  const farHand = orient(ell(...F(-0.058, 0.185), k * 0.012, k * 0.007, 10));
  put('paper', (c) => {
    strokeAll(c, [skirt, jacket, scarf, face], sw * 2.6);
    horns(c, [upper, fore, farArm], sw * 1.3);
  });
  put('dark', (c) => fillAll(c, [skirt]));
  put('light', within([skirt], swelled(rows(r, [fx - k * 0.1, fx + k * 0.12, fy - k * 0.21, fy + k * 0.06], Math.PI / 2 - 0.06, g * 0.75, step * 0.5), (x) => g * 0.3 * clamp(0.8 - 1.1 * smooth(fx - k * 0.08, fx + k * 0.03, x)), 0.25)));
  put('light', (c) => {
    fillAll(c, [jacket]);
    horns(c, [farArm, upper, fore]);
  });
  put('dark', within([jacket], swelled(rows(r, [fx - k * 0.09, fx + k * 0.09, fy - k * 0.38, fy - k * 0.18], Math.PI / 2 + 0.3, g * 0.6, step * 0.3), (x, y) => g * 0.3 * clamp(1.2 * smooth(fx - k * 0.03, fx + k * 0.06, x) + 0.4 * smooth(fy - k * 0.25, fy - k * 0.19, y)), 0.2)));
  put('dark', (c) => strokeAll(c, [[F(-0.03, 0.33), F(-0.045, 0.27), F(-0.06, 0.205)], [F(0.02, 0.34), F(0.035, 0.27), F(0.05, 0.2)]], sw * 0.7, false));
  put('paper', (c) => {
    ribbons(c, [trim, front]);
    horns(c, [cuff]);
    fillAll(c, [scarf, hand, farHand]);
  });
  put('dark', (c) => {
    strokeAll(c, [scarf], sw * 0.6);
    strokeAll(c, [[F(-0.02, 0.43), F(0.004, 0.415), F(0.016, 0.39)]], sw * 0.5, false);
  });
  put('paper', (c) => fillAll(c, [face]));
  put('dark', (c) => strokeAll(c, [face], sw * 0.5));
  put('dark', within([face], swelled(rows(r, [fx - k * 0.07, fx - k * 0.02, fy - k * 0.42, fy - k * 0.36], 0.6, g * 0.45, step * 0.25), (x) => g * 0.22 * smooth(fx - k * 0.03, fx - k * 0.018, x), 0.2)));
  // the balance: hung from her fingers, its beam level and its two pans empty
  {
    const [hx, hy] = F(-0.1, 0.318);
    const by = hy + k * 0.012;
    const bw = k * 0.055;
    const pans = [-1, 1].map((s) => [hx + s * bw, by + k * 0.06]);
    put('dark', (c) => {
      strokeAll(c, [[[hx, hy], [hx, by]], [[hx - bw, by], [hx + bw, by]]], sw * 0.9, false);
      strokeAll(c, pans.flatMap(([x, y]) => [[[x, by], [x - k * 0.015, y]], [[x, by], [x + k * 0.015, y]]]), sw * 0.45, false);
      c.beginPath();
      for (const [x, y] of pans) {
        c.moveTo(x - k * 0.017, y);
        c.quadraticCurveTo(x, y + k * 0.014, x + k * 0.017, y);
        c.closePath();
      }
      c.fill();
    });
  }

  // the table: a heavy cloth heaped on it, a jewel box open, pearls and gold spilled out
  {
    const top = orient([[tx0, yT], [tx1, yT], [tx1 - U * 0.012, yTb], [tx0 + U * 0.03, yTb]]);
    const front = orient([[tx0 - U * 0.006, yT], [tx1 + U * 0.006, yT], [tx1 + U * 0.01, Y(-0.06)], [tx0 - U * 0.01, Y(-0.06)]]);
    const heap = [];
    const hx0 = tx0 - U * 0.02;
    const hx1 = lerp(tx0, tx1, 0.45);
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      heap.push([lerp(hx0, hx1, t), yT - U * (0.012 + 0.034 * Math.sin(Math.PI * t ** 0.8) ** 1.5 + 0.004 * Math.sin(t * 13))]);
    }
    heap.push([hx1 + U * 0.03, yT + U * 0.01], [hx1 + U * 0.01, Y(-0.06)], [hx0 - U * 0.01, Y(-0.06)]);
    const cloth = orient(heap);
    put('paper', (c) => strokeAll(c, [top, front], sw * 2.4));
    put('light', (c) => fillAll(c, [top, front]));
    put('dark', within([front], swelled(rows(r, [tx0 - U * 0.02, tx1 + U * 0.02, yT, Y(-0.06)], Math.PI / 2, g * 0.8, step * 0.6), (x, y) => g * 0.4 * clamp(0.45 + 0.5 * smooth(tx0, tx1, x) + 0.3 * smooth(yT + U * 0.008, yT, y)), 0.25)));
    put('dark', within([top], swelled(rows(r, [tx0, tx1, yTb, yT], 0, g * 0.55, step * 0.4), (x) => g * 0.28 * clamp(0.2 + 0.8 * smooth(tx0 + U * 0.1, tx1, x)), 0.2)));
    // the jewel box, lid up, and the pearls and coins before it
    const jx = lerp(tx0, tx1, 0.66);
    const box = rect(jx - U * 0.035, yTb - U * 0.03, jx + U * 0.035, yTb + U * 0.004);
    const lid = orient([[jx - U * 0.035, yTb - U * 0.03], [jx + U * 0.035, yTb - U * 0.03], [jx + U * 0.03, yTb - U * 0.065], [jx - U * 0.03, yTb - U * 0.065]]);
    put('paper', (c) => strokeAll(c, [box, lid], sw * 2));
    put('dark', (c) => fillAll(c, [box, lid]));
    put('light', (c) => strokeAll(c, [rect(jx - U * 0.028, yTb - U * 0.024, jx + U * 0.028, yTb - U * 0.004)], sw * 0.8));
    const pearls = [];
    for (let i = 0; i < 14; i++) {
      const t = i / 13;
      pearls.push(ell(lerp(jx - U * 0.03, jx - U * 0.11, t), yTb + U * 0.008 + U * 0.02 * Math.sin(Math.PI * t), U * 0.0045, U * 0.004, 8));
    }
    const coins = [[0.05, 0.012], [0.065, 0.02], [0.04, 0.025]].map(([u, v]) => orient(ell(jx + U * u, yTb + U * v, U * 0.008, U * 0.004, 10)));
    put('paper', (c) => fillAll(c, [...pearls.map(orient), ...coins]));
    put('dark', (c) => strokeAll(c, coins, sw * 0.5));
    // the cloth: pewter, crumpled, its folds ruled
    put('paper', (c) => strokeAll(c, [cloth], sw * 2.4));
    put('light', (c) => fillAll(c, [cloth]));
    const rf = rng(31);
    const folds = [];
    for (let i = 0; i < 6; i++) {
      const x0 = lerp(hx0, hx1, (i + 0.6) / 6.5);
      const y0 = yT - U * (0.01 + 0.025 * rf());
      const lean = U * (0.02 + rf() * 0.03);
      const pts = [];
      for (let j = 0; j <= 12; j++) {
        const t = j / 12;
        pts.push([x0 + lean * Math.sin(t * 1.6) - U * 0.01 * t, lerp(y0, Y(-0.06), t), U * (0.0015 + 0.002 * rf()) * Math.sin(Math.PI * Math.min(1, t * 1.3)) ** 0.6]);
      }
      folds.push(pts);
    }
    put('dark', within([cloth], (c) => ribbons(c, folds)));
    put('dark', within([cloth], swelled(rows(r, [hx0 - U * 0.02, hx1 + U * 0.05, yT - U * 0.09, Y(-0.06)], 1.2, g * 0.6, step * 0.4), (x) => g * 0.3 * smooth(hx0 + U * 0.06, hx1 + U * 0.03, x), 0.2)));
  }
}

// ---- the room -----------------------------------------------------------------------------

export const VERMEER_A = {
  'view-of-delft': {
    title: 'View of Delft',
    artist: 'Johannes Vermeer',
    year: 'c. 1660–61',
    note: 'The town of Delft seen across the still water of its harbour, its long front of brick houses, gates and towers in shadow under a big clouded sky, while the sun breaks through on the roofs and the new church beyond.',
    inks: [
      ['slate', '#4E767C'],
      ['shell', '#F3C9B0'],
    ],
    draw: viewOfDelft,
  },
  'the-little-street': {
    title: 'The Little Street',
    artist: 'Johannes Vermeer',
    year: 'c. 1658',
    note: 'The brick fronts of two old houses in Delft, with a woman sewing in a doorway, a maid at work at the end of a passage and two children kneeling at play on the pavement.',
    inks: [
      ['brick', '#8E5043'],
      ['stone', '#D1C0BB'],
    ],
    draw: littleStreet,
  },
  'the-milkmaid': {
    title: 'The Milkmaid',
    artist: 'Johannes Vermeer',
    year: 'c. 1658',
    note: 'A kitchen maid stands at a table by the window, quietly pouring a thin stream of milk from a jug into a bowl beside a basket of bread.',
    inks: [
      ['sage', '#6D7868'],
      ['straw', '#F4E1AF'],
    ],
    draw: milkmaid,
  },
  'woman-holding-a-balance': {
    title: 'Woman Holding a Balance',
    artist: 'Johannes Vermeer',
    year: 'c. 1664',
    note: 'A woman stands at a table by a curtained window and holds up an empty balance, its pans level, beside her jewel box and pearls, under a dark painting of the Last Judgement.',
    inks: [
      ['umber', '#80624E'],
      ['pewter', '#8A94A1'],
    ],
    draw: womanHoldingABalance,
  },
};
