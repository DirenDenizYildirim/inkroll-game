// Room IV backdrops (A): woodcut homages to Pieter Bruegel the Elder (c. 1525-1569), four
// of the panels of the Months (the Seasons) he painted in 1565 for the Antwerp merchant
// Niclaes Jongelinck, all in the public domain.  See vangogh.js for the conventions.
//
// The Months are world landscapes: seen from a high place, a foreground bank runs across
// the picture on a diagonal, with people at work on it, and beyond it the ground drops to
// a valley, a river or a sea and climbs again to far mountains.  Bruegel's landscapes
// reached most people as engravings (the Large Landscapes), so these are cut the way an
// engraver lays tone: skies and water in rows of parallel rules that thicken or thin, and
// shadows in hatching and streaks that follow the slope.
//
// Every spot of the print is paper, the dark block, or the light block printed over it,
// so a shape is put down by inking one block and carving the other (put()).  The dark ink
// prints first; the light one over it.  Inks: the Hunters' cold grey-green and ice, the
// Gloomy Day's umber and a squall grey-green, the Hay Harvest's sap green and hay, and the
// Harvesters' oak green and wheat gold.  Nothing is red, nothing near the key black.
//
// Shapes are laid out in units of U (the plate height on a wide plate, less on a narrow
// one) up from the ground line; positions across are fractions of W.

import { polygon, rng } from '../print.js';

// ---- shared tools ------------------------------------------------------------------------

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2;
const bell = (x, m, s) => Math.exp(-(((x - m) / s) ** 2));

// put(kind, fn): make whatever fn fills print as `kind` ('paper', 'dark' or 'light'),
// whatever was under it.  fn is called twice, so it must not draw random numbers itself.
// (A block with nothing on it yet is not carved.)
function press(P, D, L) {
  const used = { [D]: false, [L]: false };
  const ink = (n, fn) => {
    used[n] = true;
    P.ink(n, fn);
  };
  const carve = (n, fn) => used[n] && P.carve(n, fn);
  return (kind, fn) => {
    if (kind === 'paper') {
      carve(D, fn);
      carve(L, fn);
    } else if (kind === 'dark') {
      carve(L, fn);
      ink(D, fn);
    } else {
      carve(D, fn);
      ink(L, fn);
    }
  };
}

// Add a closed polygon to the current path, always wound the same way as arc() (so that
// shapes filled together in one path merge, never cancel).
function addPts(c, pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % pts.length];
    a += x0 * y1 - x1 * y0;
  }
  const n = pts.length;
  for (let k = 0; k < n; k++) {
    const [x, y] = pts[a >= 0 ? k : n - 1 - k];
    if (k) c.lineTo(x, y);
    else c.moveTo(x, y);
  }
  c.closePath();
}

function fillPts(c, pts) {
  polygon(c, pts);
  c.fill();
}

function trace(c, pts) {
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
}

function disc(c, x, y, rad) {
  c.moveTo(x + rad, y);
  c.arc(x, y, rad, 0, TAU);
  c.closePath();
}

function oval(c, x, y, rx, ry, rot = 0) {
  c.moveTo(x + Math.cos(rot) * rx, y + Math.sin(rot) * rx);
  c.ellipse(x, y, rx, ry, rot, 0, TAU);
  c.closePath();
}

// A straight bar from a to b, `w` wide (a pole, a rake handle, a mast).
function bar(c, x0, y0, x1, y1, w) {
  const len = Math.hypot(x1 - x0, y1 - y0) || 1;
  const nx = (-(y1 - y0) / len) * (w / 2);
  const ny = ((x1 - x0) / len) * (w / 2);
  addPts(c, [[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]]);
}

// Many cuts [x0, y0, x1, y1, w] in one fill: lenses pointed at both ends, or with
// `flat`, straight-sided strokes with pointed ends (cheaper to print in quantity).
function gouges(c, list, flat = false) {
  c.beginPath();
  for (const [x0, y0, x1, y1, w] of list) {
    const len = Math.hypot(x1 - x0, y1 - y0) || 1;
    const nx = (-(y1 - y0) / len) * w;
    const ny = ((x1 - x0) / len) * w;
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    c.moveTo(x0, y0);
    if (flat) {
      const ux = ((x1 - x0) / len) * Math.min(len * 0.3, w * 3);
      const uy = ((y1 - y0) / len) * Math.min(len * 0.3, w * 3);
      c.lineTo(x0 + ux + nx * 0.5, y0 + uy + ny * 0.5);
      c.lineTo(x1 - ux + nx * 0.5, y1 - uy + ny * 0.5);
      c.lineTo(x1, y1);
      c.lineTo(x1 - ux - nx * 0.5, y1 - uy - ny * 0.5);
      c.lineTo(x0 + ux - nx * 0.5, y0 + uy - ny * 0.5);
    } else {
      c.quadraticCurveTo(mx + nx, my + ny, x1, y1);
      c.quadraticCurveTo(mx - nx, my - ny, x0, y0);
    }
    c.closePath();
  }
  c.fill();
}

// A tapered polyline added to the current path: w0 wide at its first point, w1 at its last
// (a trunk, a bough).
function hornPath(c, pts, w0, w1) {
  const n = pts.length;
  const left = [];
  const right = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const tx = (b[0] - a[0]) / l;
    const ty = (b[1] - a[1]) / l;
    const hw = lerp(w0, w1, i / (n - 1)) / 2;
    left.push([pts[i][0] - ty * hw, pts[i][1] + tx * hw]);
    right.push([pts[i][0] + ty * hw, pts[i][1] - tx * hw]);
  }
  addPts(c, [...left, ...right.reverse()]);
}

// Boughs [pts, w0, w1]: the thick ones as tapered fills, the twigs as plain strokes (in a
// few widths), all fattened by `grow` on each side (for a paper halo).
function boughs(c, list, grow = 0) {
  const thin = new Map();
  c.beginPath();
  for (const b of list) {
    const [pts, w0, w1] = b;
    if (w0 > 2.4) hornPath(c, pts, w0 + grow * 2, w1 + grow * 2);
    else {
      const k = Math.max(0.5, Math.round(((w0 + w1) / 2 + grow * 2) * 2) / 2);
      if (!thin.has(k)) thin.set(k, []);
      thin.get(k).push(pts);
    }
  }
  c.fill();
  c.lineCap = 'round';
  c.lineJoin = 'round';
  for (const [k, arr] of thin) {
    c.lineWidth = k;
    c.beginPath();
    for (const pts of arr) trace(c, pts);
    c.stroke();
  }
}

// Run fn with the path `clip` adds as the clip.
function within(clip, fn) {
  return (c) => {
    c.save();
    c.beginPath();
    clip(c);
    c.clip();
    fn(c);
    c.restore();
  };
}

// Print precomputed cuts as `kind` (inside the path `clip` adds, if given).  The list is
// made once, outside put(), so the carve and the ink match.
function score(put, kind, list, clip = null, flat = true) {
  if (!list.length) return;
  const fn = (c) => gouges(c, list, flat);
  put(kind, clip ? within(clip, fn) : fn);
}

// An engraver's rules across a box: lines `gap` apart at angle `ang`, broken into dashes of
// about `len`, each as wide as width(x, y) at its middle (0 or less: left out).
function rules(r, [x0, x1, y0, y1], gap, width, { ang = 0, len = 120, brk = 0.35, wob = 0.04, jit = 0.2 } = {}) {
  const dx = Math.cos(ang);
  const dy = Math.sin(ang);
  const nx = -dy;
  const ny = dx;
  let t0 = Infinity;
  let t1 = -Infinity;
  let s0 = Infinity;
  let s1 = -Infinity;
  for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) {
    t0 = Math.min(t0, x * nx + y * ny);
    t1 = Math.max(t1, x * nx + y * ny);
    s0 = Math.min(s0, x * dx + y * dy);
    s1 = Math.max(s1, x * dx + y * dy);
  }
  const out = [];
  for (let t = t0 + gap * r(); t < t1; t += gap * (1 - jit / 2 + r() * jit)) {
    let s = s0 - r() * len;
    while (s < s1) {
      const l = len * (0.5 + r());
      const a = ang + (r() - 0.5) * wob;
      const mx = nx * t + dx * (s + l / 2);
      const my = ny * t + dy * (s + l / 2);
      const w = mx > x0 - len && mx < x1 + len && my > y0 - len && my < y1 + len ? width(mx, my) : 0;
      if (w > 0.25) {
        const hx = (Math.cos(a) * l) / 2;
        const hy = (Math.sin(a) * l) / 2;
        out.push([mx - hx, my - hy, mx + hx, my + hy, w * (0.8 + r() * 0.4)]);
      }
      s += l + len * brk * (0.3 + r());
    }
  }
  return out;
}

// A line through points as a function x -> y, eased (cosine) between them.
function swell(pts) {
  return (x) => {
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) {
      if (x <= pts[i][0]) {
        const [ax, ay] = pts[i - 1];
        const [bx, by] = pts[i];
        const t = (x - ax) / (bx - ax || 1);
        return lerp(ay, by, (1 - Math.cos(Math.PI * t)) / 2);
      }
    }
    return pts[pts.length - 1][1];
  };
}

// A jagged line through points: each segment broken by midpoint displacement `rough`.
function jag(r, pts, rough, depth = 4) {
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

// Whether (x, y) is inside the polygon pts.
function inside(pts, x, y) {
  let k = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) k = !k;
  }
  return k;
}

// The region under a line y = f(x) across the plate, as a polygon.
function under(f, W, H, step, x0 = -20, x1 = W + 20) {
  const pts = [];
  for (let x = x0; x < x1; x += step) pts.push([x, f(x)]);
  pts.push([x1, f(x1)], [x1, H + 20], [x0, H + 20]);
  return pts;
}

// ---- trees -------------------------------------------------------------------------------

// A bare tree as boughs [pts, w0, w1]: a trunk that forks and forks again, the boughs
// climbing and the twigs at the ends fanning out.  h: height, w: trunk width.
function bareTree(r, x, y, h, { w = h * 0.035, lean = 0, depth = 5, fork = 0.58, spread = 0.55, clear = 0.35, droop = 0.12, kids = 2.4 } = {}) {
  const out = [];
  const grow = (x0, y0, ang, len, wd, d, main) => {
    const pts = [[x0, y0]];
    const bend = (r() - 0.5) * 0.3;
    for (let i = 1; i <= 3; i++) {
      const t = i / 3;
      const a = ang + bend * t + droop * (depth - d) * t * 0.2 * Math.sign(Math.cos(ang));
      const [px, py] = pts[i - 1];
      pts.push([px + (Math.cos(a) * len) / 3, py + (Math.sin(a) * len) / 3]);
    }
    out.push([pts, Math.max(0.6, wd), Math.max(0.5, wd * (d ? 0.66 : 0.3))]);
    if (!d) return;
    const n = Math.floor(kids + r());
    for (let k = 0; k < n; k++) {
      const cont = k === 0;
      const along = cont ? 1 : main ? clear + (1 - clear) * ((k + r() * 0.5) / n) : 0.45 + r() * 0.55;
      const i = Math.min(3, Math.max(1, Math.round(along * 3)));
      const [bx, by] = pts[i];
      const side = cont ? (r() - 0.5) * 0.35 : (k % 2 ? 1 : -1) * spread * (0.6 + r() * 0.8);
      const l = len * (cont ? fork + 0.17 : fork) * (0.75 + r() * 0.4) * (main && !cont ? 1.1 - along * 0.4 : 1);
      grow(bx, by, ang + side, l, wd * (cont ? 0.74 : 0.52), d - 1, cont && main);
    }
  };
  grow(x, y, -Math.PI / 2 + lean, h * 0.38, w, depth, true);
  return out;
}

// A tree in leaf: a lumpy crown (union of ellipses [x, y, rx, ry]) on a short trunk.
function crownOf(r, x, y, rx, ry, n = 8) {
  const out = [[x, y, rx * 0.72, ry * 0.72]];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + r() * 0.6;
    const d = 0.45 + r() * 0.25;
    const s = 0.32 + r() * 0.22;
    out.push([x + Math.cos(a) * rx * d, y + Math.sin(a) * ry * d, rx * s, ry * s]);
  }
  return out;
}

// A tree in leaf: a trunk with a few boughs into a lumpy crown.  Returns {boughs, lobes}.
function leafy(r, x, y, h, rx, ry, { w = rx * 0.12, lean = 0, n = 8 } = {}) {
  const cx = x + lean * h;
  const cy = y - h + ry;
  const out = [];
  const trunk = [[x, y]];
  for (let i = 1; i <= 4; i++) trunk.push([lerp(x, cx, i / 4) + Math.sin(i * 1.3 + x) * w * 0.3, lerp(y, cy + ry * 0.2, i / 4)]);
  out.push([trunk, w, w * 0.55]);
  for (let k = 0; k < 3; k++) {
    const [bx, by] = trunk[2 + (k % 2)];
    const a = -Math.PI / 2 + (k - 1) * 0.7 + (r() - 0.5) * 0.3;
    const l = ry * (0.5 + r() * 0.4);
    out.push([[[bx, by], [bx + Math.cos(a) * l * 0.5, by + Math.sin(a) * l * 0.5], [bx + Math.cos(a) * l, by + Math.sin(a) * l]], w * 0.45, w * 0.2]);
  }
  return { boughs: out, lobes: crownOf(r, cx, cy, rx, ry, n) };
}

// Print trees in leaf: a paper halo, the trunks and crowns dark, then flecks of the light
// ink cut in curved rows on the side of each lobe toward the light (upper left).
function grove(put, r, trees, halo, fleck, { lit = 'light', density = 1 } = {}) {
  const lobes = trees.flatMap((t) => t.lobes);
  const limbs = trees.flatMap((t) => t.boughs);
  put('paper', (c) => {
    c.beginPath();
    for (const [x, y, a, b] of lobes) oval(c, x, y, a + halo, b + halo);
    c.fill();
    boughs(c, limbs, halo);
  });
  put('dark', (c) => {
    c.beginPath();
    for (const [x, y, a, b] of lobes) oval(c, x, y, a, b);
    c.fill();
    boughs(c, limbs);
  });
  const dabs = [];
  for (const [x, y, a, b] of lobes) {
    const rows = Math.max(1, Math.round((Math.min(a, b) / fleck) * 0.5));
    for (let j = 0; j < rows; j++) {
      const rho = 0.9 - (j / rows) * 0.55;
      const n = Math.max(2, Math.round((((a + b) * rho * 1.4) / fleck) * density));
      for (let i = 0; i < n; i++) {
        const th = -Math.PI * (0.15 + 0.85 * ((i + r() * 0.7) / n)) - 0.25;
        if (r() < 0.25 + j * 0.15) continue;
        const px = x + Math.cos(th) * a * rho;
        const py = y + Math.sin(th) * b * rho;
        const l = fleck * (0.5 + r() * 0.6);
        const tx = -Math.sin(th);
        const ty = Math.cos(th) * (b / a);
        dabs.push([px - tx * l * 0.5, py - ty * l * 0.5, px + tx * l * 0.5, py + ty * l * 0.5, fleck * 0.18]);
      }
    }
  }
  put(lit, (c) => gouges(c, dabs, true));
}

