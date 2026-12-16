// Level construction, a port of inkroll's env/primitives.py and env/level_gen.py.
//
// A level spec is a list of primitives with the parameters their generator sampled:
//   {prims: [{kind: 'GAP', params: {a, w, b, dh}}, ...]}
// buildLevel() lays them out exactly as generate_level does (same segments, hazards,
// fallers, goal and oracle rules).  Benchmark levels carry parameters exported from the
// JAX generator (tools/export_levels.py); endless levels sample them here with the same
// uniform ranges and a seeded PRNG.

import { P, PRIM, FEEL } from '../params.js';

export const KINDS = ['GAP', 'BRAKE', 'MOMENTUM_GATE', 'OVERHEAD'];
const RAD = Math.PI / 180;
const G_ABS = Math.abs(P.G);

function polyline(a, b, n = P.STROKE_POINTS) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    out.push([a[0] * (1 - t) + b[0] * t, a[1] * (1 - t) + b[1] * t]);
  }
  return out;
}

// ---- primitives ------------------------------------------------------------------------
// Each returns {segs, hazards, fallers, rules, xEnd, yEnd}.  segs are [ax, ay, bx, by].

function gap(x0, y0, q) {
  const xNear = x0 + q.a;
  const xFar = xNear + q.w;
  const y1 = y0 + q.dh;
  const xEnd = xFar + q.b;
  const segs = [
    [x0, y0, xNear, y0], // approach platform
    [xFar, y1, xEnd, y1], // far platform
  ];
  if (y0 > y1 + 1e-3) segs.push([xNear, y1, xNear, y0]); // near face
  if (y1 > y0 + 1e-3) segs.push([xFar, y0, xFar, y1]); // far face
  const yLow = Math.min(y0, y1);
  const hazards = [
    {
      lo: [xNear, yLow - PRIM.GAP_PIT_DEPTH - PRIM.GAP_PIT_HEIGHT],
      hi: [xFar, yLow - PRIM.GAP_PIT_DEPTH],
      kind: 'pit',
    },
  ];
  const bridgeA = [xNear - PRIM.GAP_BRIDGE_OVERHANG, y0];
  const bridgeB = [xFar + PRIM.GAP_BRIDGE_OVERHANG, y1];
  const alpha = Math.atan2(Math.abs(q.dh), xFar - xNear + 2 * PRIM.GAP_BRIDGE_OVERHANG);
  const vClimb = (Math.sqrt(2 * G_ABS * Math.max(q.dh, 0)) + PRIM.GAP_DASH_MARGIN) / Math.cos(alpha);
  const rules = [
    {
      trigger_x: xNear - PRIM.GAP_TRIGGER_LEAD,
      pts: polyline(bridgeA, bridgeB),
      has_stroke: true,
      dash_below_v: vClimb,
      x_end: xEnd,
    },
  ];
  return { segs, hazards, fallers: [], rules, xEnd, yEnd: y1 };
}

