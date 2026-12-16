// Room III backdrops (B): woodcut homages to paintings by Paul Cézanne (1839-1906), all in
// the public domain.  See vangogh.js for the conventions.
//
// Cézanne built a picture out of planes, and each plane out of a block of short parallel
// strokes, all slanting the same way and turning as the plane turns (his "constructive
// stroke").  Cut in wood, a plane here is a convex cell of the block: a flat of ink, or bare
// paper, with a run of parallel cuts across it, either gouged through to the paper or
// printed in the other ink.  Every spot of the print is then paper, the dark block or the
// light block printed over it, so a plane is put down by inking one block and carving the
// other (put()), and the planes can be laid back to front like paint.
//
// Three pictures from his last years round Aix: the Château Noir in its wood (a deep
// blue-green and an orange ochre), the pines among the boulders (a pine green and a sand),
// and the Mont Sainte-Victoire over the plain, seen from Les Lauves (an ultramarine and an
// olive ochre).  The dark block prints first, the light one over it.
//
// Shapes are laid out in units of U (the plate height on a wide plate, less on a narrow
// one) up from the ground line; positions across are fractions of W.

import { polygon, rng } from '../print.js';

// ---- shared tools ---------------------------------------------------------------------

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2;
const bell = (x, m, s) => Math.exp(-(((x - m) / s) ** 2));

function fillPts(c, pts) {
  polygon(c, pts);
  c.fill();
}

function trace(c, pts) {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
}

// Add a closed polygon to the current path.
function addPts(c, pts) {
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
}

// Many flat-chisel strokes [x0, y0, x1, y1, w] in one path: straight-sided, `w` wide, the
// ends bevelled to a point (the woodcut's version of a square-ended brush stroke).
function dabs(c, list) {
  c.beginPath();
  for (const [x0, y0, x1, y1, w] of list) {
    const len = Math.hypot(x1 - x0, y1 - y0) || 1;
    const ux = (x1 - x0) / len;
    const uy = (y1 - y0) / len;
    const nx = (-uy * w) / 2;
    const ny = (ux * w) / 2;
    const e = Math.min(len * 0.3, w * 1.3);
    c.moveTo(x0, y0);
    c.lineTo(x0 + ux * e + nx, y0 + uy * e + ny);
    c.lineTo(x1 - ux * e + nx * 0.8, y1 - uy * e + ny * 0.8);
    c.lineTo(x1, y1);
    c.lineTo(x1 - ux * e - nx * 0.8, y1 - uy * e - ny * 0.8);
    c.lineTo(x0 + ux * e - nx, y0 + uy * e - ny);
    c.closePath();
  }
  c.fill();
}

// Unit tangent of a polyline at i.
function tangent(pts, i) {
  const a = pts[Math.max(0, i - 1)];
  const b = pts[Math.min(pts.length - 1, i + 1)];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
}

// A tapered stroke added to the current path: `w` wide at its first point, `end` times as
// wide at its last (a trunk, a bough).
function hornPath(c, pts, w, { end = 0, grow = 0 } = {}) {
  const n = pts.length;
  const left = [];
  const right = [];
  for (let i = 0; i < n; i++) {
    const [tx, ty] = tangent(pts, i);
    const t = i / (n - 1);
    const hw = (w / 2) * (end + (1 - end) * (1 - t)) + grow;
    left.push([pts[i][0] - ty * hw, pts[i][1] + tx * hw]);
    right.push([pts[i][0] + ty * hw, pts[i][1] - tx * hw]);
  }
  c.moveTo(left[0][0], left[0][1]);
  for (const p of left) c.lineTo(p[0], p[1]);
  for (let i = n - 1; i >= 0; i--) c.lineTo(right[i][0], right[i][1]);
  c.closePath();
}

// A weighted choice: table [[weight, value], ...].
function pick(r, table) {
  let total = 0;
  for (const [w] of table) total += w;
  let k = r() * total;
  for (const [w, v] of table) {
    if ((k -= w) < 0) return v;
  }
  return table[table.length - 1][1];
}

// Stroke directions (canvas angles, y down).  Cézanne's favourite is the rising diagonal.
const RISE = -0.95; // lower left to upper right
const STEEP = -1.3;
const UPRIGHT = -1.55;
const FALL = 0.9; // upper left to lower right
const FLAT = -0.12;

// ---- the press: paper, dark, light ------------------------------------------------------

// put(kind, fn): make whatever fn fills print as `kind` ('paper', 'dark' or 'light'),
// whatever was under it.  fn is called twice, so it must not draw random numbers itself.
// (A block with nothing on it yet is not carved: that is most of the cost of a cut.)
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
const KINDS = ['paper', 'dark', 'light'];

// ---- planes ---------------------------------------------------------------------------

// Where the line through (px, py) along (dx, dy) crosses a convex polygon: [s0, s1] along
// it, or null.
function span(pts, px, py, dx, dy) {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[(i + 1) % pts.length];
    area += ax * by - bx * ay;
  }
  const sg = area > 0 ? 1 : -1;
  let lo = -Infinity;
  let hi = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[(i + 1) % pts.length];
    const nx = -(by - ay) * sg;
    const ny = (bx - ax) * sg;
    const f = nx * (px - ax) + ny * (py - ay);
    const den = nx * dx + ny * dy;
    if (Math.abs(den) < 1e-9) {
      if (f < 0) return null;
      continue;
    }
    const s = -f / den;
    if (den > 0) lo = Math.max(lo, s);
    else hi = Math.min(hi, s);
    if (lo >= hi) return null;
  }
  return [lo, hi];
}

// A block of parallel strokes across a convex cell at angle `ang`, `gap` apart and `w` wide,
// stopping `inset` short of its edges, broken into lengths of about `len` (0: unbroken).
function hatch(r, pts, ang, gap, w, { inset = 0, len = 0, wob = 0.07 } = {}) {
  const dx = Math.cos(ang);
  const dy = Math.sin(ang);
  const nx = -dy;
  const ny = dx;
  let t0 = Infinity;
  let t1 = -Infinity;
  for (const [x, y] of pts) {
    const t = x * nx + y * ny;
    t0 = Math.min(t0, t);
    t1 = Math.max(t1, t);
  }
  const out = [];
  const lim = w * 2.2;
  for (let t = t0 + gap * (0.2 + r() * 0.6); t < t1; t += gap * (0.85 + r() * 0.3)) {
    const sp = span(pts, nx * t, ny * t, dx, dy);
    if (!sp) continue;
    let s = sp[0] + inset * (0.4 + r() * 0.9);
    const s1 = sp[1] - inset * (0.4 + r() * 0.9);
    while (s1 - s > lim) {
      let l = len ? Math.min(s1 - s, len * (0.6 + r() * 0.7)) : s1 - s;
      if (s1 - s - l < len * 0.4) l = s1 - s;
      const a = ang + (r() - 0.5) * wob;
      const o = (r() - 0.5) * gap * 0.12;
      const mx = nx * (t + o) + dx * (s + l / 2);
      const my = ny * (t + o) + dy * (s + l / 2);
      const hx = (Math.cos(a) * l) / 2;
      const hy = (Math.sin(a) * l) / 2;
      out.push([mx - hx, my - hy, mx + hx, my + hy, w * (0.75 + r() * 0.5)]);
      s += l + gap * (0.35 + r() * 0.7);
    }
  }
  return out;
}

