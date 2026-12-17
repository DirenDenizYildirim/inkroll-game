// Level files: JSON in, engine level out.  The format is documented in docs/LEVELS.md.
//
// compileLevel() validates a parsed file and turns it into what the engine's World
// expects -- linked static collider segments, hazards, fallers, goal box, kill height,
// checkpoints -- plus what the game layer needs (bodies to draw, pickups, guides, par).
// Nothing here touches the contact model.

import { P } from '../engine/params.js';

export const FORMAT = 1;
export const PARAM_KEYS = ['inkMax', 'inkRefill', 'inkLife'];
// The way a thorn bed's points face: up from a pit's floor, down from a ceiling, or out of a
// wall.  Only the look depends on it; touching the box is a fall either way.
export const FACES = ['up', 'down', 'left', 'right'];

export const MAX_WIND = 30; // m/s², a little over three times gravity
const KILL_MARGIN = 5; // m below the lowest walkable point, as the benchmark's KILL_Y
const BODY_DEPTH = 3; // surface bodies reach this far below the kill height

const isNum = Number.isFinite;
const isPt = (p) => Array.isArray(p) && p.length === 2 && p.every(isNum);
const isBox = (b) => Array.isArray(b) && b.length === 4 && b.every(isNum) && b[2] > b[0] && b[3] > b[1];