function brake(x0, y0, q) {
  const th = PRIM.BRAKE_SLOPE_DEG * RAD;
  const grade = Math.tan(PRIM.BRAKE_LEDGE_GRADE_DEG * RAD);
  const xTop = x0 + q.a;
  const xBase = xTop + q.L * Math.cos(th);
  const yBase = y0 - q.L * Math.sin(th);
  const xEdge = xBase + q.ledge;
  const yEdge = yBase - q.ledge * grade;
  const yFloor = yEdge - PRIM.BRAKE_DROP;
  const xHaz = xEdge + q.dist;
  const xEnd = xHaz + PRIM.BRAKE_HAZARD_W + PRIM.BRAKE_TAIL;
  const segs = [
    [x0, y0, xTop, y0], // approach platform
    [xTop, y0, xBase, yBase], // downslope
    [xBase, yBase, xEdge, yEdge], // graded ledge
    [xEdge, yFloor, xEnd, yFloor], // corridor floor
  ];
  const hazards = [
    {
      lo: [xHaz, yFloor + PRIM.BRAKE_CLEARANCE],
      hi: [xHaz + PRIM.BRAKE_HAZARD_W, y0 + PRIM.BRAKE_HAZARD_TOP],
      kind: 'hanging',
    },
  ];
  const xW = xBase + PRIM.BRAKE_WALL_OFFSET;
  const yW = yBase - PRIM.BRAKE_WALL_OFFSET * grade - 0.1;
  const lean = PRIM.BRAKE_WALL_LEAN_DEG * RAD;
  const h = (y0 + PRIM.BRAKE_WALL_TOP - yW) / Math.cos(lean);
  const wallA = [xW, yW];
  const wallB = [xW + h * Math.sin(lean), yW + h * Math.cos(lean)];
  const xExit = xHaz + PRIM.BRAKE_HAZARD_W + P.BALL_RADIUS + 0.1;
  const rules = [
    {
      trigger_x: xW - PRIM.BRAKE_TRIGGER_LEAD,
      pts: polyline(wallA, wallB),
      has_stroke: true,
      dash_below_v: 0,
      x_end: xEnd,
    },
    { trigger_x: xExit, pts: null, has_stroke: false, dash_below_v: PRIM.BRAKE_EXIT_DASH_BELOW_V, x_end: xEnd },
  ];
  return { segs, hazards, fallers: [], rules, xEnd, yEnd: yFloor };
}

function momentumGate(x0, y0, q) {
  const xStep = x0 + q.a;
  const y1 = y0 + q.h;
  const xEnd = xStep + q.b;
  const segs = [
    [x0, y0, xStep, y0], // approach
    [xStep, y0, xStep, y1], // step face
    [xStep, y1, xEnd, y1], // upper platform
  ];
  const th = PRIM.GATE_RAMP_DEG * RAD;
  const xRamp = xStep - q.h / Math.tan(th);
  const slope = (q.h + PRIM.GATE_RAMP_LIFT) / (xStep - xRamp);
  const rampA = [xRamp, y0];
  const rampB = [xStep + PRIM.GATE_RAMP_OVERHANG, y0 + slope * (xStep + PRIM.GATE_RAMP_OVERHANG - xRamp)];
  const vClimb = (Math.sqrt(2 * G_ABS * q.h) + PRIM.GATE_DASH_MARGIN) / Math.cos(th);
  const rules = [
    {
      trigger_x: xRamp - PRIM.GATE_TRIGGER_LEAD,
      pts: polyline(rampA, rampB),
      has_stroke: true,
      dash_below_v: vClimb,
      x_end: xEnd,
    },
  ];
  return { segs, hazards: [], fallers: [], rules, xEnd, yEnd: y1 };
}

function overhead(x0, y0, q) {
  const xTrig = x0 + q.a;
  const xF = xTrig + q.lead;
  const xEnd = xF + PRIM.OVERHEAD_TAIL;
  const segs = [[x0, y0, xEnd, y0]];
  const fallers = [{ trigger_x: xTrig, spawn: [xF, y0 + q.h] }];
  const shieldA = [xF + PRIM.OVERHEAD_SHIELD_X0, y0 + PRIM.OVERHEAD_SHIELD_H];
  const shieldB = [xF + PRIM.OVERHEAD_SHIELD_X1, y0 + PRIM.OVERHEAD_SHIELD_H];
  const rules = [
    {
      trigger_x: xTrig - PRIM.OVERHEAD_RULE_LEAD,
      pts: polyline(shieldA, shieldB),
      has_stroke: true,
      dash_below_v: PRIM.OVERHEAD_DASH_BELOW_V,
      x_end: xEnd,
    },
  ];
  return { segs, hazards: [], fallers, rules, xEnd, yEnd: y0 };
}

const BUILDERS = { GAP: gap, BRAKE: brake, MOMENTUM_GATE: momentumGate, OVERHEAD: overhead };

