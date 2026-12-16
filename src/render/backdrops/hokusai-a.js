// Room II backdrops (A): Katsushika Hokusai (1760-1849), two views of Fuji from the
// Thirty-six Views of Mount Fuji and two falls from A Tour of the Waterfalls of the
// Provinces, all in the public domain.  See vangogh.js for the conventions.
//
// Hokusai's prints were cut for many blocks; each of these is re-cut for two.  The first
// ink is always a mid-dark blue (his Prussian blue, never black, so the key-black
// playfield stays in front after the wash), the second a lighter earth printed over it.
// A blue shape that must sit in front of the earth is "knocked out": inked on the blue
// block and carved from the earth one.  Nothing is red: the player's ink is the only red.
// Gradations (bokashi) are cut as rows of lines that widen toward the light.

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

// Many gouge marks [x0, y0, x1, y1, w] (lenses pointed at both ends) in one fill.
function gouges(c, list) {
  c.beginPath();
  for (const [x0, y0, x1, y1, w] of list) {
    const len = Math.hypot(x1 - x0, y1 - y0) || 1;
    const nx = (-(y1 - y0) / len) * w;
    const ny = ((x1 - x0) / len) * w;
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    c.moveTo(x0, y0);
    c.quadraticCurveTo(mx + nx, my + ny, x1, y1);
    c.quadraticCurveTo(mx - nx, my - ny, x0, y0);
  }
  c.fill();
}

// Many tapered strokes [pts, w] (widest in the middle, pointed at both ends) in one fill.
// `blunt` keeps the far end open instead of pointed (for strokes that run off a shape).
function tapers(c, list, { blunt = false } = {}) {
  c.beginPath();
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
      const t = i / (n - 1);
      const hw = (w / 2) * (blunt ? Math.sin(Math.PI * Math.min(0.5, t) + 0.0001) : Math.sin(Math.PI * t)) ** 0.7;
      L.push([pts[i][0] - (dy / len) * hw, pts[i][1] + (dx / len) * hw]);
      R.push([pts[i][0] + (dy / len) * hw, pts[i][1] - (dx / len) * hw]);
    }
    c.moveTo(L[0][0], L[0][1]);
    for (const p of L) c.lineTo(p[0], p[1]);
    for (let i = n - 1; i >= 0; i--) c.lineTo(R[i][0], R[i][1]);
    c.closePath();
  }
  c.fill();
}

// A bokashi cut into a solid block: rows of long horizontal cuts whose width is
// width(x, y) (the fraction of the row gap cut away; under 0.05 leaves the row whole).
// keep(x, y) says where cutting is allowed.
function bokashi(c, r, x0, x1, y0, y1, gap, len, width, keep = () => true) {
  const list = [];
  for (let y = y0; y < y1; y += gap) {
    let x = x0 - r() * len;
    while (x < x1) {
      const l = len * (0.45 + r());
      const yy = y + (r() - 0.5) * gap * 0.3;
      const k = width(x + l / 2, yy);
      if (k > 0.05) {
        // clip each cut to the region by trimming it from both ends
        let a = x;
        let b = x + l;
        while (a < b && !keep(a, yy)) a += gap * 2;
        while (b > a && !keep(b, yy)) b -= gap * 2;
        if (b - a > gap * 2) list.push([a, yy, b, yy + (r() - 0.5) * gap * 0.3, gap * Math.min(1.7, k)]);
      }
      x += l + len * (0.04 + r() * 0.12) * (1.2 - Math.min(1, k));
    }
  }
  gouges(c, list);
}

// Points along a cubic Bezier.
function bez(p0, p1, p2, p3, n = 16) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return out;
}

// A band of width hw(t) * 2 along a polyline, as a closed outline.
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

// Corner-cutting (Chaikin) for a closed outline, then a hand-cut wobble.
function smooth(pts, k = 2, wob = 0, r = null) {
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
  return wob && r ? p.map(([x, y]) => [x + (r() - 0.5) * wob, y + (r() - 0.5) * wob]) : p;
}

// A rounded boulder outline round (x, y); `rough` scales its irregularity.
function blob(r, x, y, rx, ry, n = 14, rough = 1, tilt = 0) {
  const ph = [r() * TAU, r() * TAU];
  const pts = [];
  const [ct, st] = [Math.cos(tilt), Math.sin(tilt)];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const k = 1 + rough * (0.12 * Math.sin(2 * a + ph[0]) + 0.08 * Math.sin(3 * a + ph[1]) + (r() - 0.5) * 0.08);
    const u = Math.cos(a) * rx * k;
    const v = Math.sin(a) * ry * k * (a > Math.PI ? 1 : 0.92);
    pts.push([x + u * ct - v * st, y + u * st + v * ct]);
  }
  return smooth(pts, 2);
}

// Is (x, y) inside the closed outline?
function inside(outline, x, y) {
  let k = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [ax, ay] = outline[i];
    const [bx, by] = outline[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) k = !k;
  }
  return k;
}

// A rock in the earth ink, with a paper line cut round it so it stands off whatever lies
// behind.  Its form is cut in blue: a contour that swells along the shadow side (away from
// the light at upper left; `dark`, 0-1, says how heavily), lines offset inside the contour
// and broken, more of them toward the shadow, and moss dots in clusters along its crown.
// A `lobe` is a swelling on a bigger rock (the outline given): it is clipped to that rock
// and has no paper line or contour on its lit side, so it merges with the rock above it.
function rock(P, D, Y, pts, r, { edge, dark = 0.3, dots = 8, lines = 3, lobe = null }) {
  const n = pts.length;
  let cx = 0;
  let cy = 0;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const [x, y] = pts[i];
    const [x2, y2] = pts[(i + 1) % n];
    cx += x / n;
    cy += y / n;
    area += x * y2 - x2 * y;
  }
  const size = Math.max(...pts.map(([x, y]) => Math.hypot(x - cx, y - cy)));
  const sgn = area > 0 ? 1 : -1;
  // inward normals
  const nrm = pts.map((p, i) => {
    const a = pts[(i - 1 + n) % n];
    const b = pts[(i + 1) % n];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    return [(-dy / l) * sgn, (dx / l) * sgn];
  });
  const shade = (i) => -(nrm[i][0] * 0.55 + nrm[i][1] * 0.83); // 1 where the edge faces away from the light
  const inset = (d, i) => [pts[i][0] + nrm[i][0] * d, pts[i][1] + nrm[i][1] * d];
  // the runs of an inset outline (d in) where shade > from, as broken strokes
  const runs = (d, from, brk = 0) => {
    const out = [];
    let run = [];
    for (let j = 0; j <= n; j++) {
      const i = j % n;
      if (shade(i) > from && !(brk && r() < brk)) run.push(inset(d, i));
      else {
        if (run.length > 2) out.push(run);
        run = [];
      }
    }
    if (run.length > 2) out.push(run);
    return out;
  };
  const out = lobe && pts.some(([x, y]) => !inside(lobe, x, y));
  const clipped = (fn) => (c) => {
    if (out) {
      polygon(c, lobe);
      c.clip();
    }
    fn(c);
  };
  if (!lobe) {
    for (const b of [D, Y]) {
      P.carve(b, (c) => {
        c.lineJoin = 'round';
        c.lineWidth = edge * 2.6;
        polygon(c, pts);
        c.stroke();
        c.fill();
      });
    }
  }
  const marks = [];
  const heavy = size * (0.07 + dark * 0.26);
  for (const run of runs(heavy * 0.4, -0.1)) marks.push([run, heavy]);
  const gap = Math.max(edge * 3.2, size * 0.075);
  for (let k = 1; k <= lines; k++) {
    for (const run of runs(heavy * 0.6 + k * gap, (lobe ? -0.15 : -0.55) + (k * 0.8) / lines, 0.06)) marks.push([run, edge * (1.3 - (0.55 * k) / lines)]);
  }
  // pits and grain: short dashes across the face, thicker toward the shadow
  const pits = [];
  for (let i = 0; i < lines * 10; i++) {
    const j = Math.floor(r() * n);
    const sh = shade(j);
    if (sh < -0.7 + r() * 0.9) continue;
    const [x, y] = inset(heavy + r() * size * 0.5, j);
    const [tx, ty] = [-nrm[j][1], nrm[j][0]];
    const l = edge * (2 + r() * 4);
    pits.push([x - tx * l, y - ty * l, x + tx * l, y + ty * l, edge * (0.35 + 0.35 * Math.max(0, sh))]);
  }
  const moss = [];
  for (let i = 0; i < dots; i += 4) {
    const j = Math.floor(r() * n);
    if (shade(j) > -0.3) continue;
    for (let m = 0; m < 3 + r() * 3; m++) {
      const [x, y] = inset(edge * (2 + r() * 5), (j + Math.floor(r() * 3)) % n);
      moss.push([x + (r() - 0.5) * edge * 5, y, edge * (0.8 + r() * 0.9)]);
    }
  }
  const form = (c) => {
    c.lineJoin = 'round';
    c.lineWidth = edge * 1.2;
    if (!lobe) {
      polygon(c, pts);
      c.stroke();
    }
    tapers(c, marks);
    gouges(c, pits);
    c.beginPath();
    for (const [x, y, rad] of moss) {
      c.moveTo(x + rad * 1.3, y);
      c.ellipse(x, y, rad * 1.3, rad, 0, 0, TAU);
    }
    c.fill();
  };
  // the earth face with the form cut out of it, then the form in blue
  P.ink(Y, clipped((c) => {
    fillPts(c, pts);
    c.globalCompositeOperation = 'destination-out';
    form(c);
  }));
  P.ink(D, clipped(form));
  if (!lobe) {
    // fine cuts through the heavy shadow
    P.carve(D, (c) => tapers(c, runs(heavy * 0.4, 0.2).flatMap((run) => [[run, edge * 0.5]])));
  }
}