// Fields in perspective: rows between the heights `ys` (far to near), cut into cells whose
// sides run toward a point (vx, vy) far up the plate; cells about cw(y) wide.  Each cell
// gets kind(cell) -> {base: 'light'|'dark'|null, lines: 'dark'|'light'|'paper'|null,
// dir: 'h'|'v', gap}.
function patchwork(r, x0, x1, ys, cw, vx, vy, kind) {
  const out = [];
  for (let i = 0; i < ys.length - 1; i++) {
    const ya = ys[i];
    const yb = ys[i + 1];
    const k = (ya - vy) / (yb - vy);
    const top = (xb) => vx + (xb - vx) * k;
    let xb = x0 - r() * cw(yb);
    while (xb < x1) {
      const xn = xb + cw(yb) * (0.6 + r() * 0.8);
      const cell = { pts: [[top(xb), ya], [top(xn), ya], [xn, yb], [xb, yb]], y: (ya + yb) / 2, x: (xb + xn) / 2, row: i };
      cell.spec = kind(cell);
      if (cell.spec) out.push(cell);
      xb = xn;
    }
  }
  return out;
}

// Print a patchwork: flats, then each cell's furrows, then paper lines between the cells.
function printFields(put, r, cells, lw, edge) {
  for (const base of ['light', 'dark']) {
    const cs = cells.filter((c) => c.spec.base === base);
    if (cs.length) {
      put(base, (c) => {
        c.beginPath();
        for (const cell of cs) addPts(c, cell.pts);
        c.fill();
      });
    }
  }
  const lines = { dark: [], light: [], paper: [] };
  for (const cell of cells) {
    const { lines: ink, dir = 'h', gap } = cell.spec;
    if (!ink) continue;
    const [tl, tr, br, bl] = cell.pts;
    const w = lw * (0.8 + r() * 0.4);
    if (dir === 'h') {
      for (let y = tl[1] + gap * 0.6; y < bl[1] - gap * 0.3; y += gap) {
        const t = (y - tl[1]) / (bl[1] - tl[1]);
        const xa = lerp(tl[0], bl[0], t) + gap * 0.4;
        const xb = lerp(tr[0], br[0], t) - gap * 0.4;
        if (xb - xa > gap) lines[ink].push([xa, y, xb, y, w]);
      }
    } else {
      const n = Math.max(1, Math.floor((br[0] - bl[0]) / gap));
      for (let j = 0; j < n; j++) {
        const t = (j + 0.5) / n;
        lines[ink].push([lerp(tl[0], tr[0], t), tl[1] + gap * 0.3, lerp(bl[0], br[0], t), bl[1] - gap * 0.3, w]);
      }
    }
  }
  for (const ink of ['dark', 'light', 'paper']) if (lines[ink].length) put(ink, (c) => gouges(c, lines[ink], true));
  if (edge > 0) {
    put('paper', (c) => {
      c.lineWidth = edge;
      c.beginPath();
      for (const cell of cells) {
        trace(c, cell.pts);
        c.closePath();
      }
      c.stroke();
    });
  }
}

// ---- people and animals ------------------------------------------------------------------

// A figure is drawn from a spec in its own units (y up from its feet, x forward), so a crowd
// prints in a few cuts: fig(c, part) adds its subpaths for `part` ('dark', 'light', ...).
// Shapes: ['poly', pts], ['disc', x, y, r], ['oval', x, y, rx, ry, rot], ['bar', x0, y0,
// x1, y1, w].
function sprite(x, y, s, dir, spec, rot = 0) {
  const cs = Math.cos(rot);
  const sn = Math.sin(rot);
  // local (a, b) -> plate, turned `rot` (radians, toward the facing side going down)
  const at = (a, b) => [x + (a * cs + b * sn) * s * dir, y - (b * cs - a * sn) * s];
  return (c, part) => {
    for (const sh of spec[part] || []) {
      const [kind, ...a] = sh;
      if (kind === 'poly') addPts(c, a[0].map(([u, v]) => at(u, v)));
      else if (kind === 'disc') {
        const [px, py] = at(a[0], a[1]);
        disc(c, px, py, a[2] * s);
      } else if (kind === 'oval') {
        const [px, py] = at(a[0], a[1]);
        oval(c, px, py, a[2] * s, a[3] * s, (-a[4] + rot) * dir);
      } else if (kind === 'bar') {
        const [x0, y0] = at(a[0], a[1]);
        const [x1, y1] = at(a[2], a[3]);
        bar(c, x0, y0, x1, y1, a[4] * s);
      }
    }
  };
}

// Print figures: a paper halo `halo` px round each (all parts), then their parts in order.
function crowd(put, figs, halo, map = [['dark', 'dark'], ['light', 'light']]) {
  if (halo > 0) {
    put('paper', (c) => {
      c.beginPath();
      for (const f of figs) for (const [part] of map) f(c, part);
      c.fill();
      c.lineWidth = halo * 2;
      c.lineJoin = 'round';
      c.stroke();
    });
  }
  for (const [part, kind] of map) {
    put(kind, (c) => {
      c.beginPath();
      for (const f of figs) f(c, part);
      c.fill();
    });
  }
}

const leanPts = (pts, k) => pts.map(([a, b]) => [a + k * b, b]);

// Two legs mid-stride from hips at height `hip`: phase `step`, `w` thick.
function legs(step, hip = 0.4, w = 0.08, stride = 0.13, x = 0) {
  const a = Math.sin(step) * stride;
  return [
    ['bar', x - 0.03, hip, x + a, 0.03, w],
    ['bar', x + 0.03, hip, x - a, 0.03, w],
    ['oval', x + a + 0.03, 0.025, 0.055, 0.028, 0],
    ['oval', x - a + 0.03, 0.025, 0.055, 0.028, 0],
  ];
}

// A hunter seen from behind, going down the slope away from us, stooped under his pike
// (which slopes up behind him), one with a fox slung from it.
function hunter(step = 0, fox = false) {
  const L = 0.14;
  const dark = [
    ['poly', leanPts([[-0.2, 0.33], [-0.05, 0.31], [0.18, 0.33], [0.15, 0.52], [0.19, 0.66], [0.16, 0.78], [0.08, 0.84], [-0.08, 0.84], [-0.17, 0.77], [-0.2, 0.62], [-0.16, 0.48]], L)],
    ...legs(step, 0.36, 0.085, 0.12, L * 0.2),
    ['disc', 0.07 + L * 0.9, 0.9, 0.075],
    ['oval', 0.06 + L * 0.95, 0.955, 0.09, 0.035, 0.1],
    // the pike, from the hand in front up over the shoulder and away behind
    ['bar', 0.36, 0.5, -0.52, 1.36, 0.035],
    // a game bag at the hip
    ['oval', -0.17, 0.5, 0.07, 0.1, 0.3],
  ];
  if (fox) {
    dark.push(['poly', [[-0.34, 1.22], [-0.27, 1.16], [-0.25, 0.9], [-0.29, 0.83], [-0.35, 0.86], [-0.37, 1.14]]]);
    dark.push(['oval', -0.31, 0.74, 0.035, 0.1, 0.15]);
  }
  return { dark };
}

// A lean hound: head up or (head < 0) down to the snow, tail low.
function hound(step = 0, head = 0) {
  const h = head;
  const a = Math.sin(step) * 0.07;
  const b = Math.cos(step) * 0.07;
  return {
    dark: [
      ['poly', [[-0.27, 0.33], [-0.08, 0.35], [0.12, 0.38], [0.2, 0.43 + h], [0.26, 0.47 + h], [0.37, 0.41 + h], [0.36, 0.38 + h], [0.27, 0.38 + h], [0.21, 0.31 + h * 0.4], [0.15, 0.22], [0.0, 0.24], [-0.16, 0.22], [-0.28, 0.25]]],
      ['poly', [[0.23, 0.45 + h], [0.26, 0.5 + h], [0.27, 0.44 + h]]],
      ['bar', 0.12, 0.26, 0.12 + a, 0.0, 0.035],
      ['bar', 0.08, 0.26, 0.08 - a, 0.0, 0.035],
      ['bar', -0.2, 0.28, -0.24 + b, 0.12, 0.045],
      ['bar', -0.24 + b, 0.12, -0.2 + b, 0.0, 0.032],
      ['bar', -0.15, 0.28, -0.13 - b, 0.12, 0.045],
      ['bar', -0.13 - b, 0.12, -0.1 - b, 0.0, 0.032],
      ['bar', -0.26, 0.31, -0.36, 0.13, 0.03],
    ],
  };
}

// A far-off figure: a coat and a head, bending `bend`; a skater with legs apart.
function mite(bend = 0, { arms = 0, skate = 0 } = {}) {
  const t = [bend * 0.4, 0.78];
  const dark = [
    ['poly', [[-0.15, 0.25], [0.15, 0.25], [t[0] + 0.1, t[1]], [t[0] - 0.1, t[1]]]],
    ['disc', t[0] + bend * 0.1, 0.9, 0.1],
    ['bar', -0.05, 0.3, -0.12 - skate, 0.0, 0.08],
    ['bar', 0.05, 0.3, 0.12 + skate, 0.0, 0.08],
  ];
  if (arms) dark.push(['bar', t[0], 0.66, t[0] + arms * 0.38, 0.5, 0.07]);
  return { dark };
}

// A reaper in shirt sleeves, bent to his scythe (facing +x, the standing corn).
function reaper(swing = 0) {
  const sh = [0.3, 0.7];
  const hand = [0.42 + swing * 0.1, 0.4];
  const tip = [0.62 + swing * 0.15, 0.04];
  const blade = [[tip[0], tip[1] + 0.02], [tip[0] - 0.16, tip[1] + 0.05], [tip[0] - 0.36, tip[1] + 0.02], [tip[0] - 0.16, tip[1] + 0.0], [tip[0], tip[1] - 0.02]];
  return {
    dark: [
      ['bar', -0.02, 0.42, -0.16, 0.03, 0.1],
      ['bar', 0.06, 0.42, 0.18, 0.03, 0.1],
      ['poly', [[-0.12, 0.36], [0.12, 0.34], [0.36, 0.62], [sh[0], sh[1] + 0.06], [0.18, 0.76], [-0.06, 0.52]]],
      ['disc', 0.4, 0.76, 0.075],
      ['oval', 0.4, 0.81, 0.1, 0.03, -0.4],
      ['bar', sh[0], sh[1], hand[0], hand[1], 0.07],
      ['bar', 0.1, 0.72, hand[0] - 0.04, hand[1] + 0.1, 0.06],
      ['bar', 0.08, 0.66, tip[0], tip[1], 0.03],
      ['poly', blade],
    ],
    paper: [['poly', [[-0.05, 0.42], [0.1, 0.41], [0.3, 0.62], [0.17, 0.7], [0.0, 0.52]]]],
  };
}

// A woman stooping to bind a sheaf (facing +x).
function binder() {
  return {
    dark: [
      ['poly', [[-0.24, 0.0], [0.14, 0.0], [0.08, 0.38], [-0.14, 0.4]]],
      ['poly', [[-0.12, 0.36], [0.08, 0.36], [0.36, 0.56], [0.28, 0.66], [0.06, 0.6]]],
      ['disc', 0.38, 0.6, 0.075],
      ['bar', 0.3, 0.56, 0.42, 0.26, 0.06],
    ],
    paper: [['oval', 0.39, 0.63, 0.075, 0.055, 0.3]],
    light: [['poly', [[0.34, 0.3], [0.5, 0.3], [0.56, 0.06], [0.3, 0.06]]]],
  };
}

// Someone sitting on the ground, legs out (facing +x), eating; `lean` back.
function sitter(lean = 0, { bowl = false } = {}) {
  const dark = [
    ['poly', leanPts([[-0.18, 0.0], [0.42, 0.0], [0.42, 0.1], [0.12, 0.14], [0.1, 0.48], [-0.12, 0.5], [-0.2, 0.2]], -lean)],
    ['disc', -0.02 - lean * 0.6, 0.6, 0.075],
    ['bar', 0.06 - lean * 0.4, 0.4, 0.22, 0.28, 0.06],
  ];
  const paper = [['poly', leanPts([[-0.1, 0.22], [0.04, 0.22], [0.04, 0.42], [-0.08, 0.44]], -lean)]];
  if (bowl) dark.push(['oval', 0.25, 0.27, 0.06, 0.03, 0]);
  return { dark, paper };
}

// A man asleep on his back, sprawled (head toward +x).
function sleeper() {
  return {
    dark: [
      ['poly', [[-0.6, 0.0], [-0.55, 0.08], [-0.2, 0.08], [0.25, 0.14], [0.36, 0.1], [0.36, 0.0]]],
      ['bar', -0.2, 0.06, -0.48, 0.24, 0.07],
      ['disc', 0.44, 0.08, 0.075],
      ['bar', 0.2, 0.12, 0.38, 0.3, 0.05],
    ],
    paper: [['poly', [[-0.05, 0.03], [0.3, 0.03], [0.28, 0.1], [0.0, 0.08]]]],
  };
}