// ---- level assembly ----------------------------------------------------------------------

export function buildLevel(spec, { faces = true } = {}) {
  const x0 = P.START_PLATFORM_LEN;
  let x = x0;
  let y = 0;
  let yMin = 0;
  const primSegs = [];
  const hazards = [];
  const fallers = [];
  const rules = [];
  const prims = [];
  spec.prims.forEach((pr, i) => {
    const out = BUILDERS[pr.kind](x, y, pr.params);
    prims.push({ kind: pr.kind, x0: x, y0: y, x1: out.xEnd, y1: out.yEnd });
    for (const s of out.segs) primSegs.push({ s, prim: i });
    for (const h of out.hazards) hazards.push({ ...h, prim: i });
    for (const f of out.fallers) fallers.push({ ...f, prim: i });
    for (const r of out.rules) rules.push({ ...r, prim: i });
    x = out.xEnd;
    y = out.yEnd;
    yMin = Math.min(yMin, y);
  });
  const length = x + P.END_PLATFORM_LEN;
  const WH = PRIM.WALL_HEIGHT;
  // generate_level order: back wall, start platform, end platform, front wall, primitives
  const fixed = [
    [0, 0, 0, WH],
    [0, 0, x0, 0],
    [x, y, length, y],
    [length, y, length, y + WH],
  ];
  const segments = fixed.concat(primSegs.map((p) => p.s));
  const level = {
    id: spec.id || null,
    seed: spec.seed ?? null,
    spec,
    segments,
    segPrim: [-1, -1, -2, -2].concat(primSegs.map((p) => p.prim)),
    hazards,
    fallers,
    rules,
    prims,
    goal: [length - 0.5 - PRIM.GOAL_WIDTH, y, length - 0.5, y + PRIM.GOAL_HEIGHT],
    length,
    killY: yMin + P.KILL_Y,
    endY: y,
    // respawn points: the level start, then the start of every later primitive
    checkpoints: [{ x: P.SPAWN_X, y: 0, at: 0, prim: 0 }].concat(
      prims.slice(1).map((p, i) => ({ x: p.x0 + 0.35, y: p.y0, at: p.x0, prim: i + 1 })),
    ),
  };
  level.terrain = terrainOf(level);
  level.faces = faces ? level.terrain.extraFaces : [];
  return level;
}

// ---- terrain: fills, outlines, and the extra faces that keep the ball out of scenery ----

const isVertical = (s) => Math.abs(s[3] - s[1]) >= Math.abs(s[2] - s[0]);