// An ukiyo-e pine: a leaning, crooked trunk and flat clumps of needles, in blue, with a
// paper halo cut round it in the blocks listed.
function pine(P, D, halos, x, y, h, lean, seed, halo) {
  const r = rng(seed);
  const top = [x + lean * h, y - h * 0.9];
  const trunk = bez([x, y], [x + (r() - 0.5) * h * 0.2, y - h * 0.35], [x + lean * h * 1.15, y - h * 0.55], top, 14);
  const at = (t) => trunk[Math.round(clamp(t) * 14)];
  const pads = [];
  const limbs = [];
  const n = 5 + Math.floor(r() * 3);
  for (let k = 0; k < n; k++) {
    const t = 0.38 + (0.62 * k) / (n - 1);
    const side = k === n - 1 ? 0 : (k % 2 ? 1 : -1);
    const reach = h * (0.32 - 0.22 * t) * (0.8 + r() * 0.5);
    const [tx, ty] = at(t);
    const px = tx + side * reach;
    const py = ty - h * (0.01 + r() * 0.03);
    if (side) limbs.push([[tx, ty], [lerp(tx, px, 0.5), lerp(ty, py, 0.5) + h * 0.025], [px, py]]);
    const pw = h * (0.26 + 0.22 * (1 - t)) * (0.85 + r() * 0.35) + reach * 0.6;
    const ph = h * (0.06 + r() * 0.025);
    const pad = [];
    const m = 14;
    for (let i = 0; i <= m; i++) {
      const a = Math.PI + (i / m) * Math.PI;
      const sc = 1 + 0.22 * Math.abs(Math.sin(i * 1.9 + k * 2.3));
      pad.push([px + (Math.cos(a) * pw) / 2, py + Math.sin(a) * ph * sc]);
    }
    pad.push([px + pw * 0.38, py + ph * 0.32], [px, py + ph * 0.4], [px - pw * 0.38, py + ph * 0.32]);
    pads.push([pad, px, py, pw, ph]);
  }
  const tw = h * 0.08;
  const draw = (c, g) => {
    c.lineJoin = c.lineCap = 'round';
    c.beginPath();
    for (const [pad] of pads) {
      pad.forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py)));
      c.closePath();
    }
    c.fill();
    if (g) {
      c.lineWidth = g * 2;
      c.stroke();
    }
    c.lineWidth = tw * 0.45 + g * 2;
    for (const l of limbs) strokePts(c, l);
    c.lineWidth = tw * (g ? 0.9 : 0.75) + g * 2;
    strokePts(c, trunk.slice(0, 11));
    c.lineWidth = tw * 0.45 + g * 2;
    strokePts(c, trunk.slice(10));
  };
  for (const b of halos) P.carve(b, (c) => draw(c, halo));
  P.ink(D, (c) => draw(c, 0));
  const needles = [];
  for (const [, px, py, pw, ph] of pads) {
    const k = Math.max(5, Math.round(pw / (ph * 0.45)));
    for (let i = 0; i < k; i++) {
      const u = ((i + 0.5) / k - 0.5) * pw * 0.85;
      needles.push([px + u * 0.8, py + ph * 0.15, px + u * 1.05, py - ph * (0.45 + r() * 0.35), Math.max(0.5, ph * 0.07)]);
    }
    needles.push([px - pw * 0.36, py + ph * 0.18, px + pw * 0.36, py + ph * 0.18, Math.max(0.5, ph * 0.06)]);
  }
  P.carve(D, (c) => gouges(c, needles));
  P.carve(D, (c) => {
    // the bark: a fine cut down the trunk
    c.lineWidth = Math.max(0.6, tw * 0.1);
    strokePts(c, trunk.slice(1, 10).map(([px, py]) => [px + tw * 0.12, py]));
  });
}

// A small figure in its own units (1 = its height, feet at 0, facing +x), made of
// {poly}, {line, w} and {disc: [x, y, rx, ry]} parts; `grow` fattens every part.
function figure(c, parts, ox, oy, s, flip = 1, grow = 0) {
  const T = ([x, y]) => [ox + x * s * flip, oy + y * s];
  c.lineJoin = c.lineCap = 'round';
  for (const p of parts) {
    if (p.poly) {
      polygon(c, p.poly.map(T));
      c.fill();
      if (grow) {
        c.lineWidth = 2 * grow;
        c.stroke();
      }
    } else if (p.line) {
      c.lineWidth = p.w * s + 2 * grow;
      strokePts(c, p.line.map(T));
    } else if (p.disc) {
      const [x, y] = T(p.disc);
      c.beginPath();
      c.ellipse(x, y, p.disc[2] * s + grow, (p.disc[3] ?? p.disc[2]) * s + grow, 0, 0, TAU);
      c.fill();
    }
  }
}

// Print a group of figures: a paper halo cut round all of them in `halos`, then each
// figure's dark parts in D and its light parts (hats, cloth) in Y.
function people(P, D, Y, list, halo, halos) {
  for (const b of halos) P.carve(b, (c) => list.forEach(([dark, light, x, y, s, f]) => figure(c, [...dark, ...light], x, y, s, f, halo)));
  P.ink(D, (c) => list.forEach(([dark, , x, y, s, f]) => figure(c, dark, x, y, s, f)));
  knock(P, Y, D, (c) => list.forEach(([, light, x, y, s, f]) => figure(c, light, x, y, s, f)));
}

// Fuji: a summit plateau with a low three-peaked rim, slopes that flare out to the base.
// t runs from the summit (0) to the base (1), s across the mountain (-1 left to 1 right).
function fujiShape(W, H, { x, top, base, plateau, spanL, spanR, p = 1.7 }) {
  const drop = (d) => 1 - (1 - clamp(d)) ** p;
  const reach = (t) => 1 - (1 - clamp(t)) ** (1 / p);
  const rim = (u) =>
    H * (0.0045 * Math.exp(-(((u + 0.62) / 0.22) ** 2)) + 0.0065 * Math.exp(-(((u - 0.05) / 0.25) ** 2)) + 0.004 * Math.exp(-(((u - 0.68) / 0.2) ** 2)));
  const ridge = (xx) => {
    const dx = xx - x;
    const a = Math.abs(dx);
    if (a <= plateau) return top - rim(dx / plateau);
    return top + (base - top) * drop((a - plateau) / (dx < 0 ? spanL : spanR));
  };
  const half = (t, side) => plateau + (side < 0 ? spanL : spanR) * reach(t);
  const at = (s, t) => [x + s * half(t, s), top + (base - top) * clamp(t, 0, 1.2) - (t <= 0 ? rim(s) : 0)];
  const outline = [];
  for (let xx = -20; xx <= W + 20; xx += 5) outline.push([xx, ridge(xx)]);
  return { ridge, at, outline, poly: [...outline, [W + 20, H + 20], [-20, H + 20]] };
}

// ---- Fine Wind, Clear Morning (Red Fuji), c. 1830-32 -------------------------------------

