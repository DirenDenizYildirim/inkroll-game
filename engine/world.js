// The simulation: inkroll's frame loop (env.py, brief §3.7) around the ported contact model.
//
// Two rule sets share it:
//   human  (default) – ink is laid while the pointer moves and is solid at once, each short
//          segment ageing on its own; a dash can be pressed any frame, is buffered briefly
//          and forgives a few airborne frames; death respawns at the last checkpoint.
//   agent  – the benchmark's rules: one action per decision (every ACTION_REPEAT frames),
//          strokes are 8-point polylines relative to the ball, refused whole for ink or for
//          touching the ball, kept in an 8-slot ring buffer; 400 decisions, no checkpoints.
// The physics frame itself (substeps, sensors, fallers, timers) is identical in both.

import { P, FEEL, FRAME_DT, LIFETIME_FRAMES } from './params.js';
import { Colliders, bodySubstep, circleOverlapsBox } from './physics.js';

export const FALLER_PENDING = 0;
export const FALLER_ACTIVE = 1;
export const FALLER_DONE = 2;

const R = P.BALL_RADIUS;
const SUB_DT = FRAME_DT / P.SUBSTEPS;

// Wind (a game level object, DECISIONS 44).  Is wind `w` blowing at frame `frame` of the
// current life, and how long until it changes?  A steady wind always blows; a gust blows
// for `on` s of every `period` s, starting `phase` s into its cycle.
export function windState(w, frame) {
  if (!w.period) return { on: true, left: Infinity };
  const t = (((frame * FRAME_DT + w.phase) % w.period) + w.period) % w.period;
  return t < w.on ? { on: true, left: w.on - t } : { on: false, left: w.period - t };
}

// Does the segment a-b touch the box lo-hi?  (Liang-Barsky clipping.)
export function segHitsBox(ax, ay, bx, by, lo, hi) {
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dy = by - ay;
  const clip = (p, q) => {
    if (p === 0) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };
  return clip(-dx, ax - lo[0]) && clip(dx, hi[0] - ax) && clip(-dy, ay - lo[1]) && clip(dy, hi[1] - ay);
}

function segDist2(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const den = Math.max(abx * abx + aby * aby, 1e-9);
  let t = ((px - ax) * abx + (py - ay) * aby) / den;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = px - (ax + t * abx);
  const dy = py - (ay + t * aby);
  return dx * dx + dy * dy;
}

export class World {
  constructor(level, { agent = false } = {}) {
    this.level = level;
    this.agent = agent;
    this.static = [...level.segments, ...(agent ? [] : level.faces)];
    // Per-level ink rules (game levels only; benchmark levels have no params, so these
    // are the EnvParams defaults).
    const pp = level.params || {};
    this.inkMax = pp.inkMax ?? P.INK_MAX;
    this.inkRefill = pp.inkRefill ?? P.INK_REFILL_RATE;
    this.lifeFrames = pp.inkLife ? Math.ceil(pp.inkLife * P.PHYSICS_HZ - 1e-9) : LIFETIME_FRAMES;
    this.col = new Colliders(256);
    this.cp = 0;
    this.deaths = 0;
    this.strokeCounter = 0;
    this.reset(0);
  }

