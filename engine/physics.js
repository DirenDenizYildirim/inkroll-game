// Contact model, a line-by-line port of inkroll's env/physics.py (brief §3.6, normative).
//
// One substep for one circular body: integrate (semi-implicit Euler, speed clamp before the
// position update), K Jacobi push-out iterations over every penetrating collider, one
// velocity response along the approach-speed-weighted normal, contact predicate, speed
// clamp.  There is no crossing rule: the per-substep displacement bound
// MAX_SPEED / (PHYSICS_HZ * SUBSTEPS) <= radius / 2 is the whole anti-tunnelling guarantee.
//
// The JAX version works on fixed-shape masked arrays; here the collider set is a packed
// list of live segments, rebuilt once per physics frame.  Level boxes (breakable blocks)
// are not ported: no inkroll primitive generates one.

import { P, DT } from './params.js';

const EPS = 1e-9;

// Packed segment colliders.  prev/next are polyline neighbours (index of the segment whose
// end is my start / whose start is my end) or -1; only drawn strokes have neighbours.
export class Colliders {
  constructor(capacity = 256) {
    this.n = 0;
    this._alloc(capacity);
  }

  _alloc(cap) {
    const old = this.cap ? this : null;
    this.cap = cap;
    const f = (a) => {
      const x = new Float64Array(cap);
      if (a) x.set(a.subarray(0, this.n));
      return x;
    };
    const i = (a) => {
      const x = new Int32Array(cap);
      if (a) x.set(a.subarray(0, this.n));
      return x;
    };
    this.ax = f(old && old.ax);
    this.ay = f(old && old.ay);
    this.bx = f(old && old.bx);
    this.by = f(old && old.by);
    this.prev = i(old && old.prev);
    this.next = i(old && old.next);
    // scratch, per query
    this.t = new Float64Array(cap);
    this.d = new Float64Array(cap);
    this.nx = new Float64Array(cap);
    this.ny = new Float64Array(cap);
    this.pen0 = new Float64Array(cap);
    this.n0x = new Float64Array(cap);
    this.n0y = new Float64Array(cap);
  }

  clear() {
    this.n = 0;
  }

  truncate(n) {
    this.n = n;
  }

  add(ax, ay, bx, by, prev = -1, next = -1) {
    if (this.n === this.cap) this._alloc(this.cap * 2);
    const k = this.n++;
    this.ax[k] = ax;
    this.ay[k] = ay;
    this.bx[k] = bx;
    this.by[k] = by;
    this.prev[k] = prev;
    this.next[k] = next;
    return k;
  }
}

// Distance from (px, py) to every collider (round caps) and the outward unit normal, into
// col.d / col.nx / col.ny.  Joint-cap contacts that duplicate the neighbouring segment of
// the same polyline get d = +inf (physics.py `joint_duplicates`, DECISIONS 100 and 109):
// drop segment i's start cap (t_i <= 0) when its predecessor's closest point is interior
// (0 < t_prev < 1), and its end cap (t_i >= 1) when the successor's is anywhere but the
// successor's own end (t_next < 1).
export function allDistances(px, py, col) {
  const { n, ax, ay, bx, by, prev, next, t, d, nx, ny } = col;
  for (let i = 0; i < n; i++) {
    const abx = bx[i] - ax[i];
    const aby = by[i] - ay[i];
    const denom = Math.max(abx * abx + aby * aby, EPS);
    t[i] = ((px - ax[i]) * abx + (py - ay[i]) * aby) / denom;
  }
  for (let i = 0; i < n; i++) {
    const ti = t[i];
    const pi = prev[i];
    const ni = next[i];
    if (
      (pi >= 0 && ti <= 0 && t[pi] > 0 && t[pi] < 1) ||
      (ni >= 0 && ti >= 1 && t[ni] < 1)
    ) {
      d[i] = Infinity;
      nx[i] = 0;
      ny[i] = 0;
      continue;
    }
    const tc = ti < 0 ? 0 : ti > 1 ? 1 : ti;
    const cx = ax[i] + tc * (bx[i] - ax[i]);
    const cy = ay[i] + tc * (by[i] - ay[i]);
    const dx = px - cx;
    const dy = py - cy;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const inv = 1 / Math.max(dist, EPS);
    d[i] = dist;
    nx[i] = dx * inv;
    ny[i] = dy * inv;
  }
}