// A woman walking with a hay rake on her shoulder (facing +x), the rake's head up behind.
function raker(step = 0, look = 0) {
  const top = [-0.42, 1.42];
  const d = [-0.58, 0.97];
  const l = Math.hypot(d[0], d[1]);
  const p = [d[1] / l, -d[0] / l];
  const a = Math.sin(step) * 0.05;
  const dark = [
    ['poly', [[-0.22 - a, 0.02], [0.2 + a, 0.02], [0.12, 0.48], [-0.12, 0.48]]],
    ['poly', [[-0.11, 0.46], [0.11, 0.46], [0.1, 0.74], [-0.08, 0.76]]],
    ['disc', 0.02 + look * 0.02, 0.84, 0.072],
    ['bar', 0.16, 0.45, top[0], top[1], 0.03],
    ['bar', top[0] - p[0] * 0.16, top[1] - p[1] * 0.16, top[0] + p[0] * 0.16, top[1] + p[1] * 0.16, 0.035],
  ];
  for (let i = -2; i <= 2; i++) {
    const bx = top[0] + p[0] * i * 0.07;
    const by = top[1] + p[1] * i * 0.07;
    dark.push(['bar', bx, by, bx + (d[0] / l) * 0.06, by + (d[1] / l) * 0.06, 0.02]);
  }
  return {
    dark,
    paper: [['oval', 0.0, 0.87, 0.085, 0.065, 0], ['poly', [[-0.07, 0.72], [0.07, 0.72], [0.06, 0.66], [-0.06, 0.66]]]],
    light: [['poly', [[0.03, 0.08], [0.15 + a, 0.08], [0.1, 0.45], [0.02, 0.45]]], ['bar', 0.06, 0.7, 0.16, 0.47, 0.055]],
  };
}

// A carrier with a load on the head or the shoulder (a basket, a sheaf).
function carrier(step = 0, load = 'basket') {
  const dark = [
    ['poly', [[-0.14, 0.38], [0.14, 0.38], [0.12, 0.76], [-0.1, 0.78]]],
    ...legs(step, 0.4, 0.08, 0.12),
    ['disc', 0.02, 0.86, 0.072],
  ];
  const light = [];
  if (load === 'basket') {
    dark.push(['bar', -0.06, 0.74, -0.02, 0.96, 0.05]);
    dark.push(['poly', [[-0.15, 0.93], [0.15, 0.93], [0.18, 1.04], [-0.18, 1.04]]]);
    light.push(['oval', 0.0, 1.05, 0.15, 0.045, 0]);
  } else if (load === 'sheaf') {
    light.push(['poly', [[-0.32, 0.72], [-0.1, 1.08], [0.06, 1.02], [-0.16, 0.66]]]);
  }
  return { dark, light };
}

// A draught horse (facing +x), its head down to pull.
function horse(step = 0) {
  const a = Math.sin(step) * 0.06;
  return {
    dark: [
      ['poly', [[-0.42, 0.62], [-0.1, 0.66], [0.2, 0.68], [0.3, 0.8], [0.42, 0.84], [0.5, 0.66], [0.47, 0.6], [0.38, 0.66], [0.32, 0.52], [0.24, 0.38], [-0.1, 0.4], [-0.38, 0.38], [-0.46, 0.48]]],
      ['bar', 0.18, 0.42, 0.2 + a, 0.0, 0.07],
      ['bar', 0.1, 0.42, 0.1 - a, 0.0, 0.07],
      ['bar', -0.32, 0.42, -0.34 - a, 0.0, 0.07],
      ['bar', -0.24, 0.42, -0.22 + a, 0.0, 0.07],
      ['bar', -0.44, 0.6, -0.52, 0.3, 0.05],
      ['poly', [[0.33, 0.82], [0.36, 0.92], [0.4, 0.84]]],
    ],
  };
}

// A sailing ship (bows +x): a dark hull, two or three masts, sails in the light ink.
function ship(n = 3, { furled = false } = {}) {
  const dark = [['poly', [[-0.55, 0.2], [-0.48, 0.0], [0.38, 0.0], [0.58, 0.18], [0.3, 0.14], [-0.3, 0.13]]], ['poly', [[-0.55, 0.2], [-0.55, 0.32], [-0.38, 0.3], [-0.38, 0.14]]]];
  const light = [];
  const masts = n === 3 ? [-0.3, 0.02, 0.3] : [-0.15, 0.2];
  masts.forEach((m, i) => {
    const h = i === 1 || n === 2 ? 1.0 : 0.8;
    dark.push(['bar', m, 0.1, m, h, 0.035]);
    if (!furled) {
      light.push(['poly', [[m - 0.15, h * 0.88], [m + 0.15, h * 0.88], [m + 0.18, h * 0.55], [m - 0.12, h * 0.55]]]);
      light.push(['poly', [[m - 0.18, h * 0.5], [m + 0.18, h * 0.5], [m + 0.22, h * 0.22], [m - 0.14, h * 0.22]]]);
    } else dark.push(['bar', m - 0.16, h * 0.8, m + 0.16, h * 0.8, 0.03]);
  });
  dark.push(['bar', 0.5, 0.16, 0.85, 0.45, 0.025]);
  return { dark, light };
}

// A crow or a magpie: wings spread in flight, or perched.
function bird(fly = true, flap = 0) {
  if (!fly) return { dark: [['oval', 0, 0.22, 0.12, 0.2, 0.5], ['disc', 0.1, 0.42, 0.08], ['bar', -0.05, 0.1, -0.22, -0.12, 0.08]] };
  const u = Math.sin(flap) * 0.4;
  return {
    dark: [
      ['poly', [[-1.0, 0.25 + u], [-0.55, 0.2 + u * 0.5], [-0.15, 0.08], [0.3, 0.1], [0.5, 0.02], [0.3, -0.06], [-0.1, -0.09], [-0.45, -0.15], [-0.32, -0.02], [-0.65, 0.02 + u * 0.3]]],
      ['poly', [[-0.05, 0.05], [0.32, 0.55 + u * 0.6], [0.5, 0.5 + u * 0.6], [0.22, -0.02]]],
    ],
  };
}

// ---- buildings ---------------------------------------------------------------------------

// A Flemish house: a gable end facing us, `w` wide and `h` to the eaves, with a steep roof
// `roof` high running back `d` (to the right if d > 0) and a little up the plate.
// Parts: 'wall' (the gable), 'side' (the long wall), 'roof', 'win' (openings), 'chimney'.
function house(x, y, w, h, roof, d, { wins = 2, door = true, chimney = false } = {}) {
  const k = Math.sign(d) || 1;
  const rise = Math.abs(d) * 0.3;
  const front = [[x, y], [x + w, y], [x + w, y - h], [x + w / 2, y - h - roof], [x, y - h]];
  const eave = k > 0 ? [x + w, y - h] : [x, y - h];
  const base = k > 0 ? [x + w, y] : [x, y];
  const side = [base, [base[0] + d, base[1] - rise], [eave[0] + d, eave[1] - rise], eave];
  const ridge = [x + w / 2, y - h - roof];
  const roofP = [eave, ridge, [ridge[0] + d, ridge[1] - rise], [eave[0] + d, eave[1] - rise]];
  return (c, part) => {
    if (part === 'wall') addPts(c, front);
    else if (part === 'side') addPts(c, side);
    else if (part === 'roof') addPts(c, roofP);
    else if (part === 'win') {
      const ww = w * 0.16;
      for (let i = 0; i < wins; i++) {
        const wx = x + w * (wins === 1 ? 0.3 : 0.22 + (0.56 * i) / Math.max(1, wins - 1)) - ww / 2;
        addPts(c, [[wx, y - h * 0.84], [wx + ww, y - h * 0.84], [wx + ww, y - h * 0.56], [wx, y - h * 0.56]]);
      }
      if (door) addPts(c, [[x + w * 0.62, y], [x + w * 0.8, y], [x + w * 0.8, y - h * 0.45], [x + w * 0.62, y - h * 0.45]]);
      addPts(c, [[x + w * 0.45, y - h - roof * 0.3], [x + w * 0.55, y - h - roof * 0.3], [x + w * 0.55, y - h - roof * 0.5], [x + w * 0.45, y - h - roof * 0.5]]);
      // windows down the long wall
      for (let i = 0; i < 2; i++) {
        const t = 0.3 + i * 0.4;
        const bx = base[0] + d * t;
        const by = base[1] - rise * t - h * 0.55;
        addPts(c, [[bx, by], [bx + d * 0.12, by - rise * 0.12], [bx + d * 0.12, by - rise * 0.12 - h * 0.28], [bx, by - h * 0.28]]);
      }
    } else if (part === 'chimney' && chimney) {
      const cx = ridge[0] + d * 0.7;
      const cy = ridge[1] - rise * 0.7 + roof * 0.15;
      addPts(c, [[cx - w * 0.07, cy], [cx + w * 0.07, cy], [cx + w * 0.07, cy - roof * 0.42], [cx - w * 0.07, cy - roof * 0.42]]);
    }
  };
}

// A church: a long nave and a west tower with a spire.
function church(x, y, s, { dir = 1, spire = 1 } = {}) {
  const nave = house(dir > 0 ? x + s * 0.2 : x - s * 0.18, y, s * 0.34, s * 0.4, s * 0.3, dir * s * 0.75, { wins: 1, door: false });
  const tw = s * 0.22;
  const th = s * 0.95;
  const tx = x - tw / 2 + (dir > 0 ? s * 0.08 : s * 0.08);
  return (c, part) => {
    nave(c, part);
    if (part === 'wall') addPts(c, [[tx, y], [tx + tw, y], [tx + tw, y - th], [tx, y - th]]);
    else if (part === 'roof') addPts(c, [[tx - s * 0.02, y - th], [tx + tw / 2, y - th - s * 0.55 * spire], [tx + tw + s * 0.02, y - th]]);
    else if (part === 'win') {
      addPts(c, [[tx + tw * 0.38, y - th * 0.82], [tx + tw * 0.62, y - th * 0.82], [tx + tw * 0.62, y - th * 0.68], [tx + tw * 0.38, y - th * 0.68]]);
      addPts(c, [[tx + tw * 0.38, y - th * 0.5], [tx + tw * 0.62, y - th * 0.5], [tx + tw * 0.62, y - th * 0.4], [tx + tw * 0.38, y - th * 0.4]]);
    }
  };
}

// Print buildings part by part, mapping parts to kinds: [[part, kind], ...] in order, after
// a paper line `halo` px round them all.
function town(put, items, halo, map) {
  if (halo > 0) {
    put('paper', (c) => {
      c.beginPath();
      for (const f of items) for (const [part] of map) if (part !== 'win') f(c, part);
      c.fill();
      c.lineWidth = halo * 2;
      c.lineJoin = 'round';
      c.stroke();
    });
  }
  for (const [part, kind] of map) {
    put(kind, (c) => {
      c.beginPath();
      for (const f of items) f(c, part);
      c.fill();
    });
  }
}

// ---- mountains ---------------------------------------------------------------------------

// A range of crags over `base`: peaks [[x, height, width], ...] (width: half the foot).
// Returns its ridge line, its outline (down to base), and for each peak the face turned
// from the light (summit, down the right flank, back up a spur to the summit).
function crags(r, x0, x1, base, peaks, { rough = 0.35, spur = 0.5 } = {}) {
  const ps = [...peaks].sort((a, b) => a[0] - b[0]);
  const key = [[x0, base]];
  for (const [px, ph, pw] of ps) {
    key.push([px - pw * (0.55 + r() * 0.2), base - ph * (0.3 + r() * 0.2)]);
    key.push([px, base - ph]);
    key.push([px + pw * (0.5 + r() * 0.2), base - ph * (0.35 + r() * 0.2)]);
  }
  key.push([x1, base]);
  for (let i = 1; i < key.length; i++) key[i][0] = Math.max(key[i][0], key[i - 1][0] + 2);
  const ridge = jag(r, key, rough, 4);
  for (let i = 1; i < ridge.length; i++) ridge[i][0] = Math.max(ridge[i][0], ridge[i - 1][0] + 0.5);
  const faces = [];
  ps.forEach(([px, ph, pw], k) => {
    const top = [px, base - ph];
    const foot = [px + pw * spur * (0.5 + r() * 0.4), base + 2];
    const sp = jag(r, [top, [lerp(top[0], foot[0], 0.4) + pw * 0.06, lerp(top[1], foot[1], 0.4)], foot], 0.35, 3);
    // the right flank, down to the saddle before the next peak, then down to the foot
    const next = k + 1 < ps.length ? ps[k + 1][0] : x1;
    const flank = ridge.filter(([x]) => x > px && x < next);
    let low = flank.length - 1;
    for (let i = 0; i < flank.length; i++) if (flank[i][1] > flank[low][1]) low = i;
    const side = flank.slice(0, low + 1);
    faces.push({ pts: [top, ...side, ...sp.slice().reverse()], top, h: ph, w: pw });
  });
  return { ridge, outline: [[x0, base + 4], ...ridge, [x1, base + 4]], faces, base };
}

// Rock streaks running down from a ridge along the fall line: thick and close on the
// flanks turned from the light (falling to the right), few on the lit ones.
function streaks(r, m, U, { dense = 1, len = 0.5, w = 0.004, lit = 0.12 } = {}) {
  const out = [];
  const { ridge, base } = m;
  for (let i = 1; i < ridge.length - 1; i++) {
    const [x, y] = ridge[i];
    const py = ridge[i - 1][1];
    const fall = y > py; // the ridge is falling to the right here: the shaded side
    const hgt = base - y;
    if (hgt < U * 0.01) continue;
    if (r() > (fall ? 0.85 : lit) * dense) continue;
    const l = hgt * len * (0.3 + r() * 0.8);
    const lean = fall ? 0.25 + r() * 0.3 : -0.1 - r() * 0.2;
    out.push([x + (r() - 0.5) * 2, y + 1, x + lean * l, y + l, U * w * (0.6 + r() * 0.7)]);
  }
  return out;
}

// ---- Hunters in the Snow (December-January) ----------------------------------------------