  // Start (or restart from checkpoint `cp`).  Everything the ball could have changed ahead
  // of the checkpoint goes back to its initial state.
  reset(cp = 0) {
    const lv = this.level;
    const c = lv.checkpoints[cp];
    this.cp = cp;
    this.ball = { x: c.x, y: c.y + R, vx: c.vx ?? P.START_VX, vy: 0 };
    this.prevBall = { x: this.ball.x, y: this.ball.y };
    this.inContact = true;
    this.sinceContact = 0;
    this.ink = this.inkMax;
    this.dashCooldown = 0;
    this.dashActive = 0;
    this.dashBuffer = 0;
    this.frame = 0;
    this.t = 0; // agent decisions
    this.segs = [];
    this.slots = new Array(P.MAX_STROKES).fill(null);
    this.writePtr = 0;
    this.pen = { down: false, tip: null, last: null, lastSeg: null, dry: false, stroke: 0, s: 0 };
    this.penQueue = [];
    this.actionQueue = [];
    if (!this.fallers || cp === 0) {
      this.fallers = lv.fallers.map((f) => ({
        trigger_x: f.trigger_x, sx: f.spawn[0], sy: f.spawn[1], prim: f.prim,
        x: f.spawn[0], y: f.spawn[1], vx: 0, vy: 0, px: f.spawn[0], py: f.spawn[1],
        state: FALLER_PENDING, contact: false,
      }));
    } else {
      // Burrs ahead of the checkpoint's line hang again.  Those dropped before it are
      // cleared: on a long slope they keep rolling, and one that came to rest on the
      // checkpoint would kill every respawn there.
      for (const f of this.fallers) {
        if (f.trigger_x > c.at) {
          Object.assign(f, { x: f.sx, y: f.sy, vx: 0, vy: 0, px: f.sx, py: f.sy, state: FALLER_PENDING });
        } else if (f.state === FALLER_ACTIVE) {
          f.state = FALLER_DONE;
        }
      }
    }
    this.blowing = [];
    // Switches and doors (DECISIONS 47) start every life as the level sets them.
    this.switchOn = (lv.switches || []).map(() => false);
    this.switchLeft = (lv.switches || []).map(() => 0);
    this.doorOpen = (lv.doors || []).map((d) => d.closes);
    this.status = 'play';
    this.cause = null;
    this.maxX = this.ball.x;
    this.events = [];
    this.inkUsed = 0;
    this.lastImpact = 0;
  }

  emit(type, data = {}) {
    this.events.push({ type, ...data });
  }

  // ---- input -------------------------------------------------------------------------

  penDown(x, y) {
    this.penQueue.push(['down', x, y]);
  }

  penMove(x, y) {
    this.penQueue.push(['move', x, y]);
  }

  penUp() {
    this.penQueue.push(['up', 0, 0]);
  }

  requestDash() {
    if (this.agent) this.actionQueue.push({ type: 'dash' });
    else this.dashBuffer = FEEL.DASH_BUFFER;
  }

  // Agent rules: a finished freehand stroke becomes one 8-point action.  As in inkroll's
  // play.py it is resampled by arc length and stored relative to the ball *now*; the
  // environment adds the ball's position at the decision it is executed on.
  submitAgentStroke(worldPts) {
    const pts = resample(worldPts, P.STROKE_POINTS);
    const half = P.STROKE_WINDOW / 2;
    const rel = pts.map(([x, y]) => [
      Math.max(-half, Math.min(half, x - this.ball.x)),
      Math.max(-half, Math.min(half, y - this.ball.y)),
    ]);
    this.actionQueue.push({ type: 'stroke', rel });
  }

  // Agent rules: true on the frames where a decision is taken.
  get atDecision() {
    return this.frame % P.ACTION_REPEAT === 0;
  }

  canDash() {
    const grounded = this.inContact || (!this.agent && this.sinceContact <= FEEL.COYOTE * P.PHYSICS_HZ);
    return this.dashCooldown <= 0 && grounded;
  }

  doDash() {
    const b = this.ball;
    // The benchmark dashes along the current motion.  Human players read "dash" as
    // "forward", and a ball rolling back off a slope it could not climb would otherwise
    // dash backwards, so in human mode it always goes toward the goal.
    const dir = this.agent ? (Math.abs(b.vx) < 1e-3 ? 1 : Math.sign(b.vx)) : 1;
    b.vx += dir * P.DASH_DV;
    this.dashCooldown = P.DASH_COOLDOWN;
    this.dashActive = P.DASH_ACTIVE;
    this.emit('dash', { dir });
  }