function redFuji(P, W, H, { horizon = 0.62 } = {}) {
  const D = 'prussian';
  const Y = 'sienna';
  const r = rng(1831);
  const hz = H * horizon;
  const sw = Math.max(1.5, H * 0.0045);
  const top = H * 0.105;
  const F = fujiShape(W, H, { x: 0.56 * W, top, base: hz + H * 0.06, plateau: W * 0.026, spanL: W * 0.8, spanR: W * 0.62, p: 2 });
  const inSky = (x, y) => y < F.ridge(x) - H * 0.008;
  // the forest's top edge, rising to the left
  const fTop = (x) => hz - H * (0.045 + 0.045 * (1 - x / W) + 0.008 * Math.sin(x * 0.009 + 1) + 0.004 * Math.sin(x * 0.031));

  // the sky: deep Prussian at the top, cut lighter toward the horizon
  P.ink(D, (c) => c.fillRect(0, 0, W, H));
  P.carve(D, (c) => fillPts(c, F.poly));
  P.carve(D, (c) =>
    bokashi(c, r, 0, W, H * 0.06, hz, H * 0.0085, W * 0.12, (x, y) => {
      const t = clamp((y - H * 0.07) / (fTop(x) - H * 0.07));
      return 0.03 + 0.8 * t ** 2.2;
    }, inSky),
  );

  // mackerel clouds: fields of small puffs in tilted rows, smaller toward the horizon
  const fields = [
    [0.17, 0.33, 0.19, 0.1, -0.06],
    [0.36, 0.2, 0.1, 0.05, -0.05],
    [0.87, 0.24, 0.15, 0.09, 0.05],
    [0.05, 0.58, 0.1, 0.07, -0.03],
    [0.98, 0.5, 0.07, 0.07, 0.03],
  ];
  const puffs = [];
  for (const [u, v, fu, fv, tilt] of fields) {
    const cx = u * W;
    const cy = top + (fTop(cx) - top) * v;
    const rx = fu * W;
    const ry = fv * (hz - top) * 1.6;
    const step0 = H * 0.017;
    for (let y = cy - ry, row = 0; y < cy + ry; row++) {
      const t = clamp((y - top) / (hz - top));
      const size = H * (0.019 - 0.01 * t);
      for (let x = cx - rx - r() * size * 3; x < cx + rx; ) {
        const e = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
        const yy = y + (x - cx) * tilt + Math.sin(x * 0.02 + row) * size * 0.2;
        const k = clamp(1.15 - e) * (0.7 + r() * 0.5);
        const n = 1 + Math.floor(r() * 3);
        if (k > 0.25 && r() > 0.12) {
          let px = x;
          for (let j = 0; j < n; j++) {
            const pw = size * k * (0.7 + r() * 0.5);
            if (inSky(px - pw, yy + pw * 0.3) && inSky(px + pw, yy + pw * 0.3)) puffs.push([px, yy + (r() - 0.5) * size * 0.15, pw, pw * (0.34 + r() * 0.1)]);
            px += pw * (1.3 + r() * 0.3);
          }
          x = px + size * (0.5 + r() * 1.2);
        } else x += size * (1 + r());
      }
      y += Math.max(step0 * 0.5, size * (0.95 + r() * 0.25));
    }
  }
  P.carve(D, (c) => {
    c.beginPath();
    for (const [x, y, rx, ry] of puffs) {
      c.moveTo(x - rx, y);
      c.bezierCurveTo(x - rx, y - ry * 1.3, x + rx * 0.9, y - ry * 1.4, x + rx, y);
      c.quadraticCurveTo(x, y + ry * 0.35, x - rx, y);
    }
    c.fill();
  });

  // the mountain in sienna; a paper line keeps it off the sky
  P.ink(Y, (c) => fillPts(c, F.poly));
  P.carve(D, (c) => {
    c.lineWidth = sw * 0.9;
    c.lineJoin = 'round';
    strokePts(c, F.outline);
  });

  // gullies follow the mountain's lines down from the rim
  const gully = (s, t0, t1, n = 10, wob = r() * 6) => {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = lerp(t0, t1, i / n);
      pts.push(F.at(s + 0.005 * Math.sin(t * 25 + wob), t));
    }
    return pts;
  };
  // the summit: dark, its lower edge running down the gullies in tongues
  const N = 60;
  const capT = [];
  for (let i = 0; i <= N; i++) {
    const s = -1 + (2 * i) / N;
    capT.push(0.16 + 0.04 * Math.sin(s * 7 + 1) + 0.025 * Math.sin(s * 19) + (r() < 0.3 ? 0.07 * r() : 0.015 * r()));
  }
  const cap = [];
  for (let i = 0; i <= N; i++) cap.push(F.at(-1 + (2 * i) / N, -0.03));
  for (let t = 0; t <= capT[N]; t += 0.01) cap.push(F.at(1, t));
  for (let i = N; i >= 0; i--) cap.push(F.at(-1 + (2 * i) / N, capT[i]));
  for (let t = capT[0]; t >= 0; t -= 0.01) cap.push(F.at(-1, t));
  knock(P, D, Y, (c) => fillPts(c, cap));
  const tongues = [];
  for (let i = 0; i < 110; i++) {
    const s = -1 + 2 * r();
    const t0 = 0.12 + r() * 0.08;
    tongues.push([gully(s, t0, t0 + 0.05 + 0.25 * r() ** 2), sw * (0.6 + r() * 1.5)]);
  }
  knock(P, D, Y, (c) => tapers(c, tongues));
  // light on the lower slopes: long fine cuts down the gullies, widening toward the forest
  const light = [];
  for (let i = 0; i < 120; i++) {
    const s = (-1 + 2 * ((i + r()) / 120)) * 0.99;
    const t0 = 0.36 + r() * 0.34;
    light.push([gully(s, t0, 1.08, 14), sw * (0.5 + r() * 0.9) * (0.6 + t0)]);
  }
  P.carve(Y, (c) => {
    c.save();
    // the cuts are pointed at the top and run out under the forest
    c.beginPath();
    c.rect(-20, -20, W + 40, H + 40);
    c.clip();
    tapers(c, light, { blunt: true });
    c.restore();
  });
  // snow lying in the gullies under the rim
  const snow = [];
  for (let i = 0; i < 34; i++) {
    const s = (-1 + 2 * ((i + 0.2 + r() * 0.6) / 34)) * 0.96;
    const t0 = 0.004 + r() * 0.02;
    const t1 = t0 + 0.035 + r() * 0.1 + (r() < 0.25 ? 0.08 * r() : 0);
    const wob = r() * 6;
    snow.push([gully(s, t0, t1, 8, wob), sw * (0.8 + r() * 1.3)]);
    if (r() < 0.4) {
      const tm = lerp(t0, t1, 0.4);
      const fork = s + (r() < 0.5 ? -1 : 1) * 0.02;
      snow.push([[F.at(s, tm), F.at(lerp(s, fork, 0.5), (tm + t1) / 2), F.at(fork, t1 + 0.02)], sw * (0.6 + r() * 0.6)]);
    }
  }
  for (const b of [D, Y]) P.carve(b, (c) => tapers(c, snow));

  // the forest at the foot: a band of conifers, their crowns catching the morning light
  const trees = [];
  for (let x = -20; x < W + 20; x += H * (0.007 + r() * 0.008)) {
    const h = H * (0.008 + r() * 0.016 + (r() < 0.1 ? 0.012 : 0));
    trees.push([x, fTop(x) + H * 0.004, h, h * (0.35 + r() * 0.15)]);
  }
  const forest = (c, g = 0) => {
    c.beginPath();
    const band = [];
    for (let x = -20; x <= W + 20; x += 8) band.push([x, fTop(x) - g]);
    band.push([W + 20, H + 20], [-20, H + 20]);
    polygon(c, band);
    for (const [x, y, h, w] of trees) {
      c.moveTo(x - w - g, y);
      c.lineTo(x, y - h - g * 1.5);
      c.lineTo(x + w + g, y);
      c.closePath();
    }
    c.fill();
  };
  P.carve(D, (c) => forest(c, sw * 1.1));
  knock(P, D, Y, (c) => forest(c));
  // row behind row of crowns, cut as fine saw-toothed lines
  P.carve(D, (c) => {
    c.lineJoin = 'miter';
    for (let k = 0, y = H * 0.012; y < H; k++) {
      const d = clamp(y / (H * 0.4));
      c.lineWidth = Math.max(0.6, sw * (0.18 + d * 0.15));
      c.beginPath();
      // the row runs in clumps of crowns, broken where the clumps part
      const ph = r() * TAU;
      const wv = H * (0.004 + d * 0.006);
      const yy = (x) => fTop(x) + y + Math.sin(x * 0.006 + ph) * wv;
      let x = -20 - r() * 20;
      let run = 0;
      while (x < W + 20) {
        const tw = H * (0.005 + d * 0.007) * (0.7 + r() * 0.7);
        if (run <= 0) {
          x += tw * (0.5 + r() * 2.5);
          c.moveTo(x, yy(x));
          run = 4 + Math.floor(r() * 12);
        }
        const th = tw * (1.1 + r() * 0.9);
        c.lineTo(x + tw * 0.5, yy(x) - th);
        c.lineTo(x + tw, yy(x + tw));
        x += tw;
        run--;
      }
      c.stroke();
      y += H * (0.016 + d * 0.02) * (0.85 + r() * 0.3);
    }
  });
  const lit = [];
  for (const [x, y, h, w] of trees) if (r() < 0.35) lit.push([x - w * 0.1, y - h * 0.15, x + w * 0.1, y - h * 0.7, w * 0.22]);
  P.ink(Y, (c) => gouges(c, lit));
}

// ---- Rainstorm Beneath the Summit, c. 1830-32 --------------------------------------------