function huntersInTheSnow(P, W, H, { horizon = 0.62 } = {}) {
  const put = press(P, 'spruce', 'ice');
  const r = rng(1565);
  const U = Math.min(H, W / 2.05);
  const hz = H * horizon;
  const sw = Math.max(1, U * 0.0024);
  const X = (u) => u * W;
  const Y = (v) => hz - v * U;
  const kx = Math.max(1, W / (U * 2.24));

  // The bank in front runs down from the upper left toward the middle; the valley beyond.
  const bank = swell([[-20, Y(0.31)], [X(0.1), Y(0.28)], [X(0.3), Y(0.18)], [X(0.48), Y(0.06)], [X(0.64), Y(-0.04)], [W + 20, Y(-0.16)]]);
  const far = Y(0.3); // the valley's far edge, at the foot of the mountains

  // ---- the sky: ice, ruled paler toward the mountains, a little darker overhead
  // (a tall, narrow plate has more sky than U allows for: its rules are spread to fill it)
  const S = Math.max(U, H * 0.5);
  const lo = Math.max(U * 0.3, far * 0.5);
  put('light', (c) => c.fillRect(-10, -10, W + 20, far + U * 0.03));
  score(put, 'paper', rules(r, [-20, W + 20, far - lo, far], S * 0.01, (x, y) => S * 0.0042 * clamp((y - (far - lo)) / lo) ** 1.3, { len: U * 0.3 }));
  score(put, 'dark', rules(r, [-20, W + 20, -10, far - lo * 0.93], S * 0.01, (x, y) => S * 0.0028 * clamp(1 - y / (far - lo * 0.93)) ** 1.1, { len: U * 0.3 }));

  // ---- the mountains: a far grey range, and in front of it the alpine crags on the right
  const back = crags(r, X(0.25), W + 20, far + U * 0.005, [[X(0.36), U * 0.08, U * 0.12 * kx], [X(0.47), U * 0.12, U * 0.1 * kx], [X(0.62), U * 0.15, U * 0.14 * kx], [X(0.8), U * 0.19, U * 0.13 * kx], [X(0.97), U * 0.15, U * 0.14 * kx]], { rough: 0.3 });
  put('paper', (c) => fillPts(c, back.outline));
  put('light', (c) => {
    c.beginPath();
    for (const f of back.faces) addPts(c, f.pts);
    c.fill();
  });
  score(put, 'dark', streaks(r, back, U, { dense: 0.8, len: 0.5, w: 0.0026, lit: 0.25 }), null, false);

  const front = crags(
    r,
    X(0.5),
    W + 20,
    far + U * 0.02,
    [[X(0.58), U * 0.11, U * 0.08 * kx], [X(0.69), U * 0.2, U * 0.1 * kx], [X(0.75), U * 0.14, U * 0.07 * kx], [X(0.86), U * 0.24, U * 0.11 * kx], [X(0.94), U * 0.16, U * 0.08 * kx], [X(1.02), U * 0.2, U * 0.09 * kx]],
    { rough: 0.3, spur: 0.55 },
  );
  put('paper', (c) => {
    c.beginPath();
    addPts(c, front.outline);
    c.fill();
    c.lineWidth = sw * 2.5;
    c.lineJoin = 'round';
    c.stroke();
  });
  put('light', (c) => {
    c.beginPath();
    for (const f of front.faces) addPts(c, f.pts);
    c.fill();
  });
  score(put, 'dark', streaks(r, front, U, { dense: 1, len: 0.6, w: 0.006, lit: 0.32 }), null, false);

  // ---- the valley floor: snow, with the frozen ponds and their skaters, and the village
  put('paper', (c) => c.fillRect(-10, far + U * 0.018, W + 20, H));
  score(put, 'light', rules(r, [-10, W + 10, far + U * 0.025, Y(0.12)], U * 0.012, (x, y) => U * 0.0014 * (1 - clamp((y - far) / (U * 0.25))), { len: U * 0.15, brk: 1.4 }));

  // ponds as perspective quads [near-left, near-right, far-right, far-left]
  const ponds = [
    [0.47, 0.72, 0.12, 0.08, 0.04],
    [0.6, 0.82, 0.23, 0.04, -0.02],
    [0.76, 0.99, 0.08, 0.09, 0.03],
  ].map(([a, b, v, d, k]) => {
    const y0 = Y(v + d / 2);
    const y1 = Y(v - d / 2);
    return [[X(a) - U * 0.06, y1], [X(b) - U * 0.03, y1], [X(b) + U * k * 0.5, y0], [X(a) + U * k, y0]];
  });
  put('light', (c) => {
    c.beginPath();
    for (const p of ponds) addPts(c, p);
    c.fill();
  });
  score(put, 'paper', rules(r, [X(0.4), W, Y(0.3), Y(-0.05)], U * 0.008, () => U * 0.0013, { len: U * 0.07, brk: 1.6 }), (c) => ponds.forEach((p) => addPts(c, p)));
  put('dark', (c) => {
    c.lineWidth = sw * 0.8;
    c.beginPath();
    for (const p of ponds) trace(c, [p[1], p[0], p[3]]);
    c.stroke();
  });

  // rows of little bare trees along the roads and dykes
  const small = [];
  for (const [a, b, v, hh, n] of [[0.33, 0.48, 0.3, 0.05, 7], [0.53, 0.67, 0.29, 0.04, 6], [0.84, 0.99, 0.28, 0.045, 6], [0.62, 0.74, 0.165, 0.05, 5], [0.85, 0.97, 0.18, 0.055, 5], [0.73, 0.78, 0.05, 0.06, 2]]) {
    for (let i = 0; i < n; i++) {
      const tx = X(lerp(a, b, (i + r() * 0.6) / n));
      small.push(...bareTree(r, tx, Y(v) + r() * U * 0.01, U * hh * (0.8 + r() * 0.4), { depth: 3, w: U * 0.004, spread: 0.6, fork: 0.62, kids: 2.2 }));
    }
  }
  put('dark', (c) => boughs(c, small));

  // the village: houses round the ponds, two churches, a mill with its wheel frozen
  const homes = [];
  const place = [
    [0.4, 0.29, 0.9], [0.435, 0.285, 0.75], [0.5, 0.29, 0.85], [0.545, 0.29, 0.7], [0.665, 0.295, 0.7], [0.7, 0.29, 0.65],
    [0.86, 0.27, 0.85], [0.895, 0.265, 0.75], [0.95, 0.27, 0.8], [0.6, 0.17, 1.0], [0.56, 0.18, 0.85],
    [0.79, 0.16, 1.1], [0.845, 0.155, 0.95], [0.91, 0.17, 1.0],
  ];
  for (const [u, v, s] of place) {
    const w = U * 0.032 * s;
    homes.push(house(X(u), Y(v), w, w * (0.55 + r() * 0.25), w * (0.75 + r() * 0.3), w * (1.1 + r() * 0.8) * (r() < 0.3 ? -1 : 1), { wins: 1 + (r() < 0.5 ? 1 : 0) }));
  }
  homes.push(church(X(0.77), Y(0.295), U * 0.08));
  homes.push(church(X(0.515), Y(0.175), U * 0.06, { dir: -1, spire: 0.7 }));
  const mill = [X(0.95), Y(0.035)];
  homes.push(house(mill[0], mill[1], U * 0.055, U * 0.045, U * 0.05, U * 0.08, { wins: 1 }));
  town(put, homes, sw * 1.1, [['wall', 'dark'], ['side', 'dark'], ['roof', 'paper'], ['win', 'light']]);
  put('dark', (c) => {
    const [mx, my] = [mill[0] - U * 0.014, mill[1] - U * 0.024];
    const rr = U * 0.024;
    c.lineWidth = sw * 1.5;
    c.beginPath();
    c.arc(mx, my, rr, 0, TAU);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI + 0.3;
      c.moveTo(mx + Math.cos(a) * rr, my + Math.sin(a) * rr);
      c.lineTo(mx - Math.cos(a) * rr, my - Math.sin(a) * rr);
    }
    c.stroke();
  });
  // skaters, curlers and a sledge on the ice
  const folk = [];
  for (const [p, n] of [[ponds[0], 24], [ponds[1], 10], [ponds[2], 16]]) {
    for (let i = 0; i < n; i++) {
      const t = r();
      const s = r();
      const x = lerp(lerp(p[0][0], p[1][0], t), lerp(p[3][0], p[2][0], t), s);
      const y = lerp(p[0][1], p[3][1], s) - U * 0.004;
      const size = U * (0.026 - 0.01 * s) * (0.8 + r() * 0.4);
      folk.push(sprite(x, y, size, r() < 0.5 ? -1 : 1, mite((r() - 0.3) * 0.9, { arms: r() < 0.4 ? 1 : 0, skate: r() < 0.5 ? 0.12 : 0 })));
    }
  }
  crowd(put, folk, 0, [['dark', 'dark']]);

  // ---- the bank: the hunters' hill, snow, its brow dark with brush and a hedge
  const hill = under(bank, W, H, U * 0.02);
  put('paper', (c) => {
    c.beginPath();
    addPts(c, hill);
    c.fill();
    c.lineWidth = sw * 3;
    c.stroke();
  });
  score(put, 'light', rules(r, [-20, W + 20, Y(0.32), Y(-0.12)], U * 0.011, (x, y) => U * 0.0038 * clamp((y - bank(x) - U * 0.05) / (U * 0.3)) ** 0.8, { ang: 0.12, len: U * 0.12, brk: 0.6 }), (c) => addPts(c, hill));
  // the brow: a band of shadow and scrub along it
  const scrub = [];
  for (let x = -20; x < X(0.8); x += U * (0.008 + r() * 0.03)) {
    const y = bank(x) + U * 0.012;
    const big = r() < 0.3;
    scrub.push(...bareTree(r, x, y, U * (big ? 0.04 + r() * 0.03 : 0.015 + r() * 0.02), { depth: big ? 3 : 2, w: U * (big ? 0.004 : 0.0025), spread: 0.9, fork: 0.7, kids: 2.8, lean: (r() - 0.5) * 0.5 }));
  }
  put('dark', (c) => {
    c.beginPath();
    for (let x = -20; x <= X(0.8); x += U * 0.01) c.lineTo(x, bank(x) + U * 0.006);
    for (let x = X(0.8); x >= -20; x -= U * 0.01) c.lineTo(x, bank(x) + U * (0.018 + 0.008 * Math.sin(x / (U * 0.03))));
    c.fill();
    boughs(c, scrub);
  });
  // footprints following the hunters down
  const prints = [];
  for (let x = X(0.02); x < X(0.36); x += U * 0.011) {
    const y = bank(x) + U * (0.075 + 0.012 * Math.sin(x / (U * 0.07)));
    prints.push([x, y, x + U * 0.007, y + U * 0.0015, U * 0.0025]);
  }
  put('dark', (c) => gouges(c, prints));

  // ---- the inn on the left: its gable, the sign hanging askew, the fire in the yard
  const ix = X(0.005) - U * 0.06;
  const iy = bank(X(0.02)) + U * 0.02;
  const inn = house(ix, iy, U * 0.11, U * 0.1, U * 0.12, U * 0.1, { wins: 2, chimney: true });
  town(put, [inn], sw * 1.5, [['wall', 'dark'], ['side', 'dark'], ['roof', 'paper'], ['chimney', 'dark'], ['win', 'light']]);
  {
    // the sign: a board hanging from one hook off a bracket
    const bx0 = ix + U * 0.11 + U * 0.1;
    const by = iy - U * 0.085;
    const sx = bx0 + U * 0.06;
    const board = [[sx - U * 0.02, by + U * 0.012], [sx + U * 0.03, by + U * 0.022], [sx + U * 0.02, by + U * 0.072], [sx - U * 0.03, by + U * 0.062]];
    crowd(
      put,
      [
        (c, part) => {
          if (part === 'dark') {
            bar(c, bx0, by, sx + U * 0.03, by, sw * 2);
            bar(c, bx0, by + U * 0.03, bx0 + U * 0.04, by, sw * 1.5);
            bar(c, sx - U * 0.015, by, sx - U * 0.02, by + U * 0.013, sw);
            addPts(c, board);
          } else if (part === 'light') {
            addPts(c, [[sx - U * 0.01, by + U * 0.024], [sx + U * 0.018, by + U * 0.029], [sx + U * 0.012, by + U * 0.058], [sx - U * 0.017, by + U * 0.053]]);
          }
        },
      ],
      sw * 1.5,
    );
  }
  // the fire: tongues of paper in a pall of smoke blown aside, folk at work round it
  {
    const fx = X(0.075) + U * 0.06;
    const fy = bank(fx) + U * 0.055;
    const smoke = [];
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      const sx = fx - U * (0.01 + t * 0.12) + Math.sin(i * 1.7) * U * 0.008;
      const sy = fy - U * (0.03 + t * 0.07);
      smoke.push([sx, sy, U * (0.02 + t * 0.025), U * (0.012 + t * 0.01)]);
    }
    put('light', (c) => {
      c.beginPath();
      for (const [x, y, a, b] of smoke) oval(c, x, y, a, b, -0.3);
      c.fill();
    });
    const tongues = [];
    for (let i = 0; i < 7; i++) {
      const x0 = fx + (i - 3) * U * 0.007;
      const l = U * (0.03 + r() * 0.03);
      tongues.push([[[x0, fy], [x0 - U * 0.004, fy - l * 0.5], [x0 - U * 0.012, fy - l]], U * 0.009, 0.5]);
    }
    put('dark', (c) => {
      c.beginPath();
      oval(c, fx, fy - U * 0.02, U * 0.03, U * 0.035);
      c.fill();
    });
    put('paper', (c) => boughs(c, tongues));
    const folkF = [
      sprite(fx - U * 0.045, fy + U * 0.012, U * 0.065, 1, mite(0.5, { arms: 1 })),
      sprite(fx + U * 0.045, fy + U * 0.014, U * 0.06, -1, mite(0.3, { arms: 1 })),
      sprite(fx + U * 0.1, fy + U * 0.004, U * 0.058, -1, mite(-0.1, { arms: 0 })),
    ];
    crowd(put, folkF, sw * 1.5, [['dark', 'dark']]);
  }

  // ---- the trees on the bank: tall and bare, smaller as the line runs down into the valley
  const trees = [];
  for (const [u, hh, w, lean] of [[0.04, 1.0, 0.024, -0.03], [0.15, 0.8, 0.018, 0.03], [0.255, 0.62, 0.014, -0.02], [0.345, 0.47, 0.011, 0.04], [0.42, 0.36, 0.009, 0.0], [0.475, 0.27, 0.007, 0.03]]) {
    const x = X(u);
    trees.push(...bareTree(r, x, bank(x) + U * 0.025, U * hh, { w: U * w, lean, depth: 5, spread: 0.5, fork: 0.6, clear: 0.42, kids: 2.5 }));
  }
  put('paper', (c) => boughs(c, trees.filter(([, w0]) => w0 > 1.6), sw * 1.1));
  put('dark', (c) => boughs(c, trees));

  // ---- the hunters and their hounds, coming home over the brow; crows in the trees
  const crew = [];
  const hs = U * 0.12;
  for (const [u, dy, step, fox, k] of [[0.175, 0.05, 0.4, false, 1], [0.225, 0.055, 2.2, true, 0.96], [0.285, 0.055, 1.1, false, 0.92]]) {
    const x = X(u);
    crew.push(sprite(x, bank(x) + U * dy, hs * k, 1, hunter(step, fox)));
  }
  for (const [u, dy, step, head, k] of [[0.145, 0.08, 0.2, 0, 1], [0.2, 0.09, 1.1, -0.14, 0.95], [0.21, 0.07, 2.2, 0.02, 0.9], [0.25, 0.085, 0.7, -0.12, 0.95], [0.265, 0.075, 2.9, 0, 0.9], [0.31, 0.08, 1.7, -0.1, 0.9], [0.325, 0.07, 0.3, 0.02, 0.85], [0.165, 0.1, 2.6, -0.15, 1]]) {
    const x = X(u);
    crew.push(sprite(x, bank(x) + U * dy, U * 0.085 * k, 1, hound(step, head)));
  }
  crowd(put, crew, sw * 1.6, [['dark', 'dark']]);

  const birds = [sprite(X(0.57), Y(0.5), U * 0.035, 1, bird(true, 0.6))];
  for (const [u, v] of [[0.12, 0.66], [0.16, 0.58], [0.235, 0.52], [0.06, 0.74], [0.32, 0.43]]) birds.push(sprite(X(u) + (r() - 0.5) * U * 0.04, Y(v), U * 0.022, r() < 0.5 ? -1 : 1, bird(false)));
  crowd(put, birds, sw, [['dark', 'dark']]);
}