// A loose grid of convex cells over a box: rows about size(y)[1] high, cells about
// size(y)[0] wide, the rows gently waved and the cuts between cells slanted.
function cells(r, x0, x1, y0, y1, size, { shear = 0.5, wave = 0.1 } = {}) {
  const bounds = [];
  let y = y0;
  for (;;) {
    const [, rh] = size(y);
    const amp = bounds.length && y < y1 ? rh * wave : 0;
    const ph = r() * TAU;
    const f = 1 / (rh * (3 + r() * 5));
    const yy = y;
    bounds.push({ y: yy, at: (x) => yy + amp * Math.sin(x * f + ph) });
    if (y >= y1) break;
    y = Math.min(y1, y + rh * (0.7 + r() * 0.6));
    if (y1 - y < rh * 0.4) y = y1;
  }
  const out = [];
  for (let i = 0; i < bounds.length - 1; i++) {
    const top = bounds[i].at;
    const bot = bounds[i + 1].at;
    const h = bounds[i + 1].y - bounds[i].y;
    const ym = (bounds[i].y + bounds[i + 1].y) / 2;
    const [cw] = size(ym);
    let xa = x0 - r() * cw * 0.8;
    let sa = (r() - 0.5) * shear * h;
    while (xa < x1) {
      const xb = xa + cw * (0.7 + r() * 0.6);
      const sb = (r() - 0.5) * shear * h;
      out.push({
        pts: [[xa + sa, top(xa + sa)], [xb + sb, top(xb + sb)], [xb - sb, bot(xb - sb)], [xa - sa, bot(xa - sa)]],
        x: (xa + xb) / 2,
        y: ym,
        w: xb - xa,
        h,
        row: i,
      });
      xa = xb;
      sa = sb;
    }
  }
  return out;
}

// A plane: {pts, base, ink, cuts}.  `base` is the flat it prints as (null: leave what is
// there), `ink` what its strokes print as.  spec: {base, ink, ang, gap, w, inset, len}.
function plane(r, pts, spec) {
  if (!spec) return null;
  const cuts = spec.ink && pts.length > 2 ? hatch(r, pts, spec.ang, spec.gap, spec.w, spec) : [];
  return { pts, base: spec.base || null, ink: spec.ink || null, cuts };
}

// Planes over a grid of cells: recipe(cell) -> a plane spec, or null to leave the cell be.
function mosaic(r, box, size, recipe, opt) {
  const out = [];
  for (const cell of cells(r, box[0], box[1], box[2], box[3], size, opt)) {
    const p = plane(r, cell.pts, recipe(cell));
    if (p) out.push(p);
  }
  return out;
}

// Print planes, flats first and then strokes, all inside `clip` (a function adding a path)
// if given.
function printPlanes(put, planes, clip = null) {
  const inside = (fn) => (c) => {
    if (!clip) return fn(c);
    c.save();
    c.beginPath();
    clip(c);
    c.clip();
    fn(c);
    c.restore();
  };
  for (const kind of KINDS) {
    const ps = planes.filter((p) => p.base === kind);
    if (!ps.length) continue;
    put(
      kind,
      inside((c) => {
        c.beginPath();
        for (const p of ps) addPts(c, p.pts);
        c.fill();
      }),
    );
  }
  for (const kind of KINDS) {
    const list = [];
    for (const p of planes) if (p.ink === kind) for (const k of p.cuts) list.push(k);
    if (list.length) put(kind, inside((c) => dabs(c, list)));
  }
}

// ---- the mosaic ---------------------------------------------------------------------------

// Seeds over a box, one in each square of a grid that is split down (into quarters) until
// its squares are no bigger than sp(x, y) there, jittered: fine where sp is small, coarse
// where it is large.  Measured in a space stretched `ay` times vertically, so the rows of
// squares are sp / ay high.
function seeds(r, [x0, x1, y0, y1], sp, ay = 1, jit = 0.8) {
  const out = [];
  const split = (x, y, s, depth) => {
    const h = s / ay;
    if (depth < 5 && sp(x + s / 2, y + h / 2) < s * 0.75) {
      for (const [dx, dy] of [[0, 0], [0.5, 0], [0, 0.5], [0.5, 0.5]]) split(x + dx * s, y + dy * h, s / 2, depth + 1);
      return;
    }
    out.push([x + s * (0.5 + (r() - 0.5) * jit), y + h * (0.5 + (r() - 0.5) * jit)]);
  };
  let big = 0;
  for (let y = y0; y <= y1; y += (y1 - y0) / 8) for (let x = x0; x <= x1; x += (x1 - x0) / 16) big = Math.max(big, sp(x, y));
  for (let y = y0; y < y1; y += big / ay) for (let x = x0; x < x1; x += big) split(x, y, big, 0);
  return out;
}

// Keep the part of a convex polygon nearer p than q (the half-plane of their bisector).
// Each vertex [x, y, n] carries n, the seed across the edge that starts there (-1: none),
// and the new edge along the bisector is marked as facing q's seed `qi`.
function halve(poly, p, q, qi = -1) {
  const nx = q[0] - p[0];
  const ny = q[1] - p[1];
  const mx = (p[0] + q[0]) / 2;
  const my = (p[1] + q[1]) / 2;
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const fa = (a[0] - mx) * nx + (a[1] - my) * ny;
    const fb = (b[0] - mx) * nx + (b[1] - my) * ny;
    if (fa <= 0) out.push(fa === 0 && fb > 0 ? [a[0], a[1], qi] : a);
    if ((fa < 0 && fb > 0) || (fa > 0 && fb < 0)) {
      const t = fa / (fa - fb);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, fa < 0 ? qi : a[2]]);
    }
  }
  return out;
}

// The Voronoi cells of seeds `pts` inside the convex polygon `bound`, measured in a space
// stretched `ay` times vertically (so the cells come out about `ay` times wider than they
// are tall).  `size` is about the closest spacing of the seeds.  Every cell is convex:
// [{pts, x, y, id}].
function voronoi(pts, bound, ay, size) {
  const S = pts.map(([x, y]) => [x, y * ay]);
  const B = bound.map(([x, y]) => [x, y * ay, -1]);
  const grid = new Map();
  const key = (i, j) => i * 100003 + j;
  S.forEach((p, k) => {
    const id = key(Math.floor(p[0] / size), Math.floor(p[1] / size));
    if (!grid.has(id)) grid.set(id, []);
    grid.get(id).push(k);
  });
  let bx0 = Infinity;
  let bx1 = -Infinity;
  let by0 = Infinity;
  let by1 = -Infinity;
  for (const [x, y] of B) {
    bx0 = Math.min(bx0, x);
    bx1 = Math.max(bx1, x);
    by0 = Math.min(by0, y);
    by1 = Math.max(by1, y);
  }
  const rings = Math.ceil(Math.max(bx1 - bx0, by1 - by0) / size) + 1;
  const out = [];
  S.forEach((p, k) => {
    const gi = Math.floor(p[0] / size);
    const gj = Math.floor(p[1] / size);
    let poly = B;
    for (let ring = 0; ring <= rings; ring++) {
      let far = 0;
      for (const v of poly) far = Math.max(far, (v[0] - p[0]) ** 2 + (v[1] - p[1]) ** 2);
      if (ring > 1 && ((ring - 1) * size) ** 2 > 4 * far) break;
      for (let i = gi - ring; i <= gi + ring; i++) {
        for (let j = gj - ring; j <= gj + ring; j++) {
          if (Math.max(Math.abs(i - gi), Math.abs(j - gj)) !== ring) continue;
          const list = grid.get(key(i, j));
          if (!list) continue;
          for (const m of list) if (m !== k && poly.length > 2) poly = halve(poly, p, S[m], m);
        }
      }
    }
    if (poly.length < 3) return;
    out.push({ pts: poly.map(([x, y, n]) => [x, y / ay, n]), x: pts[k][0], y: pts[k][1], id: k });
  });
  return out;
}