export function terrainOf(level) {
  const bottom = level.killY - 1.5;
  const WH = PRIM.WALL_HEIGHT;
  const PILLAR = 0.55;
  // floor spans, left to right, each tagged with the primitive (theme) it belongs to
  const spans = [];
  level.segments.forEach((s, i) => {
    if (isVertical(s)) return;
    const [ax, ay, bx, by] = s[0] <= s[2] ? s : [s[2], s[3], s[0], s[1]];
    spans.push({ ax, ay, bx, by, prim: level.segPrim[i] });
  });
  // the walls at either end are drawn as pillars, i.e. two more (unreachable) spans
  spans.push({ ax: -PILLAR, ay: WH, bx: 0, by: WH, prim: -1, pillar: true });
  spans.push({
    ax: level.length, ay: level.endY + WH, bx: level.length + PILLAR, by: level.endY + WH,
    prim: -2, pillar: true,
  });
  spans.sort((a, b) => a.ax - b.ax || a.bx - b.bx);

  // vertical outline edges between consecutive spans: a step where they touch, or a
  // drop to the bottom on both sides of a pit
  const edges = [];
  for (let i = 0; i < spans.length; i++) {
    const s = spans[i];
    if (i === 0) edges.push({ x: s.ax, y0: bottom, y1: s.ay });
    if (i === spans.length - 1) {
      edges.push({ x: s.bx, y0: bottom, y1: s.by });
      continue;
    }
    const t = spans[i + 1];
    if (Math.abs(s.bx - t.ax) < 1e-4) {
      if (Math.abs(s.by - t.ay) > 1e-4) {
        edges.push({ x: s.bx, y0: Math.min(s.by, t.ay), y1: Math.max(s.by, t.ay) });
      }
    } else {
      edges.push({ x: s.bx, y0: bottom, y1: s.by });
      edges.push({ x: t.ax, y0: bottom, y1: t.ay });
    }
  }

  // Colliders for the parts of those edges the benchmark does not have.  Physical vertical
  // segments are subtracted; what is left is trimmed at both ends so it never shares a
  // corner with another collider (a doubled cap would double the push-out there).
  const physV = level.segments.filter(isVertical).map((s) => ({
    x: s[0], y0: Math.min(s[1], s[3]), y1: Math.max(s[1], s[3]),
  }));
  const extraFaces = [];
  for (const e of edges) {
    let pieces = [[e.y0, e.y1]];
    for (const v of physV) {
      if (Math.abs(v.x - e.x) > 1e-4) continue;
      const out = [];
      for (const [a, b] of pieces) {
        if (v.y1 <= a || v.y0 >= b) out.push([a, b]);
        else {
          if (v.y0 > a) out.push([a, v.y0]);
          if (v.y1 < b) out.push([v.y1, b]);
        }
      }
      pieces = out;
    }
    // the outer sides of the end pillars are unreachable
    if (e.x < -1e-6 || e.x > level.length + 1e-6) continue;
    for (const [a, b] of pieces) {
      if (b - a < 3 * FEEL.FACE_TRIM) continue;
      const lo = a <= bottom + 1e-6 ? a : a + FEEL.FACE_TRIM;
      extraFaces.push([e.x, lo, e.x, b - FEEL.FACE_TRIM]);
    }
  }
  return { spans, edges, bottom, extraFaces };
}

// ---- random levels (endless mode) --------------------------------------------------------

// mulberry32: small, fast, seedable.  Not JAX's threefry, so endless levels are new levels
// drawn from the benchmark's distributions, not members of its seed banks.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function uniform(r, lo, hi) {
  return lo + (hi - lo) * r();
}

export function sampleParams(kind, r) {
  switch (kind) {
    case 'GAP':
      return {
        a: uniform(r, ...PRIM.GAP_APPROACH),
        w: uniform(r, P.gap_min, P.gap_max),
        b: uniform(r, ...PRIM.GAP_FAR),
        dh: uniform(r, P.gap_dh_min, P.gap_dh_max),
      };
    case 'BRAKE':
      return {
        a: uniform(r, ...PRIM.BRAKE_APPROACH),
        L: uniform(r, P.brake_len_min, P.brake_len_max),
        ledge: uniform(r, ...PRIM.BRAKE_LEDGE),
        dist: uniform(r, P.brake_dist_min, P.brake_dist_max),
      };
    case 'MOMENTUM_GATE':
      return {
        a: uniform(r, P.gate_approach_min, P.gate_approach_max),
        h: uniform(r, P.gate_h_min, P.gate_h_max),
        b: uniform(r, ...PRIM.GATE_UPPER),
      };
    case 'OVERHEAD':
      return {
        a: uniform(r, ...PRIM.OVERHEAD_APPROACH),
        h: uniform(r, P.overhead_h_min, P.overhead_h_max),
        lead: uniform(r, P.overhead_lead_min, P.overhead_lead_max),
      };
    default:
      throw new Error(`unknown primitive ${kind}`);
  }
}

export function randomSpec(seed, kinds, n) {
  const r = rng(seed);
  const prims = [];
  for (let i = 0; i < n; i++) {
    const kind = kinds[Math.floor(r() * kinds.length)];
    prims.push({ kind, params: sampleParams(kind, r) });
  }
  return { id: `endless-${seed}`, seed, prims };
}