// ---- The Harvesters (August-September) ---------------------------------------------------

function harvesters(P, W, H, { horizon = 0.62 } = {}) {
  const put = press(P, 'oak', 'wheat');
  const r = rng(1566);
  const U = Math.min(H, W / 2.05);
  const hz = H * horizon;
  const sw = Math.max(1, U * 0.0024);
  const X = (u) => u * W;
  const Y = (v) => hz - v * U;
  const kx = Math.max(1, W / (U * 2.24));
  const sea = Y(0.42); // the far horizon, over the bay

  // ---- the sky: a pale summer haze, ruled thinly in gold low down and in green overhead
  const S = Math.max(U, H * 0.5);
  const lo = Math.max(U * 0.16, sea * 0.4);
  const hi = Math.max(U * 0.3, sea * 0.55);
  score(put, 'light', rules(r, [-20, W + 20, sea - lo, sea + 4], S * 0.011, (x, y) => S * 0.003 * clamp((y - (sea - lo)) / lo) ** 1.6, { len: U * 0.3, brk: 0.5 }));
  score(put, 'dark', rules(r, [-20, W + 20, -10, sea - hi], S * 0.012, (x, y) => S * 0.0022 * clamp(1 - (y + U * 0.05) / (sea - hi + U * 0.05)) ** 1.2, { len: U * 0.28, brk: 0.5 }));

  // ---- far off: the bay with ships, headlands, the hazy plain
  put('light', (c) => c.fillRect(-10, sea, W + 20, U * 0.035));
  score(put, 'paper', rules(r, [-10, W + 10, sea + 2, sea + U * 0.035], U * 0.006, () => U * 0.0011, { len: U * 0.1, brk: 1 }));
  const capes = [[X(0.47), X(0.62), 0.028], [X(0.84), W + 20, 0.04]].map(([a, b, hh]) => {
    const pts = [[a, sea + 2]];
    for (let i = 0; i <= 12; i++) pts.push([lerp(a, b, i / 12), sea - U * hh * Math.sin((Math.PI * i) / 12) ** 0.7 * (0.85 + r() * 0.3)]);
    pts.push([b, sea + 2]);
    return pts;
  });
  put('light', (c) => {
    c.beginPath();
    for (const pts of capes) addPts(c, pts);
    c.fill();
  });
  crowd(put, [[0.56, 0.3, 1], [0.7, 0.2, -1], [0.77, 0.45, 1]].map(([u, k, d]) => sprite(X(u), sea + U * 0.03, U * 0.028 * (0.7 + k), d, ship(2))), 0, [['dark', 'dark'], ['light', 'light']]);

  // ---- the valley: a plain of fields, hedgerows and woods, a village with its church
  const brow = swell([[X(0.42), Y(0.23)], [X(0.6), Y(0.2)], [X(0.8), Y(0.17)], [W + 20, Y(0.15)]]);
  const plain = sea + U * 0.035;
  const cells = patchwork(r, X(0.12), W + 20, [plain, plain + U * 0.022, plain + U * 0.05, plain + U * 0.085, plain + U * 0.13, Y(0.15)], (y) => U * (0.05 + ((y - plain) / U) * 0.7) * kx, X(0.72), plain - U * 0.5, () =>
    pick(r, [
      [3, { base: 'light', lines: 'dark', dir: 'v', gap: U * 0.008 }],
      [2, { base: 'light', lines: null }],
      [2, { base: null, lines: 'dark', dir: 'h', gap: U * 0.007 }],
      [2, { base: 'dark', lines: 'light', dir: 'h', gap: U * 0.009 }],
      [1, { base: null, lines: 'light', dir: 'v', gap: U * 0.007 }],
    ]),
  );
  printFields(put, r, cells, U * 0.0015, sw * 0.8);
  // a pond in the plain
  const pond = [X(0.86), plain + U * 0.075, U * 0.06 * kx, U * 0.016];
  put('paper', (c) => {
    c.beginPath();
    oval(c, ...pond);
    c.fill();
  });
  score(put, 'dark', rules(r, [pond[0] - pond[2], pond[0] + pond[2], pond[1] - pond[3], pond[1] + pond[3]], U * 0.0055, (x, y) => (((x - pond[0]) / pond[2]) ** 2 + ((y - pond[1]) / pond[3]) ** 2 < 0.7 ? U * 0.0011 : 0), { len: U * 0.03, brk: 0.8 }));
  // hedgerow trees and woods, small and round
  const clumps = [];
  const tuft = (x, y, s) => clumps.push({ boughs: [[[[x, y], [x, y - s * 1.1]], s * 0.32, s * 0.22]], lobes: [[x, y - s * 1.35, s, s * 0.9], [x + s * 0.55, y - s * 1.05, s * 0.6, s * 0.55]] });
  for (let i = 0; i < 46; i++) {
    const x = X(0.4) + r() * (W - X(0.4));
    const y = plain + U * 0.01 + r() * (Y(0.17) - plain);
    if (y > brow(x) - U * 0.015) continue;
    tuft(x, y, U * (0.005 + ((y - plain) / U) * 0.07) * (0.8 + r() * 0.5));
  }
  for (const [u, v, n] of [[0.47, 0.29, 6], [0.62, 0.33, 5], [0.95, 0.27, 6], [0.8, 0.22, 4]]) {
    for (let i = 0; i < n; i++) tuft(X(u) + (i - n / 2) * U * 0.014 + r() * U * 0.008, Y(v) + r() * U * 0.012, U * (0.007 + (Y(v) - plain) / U * 0.07));
  }
  grove(put, r, clumps, sw * 0.7, U * 0.005, { density: 0.7 });
  const homes = [];
  for (const [u, v, s] of [[0.665, 0.275, 0.65], [0.695, 0.27, 0.75], [0.74, 0.265, 0.7], [0.6, 0.29, 0.55], [0.88, 0.235, 0.8], [0.915, 0.23, 0.65], [0.965, 0.245, 0.75]]) {
    const w = U * 0.026 * s;
    homes.push(house(X(u), Y(v), w, w * 0.6, w * 0.8, w * (1.2 + r() * 0.6) * (r() < 0.4 ? -1 : 1), { wins: 1 }));
  }
  homes.push(church(X(0.718), Y(0.28), U * 0.075));
  town(put, homes, sw, [['wall', 'light'], ['side', 'light'], ['roof', 'dark'], ['win', 'dark']]);

  // ---- the near ground: stubble falling away to the right of the corn
  const near = under(brow, W, H, U * 0.02);
  put('paper', (c) => {
    c.beginPath();
    addPts(c, near);
    c.fill();
    c.lineWidth = sw * 2;
    c.stroke();
  });
  score(put, 'light', rules(r, [X(0.25), W + 20, Y(0.25), Y(-0.04)], U * 0.0095, (x, y) => U * 0.0028 * clamp((y - brow(x)) / (U * 0.1)) ** 0.7, { ang: -0.25, len: U * 0.045, brk: 0.55, wob: 0.2 }), (c) => addPts(c, near));
  // the brow: a dark line of grass and the bank's shadow
  const lip = [];
  for (let x = X(0.4); x <= W + 20; x += U * 0.01) lip.push([x, brow(x) - U * 0.002]);
  for (let x = W + 20; x >= X(0.4); x -= U * 0.01) lip.push([x, brow(x) + U * (0.006 + 0.004 * Math.sin(x / (U * 0.02)))]);
  put('dark', (c) => fillPts(c, lip));

  // two trees down the slope at the right, beyond the pear tree
  const mid = [];
  for (const [u, dy, hh, rx] of [[0.89, 0.03, 0.27, 0.05], [0.955, 0.05, 0.33, 0.06]]) {
    const x = X(u);
    mid.push(leafy(r, x, brow(x) + U * dy, U * hh, U * rx, U * rx * 1.05, { lean: (r() - 0.5) * 0.1, w: U * 0.008 }));
  }
  grove(put, r, mid, sw * 1.2, U * 0.011);

  // ---- the corn: a wall of wheat on the left, its top edge falling toward the middle
  const crest = swell([[-20, Y(0.43)], [X(0.12), Y(0.41)], [X(0.27), Y(0.33)], [X(0.38), Y(0.25)], [X(0.445), Y(0.215)]]);
  const cutX = (y) => X(0.445) - (y - Y(0.215)) * 0.3; // the face the reapers have cut
  const footY = Y(0.1);
  const corn = [];
  for (let x = -20; x < X(0.445); x += U * 0.015) corn.push([x, crest(x)]);
  corn.push([X(0.445), crest(X(0.445))], [cutX(footY), footY], [X(0.34), Y(0.04)], [X(0.2), Y(-0.06)], [-20, Y(-0.1)]);
  // the path cut up through it
  const path = [[X(0.205), Y(-0.06)], [X(0.25), Y(-0.03)], [X(0.172), Y(0.3)], [X(0.15), Y(0.39)], [X(0.142), Y(0.395)], [X(0.155), Y(0.3)]];
  // trees and a farm on the skyline above the corn, far off
  const sky = [];
  for (const [u, n] of [[0.04, 3], [0.2, 4]]) {
    for (let i = 0; i < n; i++) {
      const x = X(u) + i * U * 0.035 + r() * U * 0.015;
      sky.push(leafy(r, x, crest(x) + U * 0.008, U * (0.05 + r() * 0.035), U * 0.02, U * 0.022, { n: 4, w: U * 0.004 }));
    }
  }
  const farm = house(X(0.1), crest(X(0.1)) + U * 0.004, U * 0.028, U * 0.017, U * 0.022, U * 0.035, { wins: 1 });
  town(put, [farm], sw, [['wall', 'light'], ['side', 'light'], ['roof', 'dark'], ['win', 'dark']]);
  grove(put, r, sky, sw, U * 0.006);
  put('paper', (c) => {
    c.beginPath();
    addPts(c, corn);
    c.fill();
    c.lineWidth = sw * 3;
    c.lineJoin = 'round';
    c.stroke();
  });
  put('light', (c) => fillPts(c, corn));
  // the stalks: close upright cuts, darker toward the foot and on the cut face
  const stalks = rules(r, [-20, X(0.47), Y(0.44), Y(-0.03)], U * 0.0085, (x, y) => {
    if (y < crest(x) - U * 0.02 || !inside(corn, x, y + U * 0.02)) return 0;
    const d = clamp((y - crest(x)) / (U * 0.3));
    const face = clamp(1 - (cutX(y) - x) / (U * 0.07));
    return U * (0.0008 + 0.0026 * d + 0.0024 * face);
  }, { ang: -Math.PI / 2 + 0.06, len: U * 0.045, brk: 0.4, wob: 0.15 });
  score(put, 'dark', stalks, (c) => addPts(c, corn));
  // the ears along the top: a fringe of little grains
  const ears = [];
  for (let x = -20; x < X(0.445); x += U * 0.005) {
    const y = crest(x) + U * (0.004 + r() * 0.006);
    const a = -Math.PI / 2 + 0.25 + (r() - 0.5) * 0.5;
    const l = U * (0.012 + r() * 0.01);
    ears.push([x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, U * 0.0028]);
  }
  score(put, 'dark', ears, null, false);
  put('paper', (c) => fillPts(c, path));
  score(put, 'light', rules(r, [X(0.13), X(0.26), Y(0.4), Y(-0.06)], U * 0.01, () => U * 0.0016, { ang: -0.2, len: U * 0.03, brk: 0.8 }), (c) => addPts(c, path));

  // ---- the pear tree, the harvesters' lunch in its shade
  const tx = X(0.53);
  const ty = brow(tx) + U * 0.1;
  const pear = leafy(r, tx, ty, U * 0.5, U * 0.1 * Math.min(1.4, kx), U * 0.085, { w: U * 0.02, lean: 0.05, n: 8 });
  // the crown is open: lobes high on either side, and the boughs that reach them
  pear.lobes.push(...crownOf(r, tx + U * 0.13, ty - U * 0.36, U * 0.065, U * 0.055, 5), ...crownOf(r, tx - U * 0.09, ty - U * 0.33, U * 0.06, U * 0.05, 5));
  pear.boughs.push([[[tx + U * 0.008, ty - U * 0.2], [tx + U * 0.07, ty - U * 0.29], [tx + U * 0.13, ty - U * 0.35]], U * 0.01, U * 0.004]);
  pear.boughs.push([[[tx + U * 0.006, ty - U * 0.17], [tx - U * 0.05, ty - U * 0.26], [tx - U * 0.09, ty - U * 0.32]], U * 0.01, U * 0.004]);
  grove(put, r, [pear], sw * 1.6, U * 0.013);
  const pears = [];
  for (let i = 0; i < 24; i++) {
    const [lx, ly, a, b] = pear.lobes[Math.floor(r() * pear.lobes.length)];
    const th = r() * TAU;
    const d = Math.sqrt(r()) * 0.8;
    pears.push([lx + Math.cos(th) * a * d, ly + Math.sin(th) * b * d]);
  }
  put('light', (c) => {
    c.beginPath();
    for (const [x, y] of pears) disc(c, x, y, U * 0.0045);
    c.fill();
  });

  // ---- stooks of sheaves standing in the stubble
  const stooks = [];
  for (const [u, dy, k] of [[0.465, 0.07, 1], [0.6, 0.06, 0.9], [0.66, 0.1, 1], [0.73, 0.06, 0.85], [0.79, 0.11, 1], [0.86, 0.07, 0.9], [0.43, 0.13, 1.1], [0.94, 0.12, 1]]) {
    const x = X(u);
    stooks.push([x, brow(x) + U * dy, U * 0.05 * k * (0.8 + dy * 3)]);
  }
  const stookPts = (x, y, s, g = 0) => [[x - s * 0.36 - g, y + g], [x - s * 0.1 - g, y - s * 0.55], [x - s * 0.3 - g, y - s - g], [x + s * 0.3 + g, y - s - g], [x + s * 0.1 + g, y - s * 0.55], [x + s * 0.36 + g, y + g]];
  put('paper', (c) => {
    c.beginPath();
    for (const [x, y, s] of stooks) addPts(c, stookPts(x, y, s, sw * 1.5));
    c.fill();
  });
  put('light', (c) => {
    c.beginPath();
    for (const [x, y, s] of stooks) addPts(c, stookPts(x, y, s));
    c.fill();
  });
  const straw = [];
  for (const [x, y, s] of stooks) {
    for (let k = -3; k <= 3; k++) {
      straw.push([x + k * s * 0.025, y - s * 0.55, x + k * s * 0.1, y - s * 0.03, s * 0.02]);
      straw.push([x + k * s * 0.025, y - s * 0.55, x + k * s * 0.085, y - s * 0.97, s * 0.018]);
    }
    straw.push([x - s * 0.16, y - s * 0.56, x + s * 0.16, y - s * 0.56, s * 0.05]);
  }
  score(put, 'dark', straw);

  // ---- the people: reapers at the corn, a binder, the lunch party, carriers
  const folk = [];
  for (const [dv, dx, swing, k] of [[0.195, 0.03, 0.5, 0.8], [0.12, 0.085, -0.3, 0.92], [0.07, 0.03, 0.2, 1.05]]) {
    const y = Y(dv);
    folk.push(sprite(cutX(y) + U * dx, y, U * 0.12 * k, -1, reaper(swing)));
  }
  folk.push(sprite(X(0.5), brow(X(0.5)) + U * 0.12, U * 0.1, 1, binder()));
  const ly = ty - U * 0.004;
  folk.push(sprite(tx - U * 0.095, ly, U * 0.095, 1, sitter(0.05, { bowl: true })));
  folk.push(sprite(tx - U * 0.05, ly + U * 0.012, U * 0.1, 1, sitter(-0.1)));
  folk.push(sprite(tx + U * 0.07, ly + U * 0.004, U * 0.095, -1, sitter(0.1, { bowl: true })));
  folk.push(sprite(tx + U * 0.11, ly + U * 0.018, U * 0.09, -1, sitter(0)));
  folk.push(sprite(tx + U * 0.025, ly + U * 0.012, U * 0.12, -1, sleeper()));
  folk.push(sprite(X(0.163), Y(0.25), U * 0.05, 1, carrier(0.5, 'basket')));
  folk.push(sprite(X(0.18), Y(0.15), U * 0.06, -1, carrier(2.1, 'basket')));
  folk.push(sprite(X(0.7), brow(X(0.7)) + U * 0.05, U * 0.065, 1, carrier(1.2, 'sheaf')));
  folk.push(sprite(X(0.76), brow(X(0.76)) + U * 0.03, U * 0.055, 1, carrier(2.6, 'sheaf')));
  crowd(put, folk, sw * 1.4, [['dark', 'dark'], ['paper', 'paper'], ['light', 'light']]);

  const birds = [];
  for (const [u, v, s] of [[0.3, 0.55, 0.016], [0.33, 0.52, 0.012], [0.83, 0.52, 0.014]]) birds.push(sprite(X(u), Y(v), U * s, 1, bird(true, r() * 3)));
  crowd(put, birds, 0, [['dark', 'dark']]);
}