const box = (x0, x1, y0, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

// Planes for a list of cells: recipe(cell) -> a plane spec, or null to leave the cell out.
function tiles(r, list, recipe) {
  const out = [];
  for (const cell of list) {
    const spec = recipe(cell);
    if (!spec) continue;
    const p = plane(r, cell.pts, spec);
    p.x = cell.x;
    p.y = cell.y;
    p.id = cell.id;
    out.push(p);
  }
  return out;
}

// The outer edges of a set of Voronoi planes (edges not shared with another of the set),
// as segments.
function rim(planes) {
  const ids = new Set(planes.map((p) => p.id));
  const out = [];
  for (const { pts } of planes) {
    for (let i = 0; i < pts.length; i++) {
      if (!ids.has(pts[i][2])) out.push([pts[i], pts[(i + 1) % pts.length]]);
    }
  }
  return out;
}

function strokeSegs(c, segs) {
  c.beginPath();
  for (const [a, b] of segs) {
    c.moveTo(a[0], a[1]);
    c.lineTo(b[0], b[1]);
  }
  c.stroke();
}

// The outer edges of a set of Voronoi planes chained into closed loops (the cells all wind
// the same way, so holes come out wound against the outline, and however the loops are
// threaded through a pinch the fill is the same).  Neighbouring cells compute a shared
// corner separately, so ends are matched within a hair.  Null if a loop will not close.
function loops(segs) {
  const cellOf = (x, y) => `${Math.floor(x)},${Math.floor(y)}`;
  const from = new Map();
  segs.forEach((sg, i) => {
    const k = cellOf(sg[0][0], sg[0][1]);
    if (!from.has(k)) from.set(k, []);
    from.get(k).push(i);
  });
  const used = new Uint8Array(segs.length);
  const nextOf = ([x, y]) => {
    const fx = Math.floor(x);
    const fy = Math.floor(y);
    for (let i = fx - 1; i <= fx + 1; i++) {
      for (let j = fy - 1; j <= fy + 1; j++) {
        for (const m of from.get(`${i},${j}`) || []) {
          if (!used[m] && Math.abs(segs[m][0][0] - x) < 0.01 && Math.abs(segs[m][0][1] - y) < 0.01) return m;
        }
      }
    }
    return -1;
  };
  const out = [];
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    const loop = [];
    let cur = i;
    let last = i;
    while (cur >= 0) {
      used[cur] = 1;
      loop.push(segs[cur][0]);
      last = cur;
      cur = nextOf(segs[cur][1]);
    }
    const [ex, ey] = segs[i][0];
    const [tx, ty] = segs[last][1];
    if (Math.abs(tx - ex) > 0.01 || Math.abs(ty - ey) > 0.01) return null;
    out.push(loop);
  }
  return out;
}

// Print a mass of Voronoi planes that all have the same base (a stand of trees, a field):
// a paper line is cut round the outside of the mass first, so it stands clear of what is
// behind it, then the base is laid in one piece and the strokes over it.
function mass(put, planes, key) {
  const segs = rim(planes);
  if (key) {
    put('paper', (c) => {
      c.lineWidth = key * 2;
      c.lineCap = 'round';
      strokeSegs(c, segs);
    });
  }
  const base = planes.length && planes[0].base;
  const ring = base && planes.every((p) => p.base === base) ? loops(segs) : null;
  if (ring) {
    put(base, (c) => {
      c.beginPath();
      for (const l of ring) addPts(c, l);
      c.fill();
    });
    printPlanes(put, planes.map((p) => ({ ...p, base: null })));
  } else printPlanes(put, planes);
}

// The cells that pass `keep`, less any left with fewer than `min` neighbours that also
// passed (stray specks at the edge of a mass).
function members(list, keep, min = 2) {
  const kept = list.filter(keep);
  const ids = new Set(kept.map((c) => c.id));
  return kept.filter((c) => c.pts.filter((p) => ids.has(p[2])).length >= min);
}

// Smooth noise in about [-1, 1], for wavering edges.
const wobble = (x, y, f, ph = 0) => 0.6 * Math.sin(x * f + ph) * Math.cos(y * f * 1.3 + ph * 2) + 0.4 * Math.sin((x + y) * f * 2.1 + ph * 3);

// Inside a union of ellipses [x, y, rx, ry]: the smallest of (x/rx)^2 + (y/ry)^2 (< 1 inside).
function blobs(list) {
  return (x, y) => {
    let d = Infinity;
    for (const [cx, cy, rx, ry] of list) d = Math.min(d, ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2);
    return d;
  };
}

// A pointed (lancet) arch window: sides from yb up to the springing at ys, `s` wide.
function lancet(c, x, ys, yb, s, grow = 0) {
  const x0 = x - grow;
  const x1 = x + s + grow;
  const w = x1 - x0;
  const rr = w * 0.9;
  const hgt = Math.sqrt(rr * rr - (rr - w / 2) ** 2);
  const a = Math.atan2(hgt, rr - w / 2);
  c.moveTo(x0, yb + grow);
  c.lineTo(x0, ys);
  c.arc(x0 + rr, ys, rr, Math.PI, Math.PI + a);
  c.arc(x1 - rr, ys, rr, -a, 0);
  c.lineTo(x1, yb + grow);
  c.closePath();
}

// ---- Château Noir (1903-04) ---------------------------------------------------------------