  // ---- ink ---------------------------------------------------------------------------

  _addSeg(ax, ay, bx, by, born, prevSeg, stroke, s) {
    const len = Math.hypot(bx - ax, by - ay);
    const seg = { ax, ay, bx, by, born, prev: prevSeg, next: null, stroke, s, len, idx: -1 };
    if (prevSeg) prevSeg.next = seg;
    this.segs.push(seg);
    return seg;
  }

  _removeSeg(seg) {
    if (seg.prev) seg.prev.next = null;
    if (seg.next) seg.next.prev = null;
    seg.dead = true;
  }

  _touchesBall(ax, ay, bx, by, margin) {
    const r = R + margin;
    return segDist2(this.ball.x, this.ball.y, ax, ay, bx, by) <= r * r;
  }

  _penEvent([kind, x, y]) {
    const pen = this.pen;
    if (kind === 'down') {
      pen.down = true;
      pen.tip = [x, y];
      pen.last = [x, y];
      pen.lastSeg = null;
      pen.stroke = ++this.strokeCounter;
      pen.s = 0;
      return;
    }
    if (kind === 'up') {
      pen.down = false;
      pen.lastSeg = null;
      return;
    }
    if (!pen.down) return;
    // lazy brush: the tip only moves once the pointer pulls its string taut
    const sd = Math.hypot(x - pen.tip[0], y - pen.tip[1]);
    if (sd <= FEEL.PEN_STRING) return;
    x -= ((x - pen.tip[0]) * FEEL.PEN_STRING) / sd;
    y -= ((y - pen.tip[1]) * FEEL.PEN_STRING) / sd;
    pen.tip = [x, y];
    const [lx, ly] = pen.last;
    const dist = Math.hypot(x - lx, y - ly);
    if (dist < FEEL.SEG_MIN) return;
    const k = Math.ceil(dist / FEEL.SEG_MAX);
    for (let i = 0; i < k; i++) {
      const ax = lx + ((x - lx) * i) / k;
      const ay = ly + ((y - ly) * i) / k;
      const bx = lx + ((x - lx) * (i + 1)) / k;
      const by = ly + ((y - ly) * (i + 1)) / k;
      this._layPiece(ax, ay, bx, by);
    }
    pen.last = [x, y];
  }

  _layPiece(ax, ay, bx, by) {
    const pen = this.pen;
    const len = Math.hypot(bx - ax, by - ay);
    if (this._touchesBall(ax, ay, bx, by, FEEL.OVERLAP_MARGIN)) {
      pen.lastSeg = null; // the stroke skips over the ball and continues past it
      this.emit('blocked', { x: bx, y: by });
      return;
    }
    if (pen.dry && this.ink >= FEEL.RESUME_INK) pen.dry = false;
    if (pen.dry || len > this.ink) {
      if (!pen.dry) this.emit('dry', { x: bx, y: by });
      pen.dry = true;
      pen.lastSeg = null;
      return;
    }
    const prev = pen.lastSeg && !pen.lastSeg.dead ? pen.lastSeg : null;
    pen.lastSeg = this._addSeg(ax, ay, bx, by, this.frame, prev, pen.stroke, pen.s);
    pen.s += len;
    this.ink -= len;
    this.inkUsed += len;
    this.emit('ink', { x: bx, y: by, s: pen.s });
  }