// ---- The Hay Harvest (June-July) ---------------------------------------------------------

// A haycock: a round-shouldered heap, `a` half-wide and `h` high, standing on (x, y).
function haycock(x, y, a, h) {
  const pts = [];
  for (let i = 0; i <= 12; i++) {
    const th = Math.PI * (1 - i / 12);
    pts.push([x + Math.cos(th) * a, y - Math.sin(th) ** 0.75 * h]);
  }
  return pts;
}

function hayHarvest(P, W, H, { horizon = 0.62 } = {}) {
  const put = press(P, 'sap', 'hay');
  const r = rng(1567);
  const U = Math.min(H, W / 2.05);
  const hz = H * horizon;
  const sw = Math.max(1, U * 0.0024);
  const X = (u) => u * W;
  const Y = (v) => hz - v * U;
  const kx = Math.max(1, W / (U * 2.24));
  const far = Y(0.34); // the foot of the far hills

  // ---- the sky: summer, with long flat clouds left in paper among rules of hay
  const clouds = [[0.62, 0.53, 0.16, 0.018], [0.83, 0.49, 0.12, 0.014], [0.3, 0.56, 0.13, 0.016], [0.98, 0.56, 0.1, 0.014]].map(([u, v, a, b]) => [X(u), Y(v), U * a * kx, U * b]);
  const cloudy = (x, y) => clouds.some(([cx, cy, a, b]) => ((x - cx) / a) ** 2 + ((y - cy) / b) ** 2 < 1);
  const S = Math.max(U, H * 0.5);
  const lo = Math.max(U * 0.26, far * 0.55);
  score(put, 'light', rules(r, [-20, W + 20, far - lo, far + 4], S * 0.011, (x, y) => (cloudy(x, y) ? 0 : S * 0.0036 * clamp((y - (far - lo)) / lo) ** 1.2), { len: U * 0.12, brk: 0.4 }));
  score(put, 'dark', rules(r, [-20, W + 20, -10, far - lo * 0.92], S * 0.012, (x, y) => (cloudy(x, y) ? 0 : S * 0.0022 * clamp(1 - (y + U * 0.05) / (far - lo * 0.77)) ** 1.2), { len: U * 0.2, brk: 0.5 }));
  // the clouds' shaded undersides
  const under0 = [];
  for (const [cx, cy, a, b] of clouds) {
    for (let k = 0; k < 3; k++) {
      const y = cy + b * (0.35 + k * 0.25);
      const w = a * (0.8 - k * 0.2);
      under0.push([cx - w, y, cx + w, y, U * 0.0018]);
    }
  }
  score(put, 'light', under0);

  // ---- the far hills: a pale range, and a nearer one hatched in green
  const ridge = (base, list) => (x) => {
    let h = 0;
    for (const [u, a, w] of list) h = Math.max(h, a * bell(x, X(u), U * w * kx) * (1 + 0.06 * Math.sin(x / (U * 0.013))));
    return base - U * h;
  };
  const r1 = ridge(far, [[0.4, 0.05, 0.12], [0.55, 0.1, 0.1], [0.66, 0.08, 0.09], [0.8, 0.14, 0.12], [0.95, 0.11, 0.1], [1.06, 0.13, 0.1]]);
  const r2 = ridge(far + U * 0.02, [[0.47, 0.05, 0.07], [0.62, 0.06, 0.06], [0.74, 0.04, 0.07], [0.88, 0.07, 0.07], [1.0, 0.05, 0.06]]);
  put('light', (c) => fillPts(c, under(r1, W, far + U * 0.05, U * 0.02, X(0.3))));
  score(put, 'paper', rules(r, [X(0.3), W + 20, far - U * 0.12, far + U * 0.03], U * 0.007, (x, y) => (y > r1(x) + U * 0.006 ? U * 0.0012 : 0), { ang: 0.5, len: U * 0.02, brk: 1.2, wob: 0.3 }));
  put('paper', (c) => fillPts(c, under(r2, W, far + U * 0.05, U * 0.02, X(0.3))));
  score(put, 'dark', rules(r, [X(0.3), W + 20, far - U * 0.08, far + U * 0.04], U * 0.0065, (x, y) => (y > r2(x) + U * 0.003 ? U * 0.0014 * (0.6 + 0.4 * Math.sin(x / (U * 0.05))) : 0), { ang: 0.6, len: U * 0.018, brk: 1, wob: 0.3 }));

  // ---- the valley: fields along a winding river, villages, a castle on its crag
  const floor = far + U * 0.03;
  put('paper', (c) => c.fillRect(X(0.28), floor - U * 0.01, W, H));
  const cells = patchwork(r, X(0.3), W + 20, [floor, floor + U * 0.03, floor + U * 0.07, floor + U * 0.12, Y(0.06)], (y) => U * (0.06 + ((y - floor) / U) * 0.6) * kx, X(0.7), floor - U * 0.5, () =>
    pick(r, [
      [3, { base: 'light', lines: 'dark', dir: 'v', gap: U * 0.008 }],
      [2, { base: 'light', lines: null }],
      [3, { base: null, lines: 'dark', dir: 'h', gap: U * 0.007 }],
      [1, { base: 'dark', lines: 'light', dir: 'h', gap: U * 0.009 }],
    ]),
  );
  printFields(put, r, cells, U * 0.0015, sw * 0.8);
  // the river: a ribbon of paper winding in from the right, ruled with its current
  const bend = (t) => [lerp(W + 30, X(0.5), t) + Math.sin(t * 5.5) * U * 0.06 * kx, lerp(floor + U * 0.025, Y(0.14), t ** 1.3)];
  const river = [];
  const n = 40;
  for (let i = 0; i <= n; i++) {
    const [x, y] = bend(i / n);
    river.push([x, y - U * (0.006 + 0.018 * (i / n))]);
  }
  for (let i = n; i >= 0; i--) {
    const [x, y] = bend(i / n);
    river.push([x, y + U * (0.006 + 0.018 * (i / n))]);
  }
  put('paper', (c) => {
    c.beginPath();
    addPts(c, river);
    c.fill();
    c.lineWidth = sw * 2;
    c.stroke();
  });
  score(put, 'dark', rules(r, [X(0.45), W + 20, floor, Y(0.1)], U * 0.006, (x, y) => (inside(river, x, y) ? U * 0.0011 : 0), { len: U * 0.03, brk: 1.2 }), (c) => addPts(c, river));
  // trees along the river and the field edges
  const clumps = [];
  const tuft = (x, y, s) => clumps.push({ boughs: [[[[x, y], [x, y - s * 1.1]], s * 0.32, s * 0.22]], lobes: [[x, y - s * 1.35, s, s * 0.9], [x - s * 0.5, y - s * 1.0, s * 0.55, s * 0.5]] });
  for (let i = 0; i < 40; i++) {
    const t = r();
    const [x, y] = bend(t);
    const side = r() < 0.5 ? -1 : 1;
    tuft(x + side * U * 0.03, y + side * U * 0.012, U * (0.006 + ((y - floor) / U) * 0.06));
  }
  for (let i = 0; i < 25; i++) {
    const x = X(0.35) + r() * (W - X(0.35));
    const y = floor + r() * (Y(0.08) - floor);
    tuft(x, y, U * (0.006 + ((y - floor) / U) * 0.05));
  }
  grove(put, r, clumps, sw * 0.7, U * 0.005, { density: 0.7 });
  // the crag and its castle
  const cx = X(0.8);
  const cb = Y(0.17);
  const crag = jag(r, [[cx - U * 0.1, cb], [cx - U * 0.06, cb - U * 0.07], [cx - U * 0.03, cb - U * 0.12], [cx + U * 0.02, cb - U * 0.13], [cx + U * 0.06, cb - U * 0.08], [cx + U * 0.1, cb]], 0.25, 3);
  put('paper', (c) => {
    c.beginPath();
    addPts(c, crag);
    c.lineWidth = sw * 2.5;
    c.stroke();
  });
  put('dark', (c) => fillPts(c, crag));
  const rock = [];
  for (let i = 0; i < 26; i++) {
    const x = cx + (r() - 0.7) * U * 0.12;
    const y0 = cb - U * 0.13 * (1 - Math.abs(x - cx) / (U * 0.11)) + U * 0.008 + r() * U * 0.02;
    rock.push([x, y0, x - U * 0.012, y0 + U * (0.02 + r() * 0.035), U * 0.003]);
  }
  score(put, 'light', rock, (c) => addPts(c, crag));
  const keep = [
    house(cx - U * 0.04, cb - U * 0.115, U * 0.035, U * 0.04, U * 0.025, U * 0.035, { wins: 1, door: false }),
    church(cx + U * 0.01, cb - U * 0.125, U * 0.08, { spire: 0.5 }),
    church(cx - U * 0.05, cb - U * 0.1, U * 0.05, { spire: 0.7, dir: -1 }),
  ];
  town(put, keep, sw * 1.2, [['wall', 'paper'], ['side', 'light'], ['roof', 'light'], ['win', 'dark']]);
  const homes = [];
  for (const [u, v, s] of [[0.56, 0.24, 0.7], [0.59, 0.235, 0.8], [0.62, 0.25, 0.6], [0.9, 0.27, 0.6], [0.93, 0.26, 0.7], [0.68, 0.12, 0.9], [0.72, 0.115, 0.8]]) {
    const w = U * 0.026 * s;
    homes.push(house(X(u), Y(v), w, w * 0.6, w * 0.8, w * (1.2 + r() * 0.6) * (r() < 0.4 ? -1 : 1), { wins: 1 }));
  }
  homes.push(church(X(0.6), Y(0.255), U * 0.06));
  town(put, homes, sw, [['wall', 'paper'], ['side', 'light'], ['roof', 'dark'], ['win', 'dark']]);

  // ---- the hay meadow on the slope below the wood: mown rows, haycocks, the wagon
  const top = swell([[-20, Y(0.44)], [X(0.18), Y(0.42)], [X(0.38), Y(0.33)], [X(0.52), Y(0.24)], [X(0.6), Y(0.18)]]);
  const road = swell([[-20, Y(0.17)], [X(0.25), Y(0.14)], [X(0.5), Y(0.08)], [X(0.75), Y(0.01)], [W + 20, Y(-0.05)]]);
  const meadow = [];
  for (let x = -20; x <= X(0.6); x += U * 0.02) meadow.push([x, top(x)]);
  meadow.push([X(0.6), top(X(0.6))], [X(0.68), road(X(0.68)) + U * 0.01]);
  for (let x = X(0.68); x >= -20; x -= U * 0.02) meadow.push([x, road(x) + U * 0.01]);
  put('paper', (c) => {
    c.beginPath();
    addPts(c, meadow);
    c.fill();
    c.lineWidth = sw * 2.5;
    c.stroke();
  });
  put('light', (c) => fillPts(c, meadow));
  // the windrows: rows of short cuts lying along the slope
  const rows = [];
  for (let k = 0; k < 12; k++) {
    const t = (k + 0.5) / 12;
    for (let x = -20 + r() * U * 0.02; x < X(0.64); x += U * (0.016 + r() * 0.008)) {
      const y = lerp(top(x), road(x), t) + Math.sin(x / (U * 0.07) + k) * U * 0.004;
      const l = U * (0.01 + t * 0.014);
      rows.push([x, y, x + l, y + l * 0.25, U * (0.0016 + t * 0.002)]);
    }
  }
  score(put, 'dark', rows, (c) => addPts(c, meadow));
  // haycocks in rows across the mown part
  const cocks = [];
  for (const [u, t, k] of [[0.3, 0.2, 0.7], [0.36, 0.22, 0.7], [0.42, 0.25, 0.75], [0.48, 0.3, 0.8], [0.27, 0.45, 0.9], [0.34, 0.5, 0.95], [0.41, 0.52, 1], [0.5, 0.55, 1], [0.56, 0.62, 1.05], [0.46, 0.8, 1.1]]) {
    const x = X(u);
    const y = lerp(top(x), road(x), t);
    cocks.push([x, y, U * 0.022 * k, U * 0.03 * k]);
  }
  put('paper', (c) => {
    c.beginPath();
    for (const [x, y, a, h] of cocks) addPts(c, haycock(x, y + sw, a + sw * 1.5, h + sw * 2));
    c.fill();
  });
  put('light', (c) => {
    c.beginPath();
    for (const [x, y, a, h] of cocks) addPts(c, haycock(x, y, a, h));
    c.fill();
  });
  const combed = [];
  for (const [x, y, a, h] of cocks) {
    for (let i = 0; i < 6; i++) {
      const s = 0.05 + i * 0.17;
      combed.push([x + a * s * 0.35, y - h * 0.97, x + a * s, y - h * 0.02, a * (0.05 + i * 0.012)]);
    }
    combed.push([x - a * 0.5, y - h * 0.7, x - a * 0.75, y - h * 0.1, a * 0.04]);
  }
  score(put, 'dark', combed);
  // the wagon heaped with hay, its horses, and the men loading it
  const wx = X(0.37);
  const wy = lerp(top(wx), road(wx), 0.72);
  const ws = U * 0.08;
  const load = haycock(wx, wy - ws * 0.35, ws * 0.62, ws * 0.75);
  const wagon = [
    (c, part) => {
      if (part === 'light') addPts(c, load);
      if (part === 'dark') {
        addPts(c, [[wx - ws * 0.6, wy - ws * 0.38], [wx + ws * 0.6, wy - ws * 0.38], [wx + ws * 0.55, wy - ws * 0.28], [wx - ws * 0.55, wy - ws * 0.28]]);
        disc(c, wx - ws * 0.35, wy - ws * 0.15, ws * 0.15);
        disc(c, wx + ws * 0.35, wy - ws * 0.15, ws * 0.15);
        bar(c, wx + ws * 0.55, wy - ws * 0.32, wx + ws * 0.95, wy - ws * 0.42, ws * 0.04);
      }
      if (part === 'paper') {
        disc(c, wx - ws * 0.35, wy - ws * 0.15, ws * 0.06);
        disc(c, wx + ws * 0.35, wy - ws * 0.15, ws * 0.06);
      }
    },
    sprite(wx + ws * 1.15, wy, ws * 0.75, 1, horse(0.5)),
    sprite(wx + ws * 1.75, wy - ws * 0.05, ws * 0.72, 1, horse(2.0)),
    sprite(wx + ws * 0.05, wy - ws * 1.05, ws * 0.5, 1, mite(0.2, { arms: 1 })),
    sprite(wx - ws * 0.9, wy, ws * 0.55, 1, mite(0.5, { arms: 1 })),
    sprite(wx - ws * 1.6, wy - ws * 0.1, ws * 0.5, -1, mite(0.6, { arms: 1 })),
  ];
  crowd(put, wagon, sw * 1.3, [['light', 'light'], ['dark', 'dark'], ['paper', 'paper']]);
  score(put, 'dark', (() => {
    const out = [];
    for (let i = 0; i < 9; i++) {
      const s = 0.12 + i * 0.1;
      out.push([wx + ws * (s - 0.5) * 0.9, wy - ws * 1.08, wx + ws * (s - 0.5) * 1.2, wy - ws * 0.42, ws * 0.025]);
    }
    return out;
  })());
  // rakers and mowers at work, small, up the slope
  const hands = [];
  for (const [u, t, k] of [[0.22, 0.25, 0.8], [0.25, 0.3, 0.8], [0.45, 0.4, 0.85], [0.53, 0.42, 0.9], [0.18, 0.55, 1], [0.6, 0.75, 1]]) {
    const x = X(u);
    const y = lerp(top(x), road(x), t);
    hands.push(sprite(x, y, U * 0.035 * k, r() < 0.5 ? 1 : -1, mite(0.6, { arms: 1 })));
  }
  crowd(put, hands, sw, [['dark', 'dark']]);

  // ---- the wood on the hill to the left, over the meadow
  const wood = [];
  for (let i = 0; i < 14; i++) {
    const x = X(-0.02) + i * U * 0.04 * kx + r() * U * 0.02;
    if (x > X(0.27)) break;
    const y = top(x) + U * 0.03;
    wood.push(leafy(r, x, y, U * (0.12 + r() * 0.08), U * (0.04 + r() * 0.015), U * (0.05 + r() * 0.015), { n: 6, w: U * 0.008 }));
  }
  grove(put, r, wood, sw * 1.2, U * 0.01);

  // ---- the road along the bank in front, and the bank falling away under it
  const bank = under((x) => road(x) + U * 0.01, W, H, U * 0.02);
  put('paper', (c) => {
    c.beginPath();
    addPts(c, bank);
    c.fill();
  });
  score(put, 'light', rules(r, [-20, W + 20, Y(0.17), Y(-0.1)], U * 0.011, (x, y) => {
    const d = (y - road(x)) / U;
    return d > 0.055 && d < 0.16 ? U * 0.0032 * clamp((d - 0.055) / 0.04) : 0;
  }, { ang: 0.3, len: U * 0.05, brk: 0.7, wob: 0.25 }), (c) => addPts(c, bank));
  // ruts and the verge
  const ruts = [];
  for (let x = -20; x < W + 20; x += U * (0.03 + r() * 0.03)) {
    const l = U * (0.03 + r() * 0.05);
    for (const k of [0.022, 0.034]) ruts.push([x, road(x) + U * k, x + l, road(x + l) + U * k, U * 0.0018]);
  }
  score(put, 'light', ruts);
  const verge = [];
  for (let x = -20; x < W + 20; x += U * 0.006) {
    const y = road(x) + U * 0.05;
    const l = U * (0.008 + r() * 0.014);
    verge.push([x, y, x + (r() - 0.3) * l * 0.5, y - l, U * 0.002]);
  }
  score(put, 'dark', verge);

  // the tree by the road at the left, with its little shrine, and the bushes on the verge
  const big = leafy(r, X(0.05), road(X(0.05)) + U * 0.03, U * 0.42, U * 0.08, U * 0.11, { w: U * 0.022, lean: 0.03, n: 9 });
  grove(put, r, [big], sw * 1.6, U * 0.012);
  const shrine = [X(0.05) + U * 0.012, road(X(0.05)) - U * 0.13];
  put('paper', (c) => {
    c.beginPath();
    c.rect(shrine[0] - U * 0.022, shrine[1] - U * 0.045, U * 0.044, U * 0.05);
    c.fill();
  });
  put('light', (c) => {
    c.beginPath();
    c.rect(shrine[0] - U * 0.016, shrine[1] - U * 0.03, U * 0.032, U * 0.032);
    c.fill();
  });
  put('dark', (c) => {
    c.beginPath();
    addPts(c, [[shrine[0] - U * 0.02, shrine[1] - U * 0.028], [shrine[0], shrine[1] - U * 0.045], [shrine[0] + U * 0.02, shrine[1] - U * 0.028]]);
    c.rect(shrine[0] - U * 0.006, shrine[1] - U * 0.022, U * 0.012, U * 0.018);
    c.fill();
  });

  // ---- the three women with their rakes, walking out along the road; a man whets his scythe;
  // carriers with baskets of beans and cherries coming the other way
  const folk = [];
  for (const [u, step, look, k] of [[0.2, 0.4, 0, 1], [0.255, 2.0, 1, 1.02], [0.31, 3.3, 0, 0.98]]) {
    const x = X(u);
    folk.push(sprite(x, road(x) + U * 0.03, U * 0.14 * k, 1, raker(step, look)));
  }
  folk.push(sprite(X(0.11), road(X(0.11)) + U * 0.03, U * 0.11, 1, sitter(0.05)));
  for (const [u, step, k] of [[0.43, 0.7, 0.95], [0.47, 2.4, 0.9], [0.52, 1.5, 0.85]]) {
    const x = X(u);
    folk.push(sprite(x, road(x) + U * 0.03, U * 0.12 * k, -1, carrier(step, 'basket')));
  }
  crowd(put, folk, sw * 1.5, [['dark', 'dark'], ['paper', 'paper'], ['light', 'light']]);
  // the whetstone's scythe across his knees
  put('dark', (c) => {
    const x = X(0.11);
    const y = road(x) + U * 0.03;
    c.beginPath();
    bar(c, x - U * 0.03, y - U * 0.03, x + U * 0.09, y - U * 0.08, U * 0.004);
    addPts(c, [[x + U * 0.09, y - U * 0.08], [x + U * 0.05, y - U * 0.1], [x + U * 0.0, y - U * 0.1], [x + U * 0.05, y - U * 0.09]]);
    c.fill();
  });

  const birds = [];
  for (const [u, v, s] of [[0.45, 0.5, 0.014], [0.48, 0.48, 0.011], [0.7, 0.44, 0.012]]) birds.push(sprite(X(u), Y(v), U * s, 1, bird(true, r() * 3)));
  crowd(put, birds, 0, [['dark', 'dark']]);
}