function chateauNoir(P, W, H, { horizon = 0.62 } = {}) {
  const put = press(P, 'bluegreen', 'ochre');
  const r = rng(1904);
  const U = Math.min(H, W / 2.05);
  const hz = H * horizon;
  const g = U * 0.0105;
  const sw = Math.max(1.2, U * 0.0028);
  const below = (y) => clamp((y - hz) / (U * 0.12)); // 0 above the ground line, 1 well under it
  const kx = Math.max(1, W / (U * 2.24)); // masses laid out across a wider plate stretch with it

  // The woods, as unions of clumps: crowns over the left and a mass at the right (behind
  // the house's corner), and in front a wood across the plate rising before the house.
  const rr = rng(43);
  const crowns = [
    [0.03, 0.5, 0.2, 0.2], [0.15, 0.58, 0.17, 0.12], [0.2, 0.42, 0.13, 0.1], [0.12, 0.33, 0.14, 0.09],
    [0.28, 0.52, 0.1, 0.085], [0.305, 0.37, 0.075, 0.065], [0.26, 0.3, 0.06, 0.05],
    [0.94, 0.42, 0.09, 0.08], [0.99, 0.52, 0.11, 0.12], [0.91, 0.3, 0.08, 0.06], [1.0, 0.3, 0.1, 0.08],
  ].map(([u, v, a, b]) => [(u + (rr() - 0.5) * 0.01) * W, hz - (v + (rr() - 0.5) * 0.02) * U, a * U * kx, b * U]);
  // and a few openings where the sky shows through them
  const holes = [[0.235, 0.5, 0.045, 0.035], [0.965, 0.38, 0.035, 0.03]].map(([u, v, a, b]) => [u * W, hz - v * U, a * U * kx, b * U]);
  const crest = (x) => {
    const u = x / W;
    return hz - U * (0.14 + 0.16 * bell(u, 0.02, 0.12) + 0.09 * bell(u, 0.5, 0.03) + 0.15 * bell(u, 0.95, 0.07) + 0.025 * Math.sin((x / U) * 11) + 0.015 * Math.sin((x / U) * 27));
  };

  // the deep sky, in blocks of strokes cut slanting this way and that
  put('dark', (c) => c.fillRect(-10, -10, W + 20, hz + 10));
  {
    const cl = blobs(crowns);
    const sky = voronoi(seeds(r, [-20, W + 20, -20, hz], () => U * 0.085, 1.35), box(-20, W + 20, -20, hz), 1.35, U * 0.09);
    printPlanes(
      put,
      tiles(r, sky, (cell) => {
        if ((cl(cell.x, cell.y) < 0.5 && blobs(holes)(cell.x, cell.y) > 2) || cell.y > crest(cell.x) + U * 0.06) return null;
        const t = clamp(cell.y / (hz - U * 0.15));
        const a = pick(r, [[7, RISE], [2, STEEP], [2, FALL], [1, FLAT]]) + (r() - 0.5) * 0.3;
        const gap = g * (1.25 + r() * 0.4);
        return { ink: 'paper', ang: a, gap, w: gap * (0.3 + 0.2 * t + r() * 0.08), inset: g * 0.55, len: U * 0.08 };
      }),
    );
  }

  // the house: a long wing and a taller block, ochre walls in planes of strokes
  const xA = 0.43 * W;
  const xB = 0.62 * W;
  const xC = 0.755 * W;
  const xD = xC + U * 0.075;
  const xN = 0.365 * W;
  const yN = hz - U * 0.27;
  const yM = hz - U * 0.37;
  const yT = hz - U * 0.48;
  const yB = hz + U * 0.02;
  const annex = [[xN, yN], [xA, yN], [xA, yB], [xN, yB]];
  const wing = [[xA, yM], [xB, yM], [xB, yB], [xA, yB]];
  const tower = [[xB, yT], [xC, yT], [xC, yB], [xB, yB]];
  const side = [[xC, yT], [xD, yT + U * 0.035], [xD, yB], [xC, yB]];
  put('paper', (c) => {
    c.beginPath();
    for (const f of [annex, wing, tower, side]) addPts(c, f);
    c.lineWidth = sw * 2.4;
    c.lineJoin = 'round';
    c.stroke();
  });
  const wall = (shade) => () => {
    const a = pick(r, [[5, UPRIGHT], [2, RISE], [1, FALL]]) + (r() - 0.5) * 0.3;
    const k = r();
    if (k < 0.55 + shade * 0.3) return { base: 'light', ink: 'dark', ang: a, gap: g * (1.25 + r() * 0.5), w: g * (0.2 + 0.18 * shade + r() * 0.12), inset: g * 0.3, len: U * 0.05 };
    if (k < 0.85) return { base: 'light', ink: 'paper', ang: a, gap: g * (1.3 + r() * 0.5), w: g * (0.25 + r() * 0.15), inset: g * 0.3, len: U * 0.05 };
    return { base: 'light' };
  };
  for (const [face, shade] of [[annex, 0.8], [wing, 0.15], [tower, 0]]) {
    const xs = face.map((p) => p[0]);
    const ys = face.map((p) => p[1]);
    printPlanes(put, mosaic(r, [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], () => [U * 0.055, U * 0.085], wall(shade), { wave: 0.03 }), (c) => addPts(c, face));
  }
  // the side of the block in shadow: blue-green, struck with ochre
  printPlanes(
    put,
    mosaic(r, [xC, xD, yT, yB], () => [U * 0.04, U * 0.07], () => ({ base: 'dark', ink: 'light', ang: FALL + (r() - 0.5) * 0.4, gap: g * 1.0, w: g * (0.45 + r() * 0.15), inset: g * 0.25 })),
    (c) => addPts(c, side),
  );
  // cornices, and the string courses under them
  put('dark', (c) => {
    c.fillRect(xN - U * 0.006, yN - U * 0.012, xA - xN + U * 0.006, U * 0.014);
    c.fillRect(xA - U * 0.006, yM - U * 0.013, xB - xA + U * 0.006, U * 0.016);
    c.fillRect(xB - U * 0.006, yT - U * 0.013, xC - xB + U * 0.012, U * 0.016);
    fillPts(c, [[xC, yT - U * 0.013], [xD + U * 0.004, yT + U * 0.024], [xD + U * 0.004, yT + U * 0.036], [xC, yT + U * 0.003]]);
    c.fillRect(xA, yM + U * 0.055, xB - xA, sw * 0.9);
    c.fillRect(xB, yT + U * 0.06, xC - xB, sw * 0.9);
  });
  // gothic windows, knocked out of the wall in the dark ink, in paper frames
  const wins = [];
  for (const u of [0.12, 0.37, 0.62, 0.87]) wins.push([lerp(xA, xB, u) - U * 0.017, yM + U * 0.115, yM + U * 0.22, U * 0.034]);
  for (const u of [0.12, 0.37, 0.62, 0.87]) wins.push([lerp(xA, xB, u) - U * 0.017, yM + U * 0.29, yM + U * 0.36, U * 0.034]);
  for (const u of [0.28, 0.72]) {
    wins.push([lerp(xB, xC, u) - U * 0.022, yT + U * 0.14, yT + U * 0.28, U * 0.044]);
    wins.push([lerp(xB, xC, u) - U * 0.022, yT + U * 0.36, yT + U * 0.45, U * 0.044]);
  }
  wins.push([lerp(xN, xA, 0.45) - U * 0.015, hz - U * 0.19, hz - U * 0.11, U * 0.03]);
  put('paper', (c) => {
    c.beginPath();
    for (const [x, ys, yb, s] of wins) lancet(c, x, ys, yb, s, sw * 1.3);
    c.fill();
  });
  put('dark', (c) => {
    c.beginPath();
    for (const [x, ys, yb, s] of wins) lancet(c, x, ys, yb, s);
    c.fill();
  });
  put('light', (c) => {
    for (const [x, , yb, s] of wins) c.fillRect(x - s * 0.15, yb + sw * 1.3, s * 1.3, sw * 1.2);
  });

  // the old trees on the left: trunks and boughs reaching up into their crowns
  const boughs = [];
  {
    const trees = [[0.1 * W, 0.86, 0.06], [0.215 * W, 0.72, -0.1], [0.3 * W, 0.56, 0.14]];
    for (const [x, hgt, lean] of trees) {
      const pts = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        pts.push([x + lean * U * t * hgt + Math.sin(t * 4 + x) * U * 0.01, hz + U * 0.05 - t * U * hgt]);
      }
      boughs.push([pts, U * 0.046, 0.4]);
      for (let k = 0; k < 3; k++) {
        const t = 0.5 + k * 0.15 + rr() * 0.06;
        const [bx, by] = pts[Math.round(t * 12)];
        const dir = k % 2 ? 1 : -1;
        const len = U * (0.1 + rr() * 0.1);
        const a = -Math.PI / 2 + dir * (0.5 + rr() * 0.5);
        const b = [];
        for (let j = 0; j <= 6; j++) {
          const s = j / 6;
          b.push([bx + Math.cos(a) * len * s + dir * s * s * len * 0.25, by + Math.sin(a) * len * s + s * s * len * 0.15]);
        }
        boughs.push([b, U * 0.014, 0.2]);
      }
    }
  }
  put('paper', (c) => {
    c.beginPath();
    for (const [pts, w, end] of boughs) hornPath(c, pts, w, { end, grow: sw * 1.1 });
    c.fill();
  });
  put('dark', (c) => {
    c.beginPath();
    for (const [pts, w, end] of boughs) hornPath(c, pts, w, { end });
    c.fill();
  });
  put('light', (c) => {
    // the sun on the trunks' left sides
    c.beginPath();
    for (const [pts, w] of boughs.filter((b) => b[1] > U * 0.02)) {
      const lit = pts.map(([x, y], i) => [x - w * 0.2 * (1 - (i / (pts.length - 1)) * 0.6), y]);
      hornPath(c, lit, w * 0.3, { end: 0.3 });
    }
    c.fill();
  });

  // leaves: dark, built in planes of ochre strokes (olive in the eye) and a few paper cuts
  const leaf = (warm) => (cell) => {
    const a = pick(r, [[4, RISE], [2, STEEP], [3, FALL]]) + (r() - 0.5) * 0.4;
    const k = r();
    const deep = below(cell.y);
    const gap = g * (1.0 + r() * 0.35) * (1 + deep * 0.5);
    if (k < warm * (1 - deep * 0.7)) return { base: 'dark', ink: 'light', ang: a, gap, w: gap * (0.12 + r() * 0.12), inset: g * 0.5, len: U * 0.05 };
    if (k < (warm + 0.25) * (1 - deep * 0.5)) return { base: 'dark', ink: 'paper', ang: a, gap: gap * 1.1, w: gap * (0.08 + r() * 0.07), inset: g * 0.5, len: U * 0.05 };
    return { base: 'dark' };
  };
  {
    const cl = blobs(crowns);
    const sp = (x, y) => U * (0.024 + 0.03 * clamp(Math.abs(Math.sqrt(cl(x, y)) - 1) * 2.5));
    const cellsB = voronoi(seeds(r, [-20, W + 20, -20, hz - U * 0.2], sp, 1.15), box(-20, W + 20, -20, hz - U * 0.2), 1.15, U * 0.024);
    const open = blobs(holes);
    mass(put, tiles(r, members(cellsB, (c) => cl(c.x, c.y) < 1 + 0.2 * wobble(c.x, c.y, 9 / U) && open(c.x, c.y) > 1), leaf(0.36)), sw * 0.45);
  }
  {
    const sp = (x, y) => U * (0.024 + 0.03 * clamp(Math.abs(y - crest(x)) / (U * 0.08))) * (1 + below(y) * 2);
    const y0 = hz - U * 0.42;
    const cellsF = voronoi(seeds(r, [-20, W + 20, y0, H + 20], sp, 1.15), box(-20, W + 20, y0, H + 20), 1.15, U * 0.024);
    mass(put, tiles(r, members(cellsF, (c) => c.y > crest(c.x)), leaf(0.46)), sw * 0.8);
  }
}

