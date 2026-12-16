// Level files: JSON in, engine level out.
//
// A level file is plain data written by hand or by the editor (levels/*.json, format in
// docs/LEVELS.md).  compileLevel() validates it and turns it into the object the engine's
// World expects: static collider segments, hazards, fallers, goal box, kill height and
// checkpoints.  Nothing here touches the contact model.

import { P } from '../engine/params.js';

export const FORMAT = 1;

const R = P.BALL_RADIUS;
const KILL_MARGIN = 5; // m below the lowest terrain point, as the benchmark's KILL_Y

function fail(id, msg) {
  throw new Error(`level ${id || '?'}: ${msg}`);
}

function isPt(p) {
  return Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
}

function isBox(b) {
  return Array.isArray(b) && b.length === 4 && b.every(Number.isFinite) && b[2] > b[0] && b[3] > b[1];
}

// Check a parsed level file.  Returns a list of problems (empty when it is fine), so the
// editor can show them all at once instead of stopping at the first.
export function validateLevel(L) {
  const out = [];
  const need = (cond, msg) => {
    if (!cond) out.push(msg);
  };
  need(L && typeof L === 'object', 'not an object');
  if (!L || typeof L !== 'object') return out;
  need(L.format === FORMAT, `format must be ${FORMAT}`);
  need(typeof L.id === 'string' && /^[a-z0-9-]+$/.test(L.id), 'id: lower-case letters, digits and dashes');
  need(typeof L.name === 'string' && L.name.length > 0, 'name is required');
  need(isPt(L.start), 'start must be [x, y]');
  need(isBox(L.goal), 'goal must be [x0, y0, x1, y1] with x1 > x0 and y1 > y0');
  need(Number.isFinite(L.par) && L.par > 0, 'par must be a positive number of seconds');
  need(Array.isArray(L.terrain) && L.terrain.length > 0, 'terrain must be a non-empty list');
  for (const [i, t] of (L.terrain || []).entries()) {
    need(Array.isArray(t.pts) && t.pts.length >= 3 && t.pts.every(isPt), `terrain[${i}]: pts needs 3+ points`);
  }
  for (const [i, c] of (L.checkpoints || []).entries()) {
    need(isPt([c.x, c.y]), `checkpoints[${i}] needs x and y`);
  }
  for (const [i, h] of (L.hazards || []).entries()) {
    need(isBox(h.box), `hazards[${i}].box must be [x0, y0, x1, y1]`);
  }
  for (const [i, f] of (L.fallers || []).entries()) {
    need(Number.isFinite(f.trigger) && isPt([f.x, f.y]), `fallers[${i}] needs trigger, x, y`);
  }
  for (const [i, g] of (L.pickups || []).entries()) {
    need(isPt([g.x, g.y]), `pickups[${i}] needs x and y`);
  }
  if (L.killY !== undefined) need(Number.isFinite(L.killY), 'killY must be a number');
  return out;
}

// Edges of a closed polygon as segments [ax, ay, bx, by].
function polygonEdges(pts) {
  const segs = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    if (a[0] !== b[0] || a[1] !== b[1]) segs.push([a[0], a[1], b[0], b[1]]);
  }
  return segs;
}

export function compileLevel(L) {
  const problems = validateLevel(L);
  if (problems.length) fail(L && L.id, problems.join('; '));

  const segments = [];
  let yMin = Infinity;
  for (const t of L.terrain) {
    segments.push(...polygonEdges(t.pts));
    for (const p of t.pts) yMin = Math.min(yMin, p[1]);
  }
  // Only terrain the ball can reach counts for the kill height: polygons usually extend
  // far below the surface to fill the screen, so use the start and goal as a floor too.
  const surfaceMin = Math.min(L.start[1], L.goal[1], ...(L.checkpoints || []).map((c) => c.y));
  const killY = L.killY ?? surfaceMin - KILL_MARGIN;

  const checkpoints = [{ x: L.start[0], y: L.start[1], at: -Infinity }].concat(
    (L.checkpoints || [])
      .map((c) => ({ x: c.x, y: c.y, at: c.at ?? c.x }))
      .sort((a, b) => a.at - b.at),
  );

  return {
    id: L.id,
    name: L.name,
    source: L,
    segments,
    faces: [],
    hazards: (L.hazards || []).map((h) => ({
      lo: [h.box[0], h.box[1]],
      hi: [h.box[2], h.box[3]],
      kind: h.kind || 'spikes',
    })),
    fallers: (L.fallers || []).map((f) => ({ trigger_x: f.trigger, spawn: [f.x, f.y], prim: -1 })),
    pickups: (L.pickups || []).map((g) => ({ x: g.x, y: g.y })),
    goal: [...L.goal],
    killY,
    checkpoints,
    par: L.par,
    bounds: levelBounds(L, yMin),
  };
}

function levelBounds(L, yMin) {
  let x0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const t of L.terrain) {
    for (const [x, y] of t.pts) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  }
  return { x0, x1, y0: yMin, y1: Math.max(y1, L.goal[3]) + 2 * R };
}