// ---- The Gloomy Day (February-March) -----------------------------------------------------

// A pollard willow: a squat trunk with a knuckled head and a broom of straight shoots.
function pollard(r, x, y, h, w) {
  const out = [];
  const head = [x + (r() - 0.5) * w * 0.4, y - h];
  out.push([[[x, y], [lerp(x, head[0], 0.5) + w * 0.1, y - h * 0.5], head], w, w * 0.8]);
  for (let i = 0; i < 18; i++) {
    const a = -Math.PI / 2 + (r() - 0.5) * 1.5;
    const l = h * (0.6 + r() * 0.8);
    const b = [head[0] + (r() - 0.5) * w * 0.6, head[1] + r() * w * 0.2];
    out.push([[b, [b[0] + Math.cos(a) * l * 0.5, b[1] + Math.sin(a) * l * 0.5], [b[0] + Math.cos(a + 0.05) * l, b[1] + Math.sin(a + 0.05) * l]], w * 0.12, w * 0.05]);
  }
  return out;
}

function gloomyDay(P, W, H, { horizon = 0.62 } = {}) {
  const put = press(P, 'umber', 'squall');
  const r = rng(1568);
  const U = Math.min(H, W / 2.05);
  const hz = H * horizon;
  const sw = Math.max(1, U * 0.0024);
  const X = (u) => u * W;
  const Y = (v) => hz - v * U;
  const kx = Math.max(1, W / (U * 2.24));
  const sea = Y(0.3); // the sea's horizon
  // the near bank, where they cut wood, falling to the village at the right
  const bank = swell([[-20, Y(0.22)], [X(0.2), Y(0.19)], [X(0.45), Y(0.12)], [X(0.62), Y(0.06)], [W + 20, Y(-0.02)]]);

  // ---- the sky: storm cloud, heavy overhead, the light breaking through low over the sea
  put('dark', (c) => c.fillRect(-10, -10, W + 20, sea + U * 0.02));
  // a band of light over the horizon, and the cloud banks' lit undersides above it
  const glow = (x, y) => clamp((y - (sea - U * 0.12)) / (U * 0.12)) * (0.35 + 0.65 * clamp((x - X(0.3)) / (U * 0.5)));
  const banks = [[0.62, 0.44, 0.3, 0.03], [0.85, 0.5, 0.22, 0.025], [0.38, 0.52, 0.2, 0.025], [0.12, 0.58, 0.22, 0.03], [0.75, 0.57, 0.18, 0.02], [1.0, 0.41, 0.15, 0.02]].map(([u, v, a, b]) => [X(u), Y(v), U * a * kx, U * b]);
  const lit = (x, y) => {
    let k = 0;
    for (const [cx, cy, a, b] of banks) {
      const dy = (y - cy) / b;
      if (dy < -1.5 || dy > 1.2) continue;
      k = Math.max(k, Math.exp(-(((x - cx) / a) ** 2)) * (dy < 0 ? Math.exp(-dy * dy) : Math.max(0, 1 - dy / 1.2)));
    }
    return k;
  };
  put('light', (c) => c.fillRect(X(0.4), sea - U * 0.03, W, U * 0.04));
  score(put, 'light', rules(r, [-20, W + 20, sea - U * 0.13, sea + U * 0.01], U * 0.009, (x, y) => U * 0.0055 * glow(x, y) ** 0.8, { len: U * 0.25, brk: 0.3 }));
  const S = Math.max(U, H * 0.5);
  score(put, 'paper', rules(r, [-20, W + 20, -10, sea + 2], S * 0.009, (x, y) => U * (0.0042 * lit(x, y) ** 1.3 + 0.003 * glow(x, y) ** 2), { len: U * 0.14, brk: 0.35, wob: 0.06 }));
  // ---- the mountains on the left: snow on rock, under the cloud
  const kxm = Math.min(kx, 1.4);
  const range = crags(r, -20, X(0.56), Y(0.23), [[X(0.0), U * 0.22, U * 0.15 * kxm], [X(0.12), U * 0.31, U * 0.17 * kxm], [X(0.25), U * 0.25, U * 0.15 * kxm], [X(0.36), U * 0.17, U * 0.13 * kxm], [X(0.46), U * 0.1, U * 0.11 * kxm]], { rough: 0.3, spur: 0.6 });
  const faces = (c) => range.faces.forEach((f) => addPts(c, f.pts));
  put('paper', (c) => {
    c.beginPath();
    addPts(c, range.outline);
    c.fill();
    c.lineWidth = sw * 2;
    c.stroke();
  });
  // the faces turned from the light in the grey, the rock streaking down both sides
  put('light', (c) => {
    c.beginPath();
    faces(c);
    c.fill();
  });
  score(put, 'dark', streaks(r, range, U, { dense: 1, len: 0.5, w: 0.006, lit: 0.3 }), null, false);
  // a nearer ridge, wooded, at their foot: a dark band with a lumpy top of crowns
  const foot = swell([[-20, Y(0.25)], [X(0.15), Y(0.255)], [X(0.32), Y(0.225)], [X(0.45), Y(0.2)], [X(0.56), Y(0.185)]]);
  const wooded = (x) => foot(x) - U * 0.012 * Math.abs(Math.sin(x / (U * 0.014))) ** 0.6;
  put('paper', (c) => {
    c.beginPath();
    addPts(c, under(wooded, X(0.57), H, U * 0.004));
    c.lineWidth = sw * 2;
    c.stroke();
  });
  put('light', (c) => fillPts(c, under(wooded, X(0.57), H, U * 0.004)));
  score(put, 'dark', rules(r, [-20, X(0.57), Y(0.275), Y(0.13)], U * 0.0075, (x, y) => (y > foot(x) - U * 0.004 && y < bank(x) ? U * 0.002 : 0), { ang: -Math.PI / 2, len: U * 0.016, brk: 1.0, wob: 0.3 }), (c) => addPts(c, under(wooded, X(0.57), H, U * 0.004)));

  // ---- the sea: grey-green swell ruled with dark chop, whitecaps, ships labouring
  const shore = swell([[X(0.4), Y(0.19)], [X(0.55), Y(0.17)], [X(0.75), Y(0.15)], [W + 20, Y(0.13)]]);
  const water = [[X(0.38), sea], [W + 20, sea], [W + 20, shore(W + 20)]];
  for (let x = W + 20; x >= X(0.38); x -= U * 0.02) water.push([x, shore(x)]);
  put('light', (c) => fillPts(c, water));
  const chop = [];
  for (let y = sea + U * 0.004; y < Y(0.12); y += U * (0.0055 + ((y - sea) / U) * 0.045)) {
    const d = (y - sea) / U;
    for (let x = X(0.38) + r() * U * 0.03; x < W + 20; x += U * (0.018 + d * 0.16) * (0.6 + r() * 0.8)) {
      const l = U * (0.011 + d * 0.13) * (0.6 + r() * 0.8);
      chop.push([x, y + (r() - 0.5) * U * 0.003, x + l, y - l * 0.12, U * (0.0012 + d * 0.016)]);
    }
  }
  score(put, 'dark', chop, (c) => addPts(c, water));
  const caps = [];
  for (let i = 0; i < 70; i++) {
    const x = X(0.4) + r() * (W - X(0.4));
    const y = sea + U * 0.01 + r() ** 0.8 * (shore(x) - sea - U * 0.02);
    const l = U * (0.006 + ((y - sea) / U) * 0.12);
    caps.push([x, y, x + l, y - l * 0.15, l * 0.18]);
  }
  score(put, 'paper', caps, (c) => addPts(c, water), false);
  // ships: one running before the wind, one heeled over, one going down by the stern
  const fleet = [
    sprite(X(0.62), sea + U * 0.06, U * 0.07, 1, ship(3), 0.18),
    sprite(X(0.79), sea + U * 0.04, U * 0.05, -1, ship(2), -0.35),
    sprite(X(0.9), sea + U * 0.11, U * 0.08, 1, ship(3, { furled: true }), 0.75),
    sprite(X(0.52), sea + U * 0.03, U * 0.035, 1, ship(2), 0.1),
  ];
  crowd(put, fleet, sw * 1.2, [['dark', 'dark'], ['light', 'light']]);

  // ---- the coast: a town on the shore and a castle on its headland
  const coast = [];
  for (const [u, v, s] of [[0.42, 0.21, 0.8], [0.455, 0.205, 0.9], [0.5, 0.2, 0.7], [0.53, 0.19, 0.85], [0.57, 0.185, 0.7]]) {
    const w = U * 0.028 * s;
    coast.push(house(X(u), Y(v), w, w * 0.6, w * 0.85, w * (1.1 + r() * 0.5) * (r() < 0.4 ? -1 : 1), { wins: 1 }));
  }
  coast.push(church(X(0.49), Y(0.205), U * 0.08));
  town(put, coast, sw, [['wall', 'light'], ['side', 'light'], ['roof', 'paper'], ['win', 'dark']]);

  // ---- the near bank, where they cut wood, falling to the village at the right
  const land = under(bank, W, H, U * 0.02);
  put('paper', (c) => {
    c.beginPath();
    addPts(c, land);
    c.fill();
    c.lineWidth = sw * 2.5;
    c.stroke();
  });
  score(put, 'light', rules(r, [-20, W + 20, Y(0.24), Y(-0.08)], U * 0.009, (x, y) => U * 0.0034 * clamp((y - bank(x)) / (U * 0.1)) ** 0.7, { ang: 0.2, len: U * 0.06, brk: 0.5, wob: 0.15 }), (c) => addPts(c, land));
  // brushwood and the bank's lip
  const lip = [];
  for (let x = -20; x <= W + 20; x += U * 0.01) lip.push([x, bank(x) - U * 0.002]);
  for (let x = W + 20; x >= -20; x -= U * 0.01) lip.push([x, bank(x) + U * (0.006 + 0.004 * Math.sin(x / (U * 0.025)))]);
  put('dark', (c) => fillPts(c, lip));

  // ---- the village at the right: steep roofs, an inn, folk in the lane
  const homes = [];
  for (const [u, dv, s] of [[0.64, 0.05, 1.0], [0.7, 0.03, 1.25], [0.78, 0.02, 1.1], [0.86, 0.01, 1.3], [0.94, 0.0, 1.0], [0.6, 0.1, 0.8]]) {
    const x = X(u);
    const w = U * 0.06 * s;
    homes.push(house(x, bank(x + w / 2) + U * dv * 0.2 + U * 0.01, w, w * 0.62, w * 0.9, w * (0.9 + r() * 0.5), { wins: 2, chimney: r() < 0.6 }));
  }
  town(put, homes, sw * 1.4, [['wall', 'light'], ['side', 'light'], ['roof', 'dark'], ['chimney', 'dark'], ['win', 'dark']]);
  // half-timbering on the gables
  const beams = [];
  for (const [u, , s] of [[0.64, 0, 1.0], [0.7, 0, 1.25], [0.78, 0, 1.1], [0.86, 0, 1.3], [0.94, 0, 1.0]]) {
    const x = X(u);
    const w = U * 0.06 * s;
    const y = bank(x + w / 2) + U * 0.01;
    beams.push([x + w * 0.05, y - w * 0.31, x + w * 0.95, y - w * 0.31, sw * 0.8]);
    beams.push([x + w * 0.5, y - w * 0.62, x + w * 0.5, y - w * 0.95, sw * 0.8]);
  }
  score(put, 'dark', beams);

  // ---- the trees: tall, bare and leaning, and pollard willows being lopped
  const trees = [];
  for (const [u, hh, w, lean] of [[0.07, 0.88, 0.022, 0.05], [0.17, 0.74, 0.018, -0.04], [0.26, 0.62, 0.015, 0.06], [0.97, 0.5, 0.014, -0.05]]) {
    const x = X(u);
    trees.push(...bareTree(r, x, bank(x) + U * 0.03, U * hh, { w: U * w, lean, depth: 5, spread: 0.6, fork: 0.6, clear: 0.35, kids: 2.5 }));
  }
  const willows = [];
  for (const [u, hh, w] of [[0.36, 0.11, 0.02], [0.42, 0.09, 0.018], [0.51, 0.08, 0.016]]) {
    const x = X(u);
    willows.push(...pollard(r, x, bank(x) + U * 0.025, U * hh, U * w));
  }
  put('paper', (c) => boughs(c, [...trees, ...willows].filter(([, w0]) => w0 > 1.6), sw * 1.1));
  put('dark', (c) => boughs(c, [...trees, ...willows]));

  // ---- people: lopping the willows, binding faggots, carrying them home; in the lane, a
  // man eating a waffle and a child in a paper crown with a lantern
  const folk = [];
  const wx = X(0.36);
  const wy = bank(wx) + U * 0.025 - U * 0.11;
  // a man up the ladder against the willow, his axe raised
  folk.push((c, part) => {
    if (part !== 'dark') return;
    const lx0 = wx - U * 0.05;
    const ly0 = bank(lx0) + U * 0.03;
    for (const d of [0, U * 0.012]) bar(c, lx0 + d, ly0, wx - U * 0.01 + d, wy + U * 0.01, sw * 1.3);
    for (let i = 1; i < 6; i++) {
      const t = i / 6;
      bar(c, lerp(lx0, wx - U * 0.01, t), lerp(ly0, wy + U * 0.01, t), lerp(lx0, wx - U * 0.01, t) + U * 0.012, lerp(ly0, wy + U * 0.01, t), sw);
    }
  });
  folk.push(sprite(wx - U * 0.03, wy + U * 0.03, U * 0.07, 1, mite(0.3, { arms: 1 })));
  folk.push(sprite(X(0.31), bank(X(0.31)) + U * 0.045, U * 0.1, 1, binder()));
  folk.push(sprite(X(0.46), bank(X(0.46)) + U * 0.04, U * 0.1, -1, mite(0.6, { arms: 1 })));
  folk.push(sprite(X(0.56), bank(X(0.56)) + U * 0.04, U * 0.11, 1, carrier(0.6, 'sheaf')));
  folk.push(sprite(X(0.6), bank(X(0.6)) + U * 0.04, U * 0.1, 1, carrier(2.2, 'sheaf')));
  folk.push(sprite(X(0.74), bank(X(0.74)) + U * 0.04, U * 0.1, -1, carrier(1.0, 'none')));
  folk.push(sprite(X(0.765), bank(X(0.765)) + U * 0.045, U * 0.075, 1, mite(0, { arms: 1 })));
  crowd(put, folk, sw * 1.5, [['dark', 'dark'], ['paper', 'paper'], ['light', 'light']]);
  // faggots: bundles of lopped shoots lying on the bank
  const bundles = [];
  for (const [u, dy, a] of [[0.39, 0.06, 0.1], [0.44, 0.07, -0.08], [0.33, 0.08, 0.05], [0.49, 0.05, 0.15]]) {
    const x = X(u);
    bundles.push([x, bank(x) + U * dy, U * 0.035, U * 0.011, a]);
  }
  put('paper', (c) => {
    c.beginPath();
    for (const [x, y, a, b, rot] of bundles) oval(c, x, y, a + sw * 1.5, b + sw * 1.5, rot);
    c.fill();
  });
  put('light', (c) => {
    c.beginPath();
    for (const [x, y, a, b, rot] of bundles) oval(c, x, y, a, b, rot);
    c.fill();
  });
  const ties = [];
  for (const [x, y, a, b, rot] of bundles) {
    const cs = Math.cos(rot);
    const sn = Math.sin(rot);
    for (let k = -2; k <= 2; k++) ties.push([x - cs * a * 0.95, y - sn * a * 0.95 + k * b * 0.3, x + cs * a * 0.95, y + sn * a * 0.95 + k * b * 0.3, b * 0.12]);
    for (const t of [-0.4, 0.4]) ties.push([x + cs * a * t - sn * b, y + sn * a * t + cs * b * -1, x + cs * a * t + sn * b, y + sn * a * t + cs * b, b * 0.25]);
  }
  score(put, 'dark', ties);

  const birds = [];
  for (const [u, v, s] of [[0.33, 0.5, 0.016], [0.36, 0.47, 0.013], [0.58, 0.4, 0.013]]) birds.push(sprite(X(u), Y(v), U * s, 1, bird(true, r() * 3)));
  crowd(put, birds, sw, [['dark', 'dark']]);
}