// ---- Pines and Rocks (c. 1897) ----------------------------------------------------------

// A boulder: a rounded, blocky outline, flatter below, leaning a little to one side; convex.
function boulder(r, cx, cy, rx, ry) {
  const pts = [];
  const p1 = r() * TAU;
  const lean = (r() - 0.5) * 0.35;
  const top = 0.75 + r() * 0.25; // how flat the top is
  const n = 32;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const k = 1 + 0.04 * Math.sin(2 * a + p1);
    const c = Math.cos(a);
    const sn = Math.sin(a);
    const ex = Math.sign(c) * Math.abs(c) ** 0.75;
    const ey = Math.sign(sn) * Math.abs(sn) ** (sn < 0 ? top : 0.7);
    const y = ey * ry * k * (sn > 0 ? 0.72 : 1);
    pts.push([cx + ex * rx * k - y * lean, cy + y]);
  }
  return pts;
}

// Split a boulder's outline into planes: the Voronoi cells of a seed on the face toward us
// and a ring of `n` seeds near its rim, so the planes turn away round its edge.
function facets(r, pts, cx, cy, rx, ry, n) {
  const S = [[cx - rx * (0.1 + r() * 0.15), cy + ry * (0.05 + r() * 0.15)]];
  const a0 = r() * TAU;
  for (let i = 0; i < n; i++) {
    const a = a0 + ((i + (r() - 0.5) * 0.5) / n) * TAU;
    const d = 0.62 + r() * 0.2;
    S.push([cx + Math.cos(a) * rx * d, cy + Math.sin(a) * ry * d * (Math.sin(a) > 0 ? 0.72 : 1)]);
  }
  const out = [];
  S.forEach((p, k) => {
    let poly = pts.map(([x, y]) => [x, y, -1]);
    S.forEach((q, m) => {
      if (m !== k && poly.length > 2) poly = halve(poly, p, q, m);
    });
    if (poly.length > 2) {
      let x = 0;
      let y = 0;
      for (const v of poly) {
        x += v[0] / poly.length;
        y += v[1] / poly.length;
      }
      out.push({ pts: poly, x, y, id: k });
    }
  });
  return out;
}