// Sensor test: does the circle (px, py, r) overlap the box [lox, hix] x [loy, hiy]?
export function circleOverlapsBox(px, py, r, lox, loy, hix, hiy) {
  const cx = px < lox ? lox : px > hix ? hix : px;
  const cy = py < loy ? loy : py > hiy ? hiy : py;
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy < r * r;
}

function clampSpeed(b) {
  const s = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
  const k = Math.min(1, P.MAX_SPEED / Math.max(s, EPS));
  b.vx *= k;
  b.vy *= k;
}

// One substep for body `b` = {x, y, vx, vy} of radius r, in place.  Returns the contact
// report used by the game for effects: {inContact, impact, nx, ny} where `impact` is the
// normal approach speed of a (non-resting) collision this substep, else 0.
const report = { inContact: false, impact: 0, nx: 0, ny: 0 };

export function bodySubstep(b, r, col) {
  // step 1: integrate
  b.vy += P.G * DT;
  clampSpeed(b);
  b.x += b.vx * DT;
  b.y += b.vy * DT;
  return resolveAndRespond(b, r, col);
}

export function resolveAndRespond(b, r, col) {
  const n = col.n;
  const { d, nx, ny, pen0, n0x, n0y } = col;
  // step 3: K Jacobi push-out iterations over all penetrating colliders at once
  allDistances(b.x, b.y, col);
  for (let i = 0; i < n; i++) {
    const pen = r - d[i];
    pen0[i] = pen > 0 ? pen : 0;
    n0x[i] = nx[i];
    n0y[i] = ny[i];
  }
  let px = b.x;
  let py = b.y;
  let dpx = 0;
  let dpy = 0;
  for (let k = 0; k < P.K_CONTACT_ITERS; k++) {
    if (k > 0) allDistances(px, py, col);
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < n; i++) {
      const pen = r - d[i];
      if (pen > 0) {
        sx += pen * nx[i];
        sy += pen * ny[i];
      }
    }
    px += sx;
    py += sy;
    dpx += sx;
    dpy += sy;
  }

  // step 4: one velocity response along the approach-speed-weighted entry normal,
  // falling back to the correction direction when nothing is approaching
  const mag = Math.sqrt(dpx * dpx + dpy * dpy);
  const corrected = mag > 1e-6;
  let impact = 0;
  let nbx = 0;
  let nby = 0;
  if (corrected) {
    let wx = 0;
    let wy = 0;
    for (let i = 0; i < n; i++) {
      if (pen0[i] > 0) {
        const approach = Math.max(0, -(b.vx * n0x[i] + b.vy * n0y[i]));
        wx += approach * n0x[i];
        wy += approach * n0y[i];
      }
    }
    const wmag = Math.sqrt(wx * wx + wy * wy);
    if (wmag > 1e-6) {
      nbx = wx / Math.max(wmag, EPS);
      nby = wy / Math.max(wmag, EPS);
    } else {
      nbx = dpx / Math.max(mag, EPS);
      nby = dpy / Math.max(mag, EPS);
    }
    const vn = b.vx * nbx + b.vy * nby;
    const vtx = b.vx - vn * nbx;
    const vty = b.vy - vn * nby;
    let vnNew = vn;
    if (vn < 0) {
      const resting = -vn < P.REST_VEL_EPS;
      vnNew = resting ? 0 : -P.RESTITUTION * vn;
      if (!resting) impact = -vn;
    }
    const damp = Math.exp(-P.FRICTION_RATE * DT);
    b.vx = vnNew * nbx + vtx * damp;
    b.vy = vnNew * nby + vty * damp;
  }
  b.x = px;
  b.y = py;

  // step 5: contact predicate after the last correction
  allDistances(px, py, col);
  let inContact = false;
  for (let i = 0; i < n; i++) {
    if (d[i] <= r + P.CONTACT_EPS) {
      inContact = true;
      break;
    }
  }
  // step 6
  clampSpeed(b);
  report.inContact = inContact;
  report.impact = impact;
  report.nx = nbx;
  report.ny = nby;
  return report;
}