// A heap of cumulus: round lobes cut to paper, each outlined across its top, laid from the
// back (highest) to the front so the near lobes hide the far ones' outlines; the heap's
// shaded base is hatched.
function cumulus(P, D, lobes, edge, r) {
  const order = lobes.slice().sort((a, b) => a[1] - b[1]);
  for (const [x, y, rad, a0, a1] of order) {
    P.carve(D, (c) => {
      c.beginPath();
      c.arc(x, y, rad, 0, TAU);
      c.fill();
    });
    P.ink(D, (c) => {
      c.lineWidth = edge;
      c.lineCap = 'round';
      c.beginPath();
      c.arc(x, y, rad - edge / 2, a0, a1);
      c.stroke();
    });
  }
  // hatching under the lobes, thickest at the base
  const yb = Math.max(...lobes.map(([, y, rad]) => y + rad * 0.6));
  const hatch = [];
  for (const [x, y, rad] of lobes) {
    for (let k = 0; k < 4; k++) {
      const yy = y + rad * (0.35 + k * 0.17);
      const half = Math.sqrt(Math.max(0, rad * rad - (yy - y) ** 2)) * 0.8;
      if (half < 3) continue;
      const w = edge * (0.25 + 0.7 * clamp(1 - (yb - yy) / (rad * 3)));
      hatch.push([x - half + r() * half * 0.3, yy, x + half - r() * half * 0.3, yy, w]);
    }
  }
  P.ink(D, (c) => gouges(c, hatch));
}

// The lobes of a heap: a broad base row, rows above it narrowing into a crown.
function heap(r, x0, x1, yBase, hMax, size) {
  const lobes = [];
  const cx = (x0 + x1) / 2;
  for (let row = 0, y = yBase; y > yBase - hMax; row++) {
    const k = (yBase - y) / hMax;
    const half = ((x1 - x0) / 2) * (1 - k ** 1.6 * 0.85);
    const shift = Math.sin(row * 1.7) * size * 0.4;
    for (let x = cx - half + shift + r() * size * 0.5; x < cx + half + shift; ) {
      const rad = size * (0.7 + r() * 0.55) * (1 - 0.35 * k);
      lobes.push([x, y - r() * rad * 0.3, rad, Math.PI * (0.95 + r() * 0.15), Math.PI * (1.85 + r() * 0.2)]);
      x += rad * (1.25 + r() * 0.5);
    }
    y -= size * (0.6 + r() * 0.25);
  }
  return lobes;
}

function rainstorm(P, W, H, { horizon = 0.62 } = {}) {
  const D = 'indigo';
  const Y = 'umber';
  const r = rng(1832);
  const hz = H * horizon;
  const sw = Math.max(1.5, H * 0.0045);
  const top = H * 0.115;
  const F = fujiShape(W, H, { x: 0.61 * W, top, base: hz + H * 0.06, plateau: W * 0.024, spanL: W * 0.86, spanR: W * 0.52, p: 1.8 });
  const inSky = (x, y) => y < F.ridge(x) - H * 0.008;
  // the storm's upper edge: a billowing line across the lower slopes
  const yS = (x) => hz - H * (0.19 + 0.025 * Math.sin(x * 0.006 + 2) + 0.012 * Math.sin(x * 0.021)) + H * 0.04 * (1 - x / W);

  // the sky: a band of blue at the top, a pale sky below it
  P.ink(D, (c) => c.fillRect(0, 0, W, H));
  P.carve(D, (c) => fillPts(c, F.poly));
  P.carve(D, (c) =>
    bokashi(c, r, 0, W, H * 0.045, hz, H * 0.0085, W * 0.14, (x, y) => {
      const t = clamp((y - H * 0.05) / (H * 0.2));
      return 0.04 + 1.45 * t ** 1.4;
    }, inSky),
  );

  // cumulus piled up behind the left slope, and a smaller heap beyond the right one
  const edge = Math.max(1.2, H * 0.0032);
  cumulus(P, D, heap(r, -0.06 * W, 0.36 * W, hz - H * 0.07, H * 0.3, H * 0.062), edge, r);
  cumulus(P, D, heap(r, 0.3 * W, 0.46 * W, hz - H * 0.17, H * 0.1, H * 0.04), edge, r);
  cumulus(P, D, heap(r, 0.88 * W, 1.08 * W, hz - H * 0.12, H * 0.13, H * 0.045), edge, r);

  // the mountain; a paper line keeps it off the sky
  P.ink(Y, (c) => fillPts(c, F.poly));
  P.carve(D, (c) => {
    c.lineWidth = sw * 0.9;
    c.lineJoin = 'round';
    strokePts(c, F.outline);
  });
  const gully = (s, t0, t1, n = 10, wob = r() * 6) => {
    const pts = [];
    for (let i = 0; i <= n; i++) pts.push(F.at(s + 0.005 * Math.sin(lerp(t0, t1, i / n) * 25 + wob), lerp(t0, t1, i / n)));
    return pts;
  };
  // the summit: dark, snow in its gullies; its shadow runs down in long tongues
  const N = 60;
  const cap = [];
  const capT = [];
  for (let i = 0; i <= N; i++) capT.push(0.09 + 0.03 * Math.sin(i * 0.7) + 0.04 * r() ** 2);
  for (let i = 0; i <= N; i++) cap.push(F.at(-1 + (2 * i) / N, -0.03));
  for (let t = 0; t <= capT[N]; t += 0.01) cap.push(F.at(1, t));
  for (let i = N; i >= 0; i--) cap.push(F.at(-1 + (2 * i) / N, capT[i]));
  for (let t = capT[0]; t >= 0; t -= 0.01) cap.push(F.at(-1, t));
  knock(P, D, Y, (c) => fillPts(c, cap));
  const streaks = [];
  for (let i = 0; i < 70; i++) {
    const s = -1 + 2 * r();
    const t0 = 0.07 + r() * 0.05;
    streaks.push([gully(s, t0, t0 + 0.05 + 0.25 * r() ** 2), sw * (0.5 + r() * 1.1)]);
  }
  // and fine gullies the whole way down, darker toward the storm
  for (let i = 0; i < 36; i++) {
    const s = (-1 + 2 * ((i + r()) / 36)) * 0.97;
    const t0 = 0.18 + r() * 0.3;
    streaks.push([gully(s, t0, t0 + 0.1 + r() * 0.25), sw * (0.3 + r() * 0.35)]);
  }
  knock(P, D, Y, (c) => tapers(c, streaks));
  const snow = [];
  for (let i = 0; i < 30; i++) {
    const s = (-1 + 2 * ((i + 0.2 + r() * 0.6) / 30)) * 0.95;
    const t0 = 0.004 + r() * 0.02;
    snow.push([gully(s, t0, t0 + 0.03 + r() * 0.07 + (r() < 0.25 ? 0.06 * r() : 0), 8), sw * (0.8 + r() * 1.2)]);
  }
  for (const b of [D, Y]) P.carve(b, (c) => tapers(c, snow));

  // the storm: dark over the lower slopes, rising into the gullies in billows
  const storm = [];
  for (let x = -20; x <= W + 20; x += 6) storm.push([x, Math.max(yS(x), F.ridge(x))]);
  const billows = [];
  for (let x = -20; x < W + 20; x += H * (0.012 + r() * 0.02)) {
    const y = yS(x);
    if (y > F.ridge(x) + H * 0.02) billows.push([x, y + H * 0.004, H * (0.008 + r() * 0.014)]);
  }
  const darkness = (c) => {
    fillPts(c, [...storm, [W + 20, H + 20], [-20, H + 20]]);
    c.beginPath();
    for (const [x, y, rad] of billows) {
      c.moveTo(x + rad, y);
      c.arc(x, y, rad, 0, TAU);
    }
    c.fill();
  };
  knock(P, D, Y, darkness);
  const rising = [];
  for (let i = 0; i < 60; i++) {
    const s = (-1 + 2 * r()) * 0.9;
    const tb = clamp((yS(F.at(s, 0.6)[0]) - top) / (hz + H * 0.06 - top));
    rising.push([gully(s, tb - 0.04 - 0.16 * r() ** 1.5, tb + 0.03), sw * (0.6 + r() * 1.4)]);
  }
  knock(P, D, Y, (c) => tapers(c, rising));
  // rain: fine slanting cuts through the dark, and a few lines of drifting cloud
  const rain = [];
  for (let x = -H * 0.2; x < W; x += H * (0.006 + r() * 0.01)) {
    for (let y = yS(x) + H * (0.02 + r() * 0.03); y < H; ) {
      const l = H * (0.02 + r() * 0.05);
      rain.push([x + y * 0.18, y, x + (y + l) * 0.18, y + l, Math.max(0.5, sw * (0.12 + r() * 0.12))]);
      y += l + H * (0.02 + r() * 0.08);
    }
  }
  P.carve(D, (c) => gouges(c, rain));

  // the lightning: a jagged bolt down the lower right flank, a paper flash round it
  const by = Math.min(yS(0.7 * W) + H * 0.02, hz - H * 0.17);
  const bh = hz - by - H * 0.005;
  const bx = 0.68 * W;
  const B = (pts) => pts.map(([u, v]) => [bx + u * bh, by + v * bh]);
  const bolt = B([[0, 0], [0.3, 0.14], [0.12, 0.2], [0.5, 0.38], [0.3, 0.44], [0.7, 0.64], [0.52, 0.7], [0.82, 0.87], [0.74, 0.9], [0.95, 1.0]]);
  const branch = B([[0.5, 0.38], [0.76, 0.4], [0.7, 0.46], [0.98, 0.55]]);
  const forks = B([[0.7, 0.64], [0.56, 0.8], [0.62, 0.82], [0.5, 0.95]]);
  const bw = Math.max(4, H * 0.011);
  const zig = (c, w) => {
    c.lineJoin = 'miter';
    c.miterLimit = 10;
    c.lineCap = 'butt';
    c.lineWidth = w;
    strokePts(c, bolt);
    c.lineWidth = w * 0.5;
    strokePts(c, branch);
    strokePts(c, forks);
  };
  P.carve(D, (c) => zig(c, bw + sw * 3.2));
  P.ink(Y, (c) => zig(c, bw));
  // the flash: short rays cut round the bolt
  const flash = [];
  for (let i = 0; i < 60; i++) {
    const [px, py] = bolt[1 + Math.floor(r() * (bolt.length - 2))];
    const a = r() * TAU;
    const d0 = bw * (1.8 + r() * 2);
    const d1 = d0 + H * (0.012 + r() * 0.03);
    flash.push([px + Math.cos(a) * d0, py + Math.sin(a) * d0, px + Math.cos(a) * d1, py + Math.sin(a) * d1, Math.max(0.6, sw * 0.25)]);
  }
  P.carve(D, (c) => gouges(c, flash));
}