// A weighted choice: table [[weight, value], ...].
function pick(r, table) {
  let total = 0;
  for (const [w] of table) total += w;
  let k = r() * total;
  for (const [w, v] of table) if ((k -= w) < 0) return v;
  return table[table.length - 1][1];
}

// ---- the room ----------------------------------------------------------------------------

export const BRUEGEL_A = {
  'hunters-in-the-snow': {
    title: 'Hunters in the Snow',
    artist: 'Pieter Bruegel the Elder',
    year: 1565,
    note: 'Three hunters and their hounds trudge home over a snowy hill past a row of bare trees, above a valley of frozen ponds full of skaters under jagged alpine peaks.',
    inks: [
      ['spruce', '#4A5E58'],
      ['ice', '#BCCFCB'],
    ],
    draw: huntersInTheSnow,
  },
  'gloomy-day': {
    title: 'The Gloomy Day',
    artist: 'Pieter Bruegel the Elder',
    year: 1565,
    note: 'Under a dark storm sky, peasants lop willows and bundle firewood above a village, while ships founder on a rough grey sea below snow-covered mountains.',
    inks: [
      ['umber', '#5A4636'],
      ['squall', '#A7B4A2'],
    ],
    draw: gloomyDay,
  },
  'hay-harvest': {
    title: 'The Hay Harvest',
    artist: 'Pieter Bruegel the Elder',
    year: 1565,
    note: 'Three women with rakes on their shoulders walk along a country road above a meadow where peasants stack haycocks and load a wagon, with a river valley and blue hills beyond.',
    inks: [
      ['sap', '#4E6A3E'],
      ['hay', '#D4CD86'],
    ],
    draw: hayHarvest,
  },
  harvesters: {
    title: 'The Harvesters',
    artist: 'Pieter Bruegel the Elder',
    year: 1565,
    note: 'Reapers cut a wall of ripe golden wheat while their companions eat and doze under a pear tree, above a hazy valley of fields, a village church and a distant bay.',
    inks: [
      ['oak', '#34503A'],
      ['wheat', '#DDB152'],
    ],
    draw: harvesters,
  },
};