// Check a parsed level file.  Returns every problem found (empty when it is fine), so the
// editor can list them all at once.
export function validateLevel(L) {
  const out = [];
  const need = (cond, msg) => {
    if (!cond) out.push(msg);
  };
  if (!L || typeof L !== 'object' || Array.isArray(L)) return ['not an object'];
  need(L.format === FORMAT, `format must be ${FORMAT}`);
  need(typeof L.id === 'string' && /^[a-z0-9][a-z0-9-]*$/.test(L.id), 'id: lower-case letters, digits and dashes');
  need(typeof L.name === 'string' && L.name.length > 0, 'name is required');
  need(isNum(L.par) && L.par > 0, 'par must be a positive number of seconds');
  need(isPt(L.start), 'start must be [x, y]');
  need(isBox(L.goal), 'goal must be [x0, y0, x1, y1] with x1 > x0 and y1 > y0');
  need(Array.isArray(L.terrain) && L.terrain.length > 0, 'terrain must be a non-empty list');
  for (const [i, t] of (L.terrain || []).entries()) {
    if (t && Array.isArray(t.surface)) {
      need(t.surface.length >= 2 && t.surface.every(isPt), `terrain[${i}].surface needs 2+ points`);
      need(t.surface.every((p, k) => k === 0 || !isPt(p) || !isPt(t.surface[k - 1]) || p[0] >= t.surface[k - 1][0]),
        `terrain[${i}].surface must run left to right`);
    } else if (t && Array.isArray(t.pts)) {
      need(t.pts.length >= 3 && t.pts.every(isPt), `terrain[${i}].pts needs 3+ points`);
    } else {
      out.push(`terrain[${i}] needs "surface" or "pts"`);
    }
  }
  if (L.params !== undefined) {
    need(L.params && typeof L.params === 'object', 'params must be an object');
    for (const [k, v] of Object.entries(L.params || {})) {
      need(PARAM_KEYS.includes(k), `params.${k} is not a known parameter`);
      need(isNum(v) && v > 0, `params.${k} must be a positive number`);
    }
  }
  for (const [i, c] of (L.checkpoints || []).entries()) need(c && isNum(c.x) && isNum(c.y), `checkpoints[${i}] needs x and y`);
  for (const [i, c] of (L.checkpoints || []).entries()) {
    if (c && c.at !== undefined) need(isNum(c.at), `checkpoints[${i}].at must be a number`);
    if (c && c.below !== undefined) need(isNum(c.below), `checkpoints[${i}].below must be a number`);
    if (c && c.vx !== undefined) need(isNum(c.vx) && Math.abs(c.vx) <= P.MAX_SPEED, `checkpoints[${i}].vx must be a speed within ±${P.MAX_SPEED}`);
  }
  for (const [i, h] of (L.hazards || []).entries()) {
    need(h && isBox(h.box), `hazards[${i}].box must be [x0, y0, x1, y1]`);
    if (h && h.face !== undefined) need(FACES.includes(h.face), `hazards[${i}].face: ${FACES.join(', ')}`);
  }
  for (const [i, f] of (L.fallers || []).entries()) need(f && isNum(f.trigger) && isNum(f.x) && isNum(f.y), `fallers[${i}] needs trigger, x and y`);
  // A respawn re-hangs only the burrs triggered after the checkpoint's line and clears the
  // ones dropped before it.  So a burr dropped before a checkpoint must hang before it too:
  // one hanging past it would threaten the first pass and then vanish at a respawn.
  for (const [i, f] of (L.fallers || []).entries()) {
    for (const [j, c] of (L.checkpoints || []).entries()) {
      need(f.trigger > (c.at ?? c.x) || f.x < c.x,
        `fallers[${i}] drops before checkpoints[${j}] but hangs after it: move its trigger past the checkpoint`);
    }
  }
  for (const [i, w] of (L.winds || []).entries()) {
    need(w && isBox(w.box), `winds[${i}].box must be [x0, y0, x1, y1]`);
    need(w && isPt(w.force) && Math.hypot(w.force[0], w.force[1]) <= MAX_WIND, `winds[${i}].force must be [ax, ay] in m/s², at most ${MAX_WIND}`);
    if (w && w.gust !== undefined) {
      const g = w.gust;
      need(g && isNum(g.period) && isNum(g.on) && g.on > 0 && g.on < g.period && (g.phase === undefined || isNum(g.phase)),
        `winds[${i}].gust needs period > on > 0, and phase a number if given`);
    }
  }
  for (const [i, w] of (L.switches || []).entries()) {
    need(w && isBox(w.box), `switches[${i}].box must be [x0, y0, x1, y1]`);
    if (w && w.hold !== undefined) need(isNum(w.hold) && w.hold >= 0, `switches[${i}].hold must be seconds, 0 or more`);
  }
  for (const [i, d] of (L.doors || []).entries()) {
    need(d && isBox(d.box), `doors[${i}].box must be [x0, y0, x1, y1]`);
    need(d && Array.isArray(d.switches) && d.switches.length > 0 && d.switches.every((k) => Number.isInteger(k) && k >= 0 && k < (L.switches || []).length),
      `doors[${i}].switches must list switches by index`);
    if (d && d.closes !== undefined) need(typeof d.closes === 'boolean', `doors[${i}].closes must be true or false`);
  }
  for (const [i, g] of (L.pickups || []).entries()) need(g && isNum(g.x) && isNum(g.y), `pickups[${i}] needs x and y`);
  for (const [i, g] of (L.guides || []).entries()) {
    need(g && (Array.isArray(g.pts) || g.dash), `guides[${i}] needs pts or dash`);
    if (g && g.pts) need(g.pts.length >= 2 && g.pts.every(isPt), `guides[${i}].pts needs 2+ points`);
    if (g && g.at !== undefined) need(isNum(g.at), `guides[${i}].at must be a number`);
    if (g && g.show !== undefined) need(['always', 'falls', 'never'].includes(g.show), `guides[${i}].show: always, falls or never`);
    if (g && g.below !== undefined) need(isNum(g.below), `guides[${i}].below must be a number`);
    if (g && g.back !== undefined) need(typeof g.back === 'boolean', `guides[${i}].back must be true or false`);
  }
  if (L.killY !== undefined) need(isNum(L.killY), 'killY must be a number');
  if (L.backdrop !== undefined) need(typeof L.backdrop === 'string', 'backdrop must be a string');
  return out;
}

// Closed outline of a terrain item.
export function outlineOf(t, bottom) {
  if (t.pts) return t.pts.map((p) => [...p]);
  const s = t.surface;
  return [...s.map((p) => [...p]), [s[s.length - 1][0], bottom], [s[0][0], bottom]];
}