// ---- Kirifuri Waterfall at Kurokami Mountain, c. 1832 -----------------------------------

// Pilgrims in sedge hats, facing right (toward the fall); dark parts, then light parts.
const legs = (st) => [
  { line: [[-0.03, -0.45], [-0.06 - st * 0.03, -0.22], [-0.1 - st * 0.06, 0]], w: 0.075 },
  { line: [[0.03, -0.45], [0.06 + st * 0.03, -0.22], [0.08 + st * 0.06, 0]], w: 0.075 },
];
const PILGRIMS = [
  // pointing up at the fall, hat tipped back
  [
    [
      ...legs(0.6),
      { poly: [[-0.13, -0.3], [-0.12, -0.64], [-0.03, -0.75], [0.08, -0.74], [0.13, -0.6], [0.14, -0.32], [0.02, -0.27]] },
      { disc: [0.04, -0.82, 0.07] },
      { line: [[0.06, -0.68], [0.19, -0.8], [0.3, -0.98]], w: 0.05 },
    ],
    [{ poly: [[-0.15, -0.86], [0.02, -1.0], [0.21, -0.9], [0.04, -0.85]] }, { poly: [[-0.2, -0.7], [-0.1, -0.72], [-0.09, -0.5], [-0.19, -0.48]] }],
  ],
  // leaning on a staff, looking up
  [
    [
      ...legs(0.2),
      { poly: [[-0.14, -0.28], [-0.12, -0.66], [0.0, -0.76], [0.1, -0.72], [0.14, -0.3]] },
      { disc: [0.02, -0.83, 0.07] },
      { line: [[0.05, -0.62], [0.17, -0.52]], w: 0.05 },
      { line: [[0.2, -0.86], [0.2, 0]], w: 0.03 },
    ],
    [{ poly: [[-0.2, -0.85], [0.0, -0.98], [0.21, -0.88], [0.01, -0.84]] }],
  ],
  // a boy with a pack on his back
  [
    [
      ...legs(0.4),
      { poly: [[-0.12, -0.3], [-0.1, -0.62], [0.06, -0.66], [0.12, -0.3]] },
      { disc: [0.03, -0.74, 0.075] },
    ],
    [{ poly: [[-0.24, -0.72], [-0.07, -0.74], [-0.06, -0.4], [-0.23, -0.38]] }, { poly: [[-0.13, -0.78], [0.03, -0.88], [0.18, -0.79], [0.03, -0.76]] }],
  ],
];