function pinesAndRocks(P, W, H, { horizon = 0.62 } = {}) {
  const put = press(P, 'pine', 'sand');
  const r = rng(1897);
  const U = Math.min(H, W / 2.05);
  const hz = H * horizon;
  const g = U * 0.0105;
  const sw = Math.max(1.2, U * 0.0028);
  const below = (y) => clamp((y - hz) / (U * 0.12));

  // the canopy's edge, and the top of the undergrowth
  const sag = (x) => {
    const u = x / W;
    return 0.09 * bell(u, 0.2, 0.06) + 0.12 * bell(u, 0.6, 0.07) + 0.07 * bell(u, 0.86, 0.05) + 0.05 * bell(u, 0.4, 0.04) + 0.02 * wobble(x, 0, 14 / U);
  };
  const canopyAt = (x) => hz - U * (0.43 - sag(x));
  const brushAt = (x) => hz - U * (0.17 + 0.04 * wobble(x, 0, 11 / U) + 0.04 * bell(x / W, 0.47, 0.05) + 0.03 * bell(x / W, 0.78, 0.04));

  // the light behind the trees: sky and far leaves, in open blocks of strokes
  printPlanes(
    put,
    tiles(r, voronoi(seeds(r, [-20, W + 20, -20, hz], () => U * 0.07, 1.2), box(-20, W + 20, -20, hz), 1.2, U * 0.07), (cell) => {
      if (cell.y < canopyAt(cell.x) - U * 0.07 || cell.y > brushAt(cell.x) + U * 0.07) return null; // hidden
      const a = pick(r, [[5, RISE], [2, STEEP], [2, FALL], [1, FLAT]]) + (r() - 0.5) * 0.35;
      const k = r();
      const gap = g * (1.25 + r() * 0.4);
      if (k < 0.45) return { ink: 'light', ang: a, gap, w: gap * (0.24 + r() * 0.18), inset: g * 0.5, len: U * 0.06 };
      if (k < 0.8) return { ink: 'dark', ang: a, gap, w: gap * (0.1 + r() * 0.1), inset: g * 0.5, len: U * 0.06 };
      return { ink: 'light', ang: a, gap: gap * 1.4, w: gap * 0.18, inset: g * 0.5, len: U * 0.06 };
    }),
  );

  // the canopy: a roof of needles across the top, hanging lower in places
  // the canopy's lower fringe hangs in front of the trunks, which climb through it
  const front = (x, y) => (y > canopyAt(x) - U * (0.05 + 0.03 * wobble(x, y, 13 / U)) ? 0 : 2);
  const needles = (warm) => (cell) => {
    const a = pick(r, [[7, RISE], [2, STEEP], [2, FALL]]) + (r() - 0.5) * 0.35;
    const k = r();
    const deep = below(cell.y);
    const gap = g * (1.0 + r() * 0.3) * (1 + deep * 0.5);
    if (k < warm * (1 - deep * 0.7)) return { base: 'dark', ink: 'light', ang: a, gap, w: gap * (0.16 + r() * 0.16), inset: g * 0.45, len: U * 0.05 };
    if (k < 0.75 * (1 - deep * 0.5)) return { base: 'dark', ink: 'paper', ang: a, gap: gap * 1.1, w: gap * (0.1 + r() * 0.1), inset: g * 0.45, len: U * 0.05 };
    return { base: 'dark' };
  };
  const inCanopy = (c) => c.y < canopyAt(c.x) + U * 0.015 * wobble(c.x, c.y, 20 / U);
  const canopyCells = (() => {
    const sp = (x, y) => U * (0.024 + 0.026 * clamp(Math.abs(y - canopyAt(x)) / (U * 0.08)));
    const y1 = hz - U * 0.24;
    return members(voronoi(seeds(r, [-20, W + 20, -20, y1], sp, 1.1), box(-20, W + 20, -20, y1), 1.1, U * 0.024), inCanopy);
  })();
  mass(put, tiles(r, canopyCells.filter((c) => front(c.x, c.y) >= 1), needles(0.42)), sw * 0.8);

  // the pines: straight trunks, sand in the light, pine green on the shaded side
  const trunks = [];
  {
    const rr = rng(53);
    const xs = [[0.045, 1], [0.15, 0.8], [0.255, 1.2], [0.285, 0.6], [0.37, 0.9], [0.47, 1.3], [0.575, 0.8], [0.685, 1.1], [0.785, 0.7], [0.82, 1], [0.915, 1.2]];
    for (const [u, k] of xs) {
      const x = (u + (rr() - 0.5) * 0.012) * W;
      const w = U * 0.038 * k * (0.9 + rr() * 0.2);
      const lean = (rr() - 0.5) * U * 0.14;
      const yb = hz - U * (0.08 + rr() * 0.06);
      const left = [];
      const right = [];
      const ph = rr() * 6;
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        const y = lerp(yb, -U * 0.05, t);
        const cx = x + lean * t + Math.sin(t * 2.6 + ph) * U * 0.006;
        const hw = (w / 2) * (1 - 0.4 * t) * (1 + 0.25 * Math.max(0, 1 - t * 8));
        left.push([cx - hw, y]);
        right.push([cx + hw, y]);
      }
      trunks.push({ left, right, w });
    }
  }
  const outline = (t) => [...t.left, ...t.right.slice().reverse()];
  put('paper', (c) => {
    c.beginPath();
    for (const t of trunks) addPts(c, outline(t));
    c.lineWidth = sw * 1.6;
    c.lineJoin = 'round';
    c.stroke();
  });
  put('light', (c) => {
    c.beginPath();
    for (const t of trunks) addPts(c, outline(t));
    c.fill();
  });
  // the shaded side, a contour down the lit one, and bark
  const bark = [];
  const nicks = [];
  {
    const rr = rng(55);
    for (const t of trunks) {
      for (let i = 0; i < 40; i++) {
        const k = rr();
        const j = Math.min(11, Math.floor(k * 12));
        const f = k * 12 - j;
        const lx = lerp(t.left[j][0], t.left[j + 1][0], f);
        const rx = lerp(t.right[j][0], t.right[j + 1][0], f);
        const y = lerp(t.left[j][1], t.left[j + 1][1], f);
        const wd = rx - lx;
        if (i % 3) {
          const x0 = lerp(lx, rx, 0.12 + rr() * 0.25);
          bark.push([x0, y, x0 + wd * 0.38, y - wd * 0.3, g * 0.3]);
        } else {
          const x0 = lerp(lx, rx, 0.72 + rr() * 0.08);
          nicks.push([x0, y, x0 + wd * 0.3, y - wd * 0.22, g * 0.22]);
        }
      }
    }
  }
  put('dark', (c) => {
    c.beginPath();
    for (const t of trunks) {
      const shade = t.right.map(([x, y], i) => [lerp(t.left[i][0], x, 0.68), y]);
      addPts(c, [...shade, ...t.right.slice().reverse()]);
    }
    c.fill();
    c.lineWidth = sw * 0.7;
    c.lineJoin = 'round';
    for (const t of trunks) {
      trace(c, t.left);
      c.stroke();
    }
    dabs(c, bark);
  });
  put('light', (c) => dabs(c, nicks));

  // boughs of needles in front of the trunks
  mass(put, tiles(r, canopyCells.filter((c) => front(c.x, c.y) < 1), needles(0.5)), sw * 0.8);

  // the undergrowth along the ground, behind the boulders
  {
    const sp = (x, y) => U * (0.026 + 0.024 * clamp(Math.abs(y - brushAt(x)) / (U * 0.06))) * (1 + below(y) * 2);
    const y0 = hz - U * 0.3;
    const y1 = hz + U * 0.1; // the tufts cover the rest
    const cellsU = voronoi(seeds(r, [-20, W + 20, y0, y1], sp, 1.15), box(-20, W + 20, y0, y1), 1.15, U * 0.026);
    mass(put, tiles(r, members(cellsU, (c) => c.y > brushAt(c.x)), needles(0.46)), sw * 0.8);
  }

  // the boulders, built in planes lit from the upper left: pale tops, sand faces, green
  // sides in shadow, each plane cut in its own direction
  const rocks = [];
  {
    const rr = rng(61);
    const spots = [
      [0.06, 0.0, 0.16, 0.13], [0.175, -0.015, 0.07, 0.055], [0.12, 0.17, 0.075, 0.06],
      [0.36, 0.0, 0.18, 0.14], [0.415, 0.2, 0.09, 0.07], [0.245, -0.02, 0.07, 0.05], [0.48, -0.015, 0.08, 0.06],
      [0.665, 0.0, 0.15, 0.125], [0.565, -0.02, 0.07, 0.05], [0.77, -0.02, 0.065, 0.05],
      [0.9, 0.0, 0.16, 0.13], [0.855, 0.19, 0.08, 0.065],
    ];
    for (const [u, v, a, b] of spots) {
      const cx = (u + (rr() - 0.5) * 0.01) * W;
      const rx = U * a;
      const ry = U * b;
      const cy = hz - U * v - ry * 0.72;
      rocks.push({ cx, cy, rx, ry, pts: boulder(rr, cx, cy, rx, ry), seed: Math.floor(rr() * 1e6) });
    }
    rocks.sort((p, q) => p.cy + p.ry * 0.72 - (q.cy + q.ry * 0.72));
  }
  for (const k of rocks) {
    const { cx, cy, rx, ry, pts } = k;
    const rr = rng(k.seed);
    const planes = facets(rr, pts, cx, cy, rx, ry, clamp(Math.round(rx / (U * 0.03)), 2, 6) + Math.floor(rr() * 2)).map((f) => {
      const lum = -(((f.x - cx) / rx) * 0.55 + ((f.y - cy) / ry) * 0.83);
      const a = pick(rr, [[3, RISE], [2, STEEP], [2, FALL], [2, FLAT], [1, UPRIGHT]]) + (rr() - 0.5) * 0.3;
      const gap = g * (1.1 + rr() * 0.3);
      let spec;
      if (lum > 0.4) spec = { base: 'paper', ink: 'dark', ang: a, gap, w: gap * (0.16 + rr() * 0.1) };
      else if (lum > 0.05) spec = rr() < 0.5 ? { base: 'light', ink: 'paper', ang: a, gap, w: gap * (0.25 + rr() * 0.15) } : { base: 'paper', ink: 'dark', ang: a, gap, w: gap * (0.26 + rr() * 0.12) };
      else if (lum > -0.35) spec = { base: 'light', ink: 'dark', ang: a, gap, w: gap * (0.24 + rr() * 0.16) };
      else spec = rr() < 0.5 ? { base: 'dark', ink: 'paper', ang: a, gap, w: gap * (0.2 + rr() * 0.12) } : { base: 'dark', ink: 'light', ang: a, gap, w: gap * (0.28 + rr() * 0.14) };
      return plane(rr, f.pts, { ...spec, inset: g * 0.35, len: U * 0.05 });
    });
    put('paper', (c) => {
      c.beginPath();
      addPts(c, pts);
      c.lineWidth = sw * 2.2;
      c.lineJoin = 'round';
      c.stroke();
    });
    printPlanes(put, planes);
    // Cézanne's blue contour, heavier on the shadowed side, broken on the lit one
    const n = pts.length;
    const segs = [];
    for (let s = 0; s < n; s += 2 + Math.floor(rr() * 3)) {
      const len = 2 + Math.floor(rr() * 4);
      const mid = pts[(s + (len >> 1)) % n];
      const shade = ((mid[0] - cx) / rx) * 0.55 + ((mid[1] - cy) / ry) * 0.83;
      if (shade < -0.3 && rr() < 0.5) continue;
      const seg = [];
      for (let i = 0; i <= len; i++) seg.push(pts[(s + i) % n]);
      segs.push([seg, shade > 0.1 ? sw * 1.5 : sw * 0.9]);
    }
    put('dark', (c) => {
      c.lineCap = 'round';
      c.lineJoin = 'round';
      for (const [seg, w] of segs) {
        c.lineWidth = w;
        trace(c, seg);
        c.stroke();
      }
    });
  }

  // tufts in front of the rocks' feet
  {
    const tuftAt = (x) => hz + U * (0.015 + 0.02 * wobble(x, 0, 17 / U));
    const sp = (x, y) => U * (0.026 + 0.03 * clamp(Math.abs(y - tuftAt(x)) / (U * 0.05))) * (1 + below(y) * 2);
    const y0 = hz - U * 0.03;
    const cellsT = voronoi(seeds(r, [-20, W + 20, y0, H + 20], sp, 1.15), box(-20, W + 20, y0, H + 20), 1.15, U * 0.026);
    mass(put, tiles(r, members(cellsT, (c) => c.y > tuftAt(c.x)), needles(0.4)), sw * 0.8);
  }
}