export function killYOf(L) {
  if (isNum(L.killY)) return L.killY;
  const ys = [L.start[1], L.goal[1], ...(L.checkpoints || []).map((c) => c.y)];
  for (const t of L.terrain) if (t.surface) for (const p of t.surface) ys.push(p[1]);
  return Math.min(...ys) - KILL_MARGIN;
}

export function compileLevel(L) {
  const problems = validateLevel(L);
  if (problems.length) throw new Error(`level ${L && L.id ? L.id : '?'}: ${problems.join('; ')}`);

  const killY = killYOf(L);
  const bottom = killY - BODY_DEPTH;
  // Every outline becomes a ring of linked segments (DECISIONS 12).
  const segments = [];
  const bodies = [];
  for (const t of L.terrain) {
    const pts = outlineOf(t, bottom).filter((p, i, a) => {
      const q = a[(i + 1) % a.length];
      return p[0] !== q[0] || p[1] !== q[1];
    });
    const first = segments.length;
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      segments.push([a[0], a[1], b[0], b[1], first + ((i - 1 + n) % n), first + ((i + 1) % n)]);
    }
    bodies.push({ kind: t.surface ? 'ground' : 'block', pts, top: t.surface ? t.surface.map((p) => [...p]) : null });
  }

  const checkpoints = [{ x: L.start[0], y: L.start[1], at: -Infinity }].concat(
    // In the order the ball reaches them (the file's order): a switchback passes every x
    // more than once, so `below` can hold a checkpoint back until the ball is low enough.
    // `vx` is the speed the ball respawns with, so a checkpoint before a kicker or a tall
    // step hands back the run-up the ball had there instead of a standing start.
    (L.checkpoints || []).map((c) => ({ x: c.x, y: c.y, at: c.at ?? c.x, below: c.below ?? null, vx: c.vx ?? null })),
  );

  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const b of bodies) {
    for (const [x, y] of b.top || b.pts) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  }

  return {
    id: L.id,
    name: L.name,
    source: L,
    segments,
    faces: [],
    bodies,
    hazards: (L.hazards || []).map((h) => ({ lo: [h.box[0], h.box[1]], hi: [h.box[2], h.box[3]], kind: h.kind || 'thorns', face: h.face || 'up' })),
    fallers: (L.fallers || []).map((f) => ({ trigger_x: f.trigger, spawn: [f.x, f.y], prim: -1 })),
    winds: (L.winds || []).map((w) => ({
      lo: [w.box[0], w.box[1]], hi: [w.box[2], w.box[3]], ax: w.force[0], ay: w.force[1],
      period: w.gust ? w.gust.period : 0, on: w.gust ? w.gust.on : 0, phase: w.gust ? w.gust.phase || 0 : 0,
    })),
    switches: (L.switches || []).map((w) => ({ lo: [w.box[0], w.box[1]], hi: [w.box[2], w.box[3]], hold: Math.round((w.hold || 0) * P.PHYSICS_HZ) })),
    doors: (L.doors || []).map((d) => ({ lo: [d.box[0], d.box[1]], hi: [d.box[2], d.box[3]], switches: [...d.switches], closes: !!d.closes })),
    pickups: (L.pickups || []).map((g) => ({ x: g.x, y: g.y })),
    guides: (L.guides || []).map((g) => ({ at: g.at ?? (g.pts ? g.pts[0][0] - 1.5 : 0), pts: g.pts || null, dash: !!g.dash, show: g.show || 'falls', below: g.below ?? null, back: !!g.back })),
    goal: [...L.goal],
    killY,
    bottom,
    checkpoints,
    par: L.par,
    params: { ...(L.params || {}) },
    backdrop: L.backdrop || null,
    bounds: { x0, x1, y0, y1: Math.max(y1, L.goal[3]) + 2 * P.BALL_RADIUS },
  };
}