function kirifuri(P, W, H, { horizon = 0.62 } = {}) {
  const D = 'prussian';
  const Y = 'buff';
  const r = rng(1833);
  const hz = H * horizon;
  const sw = Math.max(1.5, H * 0.0045);
  const edge = Math.max(1.1, H * 0.0024);
  const halo = Math.max(1.5, H * 0.0035);
  const at = (pts) => pts.map(([u, v]) => [u * W, v * H]);
  const yBase = hz - H * 0.02; // where the fingers of the fall end
  const xs = 0.48 * W; // the lip
  const q = rng(25);
  // a rock mass: a big outline with contours, and a few bulges cut on it
  const mass = (outline, dark, bulges = [], lines = 5) => {
    const o = smooth(at(outline), 3, 3, q);
    rock(P, D, Y, o, q, { edge, dark, dots: 22, lines });
    for (const [u, v, ru, rv, dk, tilt = 0] of bulges) rock(P, D, Y, blob(q, u * W, v * H, ru * W, rv * H, 16, 1.8, tilt), q, { edge, dark: dk, dots: 20, lines: 4, lobe: o });
  };

  // the sky over the rocks
  P.ink(D, (c) => c.fillRect(0, 0, W, H));
  P.carve(D, (c) => bokashi(c, r, 0, W, H * 0.03, H * 0.26, H * 0.0085, W * 0.12, (x, y) => 0.05 + 0.85 * clamp((y - H * 0.04) / (H * 0.18)) ** 1.2));

  // the wall the fall comes over, with trees along its top
  mass([[0.3, 0.5], [0.31, 0.19], [0.36, 0.14], [0.42, 0.118], [0.46, 0.108], [0.51, 0.106], [0.56, 0.118], [0.61, 0.14], [0.66, 0.19], [0.67, 0.5]], 0.25, [
    [0.37, 0.2, 0.05, 0.07, 0.3],
    [0.6, 0.19, 0.05, 0.065, 0.3],
  ]);
  pine(P, D, [D, Y], 0.4 * W, H * 0.13, H * 0.08, 0.3, 7, halo);
  pine(P, D, [D, Y], 0.575 * W, H * 0.125, H * 0.07, -0.35, 8, halo);

  // the rock face the water spreads over: bosses in shadow between the fingers
  mass([[0.27, 0.8], [0.3, 0.32], [0.36, 0.25], [0.43, 0.21], [0.53, 0.21], [0.6, 0.25], [0.66, 0.32], [0.69, 0.8]], 0.6, [
    [0.42, 0.36, 0.035, 0.07, 0.6],
    [0.535, 0.37, 0.035, 0.07, 0.6],
    [0.37, 0.47, 0.04, 0.08, 0.6],
    [0.48, 0.48, 0.035, 0.08, 0.6],
    [0.59, 0.47, 0.04, 0.08, 0.6],
  ], 3);

  // the fall: a stream over the lip spreads into a sheet, and the sheet parts into fingers
  // that run down over the bosses like the roots of a tree
  const trunk = bez([xs, H * 0.1], [xs, H * 0.14], [xs + 0.004 * W, H * 0.17], [xs + 0.002 * W, H * 0.2], 10);
  const trunkW = (t) => W * (0.03 + 0.008 * t);
  const palmY = H * 0.29;
  const palm = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    palm.push([xs - W * (0.036 + 0.05 * t ** 1.4), lerp(H * 0.19, palmY, t)]);
  }
  for (let i = 12; i >= 0; i--) {
    const t = i / 12;
    palm.push([xs + W * (0.038 + 0.05 * t ** 1.4), lerp(H * 0.19, palmY, t)]);
  }
  const fingers = [];
  const n = 11;
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1) - 0.5;
    const x0 = xs + f * W * 0.16;
    const y0 = palmY - H * 0.03;
    const x3 = xs + f * W * (0.38 + r() * 0.05) + (r() - 0.5) * W * 0.015;
    const y3 = yBase + H * (r() - 0.3) * 0.03 - Math.abs(f) * H * 0.04;
    const pts = bez([x0, y0], [x0 + f * W * 0.12, y0 + H * 0.05], [x3 - f * W * 0.01, y3 - H * 0.2], [x3, y3], 20);
    const w0 = W * (0.0085 + (0.5 - Math.abs(f)) * 0.005) * (0.85 + r() * 0.3);
    fingers.push([pts, w0]);
    if (r() < 0.5) {
      // a side stream breaking away round a boss
      const k = 7 + Math.floor(r() * 5);
      const [bx, by] = pts[k];
      const out = (f === 0 ? (r() < 0.5 ? -1 : 1) : Math.sign(f)) * W * (0.02 + r() * 0.025);
      const ey = Math.min(yBase, by + H * (0.1 + r() * 0.1));
      fingers.push([bez([bx, by], [bx + out * 0.4, by + H * 0.025], [bx + out, ey - H * 0.06], [bx + out * 1.05, ey], 12), w0 * 0.65]);
    }
  }
  const fingerOutline = ([pts, w0]) => ribbon(pts, (t) => w0 * (1.25 - 0.45 * Math.min(1, t * 2.5) + 0.15 * Math.sin(Math.PI * t)) * (t > 0.9 ? Math.sqrt(Math.max(0.15, (1 - t) / 0.1)) : 1));
  const shapes = [ribbon(trunk, trunkW), palm, ...fingers.map(fingerOutline)];
  for (const b of [D, Y]) {
    P.carve(b, (c) => {
      // a paper edge round the water
      c.lineJoin = 'round';
      c.lineWidth = halo * 2.2;
      for (const o of shapes) {
        polygon(c, o);
        c.stroke();
      }
    });
  }
  knock(P, D, Y, (c) => {
    c.beginPath();
    for (const o of shapes) {
      o.forEach(([x, y], j) => (j ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.closePath();
    }
    c.fill('nonzero');
  });
  // the water's strands: long fine cuts down the stream, the sheet and every finger
  const along = (pts, o, w0, t0, t1) => {
    const out = [];
    const a = Math.floor(t0 * (pts.length - 1));
    const b = Math.ceil(t1 * (pts.length - 1));
    for (let j = a; j <= b; j++) {
      const p0 = pts[Math.max(0, j - 1)];
      const p1 = pts[Math.min(pts.length - 1, j + 1)];
      const dx = p1[0] - p0[0];
      const dy = p1[1] - p0[1];
      const len = Math.hypot(dx, dy) || 1;
      out.push([pts[j][0] - (dy / len) * o * w0, pts[j][1] + (dx / len) * o * w0]);
    }
    return out;
  };
  const strands = [];
  for (let k = 0; k < 15; k++) {
    const f = (k + 0.5) / 15 - 0.5;
    const pts = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const y = lerp(H * 0.1, palmY + H * 0.01, t);
      const spread = y < H * 0.19 ? W * 0.064 : W * (0.074 + 0.1 * ((y - H * 0.19) / (palmY - H * 0.19)) ** 1.4);
      pts.push([xs + f * spread * 0.95, y]);
    }
    strands.push([pts, sw * (0.3 + r() * 0.3)]);
  }
  for (const [pts, w0] of fingers) {
    const m = Math.max(2, Math.round(w0 / (sw * 1.9)));
    for (let k = 0; k < m; k++) {
      const o = -0.65 + (1.3 * (k + 0.5)) / m + (r() - 0.5) * 0.12;
      const t0 = r() * 0.2;
      strands.push([along(pts, o, w0, t0, Math.min(1, t0 + 0.45 + r() * 0.6)), sw * (0.3 + r() * 0.3)]);
    }
  }
  P.carve(D, (c) => tapers(c, strands));

  // the cliffs on either side, in front of the fall's outer fingers: heaped bosses, the
  // ones beside the water standing tall
  mass([[-0.02, 1.0], [-0.02, 0.27], [0.05, 0.23], [0.11, 0.215], [0.17, 0.17], [0.22, 0.16], [0.27, 0.185], [0.31, 0.24], [0.345, 0.33], [0.36, 0.45], [0.35, 0.6], [0.34, 1.0]], 0.5, [
    [0.2, 0.215, 0.06, 0.06, 0.25, -0.15],
    [0.07, 0.28, 0.065, 0.07, 0.3, 0.2],
    [0.29, 0.29, 0.035, 0.1, 0.45, -0.25],
    [0.18, 0.33, 0.05, 0.08, 0.35, 0.3],
    [0.1, 0.4, 0.045, 0.09, 0.35, -0.2],
    [0.33, 0.42, 0.03, 0.11, 0.55, -0.1],
    [0.25, 0.44, 0.045, 0.1, 0.45, 0.15],
    [0.03, 0.5, 0.05, 0.09, 0.3, 0.3],
    [0.16, 0.53, 0.06, 0.08, 0.35, -0.3],
    [0.3, 0.6, 0.05, 0.1, 0.5, 0.1],
    [0.08, 0.66, 0.07, 0.08, 0.3, 0],
    [0.22, 0.68, 0.06, 0.09, 0.4, 0.2],
  ], 3);
  mass([[0.63, 1.0], [0.615, 0.5], [0.62, 0.33], [0.64, 0.21], [0.67, 0.155], [0.72, 0.14], [0.78, 0.165], [0.84, 0.205], [0.9, 0.235], [0.96, 0.225], [1.02, 0.25], [1.02, 1.0]], 0.5, [
    [0.72, 0.195, 0.055, 0.055, 0.25, 0.15],
    [0.84, 0.25, 0.06, 0.06, 0.3, -0.2],
    [0.96, 0.28, 0.05, 0.065, 0.3, 0.25],
    [0.65, 0.29, 0.03, 0.1, 0.5, 0.2],
    [0.75, 0.31, 0.05, 0.08, 0.35, -0.3],
    [0.89, 0.37, 0.055, 0.08, 0.3, 0.2],
    [0.64, 0.45, 0.03, 0.11, 0.55, 0.1],
    [0.72, 0.45, 0.045, 0.1, 0.45, -0.15],
    [0.82, 0.47, 0.05, 0.09, 0.35, 0.25],
    [0.96, 0.46, 0.05, 0.09, 0.3, -0.2],
    [0.68, 0.6, 0.05, 0.1, 0.5, 0],
    [0.8, 0.63, 0.06, 0.08, 0.35, 0.2],
    [0.93, 0.62, 0.06, 0.09, 0.3, -0.1],
  ], 3);
  pine(P, D, [D, Y], 0.22 * W, H * 0.17, H * 0.12, 0.38, 3, halo);
  pine(P, D, [D, Y], 0.115 * W, H * 0.22, H * 0.08, -0.25, 4, halo);
  pine(P, D, [D, Y], 0.715 * W, H * 0.15, H * 0.13, -0.42, 5, halo);
  pine(P, D, [D, Y], 0.885 * W, H * 0.22, H * 0.085, 0.3, 6, halo);

  // a shelf of rock where the fingers end, and the spray over it
  const shelf = [];
  for (let i = 0; i <= 14; i++) {
    const u = lerp(0.33, 0.645, i / 14);
    shelf.push([u, horizon - 0.02 + 0.012 * Math.sin(i * 1.9) + (i % 3 === 0 ? -0.012 : 0)]);
  }
  mass([[0.33, horizon + 0.2], ...shelf, [0.645, horizon + 0.2]], 0.4, [
    [0.4, horizon + 0.01, 0.035, 0.03, 0.45, 0.1],
    [0.48, horizon + 0.005, 0.04, 0.03, 0.45, -0.1],
    [0.56, horizon + 0.012, 0.035, 0.03, 0.45, 0.15],
  ], 2);
  const mist = [];
  for (let y = yBase - H * 0.035; y < yBase + H * 0.005; y += H * 0.0065) {
    let x = 0.34 * W - r() * 40;
    while (x < 0.63 * W) {
      const l = W * (0.008 + r() * 0.025);
      if (r() < 0.4) mist.push([x, y, x + l, y + (r() - 0.5) * 2, H * 0.0045 * (0.4 + r() * 0.8)]);
      x += l + W * 0.008 * (0.5 + r());
    }
  }
  for (const b of [D, Y]) P.carve(b, (c) => gouges(c, mist));

  // the pilgrims on a ledge below the left cliff, looking up at the fall
  const yp = hz - H * 0.035;
  mass([[0.1, horizon + 0.15], [0.11, horizon - 0.025], [0.14, horizon - 0.036], [0.2, horizon - 0.036], [0.26, horizon - 0.031], [0.295, horizon - 0.012], [0.31, horizon + 0.15]], 0.3, [[0.27, horizon + 0.01, 0.03, 0.035, 0.4, 0.2]], 2);
  const ps = H * 0.07;
  people(P, D, Y, [
    [...PILGRIMS[1], 0.175 * W, yp + 2, ps, 1],
    [...PILGRIMS[0], 0.2 * W, yp + 2, ps * 1.02, 1],
    [...PILGRIMS[2], 0.23 * W, yp + 3, ps * 0.86, 1],
  ], halo, [D, Y]);
}

// ---- The Amida Falls in the Far Reaches of the Kisokaidō Road, c. 1834 ------------------

// Picnickers facing left (toward the fall; flip them): two seated men, a boy with a box.
const SEATED = [
  [
    { poly: [[-0.2, 0], [0.28, 0], [0.28, -0.07], [0.12, -0.13], [0.1, -0.4], [0.0, -0.46], [-0.1, -0.42], [-0.17, -0.2]] },
    { disc: [0.05, -0.54, 0.075] },
    { line: [[0.06, -0.37], [0.17, -0.38], [0.24, -0.48]], w: 0.05 },
  ],
  [{ poly: [[0.2, -0.48], [0.28, -0.49], [0.27, -0.43], [0.21, -0.43]] }, { poly: [[-0.22, 0.01], [0.32, 0.01], [0.3, -0.03], [-0.2, -0.03]] }],
];
const SEATED2 = [
  [
    { poly: [[-0.18, 0], [0.3, 0], [0.3, -0.07], [0.12, -0.12], [0.08, -0.38], [-0.03, -0.45], [-0.12, -0.38], [-0.16, -0.18]] },
    { disc: [0.02, -0.53, 0.075] },
    { line: [[0.06, -0.33], [0.2, -0.25], [0.3, -0.18]], w: 0.05 },
  ],
  [{ poly: [[-0.08, -0.59], [0.02, -0.66], [0.12, -0.58], [0.02, -0.57]] }, { poly: [[-0.2, 0.01], [0.34, 0.01], [0.32, -0.03], [-0.18, -0.03]] }],
];
const BOY = [
  [
    { line: [[-0.03, -0.45], [-0.05, -0.22], [-0.08, 0]], w: 0.075 },
    { line: [[0.03, -0.45], [0.06, -0.22], [0.08, 0]], w: 0.075 },
    { poly: [[-0.12, -0.3], [-0.1, -0.66], [0.07, -0.7], [0.12, -0.3]] },
    { disc: [0.02, -0.78, 0.075] },
    { line: [[0.05, -0.62], [0.16, -0.72], [0.12, -0.86]], w: 0.045 },
  ],
  [{ poly: [[0.0, -0.86], [0.26, -0.88], [0.26, -0.98], [0.0, -0.96]] }],
];