// ---- Mont Sainte-Victoire Seen from Les Lauves (1902-06) -------------------------------------

function sainteVictoire(P, W, H, { horizon = 0.62 } = {}) {
  const put = press(P, 'ultramarine', 'olive');
  const r = rng(1906);
  const U = Math.min(H, W / 2.05);
  const hz = H * horizon;
  const g = U * 0.0105;
  const sw = Math.max(1.2, U * 0.0028);
  const below = (y) => clamp((y - hz) / (U * 0.12));

  // the mountain: a long slow rise from the left, the peak right of centre, a steep fall
  const ridgeKnots = [
    [-0.03, 0.235], [0.07, 0.25], [0.18, 0.275], [0.27, 0.31], [0.34, 0.345], [0.39, 0.36], [0.45, 0.395],
    [0.51, 0.44], [0.56, 0.47], [0.59, 0.48], [0.61, 0.474], [0.632, 0.46], [0.66, 0.425], [0.7, 0.375],
    [0.745, 0.335], [0.81, 0.295], [0.9, 0.265], [1.03, 0.245],
  ];
  const ridge = ridgeKnots.map(([u, v]) => [u * W, hz - v * U]);
  const yFoot = hz - U * 0.18;
  const ridgeAt = (x) => {
    for (let i = 0; i < ridge.length - 1; i++) {
      if (x <= ridge[i + 1][0]) return lerp(ridge[i][1], ridge[i + 1][1], clamp((x - ridge[i][0]) / (ridge[i + 1][0] - ridge[i][0])));
    }
    return ridge[ridge.length - 1][1];
  };
  const slopeAt = (x) => Math.atan2(ridgeAt(x + 10) - ridgeAt(x - 10), 20);
  const peakX = 0.59 * W;
  const mountain = [...ridge, [W + 20, yFoot + U * 0.04], [-20, yFoot + U * 0.04]];

  // the sky: blocks of blue, deepest overhead, some cut open to the paper, a few olive
  {
    const cells = voronoi(seeds(r, [-20, W + 20, -20, hz - U * 0.24], () => U * 0.08, 1.3), box(-20, W + 20, -20, hz - U * 0.24), 1.3, U * 0.08);
    printPlanes(
      put,
      tiles(r, cells, (cell) => {
        if (cell.y > ridgeAt(cell.x) + U * 0.06) return null;
        const a = pick(r, [[4, RISE], [3, STEEP], [2, FALL], [1, FLAT]]) + (r() - 0.5) * 0.3;
        const gap = g * (1.15 + r() * 0.3);
        const t = clamp(cell.y / Math.max(1, ridgeAt(cell.x))); // 0 overhead, 1 at the ridge
        const tone = clamp(0.84 - 0.2 * t + 0.07 * wobble(cell.x, cell.y, 6 / U) + (r() - 0.5) * 0.1, 0.3, 0.92);
        if (tone > 0.5) return { base: 'dark', ink: 'paper', ang: a, gap, w: gap * (1.08 - tone) * 0.85, inset: g * 0.5, len: U * 0.07 };
        return { ink: 'dark', ang: a, gap, w: gap * tone, inset: g * 0.5, len: U * 0.07 };
      }),
    );
  }

  // the mountain: pale, faceted by a few strokes, its edges drawn again and again in blue
  put('paper', (c) => {
    polygon(c, mountain);
    c.lineWidth = sw * 3;
    c.lineJoin = 'round';
    c.stroke();
    c.fill();
  });
  {
    const cells = voronoi(seeds(r, [-20, W + 20, hz - U * 0.6, yFoot + U * 0.04], () => U * 0.075, 1.0), mountain.filter((p, i) => i === 0 || i >= mountain.length - 3 || true), 1.0, U * 0.075);
    printPlanes(
      put,
      tiles(r, cells, (cell) => {
        const k = r();
        const s = slopeAt(cell.x);
        const east = cell.x > peakX && cell.y < ridgeAt(cell.x) + U * 0.12; // the face in shadow
        const a = (r() < 0.55 ? s - 0.2 : pick(r, [[2, UPRIGHT], [1, s > 0 ? FALL : RISE]])) + (r() - 0.5) * 0.3;
        const gap = g * (1.25 + r() * 0.4);
        if (east && k < 0.6) return { ink: 'dark', ang: a, gap, w: gap * (0.16 + r() * 0.12), inset: g * 0.5, len: U * 0.06 };
        if (k < 0.4) return { ink: 'light', ang: a, gap, w: gap * (0.2 + r() * 0.16), inset: g * 0.5, len: U * 0.06 };
        if (k < 0.7) return { ink: 'dark', ang: a, gap: gap * 1.2, w: gap * (0.1 + r() * 0.08), inset: g * 0.5, len: U * 0.06 };
        return null;
      }),
    );
  }
  // the outline: a broken blue line along the ridge, a second one under it; the gullies
  {
    const rr = rng(71);
    const lines = [];
    const dense = [];
    for (let x = -10; x < W + 10; x += 6) dense.push([x, ridgeAt(x)]);
    for (let pass = 0; pass < 2; pass++) {
      let i = Math.floor(rr() * 10);
      while (i < dense.length - 2) {
        const len = 12 + Math.floor(rr() * 26);
        const off = pass ? U * (0.008 + rr() * 0.004) : 0;
        const seg = dense.slice(i, Math.min(dense.length, i + len)).map(([x, y]) => [x, y + off]);
        if (!pass || rr() < 0.55) lines.push([seg, pass ? sw * 0.9 : sw * 1.6]);
        i += len + Math.floor(rr() * 4) + 1;
      }
    }
    const gullies = [[0.44, 0.5, 0.08], [0.52, 0.565, 0.14], [0.57, 0.62, 0.2], [0.62, 0.665, 0.18], [0.665, 0.71, 0.12], [0.35, 0.4, 0.06], [0.76, 0.79, 0.08]];
    for (const [u0, u1, d] of gullies) {
      const x0 = u0 * W;
      const y0 = ridgeAt(x0) + U * 0.012;
      const x1 = u1 * W;
      const y1 = Math.min(yFoot, y0 + U * d);
      const seg = [];
      for (let i = 0; i <= 6; i++) seg.push([lerp(x0, x1, i / 6) + (rr() - 0.5) * U * 0.006, lerp(y0, y1, i / 6)]);
      lines.push([seg, sw * 1.0]);
    }
    put('dark', (c) => {
      c.lineCap = 'round';
      c.lineJoin = 'round';
      for (const [seg, w] of lines) {
        c.lineWidth = w;
        trace(c, seg);
        c.stroke();
      }
    });
  }

  // the plain: a patchwork of small flat planes, flatter and smaller toward the mountain,
  // a dark band of pines along its foot, copses scattered over it
  const footAt = (x) => yFoot - U * (0.015 + 0.012 * wobble(x, 0, 23 / U));
  const copse = blobs(
    [[0.07, 0.1, 0.06, 0.025], [0.28, 0.05, 0.08, 0.02], [0.45, 0.12, 0.05, 0.03], [0.6, 0.04, 0.07, 0.018], [0.73, 0.14, 0.06, 0.03], [0.88, 0.07, 0.08, 0.025], [0.17, 0.17, 0.05, 0.03], [0.97, 0.16, 0.05, 0.03]].map(([u, v, a, b]) => [u * W, yFoot + v * U, a * U, b * U]),
  );
  {
    const sp = (x, y) => {
      const t = clamp((y - yFoot) / (hz - yFoot));
      return U * lerp(0.06, 0.15, t) * (1 + below(y));
    };
    const ay = 2.4;
    const cells = voronoi(seeds(r, [-20, W + 20, yFoot - U * 0.06, H + 20], sp, ay), box(-20, W + 20, yFoot - U * 0.06, H + 20), ay, U * 0.055);
    const planes = tiles(r, members(cells, (c) => c.y > footAt(c.x), 1), (cell) => {
      const t = clamp((cell.y - yFoot) / (hz - yFoot));
      const foot = bell(t, 0, 0.09);
      const deep = below(cell.y);
      const a = pick(r, [[5, FLAT], [3, RISE], [2, FALL], [1, STEEP]]) + (r() - 0.5) * 0.4;
      const gap = g * lerp(0.8, 1.15, t) * (0.9 + r() * 0.3) * (1 + deep * 0.5);
      const inset = g * 0.35;
      const len = U * 0.05;
      const kind = copse(cell.x, cell.y) < 1 ? 'deep' : pick(r, [[3 + foot * 8, 'green'], [2.2 * (1 - foot), 'ochre'], [1.4, 'blue'], [1.6 * (1 - foot), 'pale'], [0.7 * (1 - foot), 'paper'], [0.6 + foot * 8, 'deep']]);
      if (kind === 'green') return { base: 'dark', ink: 'light', ang: a, gap, w: gap * (0.32 + r() * 0.2), inset, len };
      if (kind === 'ochre') return { base: 'light', ink: 'dark', ang: a, gap, w: gap * (0.14 + r() * 0.14), inset, len };
      if (kind === 'blue') return { base: 'dark', ink: 'paper', ang: a, gap, w: gap * (0.28 + r() * 0.18), inset, len };
      if (kind === 'pale') return { base: 'paper', ink: 'light', ang: a, gap, w: gap * (0.3 + r() * 0.2), inset, len };
      if (kind === 'paper') return { base: 'paper', ink: 'dark', ang: a, gap: gap * 1.3, w: gap * 0.16, inset, len };
      return { base: 'dark', ink: 'light', ang: a, gap: gap * 1.2, w: gap * 0.12, inset, len };
    });
    // a fine paper seam between the planes, like the bare canvas between Cézanne's patches
    const seams = [];
    for (const p of planes) for (let i = 0; i < p.pts.length; i++) if (p.pts[i][2] > p.id || p.pts[i][2] < 0) seams.push([p.pts[i], p.pts[(i + 1) % p.pts.length]]);
    mass(put, planes, sw * 0.8);
    put('paper', (c) => {
      c.lineWidth = sw * 0.6;
      strokeSegs(c, seams);
    });
  }

  // houses scattered on the plain: ochre walls, a blue roof, a side in shadow
  const houses = [];
  {
    const rr = rng(73);
    const spots = [[0.12, 0.13], [0.215, 0.06], [0.37, 0.09], [0.505, 0.15], [0.655, 0.07], [0.785, 0.11], [0.915, 0.05]];
    for (const [u, v] of spots) {
      const sz = U * lerp(0.026, 0.045, v / 0.15) * (0.85 + rr() * 0.3);
      houses.push({ x: u * W, y: yFoot + U * v, w: sz * (1.1 + rr() * 0.5), h: sz * (0.7 + rr() * 0.3), d: sz * (0.35 + rr() * 0.25), roof: sz * (0.22 + rr() * 0.12), win: rr() < 0.6 });
    }
  }
  const front = ({ x, y, w, h }) => [[x, y], [x + w, y], [x + w, y - h], [x, y - h]];
  const sideOf = ({ x, y, w, h, d }) => [[x + w, y], [x + w + d, y - d * 0.3], [x + w + d, y - h - d * 0.3], [x + w, y - h]];
  const roofOf = ({ x, y, w, h, d, roof }) => [[x - w * 0.04, y - h], [x + w + w * 0.04, y - h], [x + w + d, y - h - d * 0.3], [x + w * 0.5 + d, y - h - roof - d * 0.3], [x + w * 0.5, y - h - roof]];
  put('paper', (c) => {
    c.beginPath();
    for (const hs of houses) {
      addPts(c, front(hs));
      addPts(c, sideOf(hs));
      addPts(c, roofOf(hs));
    }
    c.lineWidth = sw * 2;
    c.lineJoin = 'round';
    c.stroke();
    c.fill();
  });
  put('light', (c) => {
    c.beginPath();
    for (const hs of houses) addPts(c, front(hs));
    c.fill();
  });
  put('dark', (c) => {
    c.beginPath();
    for (const hs of houses) {
      addPts(c, roofOf(hs));
      addPts(c, sideOf(hs));
    }
    c.fill();
    for (const { x, y, w, h, win } of houses) if (win) c.fillRect(x + w * 0.58, y - h * 0.6, w * 0.13, h * 0.24);
  });
  put('paper', (c) => {
    c.lineWidth = sw * 0.6;
    c.beginPath();
    for (const { x, y, w, h, d } of houses) {
      c.moveTo(x + w + d * 0.5, y - d * 0.15);
      c.lineTo(x + w + d * 0.5, y - h - d * 0.15);
    }
    c.stroke();
  });
}

