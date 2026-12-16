// The reference solution, a port of inkroll's env/oracle.py (oracle_act) under the
// waypoints representation.  It plays under agent rules: one action per decision.  The game
// uses it for the title-screen demo, for hints (its stroke, drawn as a ghost) and for the
// reference time shown when a level is finished.

import { P } from '../params.js';
import { World } from '../world.js';

const BACKWARD_EPS = 0.05; // m/s; an owed dash is dropped below -this
const HALF = P.STROKE_WINDOW / 2;

function interp(x, xs, ys) {
  if (x <= xs[0]) return ys[0];
  if (x >= xs[xs.length - 1]) return ys[ys.length - 1];
  for (let i = 1; i < xs.length; i++) {
    if (x <= xs[i]) {
      const u = (x - xs[i - 1]) / Math.max(xs[i] - xs[i - 1], 1e-12);
      return ys[i - 1] + (ys[i] - ys[i - 1]) * u;
    }
  }
  return ys[ys.length - 1];
}

// actions.shorten_to_window then the waypoints clip: points outside the stroke window are
// moved onto its edge along the polyline, then clipped.
export function toWindow(rel) {
  const order = rel.map((_, i) => i).sort((a, b) => rel[a][0] - rel[b][0]);
  const xs = order.map((i) => rel[i][0]);
  const ys = order.map((i) => rel[i][1]);
  return rel.map(([x, y]) => {
    const xc = Math.max(-HALF, Math.min(HALF, x));
    const yc = Math.abs(xc - x) > 1e-6 ? interp(xc, xs, ys) : y;
    return [xc, Math.max(-HALF, Math.min(HALF, yc))];
  });
}

export class Oracle {
  constructor(rules) {
    this.rules = rules;
    this.fired = rules.map(() => false);
    this.pendingDash = false;
    this.pendingRule = 0;
  }

  // One decision.  Returns null (noop), {type: 'dash'} or {type: 'stroke', world: pts}.
  act(world) {
    const b = world.ball;
    const rules = this.rules;
    const xPred = b.x + b.vx * (P.ACTION_REPEAT / P.PHYSICS_HZ);
    let first = -1;
    for (let i = 0; i < rules.length; i++) {
      if (!this.fired[i] && rules[i].trigger_x <= xPred) {
        first = i;
        break;
      }
    }
    const pr = this.pendingRule;
    const stillOwed =
      this.pendingDash &&
      b.x < rules[pr].x_end &&
      b.vx < rules[pr].dash_below_v &&
      b.vx > -BACKWARD_EPS;
    const canDash = world.dashCooldown <= 0 && world.inContact;
    const doDash = stillOwed && canDash;
    const pendingAfter = stillOwed && !canDash;
    const fireRule = first >= 0 && !stillOwed;
    const fireStroke = fireRule && rules[first].has_stroke;
    if (fireRule) {
      this.fired[first] = true;
      this.pendingDash = rules[first].dash_below_v > 0;
      this.pendingRule = first;
    } else {
      this.pendingDash = pendingAfter;
    }
    if (doDash) return { type: 'dash' };
    if (fireStroke) {
      const rel = toWindow(rules[first].pts.map(([x, y]) => [x - b.x, y - b.y]));
      return { type: 'stroke', world: rel.map(([x, y]) => [x + b.x, y + b.y]), rule: first };
    }
    return null;
  }
}

// Run the oracle to the end of the level under agent rules.  Returns the outcome and the
// time it took; used for the "reference" time on the results card.
export function oracleRun(level) {
  const w = new World(level, { agent: true });
  const o = new Oracle(level.rules);
  while (w.status === 'play') {
    if (w.atDecision) {
      const a = o.act(w);
      if (a) w.actionQueue.push(a);
    }
    w.step();
  }
  return { status: w.status, time: w.time, decisions: w.t, ink: w.inkUsed };
}