function amidaFalls(P, W, H, { horizon = 0.62 } = {}) {
  const D = 'indigo';
  const Y = 'moss';
  const r = rng(1834);
  const hz = H * horizon;
  const sw = Math.max(1.5, H * 0.0045);
  const edge = Math.max(1.1, H * 0.0026);
  const halo = Math.max(1.5, H * 0.0035);
  const xc = 0.5 * W;
  const yc = H * 0.215;
  const R = H * 0.09; // the pool
  const rim = R * 1.2;
  const wf = R * 1.05; // the fall
  const yLip = yc + R * 0.72;

  // the sky in the corners above the rock
  P.ink(D, (c) => c.fillRect(0, 0, W, H));
  P.carve(D, (c) => bokashi(c, r, 0, W, H * 0.02, H * 0.45, H * 0.0085, W * 0.12, (x, y) => 0.05 + 0.8 * clamp((y - H * 0.03) / (H * 0.25)) ** 1.3));

  // strata: bands that arch over the pool and slope away from it to either side; near the
  // pool they are drawn round it like a halo
  const rh = R * 2.6;
  const wrap = ([x, y]) => {
    const dx = x - xc;
    const dy = y - yc;
    const d = Math.hypot(dx, dy);
    if (d >= rh || d < 1e-6) return [x, y];
    const k = (rim + d * (1 - rim / rh)) / d;
    return [xc + dx * k, yc + dy * k];
  };
  const lines = [];
  for (let k = 0, v = 0.005; v < 1.05; k++) {
    const slope = 0.3 - Math.min(0.1, v * 0.14) + (r() - 0.5) * 0.05;
    const ph = r() * TAU;
    const amp = H * (0.003 + r() * 0.006);
    // broken strata: a kink every so often
    const kinks = [];
    for (let x = -60; x <= W + 120; x += W * (0.04 + r() * 0.06)) kinks.push([x, (r() - 0.5) * H * 0.022]);
    const kink = (x) => {
      let j = 0;
      while (j < kinks.length - 2 && kinks[j + 1][0] < x) j++;
      const [x0, y0] = kinks[j];
      const [x1, y1] = kinks[j + 1];
      return lerp(y0, y1, clamp((x - x0) / (x1 - x0)));
    };
    const pts = [];
    for (let x = -30; x <= W + 30; x += 10) {
      const dx = Math.abs(x - xc);
      const y = H * v + slope * dx * (1 - (0.22 * dx) / W) + amp * Math.sin(x * 0.012 + ph) + kink(x) * Math.min(1, dx / (R * 2));
      pts.push(wrap([x, y]));
    }
    lines.push(pts);
    v += 0.024 + r() * 0.045 + (v > horizon - 0.1 ? 0.03 : 0);
  }
  // above the first line: sky; carve the paper ridge line and trees later
  const ridge = lines[0];
  P.carve(D, (c) => fillPts(c, [...ridge, [W + 30, H + 30], [-30, H + 30]]));
  const kinds = ['earth', 'blue', 'pale', 'hatched', 'blue', 'earth', 'pale', 'blue', 'hatched', 'earth', 'blue', 'pale'];
  for (let k = 0; k < lines.length - 1; k++) {
    const a = lines[k];
    const b = lines[k + 1];
    const band = [...a, ...b.slice().reverse()];
    const kind = kinds[k % kinds.length];
    if (kind === 'pale') {
      // a pale stratum: paper, worked over in long strokes of the earth ink
      const strokes = [];
      for (let t = 0.1; t < 0.96; t += 0.11) {
        let run = [];
        let w = 0;
        for (let i = 0; i < a.length; i++) {
          const p = [lerp(a[i][0], b[i][0], t), lerp(a[i][1], b[i][1], t)];
          w = Math.max(w, Math.hypot(b[i][0] - a[i][0], b[i][1] - a[i][1]) * 0.085);
          if (r() < 0.045 && run.length > 6) {
            strokes.push([run, w]);
            run = [];
            w = 0;
          } else run.push(p);
        }
        if (run.length > 2) strokes.push([run, w]);
      }
      P.ink(Y, (c) => tapers(c, strokes));
      continue;
    }
    if (kind === 'blue') {
      P.ink(D, (c) => fillPts(c, band));
      P.carve(D, (c) => {
        // grain along the stratum
        const cuts = [];
        for (const t of [0.35, 0.65]) {
          let run = [];
          for (let i = 0; i < a.length; i++) {
            const p = [lerp(a[i][0], b[i][0], t), lerp(a[i][1], b[i][1], t)];
            if (r() < 0.12 && run.length > 3) {
              cuts.push([run, sw * 0.5]);
              run = [];
            } else run.push(p);
          }
          if (run.length > 2) cuts.push([run, sw * 0.5]);
        }
        tapers(c, cuts);
      });
    } else {
      P.ink(Y, (c) => fillPts(c, band));
      const marks = [];
      if (kind === 'hatched') {
        for (const t of [0.45, 0.68, 0.86]) {
          let run = [];
          for (let i = 0; i < a.length; i++) {
            const p = [lerp(a[i][0], b[i][0], t), lerp(a[i][1], b[i][1], t)];
            if (r() < 0.1 && run.length > 3) {
              marks.push([run, edge * (0.5 + t)]);
              run = [];
            } else run.push(p);
          }
          if (run.length > 2) marks.push([run, edge * (0.5 + t)]);
        }
      }
      // joints: short cuts across the stratum
      for (let i = 2; i < a.length - 2; i += 3 + Math.floor(r() * 5)) {
        if (r() < 0.5) continue;
        const t0 = 0.15 + r() * 0.3;
        marks.push([[[lerp(a[i][0], b[i][0], t0), lerp(a[i][1], b[i][1], t0)], [lerp(a[i + 1][0], b[i + 1][0], 0.95), lerp(a[i + 1][1], b[i + 1][1], 0.95)]], edge * 0.9]);
      }
      // the shadow under the stratum above, and moss along its lip
      const moss = [];
      for (let i = 0; i < a.length; i++) {
        if (r() < (kind === 'earth' ? 0.12 : 0.05)) {
          const [x, y] = a[i];
          for (let m = 0; m < 2 + r() * 5; m++) moss.push([x + (r() - 0.5) * 22, y + edge * (2 + r() * 4), edge * (0.7 + r() * 0.9)]);
        }
      }
      knock(P, D, Y, (c) => {
        tapers(c, marks);
        c.beginPath();
        for (const [x, y, rad] of moss) {
          c.moveTo(x + rad * 1.3, y);
          c.ellipse(x, y, rad * 1.3, rad, 0, 0, TAU);
        }
        c.fill();
      });
    }
  }
  // the lines between strata: a blue edge with a paper cut over it, heavier under a ledge
  knock(P, D, Y, (c) => {
    c.lineJoin = 'round';
    for (let k = 1; k < lines.length; k++) {
      c.lineWidth = edge * (1.4 + (k % 3) * 0.6);
      strokePts(c, lines[k]);
    }
  });
  P.carve(D, (c) => {
    c.lineJoin = 'round';
    c.lineWidth = edge * 0.8;
    for (let k = 1; k < lines.length; k++) strokePts(c, lines[k].map(([x, y]) => [x, y - edge * 1.6]));
    c.lineWidth = edge * 1.6;
    strokePts(c, ridge.map(([x, y]) => [x, y - edge]));
  });
  // small pines along the ridge and on a few ledges
  const tq = rng(9);
  const onLine = (pts, u) => pts[Math.max(0, Math.min(pts.length - 1, Math.round(((u * W + 30) / (W + 60)) * (pts.length - 1))))];
  const trees = [
    [0, 0.05, 0.06], [0, 0.085, 0.045], [0, 0.2, 0.07], [0, 0.235, 0.05], [0, 0.3, 0.04],
    [0, 0.72, 0.065], [0, 0.755, 0.045], [0, 0.86, 0.06], [0, 0.97, 0.05],
    [2, 0.1, 0.045], [3, 0.88, 0.05], [4, 0.27, 0.04],
  ];
  for (const [k, u, h] of trees) {
    const [x, y] = onLine(lines[Math.min(k, lines.length - 1)], u);
    if (y < H * 0.08 || y > hz - H * 0.06) continue;
    pine(P, D, [D, Y], x, y + 2, H * h * (0.85 + tq() * 0.3), (tq() - 0.5) * 0.7, 50 + Math.round(u * 100), halo * 0.8);
  }

  // the pool: a round basin of swirling water inside a rim of rock
  P.carve(D, (c) => {
    c.beginPath();
    c.arc(xc, yc, rim + halo, 0, TAU);
    c.fill();
  });
  P.carve(Y, (c) => {
    c.beginPath();
    c.arc(xc, yc, rim + halo, 0, TAU);
    c.fill();
  });
  P.ink(Y, (c) => {
    c.beginPath();
    c.arc(xc, yc, rim, 0, TAU);
    c.fill();
  });
  const rimMoss = [];
  for (let i = 0; i < 40; i++) {
    const a = Math.PI * (0.9 + r() * 1.2);
    const d = lerp(R, rim, 0.3 + r() * 0.5);
    rimMoss.push([xc + Math.cos(a) * d, yc + Math.sin(a) * d, edge * (0.8 + r() * 0.8)]);
  }
  knock(P, D, Y, (c) => {
    c.lineWidth = edge * 1.4;
    c.beginPath();
    c.arc(xc, yc, rim - edge * 0.7, 0, TAU);
    c.stroke();
    c.beginPath();
    c.arc(xc, yc, R, 0, TAU);
    // moss on the rim
    for (const [x, y, rad] of rimMoss) {
      c.moveTo(x + rad, y);
      c.arc(x, y, rad, 0, TAU);
    }
    c.fill();
  });
  P.carve(D, (c) => {
    // the water turning round in rings, broken into arcs, drifting toward the lip
    const arcs = [];
    for (let k = 0; k < 9; k++) {
      const rad = R * (0.12 + k * 0.1);
      for (let a = r() * 1.2; a < TAU; ) {
        const l = 0.5 + r() * 1.4;
        const pts = [];
        for (let j = 0; j <= 10; j++) {
          const t = a + (l * j) / 10;
          const rr = rad * (1 + 0.04 * Math.sin(t * 3 + k));
          pts.push([xc + Math.cos(t) * rr, yc + Math.sin(t) * rr * 0.96 + (Math.sin(t) > 0 ? Math.sin(t) * rad * 0.06 : 0)]);
        }
        arcs.push([pts, sw * (0.45 + k * 0.05)]);
        a += l + 0.15 + r() * 0.4;
      }
    }
    tapers(c, arcs);
  });

  // the fall: sheer and straight from the lip of the pool
  const fall = [[xc - wf / 2, yLip], [xc + wf / 2, yLip], [xc + wf / 2 + R * 0.05, H + 10], [xc - wf / 2 - R * 0.05, H + 10]];
  for (const b of [D, Y]) {
    P.carve(b, (c) => {
      c.lineWidth = halo * 2.4;
      strokePts(c, [fall[0], fall[3]]);
      strokePts(c, [fall[1], fall[2]]);
    });
  }
  knock(P, D, Y, (c) => fillPts(c, fall));
  P.carve(D, (c) => {
    const cuts = [];
    for (let k = 0; k < 9; k++) {
      const x = xc - wf * 0.4 + (wf * 0.8 * k) / 8 + (r() - 0.5) * wf * 0.04;
      for (let y = yLip + H * 0.005 + r() * H * 0.03; y < H; ) {
        const l = H * (0.08 + r() * 0.25);
        cuts.push([x, y, x + (x - xc) * 0.012, y + l, sw * (0.35 + r() * 0.3)]);
        y += l + H * (0.006 + r() * 0.02);
      }
    }
    gouges(c, cuts);
    // the water poured over the lip
    for (let k = 0; k < 5; k++) {
      c.lineWidth = sw * 0.45;
      c.beginPath();
      c.arc(xc, yLip - R * 0.12 * k, wf * (0.45 - k * 0.04), Math.PI * 0.15, Math.PI * 0.85);
      c.stroke();
    }
  });

  // the picnic on a ledge at the lower right
  const lx = 0.7 * W;
  const ly = hz - H * 0.055;
  // the ledge: a spur of the cliff running in from the right, its top lit, its face in shadow and split
  const at = (pts) => pts.map(([u, v]) => [lx + u * W, ly + v * H]);
  const ex = (W - lx) / W + 0.02;
  const top = at([[-0.062, 0.006], [-0.048, -0.005], [0.02, -0.008], [ex, -0.022], [ex, -0.004], [0.03, 0.009], [-0.036, 0.013]]);
  const face = at([[-0.063, 0.005], [-0.036, 0.012], [0.03, 0.008], [ex, -0.006], [ex, 0.15], [0.26, 0.135], [0.235, 0.112], [0.17, 0.118], [0.15, 0.09], [0.09, 0.096], [0.07, 0.07], [0.02, 0.077], [-0.005, 0.05], [-0.035, 0.056], [-0.045, 0.03], [-0.066, 0.032]]);
  for (const b of [D, Y]) {
    P.carve(b, (c) => {
      c.lineWidth = halo * 2.4;
      c.lineJoin = 'miter';
      for (const o of [top, face]) {
        polygon(c, o);
        c.stroke();
        c.fill();
      }
    });
  }
  knock(P, D, Y, (c) => fillPts(c, face));
  P.carve(D, (c) => {
    // the face splits into columns, with a crack or two along the bedding
    const cuts = [];
    for (let x = lx - W * 0.055; x < W; x += W * (0.005 + r() * 0.009)) {
      const u = (x - lx) / W;
      const y0 = ly + H * (0.016 - u * 0.1);
      const y1 = ly + H * (0.04 + Math.max(0, u) * 0.38 + r() * 0.03);
      cuts.push([x, y0 + r() * H * 0.01, x + (r() - 0.5) * 5, Math.min(y1, ly + H * 0.14), sw * (0.25 + r() * 0.2)]);
    }
    gouges(c, cuts);
    tapers(c, [0.035, 0.06].map((v, i) => [[lx - W * 0.04, ly + H * v], [lx + W * 0.05, ly + H * (v + 0.004)], [lx + W * (0.14 + i * 0.05), ly + H * (v + 0.02)]].map(([x, y]) => [x, y])).map((pts) => [pts, sw * 0.5]));
  });
  P.ink(Y, (c) => fillPts(c, top));
  knock(P, D, Y, (c) => {
    c.lineWidth = edge;
    c.lineJoin = 'miter';
    polygon(c, top);
    c.stroke();
  });
  const ps = H * 0.075;
  people(P, D, Y, [
    [...SEATED, lx - W * 0.015, ly + 2, ps, -1],
    [...SEATED2, lx + W * 0.012, ly + 2, ps, -1],
    [...BOY, lx + W * 0.045, ly + 2, ps * 0.9, -1],
  ], halo, [D, Y]);
  // their sake gourd and a lunch box
  knock(P, D, Y, (c) => {
    c.beginPath();
    c.arc(lx - W * 0.002, ly - ps * 0.06, ps * 0.07, 0, TAU);
    c.arc(lx - W * 0.002, ly - ps * 0.17, ps * 0.045, 0, TAU);
    c.fill();
    c.fillRect(lx + W * 0.024, ly - ps * 0.1, ps * 0.18, ps * 0.1);
  });
}