// ---- the room -----------------------------------------------------------------------------

export const CEZANNE_B = {
  'chateau-noir': {
    title: 'Château Noir',
    artist: 'Paul Cézanne',
    year: '1903–04',
    note: 'The ochre walls and pointed gothic windows of the Château Noir, a house in the hills east of Aix, show through a dense blue-green wood under a deep blue sky.',
    inks: [
      ['bluegreen', '#2A5468'],
      ['ochre', '#D69A48'],
    ],
    draw: chateauNoir,
  },
  'pines-and-rocks': {
    title: 'Pines and Rocks (Fontainebleau?)',
    artist: 'Paul Cézanne',
    year: 'c. 1897',
    note: 'Straight pine trunks rise between rounded grey boulders in a forest glade, under a canopy of needles built from slanting strokes of green and blue.',
    inks: [
      ['pine', '#2F5A4E'],
      ['sand', '#CDAA68'],
    ],
    draw: pinesAndRocks,
  },
  'sainte-victoire-lauves': {
    title: 'Mont Sainte-Victoire Seen from Les Lauves',
    artist: 'Paul Cézanne',
    year: '1902–06',
    note: 'From the hill of Les Lauves above Aix, the mountain rises as a pale wedge over a plain broken into small, flat planes of green, ochre and blue.',
    inks: [
      ['ultramarine', '#3E5089'],
      ['olive', '#C4B262'],
    ],
    draw: sainteVictoire,
  },
};