  // Agent rules, brief §3.7 steps 1-3: at most one of stroke / dash per decision.
  _agentDecision() {
    const a = this.actionQueue.shift();
    if (!a) return;
    if (a.type === 'dash') {
      if (this.canDash()) this.doDash();
      else this.emit('reject', { reason: 'dash' });
      return;
    }
    const pts = a.world || a.rel.map(([x, y]) => [x + this.ball.x, y + this.ball.y]);
    let cost = 0;
    for (let i = 1; i < pts.length; i++) cost += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (cost < 1e-9) return;
    if (cost > this.ink) {
      this.emit('reject', { reason: 'ink' });
      return;
    }
    for (let i = 1; i < pts.length; i++) {
      if (this._touchesBall(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], 0)) {
        this.emit('reject', { reason: 'overlap' });
        return;
      }
    }
    this.drawStrokeNow(pts);
  }

  // Place a whole polyline as one stroke (agent rules and the oracle).  Uses the ring
  // buffer: the slot being written loses whatever stroke it held.
  drawStrokeNow(pts) {
    const old = this.slots[this.writePtr];
    if (old && old.some((s) => !s.dead)) {
      for (const s of old) if (!s.dead) this._removeSeg(s);
      this.segs = this.segs.filter((s) => !s.dead);
    }
    const stroke = ++this.strokeCounter;
    const segs = [];
    let prev = null;
    let s = 0;
    let cost = 0;
    for (let i = 1; i < pts.length; i++) {
      prev = this._addSeg(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], this.frame, prev, stroke, s);
      s += prev.len;
      cost += prev.len;
      segs.push(prev);
    }
    this.slots[this.writePtr] = segs;
    this.writePtr = (this.writePtr + 1) % P.MAX_STROKES;
    this.ink -= cost;
    this.inkUsed += cost;
    this.emit('stroke', { segs });
    return segs;
  }

  // ---- one physics frame (§3.7 step 4) -----------------------------------------------

  step() {
    if (this.status !== 'play') return;
    const b = this.ball;
    this.prevBall.x = b.x;
    this.prevBall.y = b.y;
    for (const f of this.fallers) {
      f.px = f.x;
      f.py = f.y;
    }

    if (this.agent) {
      if (this.frame % P.ACTION_REPEAT === 0) this._agentDecision();
    } else {
      for (const ev of this.penQueue) this._penEvent(ev);
      this.penQueue.length = 0;
      if (this.dashBuffer > 0 && this.canDash()) {
        this.doDash();
        this.dashBuffer = 0;
      }
    }

    if (this.doorOpen.length || this.switchOn.length) this._switches();

    // colliders: level segments (+ scenery faces), closed doors, then live ink with
    // polyline adjacency.
    // A static segment may carry polyline links as [.., prev, next] (indices into the
    // static list, which are also its collider indices): authored terrain outlines use
    // the same joint rule as drawn strokes.  Benchmark segments have none.
    const col = this.col;
    col.clear();
    for (const s of this.static) col.add(s[0], s[1], s[2], s[3], s.length > 4 ? s[4] : -1, s.length > 5 ? s[5] : -1);
    const doors = this.level.doors || [];
    for (let i = 0; i < doors.length; i++) {
      if (this.doorOpen[i]) continue;
      const [x0, y0] = doors[i].lo;
      const [x1, y1] = doors[i].hi;
      const k = col.n; // a closed ring of four, linked like a terrain outline
      col.add(x0, y0, x1, y0, k + 3, k + 1);
      col.add(x1, y0, x1, y1, k, k + 2);
      col.add(x1, y1, x0, y1, k + 1, k + 3);
      col.add(x0, y1, x0, y0, k + 2, k);
    }
    const segs = this.segs;
    for (const s of segs) s.idx = col.add(s.ax, s.ay, s.bx, s.by);
    for (const s of segs) {
      if (s.prev) col.prev[s.idx] = s.prev.idx;
      if (s.next) col.next[s.idx] = s.next.idx;
    }

    // Wind: inside a blowing wind box, the ball and the burrs gain the wind's acceleration
    // on every substep, just before the substep's own integration.  It is an outside force
    // like the dash; the contact model is untouched.
    const lv = this.level;
    const winds = lv.winds || [];
    const blowing = (this.blowing ||= []);
    for (let i = 0; i < winds.length; i++) {
      const on = windState(winds[i], this.frame).on;
      if (on && blowing[i] === false) {
        const w = winds[i];
        this.emit('gust', { i, d: Math.max(0, w.lo[0] - b.x, b.x - w.hi[0]) });
      }
      blowing[i] = on;
    }
    const blow = (o) => {
      for (let i = 0; i < winds.length; i++) {
        const w = winds[i];
        if (blowing[i] && o.x >= w.lo[0] && o.x <= w.hi[0] && o.y >= w.lo[1] && o.y <= w.hi[1]) {
          o.vx += w.ax * SUB_DT;
          o.vy += w.ay * SUB_DT;
        }
      }
    };

    // a. substeps: ball, then active fallers against the same colliders, then sensors
    let dead = false;
    let won = false;
    let contact = false;
    let impact = 0;
    let inx = 0;
    let iny = 0;
    for (let k = 0; k < P.SUBSTEPS && !dead && !won; k++) {
      if (winds.length) blow(b);
      const rep = bodySubstep(b, R, col);
      contact = rep.inContact;
      if (rep.impact > impact) {
        impact = rep.impact;
        inx = rep.nx;
        iny = rep.ny;
      }
      for (const f of this.fallers) {
        if (f.state !== FALLER_ACTIVE) continue;
        if (winds.length) blow(f);
        const fr = bodySubstep(f, P.FALLER_RADIUS, col);
        if (fr.impact > 1 && !f.contact) this.emit('faller-land', { x: f.x, y: f.y, speed: fr.impact });
        f.contact = fr.inContact;
      }
      let cause = null;
      for (const h of lv.hazards) {
        if (circleOverlapsBox(b.x, b.y, R, h.lo[0], h.lo[1], h.hi[0], h.hi[1])) cause = 'hazard';
      }
      for (const f of this.fallers) {
        if (f.state === FALLER_ACTIVE && Math.hypot(f.x - b.x, f.y - b.y) < R + P.FALLER_RADIUS) cause = 'faller';
      }
      if (b.y < lv.killY) cause = 'fell';
      if (cause) {
        dead = true;
        this.cause = cause;
      } else {
        const g = lv.goal;
        won = circleOverlapsBox(b.x, b.y, R, g[0], g[1], g[2], g[3]);
      }
    }
    this.inContact = contact;
    this.sinceContact = contact ? 0 : this.sinceContact + 1;
    if (impact > 0) this.emit('impact', { speed: impact, nx: inx, ny: iny });
    this.lastImpact = impact;

    // b. faller triggers
    for (let i = 0; i < this.fallers.length; i++) {
      const f = this.fallers[i];
      if (f.state === FALLER_PENDING && f.trigger_x <= b.x) {
        f.state = FALLER_ACTIVE;
        f.x = f.sx;
        f.y = f.sy;
        f.vx = 0;
        f.vy = 0;
        this.emit('faller-drop', { i });
      } else if (f.state === FALLER_ACTIVE && f.y < lv.killY) {
        f.state = FALLER_DONE;
      }
    }

    // c. timers: ink expiry, refill, dash
    this.frame++;
    let expired = false;
    for (const s of segs) {
      if (this.frame - s.born >= this.lifeFrames) {
        this._removeSeg(s);
        expired = true;
      }
    }
    if (expired) {
      const live = segs.filter((s) => !s.dead);
      for (const s of segs) if (s.dead) this.emit('melt', { seg: s });
      this.segs = live;
    }
    this.ink = Math.min(this.inkMax, this.ink + this.inkRefill * FRAME_DT);
    this.dashCooldown = Math.max(0, this.dashCooldown - FRAME_DT);
    this.dashActive = Math.max(0, this.dashActive - FRAME_DT);
    this.dashBuffer = Math.max(0, this.dashBuffer - FRAME_DT);

    // d. progress, checkpoints, outcome
    this.maxX = Math.max(this.maxX, b.x);
    const next = lv.checkpoints[this.cp + 1];
    if (!this.agent && next && b.x >= next.at && (next.below == null || b.y <= next.below) && !dead) {
      this.cp += 1;
      this.emit('checkpoint', { i: this.cp });
    }
    if (this.agent && this.frame % P.ACTION_REPEAT === 0) this.t++;
    if (dead) {
      this.status = 'dead';
      this.deaths++;
      this.emit('death', { cause: this.cause });
    } else if (won) {
      this.status = 'won';
      this.emit('goal');
    } else if (this.agent && this.t >= P.MAX_STEPS) {
      this.status = 'timeout';
      this.emit('timeout');
    }
  }

  // Switches and doors, once a frame before the colliders are built.  A switch is on while
  // the hero, a burr or a piece of ink touches its box, and for `hold` frames after.  A door
  // is solid while closed; it opens while any of its switches is on (or, with `closes`,
  // shuts while any is on).  A door never shuts on the hero or a burr: it waits until they
  // are clear of it.
  _switches() {
    const lv = this.level;
    const b = this.ball;
    const sws = lv.switches || [];
    for (let i = 0; i < sws.length; i++) {
      const { lo, hi, hold } = sws[i];
      let pressed = circleOverlapsBox(b.x, b.y, R, lo[0], lo[1], hi[0], hi[1]);
      for (const f of this.fallers) {
        if (pressed) break;
        if (f.state === FALLER_ACTIVE) pressed = circleOverlapsBox(f.x, f.y, P.FALLER_RADIUS, lo[0], lo[1], hi[0], hi[1]);
      }
      for (const g of this.segs) {
        if (pressed) break;
        pressed = segHitsBox(g.ax, g.ay, g.bx, g.by, lo, hi);
      }
      if (pressed) this.switchLeft[i] = hold;
      else if (this.switchLeft[i] > 0) this.switchLeft[i]--;
      const on = pressed || this.switchLeft[i] > 0;
      if (on !== this.switchOn[i]) {
        this.switchOn[i] = on;
        this.emit('switch', { i, on });
      }
    }
    const doors = lv.doors || [];
    for (let i = 0; i < doors.length; i++) {
      const d = doors[i];
      const active = d.switches.some((k) => this.switchOn[k]);
      const open = d.closes ? !active : active;
      if (open === this.doorOpen[i]) continue;
      if (!open && this._inDoorway(d)) continue;
      this.doorOpen[i] = open;
      this.emit('door', { i, open });
    }
  }

  _inDoorway(d) {
    const [x0, y0] = d.lo;
    const [x1, y1] = d.hi;
    const m = 0.02;
    if (circleOverlapsBox(this.ball.x, this.ball.y, R + m, x0, y0, x1, y1)) return true;
    return this.fallers.some((f) => f.state === FALLER_ACTIVE && circleOverlapsBox(f.x, f.y, P.FALLER_RADIUS + m, x0, y0, x1, y1));
  }

  // Time on the clock, in seconds.
  get time() {
    return this.frame / P.PHYSICS_HZ;
  }
}

// Resample a polyline to n points evenly spaced by arc length (play.py resample_polyline).
export function resample(pts, n) {
  if (pts.length === 1) return Array.from({ length: n }, () => [...pts[0]]);
  const s = [0];
  for (let i = 1; i < pts.length; i++) {
    s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  const total = s[s.length - 1];
  if (total < 1e-6) return Array.from({ length: n }, () => [...pts[0]]);
  const out = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const t = (total * i) / (n - 1);
    while (j < pts.length - 2 && s[j + 1] < t) j++;
    const u = (t - s[j]) / Math.max(s[j + 1] - s[j], 1e-12);
    const w = Math.max(0, Math.min(1, u));
    out.push([pts[j][0] + (pts[j + 1][0] - pts[j][0]) * w, pts[j][1] + (pts[j + 1][1] - pts[j][1]) * w]);
  }
  return out;
}