export const HOKUSAI_A = {
  'red-fuji': {
    title: 'Fine Wind, Clear Morning (Red Fuji)',
    artist: 'Katsushika Hokusai',
    year: 'c. 1830–32',
    note: 'From the series Thirty-six Views of Mount Fuji: the cone of Fuji flushed red in the early morning light of late summer, under rows of mackerel clouds.',
    after: 'print',
    inks: [
      ['prussian', '#285478'],
      ['sienna', '#AE6C2F'],
    ],
    draw: redFuji,
  },
  'thunderstorm-summit': {
    title: 'Rainstorm Beneath the Summit',
    artist: 'Katsushika Hokusai',
    year: 'c. 1830–32',
    note: 'From the series Thirty-six Views of Mount Fuji: the summit stands clear in fine weather while lightning strikes in the storm on its lower slopes.',
    after: 'print',
    inks: [
      ['indigo', '#2A4A6A'],
      ['umber', '#B4873F'],
    ],
    draw: rainstorm,
  },
  'kirifuri-falls': {
    title: 'Kirifuri Waterfall at Kurokami Mountain in Shimotsuke Province',
    artist: 'Katsushika Hokusai',
    year: 'c. 1832',
    note: 'From the series A Tour of the Waterfalls of the Provinces: the Kirifuri fall spreads over the rock in many strands, watched by pilgrims on the path below.',
    after: 'print',
    inks: [
      ['prussian', '#285C80'],
      ['buff', '#C2A462'],
    ],
    draw: kirifuri,
  },
  'amida-falls': {
    title: 'The Amida Falls in the Far Reaches of the Kisokaidō Road',
    artist: 'Katsushika Hokusai',
    year: 'c. 1834',
    note: 'From the series A Tour of the Waterfalls of the Provinces: a round pool, said to recall the halo of the Buddha Amida, spills into a sheer fall between layered rock.',
    after: 'print',
    inks: [
      ['indigo', '#2B5274'],
      ['moss', '#A9A35C'],
    ],
    draw: amidaFalls,
  },
};
